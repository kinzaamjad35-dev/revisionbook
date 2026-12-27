// 14-day free trial expiry (API level, in-process so the test can backdate created_at).
import http from 'node:http';
import crypto from 'node:crypto';

process.env.AI_PROVIDER = 'mock'; process.env.AI_ALLOW_MOCK = '1';
delete process.env.GEMINI_API_KEY; delete process.env.DATABASE_URL;
const ADMIN = 'trial-admin@demo.test';
process.env.ADMIN_EMAILS = ADMIN + ',trial-admin2@demo.test';
process.env.DEMO_ADMIN_PASSWORD ||= crypto.randomBytes(12).toString('hex');
process.env.SERVER_SECRET ||= crypto.randomBytes(32).toString('hex');
process.env.CONTENT_DIR ||= new URL('../data', import.meta.url).pathname;

const { default: handler } = await import('../server/app.mjs');
const { q } = await import('../server/db.mjs');
const srv = http.createServer((req, res) => handler(req, res)).listen(0, '127.0.0.1');
await new Promise(r => srv.on('listening', r));
const BASE = 'http://127.0.0.1:' + srv.address().port;
let pass = 0, fail = 0;
const ok = (c, msg) => { if (c) { pass++; console.log('PASS', msg); } else { fail++; console.log('FAIL', msg); } };
async function call(path, { token, body, method } = {}) {
  const h = {};
  if (token) h.Authorization = 'Bearer ' + token;
  if (body) h['Content-Type'] = 'application/json';
  const r = await fetch(BASE + path, { method: method || (body ? 'POST' : 'GET'), headers: h, body: body ? JSON.stringify(body) : undefined, redirect: 'manual' });
  let j = null; try { j = await r.json(); } catch {}
  return { status: r.status, j };
}
const rnd = crypto.randomBytes(3).toString('hex');
async function signup(email) {
  const pw = crypto.randomBytes(9).toString('hex');
  const r = await call('/api/auth/signup', { body: { email, password: pw, name: 'Trial Test' } });
  if (r.j && r.j.token) return r.j.token;
  return (await call('/api/auth/login', { body: { email, password: pw } })).j.token;
}
const MSG = 'Your 14-day free trial has ended. Choose a plan to keep revising.';
try {
  // (1) brand-new free account
  const email = 'trial-' + rnd + '@demo.test';
  const T = await signup(email);
  let me = (await call('/api/me', { token: T })).j;
  ok(me.ent.plan === 'free' && me.ent.trial === true && me.ent.trial_days_left === 14 && me.ent.trial_expired === false, 'new free account: trial_days_left 14, trial_expired false');
  const c1 = await call('/api/content/original_questions.json', { token: T });
  ok(c1.status === 200 && Array.isArray(c1.j) && c1.j.length > 0, 'new free account: content works');
  ok((await call('/api/study/heatmap?subject=maths', { token: T })).status === 200, 'new free account: study heatmap works');
  const allN = (await q('select count(*)::int n from kms.subjects'))[0].n;
  ok(me.ent.subjects.length === allN && me.ent.subjects.includes('biology'), `day 0 trial: all ${allN} subjects unlocked`);
  ok(me.ent.ai === true && me.ent.credits_total === 200 && me.ent.credits_left === 200, 'day 0 trial: AI on, 200 credits');
  ok(c1.j.length === JSON.parse((await import('node:fs')).readFileSync(new URL('../data/original_questions.json', import.meta.url), 'utf8')).length, 'day 0 trial: full Maths question bank (' + c1.j.length + ')');
  const pp = (await call('/api/content/original_papers.json', { token: T })).j;
  ok(pp.papers.every(p => !p.locked), 'day 0 trial: all mock sets open');
  const bq = await call('/api/content/science/biology/original_questions.json', { token: T });
  ok(bq.status === 200 && bq.j.length === JSON.parse((await import('node:fs')).readFileSync(new URL('../data/science/biology/original_questions.json', import.meta.url), 'utf8')).length, 'day 0 trial: full Biology bank');
  const ai0 = await call('/api/ai', { token: T, body: { prompt: 'Explain this' } });
  ok(ai0.status === 200 && ai0.j.ok && ai0.j.credits_left === 199, 'day 0 trial: AI allowed, spends trial credits (' + ai0.status + ', left ' + (ai0.j && ai0.j.credits_left) + ')');
  const pl0 = (await call('/api/study/plan', { token: T, body: { hours_per_week: 4, subjects: ['maths', 'biology'] } })).j;
  ok(pl0.ok && !pl0.plan.preview && pl0.plan.subjects.includes('biology'), 'day 0 trial: full study plan across subjects (not the 1-week preview)');
  const fc0 = (await call('/api/study/flashcards?deck=maths-formulas', { token: T })).j;
  ok(fc0.locked === 0, 'day 0 trial: full flashcard deck');

  // (2) backdate 15 days
  await q("update kms.users set created_at = now() - interval '15 days' where email=$1", [email]);
  me = (await call('/api/me', { token: T })).j;
  ok(me.kind === 'account' && me.ent.trial_expired === true && me.ent.trial_days_left === 0, 'after 15 days: /api/me works and reports trial_expired true, 0 days left');
  for (const p of ['/api/content/original_questions.json', '/api/content/original_papers.json', '/api/content/spec_student.json', '/api/study/heatmap?subject=maths', '/api/study/mocks', '/api/study/mock/papers', '/api/study/flashcards?subject=maths', '/api/study/plan', '/api/study/dashboard']) {
    const r = await call(p, { token: T });
    ok(r.status === 402 && r.j.code === 'TRIAL_EXPIRED' && r.j.error === MSG, 'expired trial blocked: ' + p + ' → ' + r.status + ' ' + (r.j && r.j.code));
  }
  const fu = await call('/api/file-url?path=' + encodeURIComponent('original/pdfs/none.pdf'), { token: T });
  ok(fu.status === 402 && fu.j.code === 'TRIAL_EXPIRED', 'expired trial blocked: file-url');
  const ft = await call('/api/file?path=' + encodeURIComponent('original/pdfs/none.pdf') + '&t=' + encodeURIComponent(me.fileToken));
  ok(ft.status === 402, 'expired trial blocked: file via file token (' + ft.status + ')');
  ok((await call('/api/study/attempt', { token: T, body: { subject: 'maths', question_id: c1.j[0].id, correct: true } })).j.code === 'TRIAL_EXPIRED', 'expired trial blocked: study attempt');
  ok((await call('/api/ai', { token: T, body: { prompt: 'Explain this' } })).j.code === 'TRIAL_EXPIRED', 'expired trial blocked: AI');
  ok((await call('/api/content/science/biology/original_questions.json', { token: T })).j.code === 'TRIAL_EXPIRED', 'expired trial blocked: other subject content');
  ok((await call('/api/study/plan', { token: T, body: { hours_per_week: 4 } })).j.code === 'TRIAL_EXPIRED', 'expired trial blocked: study plan');
  ok((await call('/api/catalog')).status === 200, 'expired trial: catalog (plans list) works');
  ok((await call('/api/payments', { token: T })).status === 200, 'expired trial: GET /api/payments works');
  ok((await call('/api/quote', { token: T, body: { plan: 's1', ai: false, subjects: ['maths'] } })).status === 200, 'expired trial: quote works');
  const pay = await call('/api/payments', { token: T, body: { plan: 's1', ai: false, subjects: ['maths'], method: 'bank', txn_id: 'BANK' + rnd } });
  ok(pay.status === 200 && pay.j.ref, 'expired trial: submitting a bank transfer payment works');

  // (3) admin approves the paid plan → unlocked
  const AT = (await call('/api/auth/login', { body: { email: ADMIN, password: process.env.DEMO_ADMIN_PASSWORD } })).j.token;
  ok(!!AT, 'admin logs in');
  const ov = (await call('/api/admin/overview', { token: AT })).j;
  const pid = ov.payments.find(p => p.ref === pay.j.ref).id;
  ok((await call('/api/admin/payments/' + pid + '/confirm', { token: AT, body: { mode: 'activate' } })).j.activated, 'admin confirms payment');
  me = (await call('/api/me', { token: T })).j;
  ok(me.ent.plan === 's1' && me.ent.trial === false && !me.ent.trial_expired, 'paid plan: not on the trial');
  ok((await call('/api/content/original_questions.json', { token: T })).status === 200, 'paid plan: content unlocked again');
  ok((await call('/api/study/heatmap?subject=maths', { token: T })).status === 200, 'paid plan: study unlocked again');

  // paid plan that later ends → falls back to Free, existing expiry behaviour unchanged (no trial lock)
  const uid = (await q('select id from kms.users where email=$1', [email]))[0].id;
  await q("update kms.entitlements set expires_at = now() - interval '1 day' where user_id=$1", [uid]);
  me = (await call('/api/me', { token: T })).j;
  ok(me.ent.plan === 'free' && me.ent.expired === true && me.ent.trial === false && !me.ent.trial_expired, 'ended paid plan: expired flag as before, no trial lock');
  ok((await call('/api/content/original_questions.json', { token: T })).status === 200, 'ended paid plan: free sample still served (paid-expiry logic unchanged)');

  // (4) admin unaffected even if old
  await q("update kms.users set created_at = now() - interval '400 days' where email=$1", [ADMIN]);
  const am = (await call('/api/me', { token: AT })).j;
  ok(am.user.isAdmin && !am.ent.trial_expired, 'admin (400 days old): not trial-locked');
  ok((await call('/api/content/original_questions.json', { token: AT })).status === 200, 'admin: content works');

  // tutor unaffected
  const tEmail = 'trial-tutor-' + rnd + '@demo.test';
  const TT = await signup(tEmail);
  await call('/api/me', { token: TT });
  const tid = (await q('select id from kms.users where email=$1', [tEmail]))[0].id;
  await q("update kms.users set created_at = now() - interval '60 days' where id=$1", [tid]);
  await q("update kms.entitlements set role='tutor' where user_id=$1", [tid]);
  const tm = (await call('/api/me', { token: TT })).j;
  ok(tm.ent.role === 'tutor' && tm.ent.trial === false && !tm.ent.trial_expired, 'tutor (60 days old): not on the trial');
  ok((await call('/api/study/heatmap?subject=maths', { token: TT })).status === 200, 'tutor: study works');

  // day 13 still open
  const e2 = 'trial-d13-' + rnd + '@demo.test';
  const T2 = await signup(e2);
  await call('/api/me', { token: T2 });
  await q("update kms.users set created_at = now() - interval '13 days' where email=$1", [e2]);
  const m2 = (await call('/api/me', { token: T2 })).j;
  ok(m2.ent.trial_days_left === 1 && !m2.ent.trial_expired, 'day 13: 1 day left, still open');
  ok((await call('/api/content/original_questions.json', { token: T2 })).status === 200, 'day 13: content works');
  ok(m2.ent.subjects.length > 1 && m2.ent.ai === true && m2.ent.credits_total === 200, 'day 13: all subjects + AI, 200 credits');
  ok((await call('/api/content/original_papers.json', { token: T2 })).j.papers.every(p => !p.locked), 'day 13: all mock sets open');
  ok((await call('/api/ai', { token: T2, body: { prompt: 'Explain this' } })).status === 200, 'day 13: AI allowed');
  // (5) 14-day unlock code: All subjects + AI
  const mk = await call('/api/admin/codes', { token: AT, body: { plan: 'all', ai: true, days: 14 } });
  ok(mk.status === 200 && mk.j.code, 'admin makes a 14-day All subjects + AI code');
  const row = (await q('select * from kms.unlock_codes order by id desc limit 1'))[0];
  ok(Number(row.days) === 14 && Number(row.months) === 0 && row.plan === 'all' && row.ai === true, 'code row: days=14, months=0, all, AI');
  const e5 = 'trial-code-' + rnd + '@demo.test';
  const T5 = await signup(e5);
  await q("update kms.users set created_at = now() - interval '20 days' where email=$1", [e5]);
  ok((await call('/api/me', { token: T5 })).j.ent.trial_expired, '20-day-old free account: trial ended');
  const t0 = Date.now();
  const rd5 = await call('/api/redeem', { token: T5, body: { code: mk.j.code } });
  const ent5 = rd5.j && rd5.j.ent || {};
  const expDays = ent5.expires_at ? (new Date(ent5.expires_at) - t0) / 86400e3 : NaN;
  ok(rd5.status === 200 && ent5.plan === 'all' && ent5.ai === true && JSON.stringify(ent5.chosenSubjects) === '["*"]' && ent5.subjects.length > 1 && ent5.subjects.includes('maths'), 'redeem 14-day code: plan all, AI on, subjects [*] (all subjects unlocked)');
  ok(Math.abs(expDays - 14) < 0.01, 'redeem 14-day code: expires ~14 days from now (' + expDays.toFixed(3) + ' days)');
  ok(!ent5.trial_expired && (await call('/api/content/original_questions.json', { token: T5 })).status === 200, 'redeemed 14-day code: trial lock lifted, content works');
  ok((await call('/api/redeem', { token: T, body: { code: mk.j.code } })).status === 409, '14-day code is single-use');
  const mo = await call('/api/admin/codes', { token: AT, body: { plan: 'all', ai: false, months: 2 } });
  const row2 = (await q('select * from kms.unlock_codes order by id desc limit 1'))[0];
  ok(mo.status === 200 && row2.days == null && Number(row2.months) === 2, 'months code unchanged: days null, months=2');
  const ov5 = (await call('/api/admin/overview', { token: AT })).j;
  ok(ov5.codes.some(c => Number(c.days) === 14), 'admin overview lists days');
} catch (e) { fail++; console.log('FAIL exception', e && e.stack || e); }
console.log(pass + ' passed, ' + fail + ' failed');
srv.close(); process.exit(fail ? 1 : 0);
