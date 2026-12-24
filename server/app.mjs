// One HTTP handler for every /api/* route (Vercel function + local dev server).
import { q, one, beforeRequest, afterRequest } from './db.mjs';
import { identify, authMode, adminEmails, demoSignup, demoLogin, ensureDemoAdmins, legacyEntry, legacyHashForCode, _resetAuth as resetDemoAdmins } from './auth.mjs';
import { seed as seedDefaults } from './seed.mjs';
import { settings, plans, subjects, effective, quote, grant, parseJ, TRIAL_MSG } from './ent.mjs';
import { content, fileCheck, fileUrl, servesLocally, fileBytes, typeOf } from './content.mjs';
import { aiCall, aiConfig, spendThisMonth } from './ai.mjs';
import { sign, sha256, normCode, randomCode, monthKey, HttpError } from './util.mjs';
import { studyRoute } from './study.mjs';
import { publicReport } from './study3.mjs';
import crypto from 'node:crypto';

const json = (res, status, obj, headers = {}) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(obj));
};
async function readBody(req) {
  if (req.body !== undefined && req.body !== null) return typeof req.body === 'string' ? JSON.parse(req.body || '{}') : Buffer.isBuffer(req.body) ? JSON.parse(req.body.toString() || '{}') : req.body;
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > 12e6) throw new HttpError(413, 'TOO_BIG', 'That upload is too big.'); chunks.push(c); }
  const s = Buffer.concat(chunks).toString();
  try { return s ? JSON.parse(s) : {}; } catch { throw new HttpError(400, 'JSON', 'Bad request'); }
}
const need = (ident) => { if (!ident) throw new HttpError(401, 'SESSION', 'Please sign in.'); return ident; };
const needAccount = (ident) => { need(ident); if (ident.kind !== 'account') throw new HttpError(403, 'ACCOUNT', 'Please sign in with an account.'); return ident.user; };
const checkTrial = (ent) => { if (ent && ent.trial_expired) throw new HttpError(402, 'TRIAL_EXPIRED', TRIAL_MSG); };
const needAdmin = (ident) => { const u = needAccount(ident); if (!u.isAdmin) throw new HttpError(403, 'ADMIN', 'Admins only.'); return u; };
const newRef = () => 'KMS-' + crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 6);

// Simple per-instance rate limit for sign-in / code guessing.
const hits = new Map();
function limit(key, max, windowMs) {
  const now = Date.now(), arr = (hits.get(key) || []).filter(t => now - t < windowMs);
  arr.push(now); hits.set(key, arr);
  if (hits.size > 5000) hits.clear();
  if (arr.length > max) throw new HttpError(429, 'SLOW_DOWN', 'Too many tries. Please wait a few minutes.');
}
const ipOf = (req) => String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();

async function me(ident) {
  const ent = await effective(ident);
  const st = await settings();
  if (ident.kind === 'legacy') {
    return { kind: 'legacy', ent, fileToken: sign({ typ: 'file', legacy: ident.legacy.hash }, 6 * 3600) };
  }
  const u = ident.user;
  let renew = null;
  if (ent.expires_at && ent.storedPlan !== 'free') {
    const days = Math.ceil((new Date(ent.expires_at) - Date.now()) / 864e5);
    if (days <= Number(st.renew_warn_days || 5)) renew = { days, expired: days <= 0 || ent.expired, expires_at: ent.expires_at };
  }
  const pending = await q("select ref, plan, ai, amount_pkr, created_at from kms.payments where user_id=$1 and status='pending' order by id desc", [u.id]);
  return { kind: 'account', user: { id: u.id, email: u.email, name: u.name, isAdmin: !!u.isAdmin }, ent, renew, pending, fileToken: sign({ typ: 'file', uid: u.id }, 6 * 3600) };
}

