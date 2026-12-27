// Plans, entitlements, credits and prices.
import { q, one } from './db.mjs';
import { monthKey, addMonths, HttpError } from './util.mjs';
import { scienceReady } from './banks.mjs';
import { adminEmails } from './auth.mjs';

// Free trial: a new free account gets everything (all subjects, full question bank, AI with 200 credits) for 14 days from sign-up,
// then it locks until a plan is bought.
export const TRIAL_DAYS = 14;
export const TRIAL_AI_CREDITS = 200;
export const TRIAL_MSG = 'Your 14-day free trial has ended. Choose a plan to keep revising.';

export async function settings() {
  const rows = await q('select key, value from kms.settings');
  const o = {};
  for (const r of rows) o[r.key] = typeof r.value === 'string' ? JSON.parse(r.value) : r.value;
  return o;
}
export async function plans() {
  return q('select * from kms.plans order by sort');
}
export async function subjects() {
  // a subject whose original bank is in the content folder is available even if the stored catalogue row predates it
  const ready = scienceReady();
  return (await q('select * from kms.subjects order by sort')).map(s => (ready.includes(s.id) ? { ...s, available: true } : s));
}
export const parseJ = (v, d) => (v == null ? d : typeof v === 'string' ? JSON.parse(v) : v);

// Effective entitlement for an identity (account or legacy device).
export async function effective(ident) {
  if (!ident) return null;
  if (ident.kind === 'legacy') {
    const L = ident.legacy;
    return { kind: 'legacy', plan: 'legacy', role: L.role, subjects: ['maths'], ai: L.type === 'full', aiMode: 'own-key', active: true, expires_at: null, legacyId: L.id };
  }
  const u = ident.user;
  const e = await one('select * from kms.entitlements where user_id=$1', [u.id]) || { plan: 'free', subjects: [], ai: false, role: 'student' };
  const now = Date.now();
  const expired = !!(e.expires_at && new Date(e.expires_at).getTime() < now);
  const paid = e.plan !== 'free' && !expired;
  let subs = parseJ(e.subjects, []);
  if (paid && (subs.includes('*') || e.plan === 'all' || e.plan === 'tutor')) subs = (await subjects()).map(s => s.id);
  const plan = paid ? await one('select * from kms.plans where id=$1', [e.plan]) : null;
  const ai = paid && !!e.ai;
  const out = {
    kind: 'account', plan: paid ? e.plan : 'free', storedPlan: e.plan, planName: plan ? plan.name : 'Free',
    role: paid ? e.role : (e.role === 'tutor' && !e.expires_at ? 'tutor' : 'student'),
    subjects: paid ? subs : [], ai, aiMode: ai ? 'server' : 'none', active: paid, expired, expires_at: e.expires_at,
    group_discount: !!e.group_discount, chosenSubjects: parseJ(e.subjects, []), storedAi: !!e.ai,
  };
  // free trial clock (admins, tutors and paid plans are never on the trial)
  const isAdmin = !!u.isAdmin || adminEmails().includes(String(u.email || '').toLowerCase());
  out.trial = false; out.trial_expired = false; out.trial_days_left = null; out.trial_ends_at = null;
  if (out.plan === 'free' && e.plan === 'free' && !isAdmin && e.role !== 'tutor' && out.role !== 'tutor') {
    const row = await one('select created_at from kms.users where id=$1', [u.id]);
    const created = row && row.created_at ? new Date(row.created_at).getTime() : now;
    const end = created + TRIAL_DAYS * 864e5;
    out.trial = true;
    out.trial_ends_at = new Date(end).toISOString();
    out.trial_expired = now >= end;
    out.trial_days_left = out.trial_expired ? 0 : Math.min(TRIAL_DAYS, Math.ceil((end - now) / 864e5));
    if (!out.trial_expired) {
      // active 14-day trial: everything unlocked, so students can test the whole software
      out.subjects = (await subjects()).map(s => s.id);
      out.ai = true; out.aiMode = 'server';
      out.planName = 'Free trial';
    }
  }
  if (out.ai) {
    const used = await one('select coalesce(sum(credits),0)::int as c, coalesce(sum(cost_usd),0)::float as usd from kms.ai_usage where user_id=$1 and month=$2', [u.id, monthKey()]);
    out.credits_total = (out.trial ? TRIAL_AI_CREDITS : plan ? plan.ai_credits : 0) + (e.bonus_credits || 0);
    out.credits_used = used.c;
    out.credits_left = Math.max(0, out.credits_total - used.c);
    out.cost_usd_month = used.usd;
  }
  return out;
}
export const hasSubject = (ent, s) => !!ent && (ent.subjects || []).includes(s);

