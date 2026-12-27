// API-level end-to-end test (no browser). Runs against BASE (default: starts the local dev server).
// Needs env DEMO_ADMIN_PASSWORD + ADMIN_EMAILS matching the server. Never prints codes or passwords.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';

let BASE = process.env.BASE;
const ADMIN = (process.env.ADMIN_EMAILS || 'admin1@demo.test').split(',')[0];
const ADMIN_PW = process.env.DEMO_ADMIN_PASSWORD || (process.env.DEMO_ADMIN_PASSWORD = crypto.randomBytes(12).toString('hex'));
let srv, srv2, BASES = null;
if (!BASE && process.env.MULTI) {
  // two server processes sharing one snapshot folder = two Vercel instances sharing the Blob
  const dir = '/tmp/kms-multi-' + crypto.randomBytes(3).toString('hex');
  const env = { ...process.env, ADMIN_EMAILS: process.env.ADMIN_EMAILS || 'admin1@demo.test,admin2@demo.test', AI_MONTHLY_CAP_USD: '5', AI_PROVIDER: 'mock', DEMO_BLOB_DIR: dir, DEMO_SYNC_MS: '0', SERVER_SECRET: crypto.randomBytes(32).toString('hex') };
  delete env.GEMINI_API_KEY; delete env.XAI_API_KEY;
  BASES = [];
  for (const k of [0, 1]) {
    const port = 8700 + k + Math.floor(Math.random() * 100) * 2;
    const s = spawn('node', ['dev/serve.mjs'], { env: { ...env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise(r => s.stdout.on('data', d => /dev server/.test(d) && r()));
    BASES.push('http://127.0.0.1:' + port);
    if (k) srv2 = s; else srv = s;
  }
  BASE = BASES[0];
  console.log('multi-instance mode: alternating between 2 servers');
}
if (!BASE) {
  const port = 8100 + Math.floor(Math.random() * 500);
  BASE = 'http://127.0.0.1:' + port;
  const env = { ...process.env }; delete env.GEMINI_API_KEY; delete env.XAI_API_KEY;
  srv = spawn('node', ['dev/serve.mjs'], { env: { ...env, AI_PROVIDER: 'mock', PORT: String(port), ADMIN_EMAILS: process.env.ADMIN_EMAILS || 'admin1@demo.test,admin2@demo.test', AI_MONTHLY_CAP_USD: process.env.AI_MONTHLY_CAP_USD || '5' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(r => srv.stdout.on('data', d => /dev server/.test(d) && r()));
}
let pass = 0, fail = 0;
const ok = (c, msg) => { if (c) { pass++; console.log('PASS', msg); } else { fail++; console.log('FAIL', msg); } };
async function call(path, { token, body, method, legacy, headers = {} } = {}) {
  const h = { ...headers };
  if (token) h.Authorization = 'Bearer ' + token;
  if (legacy) h['X-Legacy-Access'] = legacy;
  if (body) h['Content-Type'] = 'application/json';
  if (BASES) BASE = BASES[(call.n = (call.n || 0) + 1) % 2];
  const r = await fetch(BASE + path, { method: method || (body ? 'POST' : 'GET'), headers: h, body: body ? JSON.stringify(body) : undefined, redirect: 'manual' });
  let j = null; try { j = await r.json(); } catch {}
  return { status: r.status, j, headers: r.headers };
}
const rnd = crypto.randomBytes(3).toString('hex');
try {
  const cfg = (await call('/api/config')).j;
  ok(cfg.mode === 'demo', 'config: demo auth mode');
  // sign up
  const email = `student-${rnd}@demo.test`, pw = crypto.randomBytes(9).toString('hex');
  const su = await call('/api/auth/signup', { body: { email, password: pw, name: 'Test Student' } });
  ok(su.status === 200 && su.j.token, 'sign up');
  ok((await call('/api/auth/signup', { body: { email, password: pw } })).status === 409, 'duplicate sign up refused');
  ok((await call('/api/auth/signup', { body: { email: ADMIN, password: pw } })).status === 409, 'nobody can sign up as an admin email');
  ok((await call('/api/auth/login', { body: { email, password: 'wrong-password' } })).status === 401, 'wrong password refused');
  const T = (await call('/api/auth/login', { body: { email, password: pw } })).j.token;
  ok(!!T, 'log in');
  let me = (await call('/api/me', { token: T })).j;
  ok(me.ent.plan === 'free' && me.ent.role === 'student' && me.ent.trial === true && !me.ent.trial_expired, 'new account is on the 14-day free trial, student');
  // active free trial: everything unlocked (all subjects, full question bank, all mock sets, AI with 200 credits)
  const oq = (await call('/api/content/original_questions.json', { token: T })).j;
  const op = (await call('/api/content/original_papers.json', { token: T })).j;
  const fullN = JSON.parse(readFileSync('data/original_questions.json', 'utf8')).length;
  ok(me.ent.ai === true && me.ent.credits_total === 200 && me.ent.subjects.length > 1 && me.ent.subjects.includes('maths'), `free trial: all ${me.ent.subjects.length} subjects + AI, 200 credits`);
  ok(oq.length === fullN, `free trial gets the full question bank (${oq.length} of ${fullN} questions)`);
  ok(op.papers.filter(p => p.locked).length === 0 && op.papers.length > 100, 'free trial: every mock set open, none locked');
  ok((await call('/api/content/questions.json', { token: T })).status === 403, 'student cannot load AQA questions.json');
  ok((await call('/api/content/papers.json', { token: T })).status === 403, 'student cannot load AQA papers.json');
  ok((await call('/api/file?path=pdfs/anything.pdf&t=' + encodeURIComponent(me.fileToken))).status === 403, 'student cannot open AQA PDFs');
  const lastPaper = op.papers[op.papers.length - 1];
  const lk = await call('/api/file-url?path=' + encodeURIComponent(lastPaper.files.QP), { token: T });
  ok(lk.status === 200 && lk.j.url, 'free trial: any mock paper (incl. later sets) opens');
  const freePaper = op.papers.find(p => !p.locked);
  const fr = await call('/api/file?path=' + encodeURIComponent(freePaper.files.QP) + '&t=' + encodeURIComponent(me.fileToken));
  ok(fr.status === 302, 'free mock paper opens (302 to storage)');
  const bio = await call('/api/content/science/biology/original_questions.json', { token: T });
  ok(bio.status === 200 && Array.isArray(bio.j) && bio.j.length > 0, 'free trial: other subjects (Biology) open');
  const aiT = await call('/api/ai', { token: T, body: { prompt: 'hi' } });
  ok(aiT.status === 200 && aiT.j.ok, 'free trial: AI allowed (' + aiT.status + ')');
  ok((await call('/api/admin/overview', { token: T })).status === 403, 'student cannot open admin');
  // pay: quote + submit
  const qt = (await call('/api/quote', { token: T, body: { plan: 's1', ai: true, subjects: ['maths'] } })).j;
  ok(qt.amount === 2500 && qt.kind === 'new', 'quote: 1 subject with AI = Rs 2,500');
  ok((await call('/api/quote', { token: T, body: { plan: 's5', ai: false, subjects: ['maths'] } })).status === 400, 'quote: must choose 5 subjects');
  const pay = await call('/api/payments', { token: T, body: { plan: 's1', ai: true, subjects: ['maths'], method: 'jazzcash', txn_id: 'TXN' + rnd } });
  ok(pay.status === 200 && /^KMS-/.test(pay.j.ref), 'payment submitted with reference');
  me = (await call('/api/me', { token: T })).j;
  ok(me.pending.length === 1 && me.ent.plan === 'free', 'still Free while payment is pending');
  // admin confirms
  const AT = (await call('/api/auth/login', { body: { email: ADMIN, password: ADMIN_PW } })).j.token;
  ok(!!AT, 'admin logs in');
  let ov = (await call('/api/admin/overview', { token: AT })).j;
  const pid = ov.payments.find(p => p.ref === pay.j.ref).id;
  ok((await call(`/api/admin/payments/${pid}/confirm`, { token: AT, body: { mode: 'activate' } })).j.activated, 'admin confirms payment (activate)');
  ok((await call(`/api/admin/payments/${pid}/confirm`, { token: AT, body: {} })).status === 409, 'cannot confirm twice');
  me = (await call('/api/me', { token: T })).j;
  ok(me.ent.plan === 's1' && me.ent.subjects.includes('maths') && me.ent.ai && me.ent.credits_total === 400, 'plan active: Maths + AI, 400 credits');
  ok(Math.abs(new Date(me.ent.expires_at) - Date.now() - 30.5 * 864e5) < 2 * 864e5, 'expires in about a month');
  const oq2 = (await call('/api/content/original_questions.json', { token: T })).j;
  ok(oq2.length === fullN, 'paid Maths gets every question');
  ok((await call('/api/file-url?path=' + encodeURIComponent(lastPaper.files.QP), { token: T })).status === 200, 'later mock set paper opens on paid plan');
  ok((await call('/api/content/questions.json', { token: T })).status === 403, 'paid student still cannot load AQA');
  // AI credits
  const a1 = await call('/api/ai', { token: T, body: { prompt: 'Explain fractions' } });
  ok(a1.status === 200 && a1.j.credits_left === 398, 'AI text call costs 1 credit (1 already used during the free trial)');
  const a2 = await call('/api/ai', { token: T, body: { prompt: 'Mark this', images: [{ mime: 'image/png', base64: 'iVBORw0KGgo=' }] } });
  if (a2.status !== 200 || a2.j.credits_left !== 394) console.log('debug a2', a2.status, JSON.stringify(a2.j).slice(0,300));
  ok(a2.status === 200 && a2.j.credits_left === 394 && a2.j.model.includes('flash') && !a2.j.model.includes('lite'), 'photo marking costs 4 credits and uses Flash');
  ok(a1.j.model.includes('flash-lite'), 'everyday AI uses Flash-Lite');
  // credits run out
  const UID = me.user.id;
  await call('/api/admin/users/' + encodeURIComponent(UID), { token: AT, body: { bonus_credits: -393 } });   // 6 credits used so far (incl. 1 in the free trial)
  ok((await call('/api/ai', { token: T, body: { prompt: 'one more' } })).status === 200, 'last credit works');
  const a3 = await call('/api/ai', { token: T, body: { prompt: 'and another' } });
  if (a3.status !== 402) console.log('debug a3', a3.status, JSON.stringify(a3.j).slice(0,200));
  ok(a3.status === 402 && a3.j.code === 'NO_CREDITS', 'credits at 0 → AI paused');
  await call('/api/admin/users/' + encodeURIComponent(UID), { token: AT, body: { bonus_credits: 0 } });
  // global cap
  await call('/api/admin/settings', { token: AT, body: { settings: { ai_cap_usd: 0.0001 } } });
  const a4 = await call('/api/ai', { token: T, body: { prompt: 'cap test' } });
  ok(a4.status === 503 && a4.j.code === 'CAP', 'global monthly cap stops AI');
  await call('/api/admin/settings', { token: AT, body: { settings: { ai_cap_usd: 10 } } });
  ok((await call('/api/ai', { token: T, body: { prompt: 'after cap raised' } })).status === 200, 'AI back after cap raised (env cap still applies)');
  ov = (await call('/api/admin/overview', { token: AT })).j;
  const urow = ov.users.find(u => u.id === UID);
  ok(urow.credits_used === 8 && urow.cost_usd > 0, `admin sees usage per student (8 credits, incl. 1 from the free trial, $${urow.cost_usd.toFixed(5)})`);
  const s1 = ov.byPlan.find(b => b.plan === 's1');
  ok(s1.ai_revenue_pkr >= 1000 && s1.revenue_pkr >= 2500 && s1.ai_cost_pkr > 0 && s1.ai_users >= 1, 'admin: revenue vs AI cost per plan');
  // upgrade = pay the difference
  const up = (await call('/api/quote', { token: T, body: { plan: 's5', ai: true, subjects: ['maths', 'biology', 'chemistry', 'physics', 'history'] } })).j;
  ok(up.kind === 'upgrade' && up.amount === 8500 - 2500, 'upgrade to 5 subjects pays the difference (Rs 6,000)');
  // unlock code flow
  const email2 = `student2-${rnd}@demo.test`;
  const T2 = (await call('/api/auth/signup', { body: { email: email2, password: pw } })).j.token;
  const pay2 = (await call('/api/payments', { token: T2, body: { plan: 's1', ai: false, subjects: ['maths'], method: 'bank', txn_id: 'BANK' + rnd } })).j;
  ov = (await call('/api/admin/overview', { token: AT })).j;
  const conf = (await call(`/api/admin/payments/${ov.payments.find(p => p.ref === pay2.ref).id}/confirm`, { token: AT, body: { mode: 'code' } })).j;
  ok(conf.ok && typeof conf.code === 'string' && conf.code.length >= 10, 'admin confirms with a single-use unlock code');
  ok((await call('/api/redeem', { token: T2, body: { code: 'WRONG-CODE1' } })).status === 404, 'wrong unlock code refused');
  const rd = await call('/api/redeem', { token: T2, body: { code: conf.code } });
  ok(rd.status === 200 && rd.j.ent.plan === 's1' && !rd.j.ent.ai, 'student redeems unlock code → Maths (no AI)');
  ok((await call('/api/redeem', { token: T, body: { code: conf.code } })).status === 409, 'unlock code is single-use');
  ok((await call('/api/ai', { token: T2, body: { prompt: 'x' } })).status === 402, 'no-AI plan cannot use AI');
  // tutor vs student
  me = (await call('/api/me', { token: AT })).j;
  ok(me.user.isAdmin && me.ent.role === 'tutor', 'admin account is a tutor');
  const tq = await call('/api/content/questions.json', { token: AT });
  ok(tq.status === 200 && tq.j.length > 1000, 'tutor loads AQA questions');
  ok((await call('/api/file?path=pdfs/x.pdf&t=' + encodeURIComponent(me.fileToken))).status === 302, 'tutor may open AQA PDFs');
  // legacy codes keep working + conversion
  const codes = JSON.parse(readFileSync('codes.json', 'utf8'));
  const hashOf = (id) => codes.codes.find(c => c.id === id).hash;
  const lq = await call('/api/content/original_questions.json', { legacy: hashOf('F05') });
  ok(lq.status === 200 && lq.j.length === fullN, 'legacy student code (device hash) still gets all AQA-style questions');
  ok((await call('/api/content/questions.json', { legacy: hashOf('A03') })).status === 403, 'legacy student code cannot load AQA');
  ok((await call('/api/content/questions.json', { legacy: hashOf('F02') })).status === 200, 'legacy tutor code loads AQA');
  ok((await call('/api/content/original_questions.json', { legacy: 'f'.repeat(64) })).status === 401, 'unknown device hash refused');
  const email3 = `student3-${rnd}@demo.test`;
  const T3 = (await call('/api/auth/signup', { body: { email: email3, password: pw } })).j.token;
  // pick an F-code not yet moved to an account (the preview database keeps earlier test runs)
  let cv, FID;
  for (const n of [...Array(18).keys()].map(i => i + 3).sort(() => Math.random() - 0.5)) {
    FID = 'F' + String(n).padStart(2, '0');
    cv = await call('/api/redeem', { token: T3, body: { legacyHash: hashOf(FID) } });
    if (cv.status !== 409) break;
  }
  ok(cv.status === 200 && cv.j.ent.plan === 's1' && cv.j.ent.ai && cv.j.ent.subjects.includes('maths'), 'old F-code converts to Maths + AI on an account');
  const T4 = (await call('/api/auth/signup', { body: { email: `student4-${rnd}@demo.test`, password: pw } })).j.token;
  ok((await call('/api/redeem', { token: T4, body: { legacyHash: hashOf(FID) } })).status === 409, 'a converted code cannot move to a second account');
  // admin edits prices
  ov = (await call('/api/admin/overview', { token: AT })).j;
  const s1p = ov.plans.find(p => p.id === 's1');
  await call('/api/admin/plans', { token: AT, body: { plans: [{ ...s1p, price_pkr: 1600 }] } });
  ok((await call('/api/catalog')).j.plans.find(p => p.id === 's1').price_pkr === 1600, 'admin price edit shows in the catalogue');
  await call('/api/admin/plans', { token: AT, body: { plans: [{ ...s1p, price_pkr: 1500 }] } });
  // group discount
  await call('/api/admin/users/' + encodeURIComponent(me.user.id), { token: AT, body: {} });
  const u4 = (await call('/api/me', { token: T4 })).j.user.id;
  await call('/api/admin/users/' + encodeURIComponent(u4), { token: AT, body: { group_discount: true } });
  ok((await call('/api/quote', { token: T4, body: { plan: 's1', ai: false, subjects: ['maths'] } })).j.amount === 1275, 'sibling/group discount 15% → Rs 1,275');
  // expiry → back to free + renewal banner
  await call('/api/admin/users/' + encodeURIComponent(UID), { token: AT, body: { expires_at: new Date(Date.now() + 2 * 864e5).toISOString() } });
  me = (await call('/api/me', { token: T })).j;
  ok(me.renew && me.renew.days <= 3 && !me.renew.expired, 'renewal reminder 2 days before expiry');
  await call('/api/admin/users/' + encodeURIComponent(UID), { token: AT, body: { expires_at: new Date(Date.now() - 864e5).toISOString() } });
  me = (await call('/api/me', { token: T })).j;
  ok(me.ent.plan === 'free' && !me.ent.ai && me.renew.expired, 'expired plan falls back to Free and asks to renew');
  const xq = (await call('/api/content/original_questions.json', { token: T })).j;
  ok(me.ent.trial === false && Array.isArray(xq) && xq.length < fullN / 3 && !(await call('/api/me', { token: T })).j.ent.subjects.length, `ended paid plan: back to the Maths sample, no AI (${xq.length} of ${fullN})`);
  // admin endpoints never return plain codes or hashes
  ov = (await call('/api/admin/overview', { token: AT })).j;
  ok(!JSON.stringify(ov).includes(conf.code) && !JSON.stringify(ov).includes('code_hash') && !JSON.stringify(ov).includes('pw_hash'), 'admin overview has no codes, code hashes or password hashes');
  if (process.env.RESET_AFTER) {
    const rs = await call('/api/admin/demo-reset', { token: AT, body: {} });
    const ov2 = (await call('/api/admin/overview', { token: AT })).j;
    ok(rs.status === 200 && ov2.payments.length === 0 && ov2.codes.length === 0 && ov2.users.every(u => /admin/.test(u.email) || u.email === ADMIN), 'demo reset wipes test data (admins kept)');
  }
} catch (e) { fail++; console.log('FAIL exception', e.stack); }
console.log(`\n${pass} passed, ${fail} failed`);
if (srv) srv.kill();
if (srv2) srv2.kill();
process.exit(fail ? 1 : 0);