async function redeem(ident, body, req) {
  const u = needAccount(ident);
  limit('redeem:' + u.id, 10, 15 * 60e3);
  limit('redeem-ip:' + ipOf(req), 30, 15 * 60e3);
  // a) old access code (typed, or this device's stored hash) → equivalent entitlement
  let lhash = body.legacyHash && /^[a-f0-9]{64}$/.test(body.legacyHash) ? body.legacyHash : null;
  if (!lhash && body.code) lhash = await legacyHashForCode(body.code);
  const L = lhash && await legacyEntry(lhash);
  if (L) {
    const done = await one('select user_id from kms.legacy_conversions where code_hash=$1', [L.hash]);
    if (done && done.user_id !== u.id) throw new HttpError(409, 'USED', 'This access code has already been moved to another account.');
    const st = await settings();
    const cur = await effective(ident);
    let g;
    if (L.role === 'tutor') g = { plan: 'tutor', subjects: ['*'], ai: true, role: 'tutor', months: 0 };
    else g = { plan: 's1', subjects: ['maths'], ai: L.type === 'full', role: 'student', months: Number(st.legacy_student_months || 1) };
    // never downgrade someone who already has a better plan
    if (cur.active && cur.plan !== 's1' && L.role !== 'tutor') return { ok: true, message: 'Your account already has a bigger plan — nothing to change.', ent: cur };
    if (!done) await grant(u.id, g);
    await q('insert into kms.legacy_conversions(code_hash,user_id) values($1,$2) on conflict do nothing', [L.hash, u.id]);
    return { ok: true, converted: true, message: L.role === 'tutor' ? 'Tutor access moved to your account.' : (g.ai ? 'Maths + AI moved to your account.' : 'Maths moved to your account.'), ent: await effective(ident) };
  }
  // b) single-use unlock code from Kinza / Nimrah
  if (!body.code) throw new HttpError(400, 'CODE', 'Please type your code.');
  const c = await one("select * from kms.unlock_codes where code_hash=$1", [sha256('unlock|' + normCode(body.code))]);
  if (!c) throw new HttpError(404, 'BAD_CODE', "That code didn't work. Please check it and try again.");
  if (c.status !== 'active') throw new HttpError(409, 'USED', 'This code has already been used.');
  const upd = await q("update kms.unlock_codes set status='redeemed', redeemed_by=$1, redeemed_at=now() where id=$2 and status='active' returning id", [u.id, c.id]);
  if (!upd.length) throw new HttpError(409, 'USED', 'This code has already been used.');
  let kind = 'new';
  if (c.payment_id) { const p = await one('select kind from kms.payments where id=$1', [c.payment_id]); if (p) kind = p.kind; }
  await grant(u.id, { plan: c.plan, subjects: parseJ(c.subjects, []), ai: c.ai, role: c.role, months: c.months, days: c.days, kind });
  return { ok: true, message: 'Unlocked! 🎉', ent: await effective(ident) };
}

async function makeCode(admin, { plan, subjects: subs, ai, role = 'student', months = 1, days = null, payment_id = null }) {
  const dd = days && Number(days) > 0 ? Math.floor(Number(days)) : null;
  const code = randomCode(10);
  await q('insert into kms.unlock_codes(code_hash,hint,plan,subjects,ai,role,months,days,payment_id,created_by) values($1,$2,$3,$4::jsonb,$5,$6,$7,$8,$9,$10)',
    [sha256('unlock|' + normCode(code)), code.slice(-2), plan, JSON.stringify(subs || []), !!ai, role, dd ? 0 : months, dd, payment_id, admin.email]);
  return code; // shown once to the admin; only the hash is stored
}