// Price for a plan (+AI), with group discount; and the upgrade difference against the current plan.
export async function quote(user, { plan, ai, subjects: subs = [] }) {
  const p = await one('select * from kms.plans where id=$1 and active', [plan]);
  if (!p || p.id === 'free' || p.id === 'tutor') throw new HttpError(400, 'PLAN', 'Please choose a plan.');
  const all = (await subjects()).map(s => s.id);
  subs = [...new Set(subs)].filter(s => all.includes(s));
  if (p.subjects_count < 999 && subs.length !== p.subjects_count) throw new HttpError(400, 'SUBJECTS', `Please choose exactly ${p.subjects_count} subject${p.subjects_count > 1 ? 's' : ''}.`);
  if (p.subjects_count >= 999) subs = ['*'];
  const st = await settings();
  const e = await one('select * from kms.entitlements where user_id=$1', [user.id]);
  const disc = e && e.group_discount ? Number(st.group_discount_pct || 0) : 0;
  const price = (pl, withAi) => Math.round((withAi ? pl.ai_price_pkr : pl.price_pkr) * (100 - disc) / 100);
  const full = price(p, ai);
  let kind = 'new', amount = full, keepExpiry = null;
  const active = e && e.plan !== 'free' && e.plan !== 'tutor' && (!e.expires_at || new Date(e.expires_at) > new Date());
  if (active) {
    const cur = await one('select * from kms.plans where id=$1', [e.plan]);
    const curPrice = cur ? price(cur, !!e.ai) : 0;
    const sameSubs = JSON.stringify([...parseJ(e.subjects, [])].sort()) === JSON.stringify([...subs].sort());
    if (cur && cur.id === p.id && !!e.ai === !!ai && sameSubs) kind = 'renew';
    else if (cur && full >= curPrice && cur.subjects_count <= p.subjects_count) { kind = 'upgrade'; amount = Math.max(0, full - curPrice); keepExpiry = e.expires_at; }
    else kind = 'change'; // downgrade / different subjects: starts as a new month at full price
  }
  return { plan: p.id, planName: p.name, ai: !!ai, subjects: subs, full, amount, discount_pct: disc, kind, keepExpiry };
}

// Grant a plan (payment confirmed or unlock code redeemed).
export async function grant(userId, { plan, subjects: subs, ai, role = 'student', months = 1, days = null, kind = 'new' }) {
  const e = await one('select * from kms.entitlements where user_id=$1', [userId]);
  const now = new Date();
  let expires;
  const curActive = e && e.expires_at && new Date(e.expires_at) > now;
  const d = days && Number(days) > 0 ? Number(days) : 0;
  if (kind === 'upgrade' && curActive) expires = new Date(e.expires_at);
  else if (kind === 'renew' && curActive) expires = d ? new Date(new Date(e.expires_at).getTime() + d * 86400e3) : addMonths(e.expires_at, months);
  else if (d) expires = new Date(now.getTime() + d * 86400e3);
  else expires = months ? addMonths(now, months) : null;
  await q(`insert into kms.entitlements(user_id,plan,subjects,ai,role,expires_at,updated_at) values($1,$2,$3::jsonb,$4,$5,$6,now())
           on conflict (user_id) do update set plan=excluded.plan, subjects=excluded.subjects, ai=excluded.ai, role=excluded.role, expires_at=excluded.expires_at, updated_at=now()`,
    [userId, plan, JSON.stringify(subs || []), !!ai, role, expires]);
  return expires;
}
