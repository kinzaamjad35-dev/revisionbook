// Custom topic timed mocks: selection, entitlements and the existing timed mock flow.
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
let exitCode = 0;
try {
  const email = 'custom-' + rnd + '@demo.test';
  const T = await signup(email);
  await call('/api/me', { token: T });
  const uid = (await q('select id from kms.users where email=$1', [email]))[0].id;
  const FULL = JSON.parse((await import('node:fs')).readFileSync(new URL('../data/original_questions.json', import.meta.url), 'utf8'));
  const byId = new Map(FULL.map(x => [x.id, x]));
  const topics = ['G-angles', 'S-cumfreq', 'A-functions', 'R-percent'];
  const req = { subject: 'maths', tier: 'Higher', topics, minutes: 45 };

  ok((await call('/api/study/mock/custom')).status === 401, 'custom mock needs sign-in');
  ok((await call('/api/study/mock/custom', { body: req })).status === 401, 'anonymous cannot build a custom mock');
  const list = await call('/api/study/mock/custom?subject=maths', { token: T });
  ok(list.status === 200 && list.j.tiers.Higher.some(t => t.id === 'S-cumfreq') && !list.j.tiers.Foundation.some(t => t.id === 'A-functions'), 'topic list follows the chosen tier');
  ok((await call('/api/study/mock/custom', { token: T, body: { ...req, topics: [] } })).status === 400, 'at least one topic is required');
  ok((await call('/api/study/mock/custom', { token: T, body: { ...req, tier: 'Foundation' } })).status === 400, 'unavailable topics at a tier are rejected');
  ok((await call('/api/study/mock/custom', { token: T, body: { ...req, minutes: 0 } })).status === 400, 'invalid length is rejected');

  const pv = await call('/api/study/mock/custom', { token: T, body: req });
  ok(pv.status === 200 && pv.j.preview, 'student builds a preview');
  const xs = pv.j.questions.map(x => byId.get(x.id));
  ok(xs.every(x => x && x.tier === 'Higher' && topics.includes(x.units[0])), 'only chosen topics and tier');
  ok(new Set(xs.map(x => x.id)).size === xs.length, 'no duplicate questions');
  ok(topics.every(t => xs.some(x => x.units[0] === t)), 'every chosen topic appears');
  ok(Math.abs(pv.j.paper.total_marks - 45) <= 4, 'total is about one mark per minute: ' + pv.j.paper.total_marks);
  ok(new Set(xs.map(x => x.grade_band)).size >= 3, 'spread of difficulty');
  ok(new Set(xs.map(x => x.gen)).size >= Math.ceil(xs.length * 0.7), 'variety of question types');
  const cum = xs.filter(x => x.units[0] === 'S-cumfreq');
  if (cum.every(x => x.subtopics)) console.log('cumulative frequency subtopics:', cum.map(x => x.subtopics[0]).join(', '));
  ok(!JSON.stringify(pv.j).includes('"answer"') && !JSON.stringify(pv.j).includes('markscheme') && !JSON.stringify(pv.j).includes('"solution"'), 'preview hides answers');
  ok((await q('select count(*)::int n from kms.mocks where user_id=$1', [uid]))[0].n === 0, 'preview does not start a timer');

  const wrongTier = FULL.find(x => x.tier === 'Foundation' && x.units[0] === 'G-angles');
  ok((await call('/api/study/mock/custom', { token: T, body: { ...req, action: 'start', question_ids: [wrongTier.id] } })).status === 402, 'start rejects a question outside the chosen tier');
  const st = await call('/api/study/mock/custom', { token: T, body: { ...req, action: 'start', question_ids: pv.j.questions.map(x => x.id) } });
  ok(st.status === 200 && JSON.stringify(st.j.questions.map(x => x.id)) === JSON.stringify(pv.j.questions.map(x => x.id)), 'start uses the previewed questions');
  ok(Math.abs(new Date(st.j.ends_at) - new Date(st.j.started_at) - 45 * 60e3) < 5000, 'countdown uses the chosen time');
  const wid = '/api/study/mock/custom/worksheet?id=' + st.j.id;
  const ws = await call(wid, { token: T });
  ok(ws.status === 200 && ws.j.questions.length === xs.length && !JSON.stringify(ws.j).includes('"answers"') && !JSON.stringify(ws.j).includes('"solution"'), 'worksheet before submission has no answers');
  const other = await signup('custom-other-' + rnd + '@demo.test');
  ok((await call(wid, { token: other })).status === 404, 'another student cannot open the worksheet');

  const answers = {};
  const first = xs[0];
  answers[first.id] = Object.fromEntries((first.parts || []).map((p, i) => [i, String(p.answer ?? '')]));
  const sub = await call('/api/study/mock/' + st.j.id + '/submit', { token: T, body: { answers } });
  ok(sub.status === 200 && JSON.stringify([...new Set(sub.j.rows.map(r => r.q))]) === JSON.stringify(xs.map(x => x.id)), 'submission marks exactly the custom questions in order');
  ok(sub.j.rows.every(r => Array.isArray(r.markscheme)) && sub.j.rows.some(r => r.solution && r.solution.length), 'mark scheme and worked solutions after submission');
  ok(sub.j.rows.filter(r => r.auto && r.q === first.id && first.parts[r.i].answer != null).every(r => r.got === r.max), 'correct answer is auto-marked');
  const fin = sub.j.pending_self_marks ? await call('/api/study/mock/' + st.j.id + '/selfmark', { token: T, body: { marks: {} } }) : sub;
  ok(fin.status === 200 && fin.j.pending_self_marks === 0 && fin.j.custom.ids.length === xs.length, 'self-marking finishes and keeps custom details');
  const hist = (await call('/api/study/mocks', { token: T })).j.mocks;
  ok(hist.some(m => m.id === st.j.id && m.status === 'done' && m.result.custom), 'custom mock saved in history');
  const saved = await call('/api/study/mock/' + st.j.id, { token: T });
  ok(saved.status === 200 && saved.j.rows.length === sub.j.rows.length && saved.j.rows[0].q_num === 1, 'saved custom mock reopens');
  const mb = await call('/api/study/mistakes?subject=maths', { token: T });
  ok(mb.status === 200 && mb.j.open > 0, 'wrong answers go to the Mistake Book');
  const ws2 = await call(wid, { token: T });
  ok(ws2.status === 200 && ws2.j.questions.every(x => Array.isArray(x.answers)), 'worksheet after submission includes answers');

  const subTopics = list.j.tiers.Higher.filter(t => t.parent === 'S-cumfreq').map(t => t.id);
  const target = { subject: 'maths', tier: 'Higher', topics: subTopics.length ? subTopics : ['S-cumfreq'], marks: 30, action: 'start' };
  const direct = await call('/api/study/mock/custom', { token: T, body: target });
  ok(direct.status === 200 && direct.j.minutes === direct.j.paper.total_marks && Math.abs(direct.j.paper.total_marks - 30) <= 5, 'marks target sets the time to the marks');
  if (subTopics.length) {
    const { topicOf } = await import('../server/study.mjs');
    ok(subTopics.every(t => direct.j.questions.some(x => topicOf(byId.get(x.id)) === t)), 'each chosen subtopic appears');
  }
  const f = await call('/api/study/mock/custom', { token: T, body: { subject: 'maths', tier: 'Foundation', topics: ['G-angles'], minutes: 60 } });
  ok(f.status === 200 && f.j.questions.every(x => byId.get(x.id).tier === 'Foundation' && byId.get(x.id).units[0] === 'G-angles') && Math.abs(f.j.paper.total_marks - 60) <= 4, 'Foundation single-topic mock');

  for (const subject of ['biology', 'history']) {
    const l = await call('/api/study/mock/custom?subject=' + subject, { token: T });
    const tier = Object.keys(l.j.tiers || {})[0];
    const b = await call('/api/study/mock/custom', { token: T, body: { subject, tier, topics: (l.j.tiers?.[tier] || []).slice(0, 2).map(t => t.id), minutes: 45, action: 'start' } });
    ok(l.status === 200 && b.status === 200 && b.j.questions.length > 0, subject + ': custom mock available');
    if (b.status === 200) {
      const done = await call('/api/study/mock/' + b.j.id + '/submit', { token: T, body: { answers: {} } });
      ok(done.status === 200 && done.j.max === b.j.paper.total_marks, subject + ': custom mock submits');
    }
  }

  const tutorEmail = 'custom-tutor-' + rnd + '@demo.test';
  const TT = await signup(tutorEmail);
  await call('/api/me', { token: TT });
  await q("update kms.entitlements set role='tutor' where user_id=(select id from kms.users where email=$1)", [tutorEmail]);
  ok((await call('/api/study/mock/custom', { token: TT, body: { ...req, action: 'start' } })).status === 200, 'tutor can build and start a custom mock');

  // An ended paid plan only gets the free sample.
  await q("insert into kms.entitlements(user_id,plan) values($1,'free') on conflict do nothing", [uid]);
  await q("update kms.entitlements set plan='s1', expires_at=now()-interval '1 day' where user_id=$1", [uid]);
  const visible = new Set((await call('/api/content/original_questions.json', { token: T })).j.map(x => x.id));
  const sample = await call('/api/study/mock/custom', { token: T, body: { ...req, minutes: 90 } });
  ok(visible.size < FULL.length && sample.status === 200 && sample.j.questions.every(x => visible.has(x.id)), 'free sample account only gets visible questions');
  const hidden = FULL.find(x => !visible.has(x.id) && x.tier === 'Higher' && topics.includes(x.units[0]));
  ok((await call('/api/study/mock/custom', { token: T, body: { ...req, action: 'start', question_ids: [hidden.id] } })).status === 402, 'cannot start a custom mock with a locked question');

  await q("update kms.entitlements set plan='free', expires_at=null where user_id=$1", [uid]);
  await q("update kms.users set created_at=now()-interval '15 days' where id=$1", [uid]);
  for (const [p, body] of [['/api/study/mock/custom?subject=maths'], ['/api/study/mock/custom', req], ['/api/study/mock/custom', { ...req, action: 'start' }], [wid]]) {
    const r = await call(p, { token: T, body });
    ok(r.status === 402 && r.j.code === 'TRIAL_EXPIRED', 'expired trial blocked: ' + p);
  }
} catch (e) { fail++; console.log('FAIL exception', e && e.stack || e); }
console.log(pass + ' passed, ' + fail + ' failed');
srv.close(); process.exit(fail ? 1 : 0);