async function adminOverview() {
  const st = await settings(), pl = await plans(), month = monthKey();
  const users = await q(`select u.id,u.email,u.name,u.created_at,u.last_seen,e.plan,e.subjects,e.ai,e.role,e.expires_at,e.group_discount,e.bonus_credits,
     coalesce(a.credits,0)::int credits_used, coalesce(a.usd,0)::float cost_usd
     from kms.users u left join kms.entitlements e on e.user_id=u.id
     left join (select user_id,sum(credits) credits,sum(cost_usd) usd from kms.ai_usage where month=$1 group by user_id) a on a.user_id=u.id
     order by u.created_at desc`, [month]);
  const payments = await q(`select p.*, u.email from kms.payments p join kms.users u on u.id=p.user_id order by (p.status='pending') desc, p.id desc limit 200`);
  const codes = await q('select id,hint,plan,subjects,ai,role,months,days,payment_id,created_by,created_at,redeemed_by,redeemed_at,status from kms.unlock_codes order by id desc limit 200');
  const rate = Number(st.usd_to_pkr || 280), now = Date.now();
  const byPlan = {};
  for (const p of pl) byPlan[p.id] = { plan: p.id, name: p.name, active_users: 0, ai_users: 0, revenue_pkr: 0, ai_revenue_pkr: 0, ai_cost_pkr: 0, paid_pkr_month: 0 };
  for (const u of users) {
    const active = u.plan && u.plan !== 'free' && (!u.expires_at || new Date(u.expires_at) > now);
    const P = pl.find(x => x.id === u.plan);
    if (active && P && byPlan[u.plan]) {
      const disc = u.group_discount ? (100 - Number(st.group_discount_pct || 0)) / 100 : 1;
      byPlan[u.plan].active_users++;
      byPlan[u.plan].revenue_pkr += Math.round((u.ai ? P.ai_price_pkr : P.price_pkr) * disc);
      if (u.ai) { byPlan[u.plan].ai_users++; byPlan[u.plan].ai_revenue_pkr += Math.round((P.ai_price_pkr - P.price_pkr) * disc); }
    }
    u.cost_pkr = Math.round(u.cost_usd * rate * 100) / 100;
  }
  const usage = await q('select plan, sum(cost_usd)::float usd, sum(credits)::int credits, count(*)::int calls from kms.ai_usage where month=$1 group by plan', [month]);
  for (const r of usage) if (byPlan[r.plan]) { byPlan[r.plan].ai_cost_pkr = Math.round(r.usd * rate * 100) / 100; byPlan[r.plan].calls = r.calls; byPlan[r.plan].credits = r.credits; }
  const paid = await q("select plan, sum(amount_pkr)::int amt from kms.payments where status='confirmed' and to_char(decided_at at time zone 'Asia/Karachi','YYYY-MM')=$1 group by plan", [month]);
  for (const r of paid) if (byPlan[r.plan]) byPlan[r.plan].paid_pkr_month = r.amt;
  const warn = Number(st.margin_warn_pct || 60);
  for (const b of Object.values(byPlan)) {
    b.margin_pct = b.ai_revenue_pkr ? Math.round((1 - b.ai_cost_pkr / b.ai_revenue_pkr) * 100) : null;
    b.thin = b.plan !== 'tutor' && b.ai_cost_pkr > 0 && (b.ai_revenue_pkr === 0 || b.ai_cost_pkr >= b.ai_revenue_pkr * warn / 100);
  }
  const cfg = aiConfig();
  const spent = await spendThisMonth();
  const caps = [cfg.envCap, Number(st.ai_cap_usd)].filter(x => x != null && !isNaN(x));
  return { month, settings: st, plans: pl, subjects: await subjects(), users, payments, codes, byPlan: Object.values(byPlan),
    ai: { provider: cfg.provider, models: cfg.models, spent_usd: spent, cap_usd: caps.length ? Math.min(...caps) : 0, env_cap_usd: cfg.envCap } };
}

const SETTING_KEYS = ['payment_instructions', 'group_discount_pct', 'free_per_topic', 'free_mock_sets', 'usd_to_pkr', 'margin_warn_pct', 'user_cost_ceiling_pct', 'ai_cap_usd', 'photo_credits', 'legacy_student_months', 'renew_warn_days', 'ai_model_prices'];

export default async function handler(req, res) {
  // demo only: pick up changes made by other instances (not needed for config/health)
  if (!/^\/api\/(config|health)\b/.test(req.url)) try { await beforeRequest(); } catch (e) { console.error('[persist]', e.message); }
  const end = res.end.bind(res);
  let flushed = false;
  // save demo changes before the response finishes (serverless instances may freeze right after)
  res.end = (...a) => { if (flushed) return end(...a); flushed = true; afterRequest().catch(() => {}).finally(() => end(...a)); return res; };
  return route(req, res);
}
async function route(req, res) {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname.replace(/\/+$/, '');
  const m = req.method;
  try {
    if (p === '/api/health') return json(res, 200, { ok: true });
    if (p === '/api/config') {
      const cfg = aiConfig();
      return json(res, 200, { mode: authMode(), supabaseUrl: authMode() === 'supabase' ? process.env.SUPABASE_URL : null, supabaseAnonKey: authMode() === 'supabase' ? process.env.SUPABASE_ANON_KEY : null, ai: cfg.provider, demo: authMode() === 'demo', banner: process.env.SITE_BANNER || null });
    }
    if (p === '/api/auth/signup' && m === 'POST') { limit('signup:' + ipOf(req), 10, 15 * 60e3); return json(res, 200, await demoSignup(await readBody(req))); }
    if (p === '/api/auth/login' && m === 'POST') { limit('login:' + ipOf(req), 20, 15 * 60e3); return json(res, 200, await demoLogin(await readBody(req))); }
    { const rm = p.match(/^\/api\/report\/([^/]+)$/); if (rm && m === 'GET') { limit('report:' + ipOf(req), 120, 15 * 60e3); return json(res, 200, await publicReport(decodeURIComponent(rm[1]))); } }
    await ensureDemoAdmins();
    const ident = await identify(req, url);

    if (p === '/api/me') return json(res, 200, ident ? await me(ident) : { kind: 'anon' });
    if (p === '/api/catalog') {
      const st = await settings();
      return json(res, 200, { plans: (await plans()).filter(x => x.active && x.id !== 'tutor'), subjects: await subjects(), payment_instructions: st.payment_instructions, group_discount_pct: st.group_discount_pct, photo_credits: st.photo_credits });
    }
    if (p === '/api/quote' && m === 'POST') { const u = needAccount(ident); const r = await quote(u, await readBody(req)); delete r.keepExpiry; return json(res, 200, r); }
    if (p === '/api/payments' && m === 'POST') {
      const u = needAccount(ident); const b = await readBody(req);
      limit('pay:' + u.id, 10, 60 * 60e3);
      const qt = await quote(u, b);
      const method = b.method === 'bank' ? 'bank' : 'jazzcash';
      const txn = String(b.txn_id || '').trim().slice(0, 60);
      if (txn.length < 4) throw new HttpError(400, 'TXN', 'Please enter the transaction ID from your JazzCash or bank receipt.');
      const ref = newRef();
      await q('insert into kms.payments(ref,user_id,kind,plan,subjects,ai,amount_pkr,discount_pct,method,txn_id,payer_note) values($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9,$10,$11)',
        [ref, u.id, qt.kind === 'change' ? 'new' : qt.kind, qt.plan, JSON.stringify(qt.subjects), qt.ai, qt.amount, qt.discount_pct, method, txn, String(b.note || '').slice(0, 300)]);
      return json(res, 200, { ok: true, ref, amount: qt.amount, kind: qt.kind });
    }
    if (p === '/api/payments' && m === 'GET') { const u = needAccount(ident); return json(res, 200, await q('select ref,plan,ai,subjects,amount_pkr,method,status,created_at,decided_at from kms.payments where user_id=$1 order by id desc', [u.id])); }
    if (p === '/api/redeem' && m === 'POST') return json(res, 200, await redeem(ident, await readBody(req), req));
    if (p.startsWith('/api/content/')) {
      const ent = await effective(need(ident));
      checkTrial(ent);
      return json(res, 200, await content(p.slice('/api/content/'.length), ent), { 'Cache-Control': 'private, no-store' });
    }
    if (p === '/api/file' || p === '/api/file-url') {
      const ent = await effective(need(ident));
      checkTrial(ent);
      const path = await fileCheck(url.searchParams.get('path'), ent);
      if (servesLocally(path)) {
        if (p === '/api/file-url') {
          const ft = ident.kind === 'legacy' ? sign({ typ: 'file', legacy: ident.legacy.hash }, 3600) : sign({ typ: 'file', uid: ident.user.id }, 3600);
          return json(res, 200, { url: '/api/file?path=' + encodeURIComponent(path) + '&t=' + encodeURIComponent(ft) });
        }
        const buf = await fileBytes(path);
        res.statusCode = 200; res.setHeader('Content-Type', typeOf(path)); res.setHeader('Content-Length', buf.length);
        res.setHeader('Cache-Control', 'private, max-age=3600'); res.setHeader('X-Content-Type-Options', 'nosniff');
        return res.end(buf);
      }
      const target = await fileUrl(path);
      if (p === '/api/file-url') return json(res, 200, { url: target });
      res.statusCode = 302; res.setHeader('Location', target); res.setHeader('Cache-Control', 'private, max-age=600'); return res.end();
    }
    if (p.startsWith('/api/study/')) { if (ident) checkTrial(await effective(ident)); return json(res, 200, await studyRoute(p, m, ident, url, () => readBody(req))); }
    if (p === '/api/ai' && m === 'POST') { if (ident) checkTrial(await effective(ident)); return json(res, 200, await aiCall(ident, await readBody(req))); }

    // ---------- admin (Kinza + Nimrah) ----------
    if (p.startsWith('/api/admin/')) {
      const admin = needAdmin(ident);
      const b = m === 'POST' ? await readBody(req) : {};
      if (p === '/api/admin/overview') return json(res, 200, await adminOverview());
      let mm;
      if ((mm = p.match(/^\/api\/admin\/payments\/(\d+)\/(confirm|reject)$/)) && m === 'POST') {
        const pay = await one('select * from kms.payments where id=$1', [Number(mm[1])]);
        if (!pay) throw new HttpError(404, 'NOT_FOUND', 'No such payment');
        if (pay.status !== 'pending') throw new HttpError(409, 'DONE', 'This payment was already ' + pay.status + '.');
        if (mm[2] === 'reject') { await q("update kms.payments set status='rejected', decided_by=$1, decided_at=now() where id=$2", [admin.email, pay.id]); return json(res, 200, { ok: true }); }
        await q("update kms.payments set status='confirmed', decided_by=$1, decided_at=now() where id=$2", [admin.email, pay.id]);
        const g = { plan: pay.plan, subjects: parseJ(pay.subjects, []), ai: pay.ai, role: 'student', months: 1, kind: pay.kind };
        if (b.mode === 'code') return json(res, 200, { ok: true, code: await makeCode(admin, { ...g, payment_id: pay.id }) });
        const exp = await grant(pay.user_id, g);
        return json(res, 200, { ok: true, activated: true, expires_at: exp });
      }
      if ((mm = p.match(/^\/api\/admin\/users\/([^/]+)$/)) && m === 'POST') {
        const id = decodeURIComponent(mm[1]);
        const e = await one('select * from kms.entitlements where user_id=$1', [id]);
        if (!e) throw new HttpError(404, 'NOT_FOUND', 'No such user');
        const pl = b.plan ?? e.plan;
        if (!(await one('select 1 from kms.plans where id=$1', [pl]))) throw new HttpError(400, 'PLAN', 'Unknown plan');
        const exp = b.expires_at === undefined ? e.expires_at : (b.expires_at ? new Date(b.expires_at) : null);
        await q('update kms.entitlements set plan=$2, subjects=$3::jsonb, ai=$4, role=$5, expires_at=$6, group_discount=$7, bonus_credits=$8, note=$9, updated_at=now() where user_id=$1',
          [id, pl, JSON.stringify(b.subjects ?? parseJ(e.subjects, [])), b.ai ?? e.ai, b.role === 'tutor' ? 'tutor' : (b.role === 'student' ? 'student' : e.role), exp, b.group_discount ?? e.group_discount, Number(b.bonus_credits ?? e.bonus_credits) || 0, b.note ?? e.note]);
        return json(res, 200, { ok: true });
      }
      if (p === '/api/admin/plans' && m === 'POST') {
        for (const x of b.plans || []) {
          const nums = ['price_pkr', 'ai_price_pkr', 'ai_credits'].map(k => Math.max(0, Math.round(Number(x[k]))));
          if (nums.some(isNaN)) throw new HttpError(400, 'NUM', 'Prices and credits must be numbers.');
          await q('update kms.plans set price_pkr=$2, ai_price_pkr=$3, ai_credits=$4, name=coalesce($5,name), active=coalesce($6,active) where id=$1', [x.id, ...nums, x.name || null, x.active ?? null]);
        }
        return json(res, 200, { ok: true, plans: await plans() });
      }
      if (p === '/api/admin/settings' && m === 'POST') {
        for (const [k, v] of Object.entries(b.settings || {})) if (SETTING_KEYS.includes(k)) await q('insert into kms.settings(key,value) values($1,$2::jsonb) on conflict (key) do update set value=excluded.value', [k, JSON.stringify(v)]);
        return json(res, 200, { ok: true, settings: await settings() });
      }
      if (p === '/api/admin/codes' && m === 'POST') {
        if (!(await one('select 1 from kms.plans where id=$1', [b.plan]))) throw new HttpError(400, 'PLAN', 'Unknown plan');
        return json(res, 200, { ok: true, code: await makeCode(admin, { plan: b.plan, subjects: b.subjects || (b.plan === 'all' || b.plan === 'tutor' ? ['*'] : ['maths']), ai: !!b.ai, role: b.role === 'tutor' ? 'tutor' : 'student', months: b.months == null ? 1 : Number(b.months), ...(b.days && Number(b.days) > 0 ? { days: Number(b.days), months: 0 } : {}) }) });
      }
      if (p === '/api/admin/demo-reset' && m === 'POST') {
        if (authMode() !== 'demo' || process.env.DATABASE_URL) throw new HttpError(404, 'NOT_FOUND', 'Not found');
        for (const t of ['photo_marks', 'report_links', 'homework', 'mocks', 'study_activity', 'flash_progress', 'warmups', 'urdu_cache', 'study_attempts', 'mistakes', 'hint_uses', 'study_plans', 'tutor_shares', 'ai_usage', 'legacy_conversions', 'unlock_codes', 'payments', 'entitlements', 'demo_auth', 'users', 'settings', 'plans']) await q(`delete from kms.${t}`);
        await seedDefaults(q);
        resetDemoAdmins();
        await ensureDemoAdmins();
        return json(res, 200, { ok: true });
      }
      if ((mm = p.match(/^\/api\/admin\/codes\/(\d+)\/revoke$/)) && m === 'POST') { await q("update kms.unlock_codes set status='revoked' where id=$1 and status='active'", [Number(mm[1])]); return json(res, 200, { ok: true }); }
    }
    throw new HttpError(404, 'NOT_FOUND', 'Not found');
  } catch (e) {
    if (e instanceof HttpError) return json(res, e.status, { ok: false, code: e.code, error: e.message, ...(e.extra || {}) });
    console.error('[api]', p, e && e.stack || e);
    return json(res, 500, { ok: false, code: 'SERVER', error: 'Something went wrong on the server. Please try again.' });
  }
}
