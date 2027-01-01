// Wave 1 study tools: Personal Study Plan, Smart Mistake Book, Hint Ladder + Worked Solutions, Topic Heatmap (RAG).
// Roles: a student owns their data; a tutor can read it (and set the plan) only after the student shares with that tutor.
// Gating: questions are only usable when the student can already see them (content() applies the plan / free sample);
// Free accounts get a 1-week maths plan and a capped Mistake Book; the AI rung of the Hint Ladder needs a plan "with AI".
import { q, one } from './db.mjs';
import { effective } from './ent.mjs';
import { content } from './content.mjs';
import { aiCall } from './ai.mjs';
import { BANKS, bankPrefix, banksReady } from './banks.mjs';
import { HttpError } from './util.mjs';
import { study2Route } from './study2.mjs';
import { study3Route } from './study3.mjs';

export const FREE_MISTAKES = 15;
const BOX_DAYS = [0, 1, 3, 7, 14, 30];          // Leitner boxes 1..5; passing box 5 = fixed
const RAG = (pct, n) => (!n ? 'grey' : pct >= 75 ? 'green' : pct >= 50 ? 'amber' : 'red');

const subjectFile = (s) => {
  if (s === 'maths') return 'original_questions.json';
  if (BANKS[s] && banksReady().includes(s)) return bankPrefix(s) + 'original_questions.json';
  throw new HttpError(400, 'SUBJECT', 'Unknown subject.');
};
export const subjectOk = (s) => { subjectFile(s); return s; };
// Split sub-topics (e.g. Polygons) become their own heatmap tile when the question's main unit is the combined topic.
const SPLIT = { 'G-angles': ['polygons', 'parallel-lines', 'triangles', 'angle-facts', 'circle-properties'], 'S-cumfreq': ['cumulative-frequency', 'box-plots', 'histograms'], 'S-averages': ['averages', 'sampling'], 'G-shapes': ['plans-elevations', 'shape-properties'], 'G-construct': ['constructions', 'loci'] };
export const topicOf = (x) => { const u = (x.units || [])[0]; const s = x.subtopics && x.subtopics[0]; if (u && s && (SPLIT[u] || []).includes(s)) return u + '/' + s;
  if (u && SPLIT[u] && s) return u + '/' + SPLIT[u][SPLIT[u].length - 1];
  return u || x.topic || 'other'; };
export const topicName = (x) => { const k = topicOf(x); if (k.includes('/') && x.subtopic_names && x.subtopic_names.length && k.endsWith('/' + x.subtopics[0])) return x.subtopic_names[0];
  if (k.includes('/')) return ({ 'shape-properties': 'Properties of 2D & 3D shapes' })[k.split('/')[1]] || k; return (x.unit_names && x.unit_names[0]) || k; };
export async function visible(subject, ent) { return content(subjectFile(subject), ent); }
export async function question(subject, id, ent) {
  const x = (await visible(subject, ent)).find((y) => y.id === id);
  if (!x) throw new HttpError(402, 'LOCKED', 'This question is part of a plan you have not unlocked.', { subject });
  return x;
}

export function needUser(ident) {
  if (!ident) throw new HttpError(401, 'SESSION', 'Please sign in.');
  if (ident.kind !== 'account') throw new HttpError(403, 'ACCOUNT', 'Please sign in with an account to use study tools.');
  return ident.user;
}
// Whose data? Own, or (tutor only) a student who shared with this tutor.
export async function target(ident, studentId) {
  const u = needUser(ident);
  if (!studentId || studentId === u.id) return { uid: u.id, self: true };
  const ent = await effective(ident);
  if (ent.role !== 'tutor') throw new HttpError(403, 'TUTOR_ONLY', 'Only tutors can view another student.');
  const ok = await one('select 1 from kms.tutor_shares where tutor_id=$1 and student_id=$2', [u.id, studentId]);
  if (!ok) throw new HttpError(403, 'NOT_SHARED', 'This student has not shared their progress with you.');
  return { uid: studentId, self: false };
}
export const entOf = async (uid) => {
  const u = await one('select id,email,name from kms.users where id=$1', [uid]);
  return effective({ kind: 'account', user: u });
};

// ---------- attempts + heatmap ----------
async function attempt(ident, b) {
  const u = needUser(ident);
  const subject = subjectOk(String(b.subject || 'maths'));
  const ent = await effective(ident);
  const x = await question(subject, String(b.question_id || ''), ent);
  const max = Number(x.marks) || 1;
  const marks = b.marks == null ? (b.correct ? max : 0) : Math.max(0, Math.min(max, Math.round(Number(b.marks)) || 0));
  const correct = marks >= max;
  await q('insert into kms.study_attempts(user_id,subject,question_id,topic,marks,max_marks,correct) values($1,$2,$3,$4,$5,$6,$7)', [u.id, subject, x.id, topicOf(x), marks, max, correct]);
  let mistake = null;
  if (!correct) mistake = await addMistake(ident, { subject, question_id: x.id, reason: b.reason, note: b.note, auto: true }).catch((e) => (e.code === 'LIMIT' ? { limited: true } : Promise.reject(e)));
  await (await import('./daily-plan.mjs')).syncDailyPlan(u.id);
  return { ok: true, correct, marks, max, topic: topicOf(x), mistake };
}
export async function heatmap(ident, { subject = 'maths', student } = {}) {
  subjectOk(subject);
  const t = await target(ident, student);
  const ent = t.self ? await effective(ident) : await entOf(t.uid);
  const qs = await visible(subject, ent);
  const names = new Map(), totals = new Map();
  for (const x of qs) { const k = topicOf(x); names.set(k, topicName(x)); totals.set(k, (totals.get(k) || 0) + 1); }
  // Map history by question id to the question's current topic, so older attempts stored under a combined topic move to the new sub-topic tile.
  const qtopic = new Map(qs.map((x) => [x.id, topicOf(x)]));
  const regroup = (arr, attempt) => {
    const m = new Map();
    for (const r of arr) {
      const k = qtopic.get(r.question_id) || r.topic;
      const cur = m.get(k) || { topic: k, n: 0, m: 0, mx: 0, ids: new Set() };
      cur.n += 1;
      if (attempt) { cur.m += Number(r.marks) || 0; cur.mx += Number(r.max_marks) || 0; }
      cur.ids.add(r.question_id);
      m.set(k, cur);
    }
    return [...m.values()].map((r) => ({ topic: r.topic, n: r.n, m: r.m, mx: r.mx, qd: r.ids.size }));
  };
  const rows = regroup(await q('select question_id, topic, marks, max_marks from kms.study_attempts where user_id=$1 and subject=$2', [t.uid, subject]), true);
  const hints = regroup(await q('select question_id, topic from kms.hint_uses where user_id=$1 and subject=$2', [t.uid, subject]), false);
  const open = regroup(await q("select question_id, topic from kms.mistakes where user_id=$1 and subject=$2 and status='open'", [t.uid, subject]), false);
  const by = (arr) => new Map(arr.map((r) => [r.topic, r]));
  const R = by(rows), H = by(hints), O = by(open);
  const topics = [...new Set([...names.keys(), ...R.keys()])].map((k) => {
    const r = R.get(k);
    const pct = r && r.mx ? Math.round((r.m / r.mx) * 100) : null;
    return { topic: k, name: names.get(k) || k, questions: totals.get(k) || 0, attempts: r ? r.n : 0, tried: r ? r.qd : 0, pct, rag: RAG(pct, r && r.n), hints: H.get(k)?.n || 0, open_mistakes: O.get(k)?.n || 0 };
  }).sort((a, b) => a.topic.localeCompare(b.topic));
  const summary = { red: 0, amber: 0, green: 0, grey: 0 };
  for (const x of topics) summary[x.rag]++;
  return { subject, student: t.self ? null : t.uid, topics, summary };
}

// ---------- Smart Mistake Book (spaced review) ----------
export async function addMistake(ident, b) {
  const u = needUser(ident);
  const subject = subjectOk(String(b.subject || 'maths'));
  const ent = await effective(ident);
  const x = await question(subject, String(b.question_id || ''), ent);
  const ex = await one("select id from kms.mistakes where user_id=$1 and subject=$2 and question_id=$3", [u.id, subject, x.id]);
  const reason = ['concept', 'method', 'careless', 'misread', 'time', 'other'].includes(b.reason) ? b.reason : 'other';
  const note = String(b.note || '').slice(0, 500);
  if (ex) {
    await q("update kms.mistakes set status='open', box=1, next_review=now()+interval '1 day', reason=case when $2 then reason else $3 end, note=case when $4='' then note else $4 end, times=times+1 where id=$1", [ex.id, !!b.auto, reason, note]);
    return { ok: true, id: ex.id, again: true };
  }
  if (ent.plan === 'free' && ent.role !== 'tutor' && !(ent.trial && !ent.trial_expired)) {
    const n = await one("select count(*)::int n from kms.mistakes where user_id=$1 and status='open'", [u.id]);
    if (n.n >= FREE_MISTAKES) throw new HttpError(402, 'LIMIT', `The free Mistake Book holds ${FREE_MISTAKES} open mistakes. Fix some, or unlock a plan for an unlimited book.`);
  }
  const r = await one("insert into kms.mistakes(user_id,subject,question_id,topic,reason,note,next_review) values($1,$2,$3,$4,$5,$6,now()+interval '1 day') returning id", [u.id, subject, x.id, topicOf(x), reason, note]);
  return { ok: true, id: r.id };
}
async function listMistakes(ident, { subject, student, due } = {}) {
  const t = await target(ident, student);
  const args = [t.uid]; let w = 'user_id=$1';
  if (subject) { subjectOk(subject); args.push(subject); w += ' and subject=$' + args.length; }
  if (due) w += " and status='open' and next_review<=now()";
  const rows = await q(`select id,subject,question_id,topic,reason,note,box,times,status,created_at,next_review,reviewed_at from kms.mistakes where ${w} order by (status='open') desc, next_review asc limit 500`, args);
  const dueN = rows.filter((r) => r.status === 'open' && new Date(r.next_review) <= new Date()).length;
  const byReason = {};
  for (const r of rows) if (r.status === 'open') byReason[r.reason] = (byReason[r.reason] || 0) + 1;
  return { student: t.self ? null : t.uid, mistakes: rows, due: dueN, open: rows.filter((r) => r.status === 'open').length, by_reason: byReason };
}
async function reviewMistake(ident, id, b) {
  const u = needUser(ident);
  const m = await one('select * from kms.mistakes where id=$1 and user_id=$2', [Number(id), u.id]);
  if (!m) throw new HttpError(404, 'NOT_FOUND', 'No such mistake.');
  if (b.delete) { await q('delete from kms.mistakes where id=$1', [m.id]); return { ok: true, deleted: true }; }
  const box = b.got_it ? m.box + 1 : 1;
  const fixed = box > 5;
  await q("update kms.mistakes set box=$2, status=$3, next_review=now()+($4||' days')::interval, reviewed_at=now(), times=times+$5 where id=$1", [m.id, Math.min(box, 6), fixed ? 'fixed' : 'open', String(BOX_DAYS[Math.min(box, 5)]), b.got_it ? 0 : 1]);
  return { ok: true, box: Math.min(box, 6), status: fixed ? 'fixed' : 'open', next_in_days: BOX_DAYS[Math.min(box, 5)] };
}

// ---------- Hint Ladder + Worked Solutions ----------
// 1 nudge (topic + hint) · 2 strategy (tip + common mistakes) · 3 worked solution (steps + answer + mark scheme) · 4 AI coach (plans with AI, 1 credit)
async function hint(ident, { subject = 'maths', q: qid, level = 1 }) {
  const u = needUser(ident);
  subjectOk(subject);
  const ent = await effective(ident);
  const x = await question(subject, String(qid || ''), ent);
  const L = Math.max(1, Math.min(3, Number(level) || 1));
  await q('insert into kms.hint_uses(user_id,subject,question_id,topic,level) values($1,$2,$3,$4,$5)', [u.id, subject, x.id, topicOf(x), L]);
  const out = { subject, question_id: x.id, level: L, max_level: 4, topic: topicName(x), steps: [] };
  out.steps.push({ level: 1, title: 'Nudge', text: x.hint || ('Think about ' + topicName(x) + '.') });
  if (L >= 2) out.steps.push({ level: 2, title: 'Strategy', text: [x.tip || x.examiner, ...(x.mistakes || []).map((m) => 'Watch out: ' + m)].filter(Boolean).join('\n') || 'Write down what you know, then what you need.' });
  if (L >= 3) out.steps.push({ level: 3, title: 'Worked solution', text: (x.solution || []).join('\n'), answer: x.answer ?? null, markscheme: (x.parts || []).map((p) => ({ label: p.label, marks: p.marks, points: (p.markscheme || []).map((s) => s.mark + ': ' + s.answer) })) });
  out.ai_available = !!ent.ai;
  return out;
}
async function hintAI(ident, b) {
  needUser(ident);
  const subject = subjectOk(String(b.subject || 'maths'));
  const ent = await effective(ident);
  const x = await question(subject, String(b.question_id || ''), ent);
  const r = await aiCall(ident, {
    system: 'You are a patient GCSE tutor. Coach the student one step at a time. Do not just give the final answer unless they ask.',
    prompt: 'Question:\n' + String(x.text || '').slice(0, 4000) + '\n\nStudent working / where they are stuck:\n' + String(b.working || '(nothing yet)').slice(0, 2000) + '\n\nGive the next step only, in under 120 words.',
    maxTokens: 600,
  });
  await q('insert into kms.hint_uses(user_id,subject,question_id,topic,level) values($1,$2,$3,$4,4)', [ident.user.id, subject, x.id, topicOf(x)]);
  return { ok: true, level: 4, text: r.text, credits_left: r.credits_left };
}

// ---------- Personal Study Plan ----------
const WEIGHT = { red: 3, amber: 2, grey: 2, green: 1 };
async function makePlan(ident, b) {
  if (b && b.daily) return (await import('./daily-plan.mjs')).makeDailyPlan(ident, b);
  const t = await target(ident, b.student);
  const ent = t.self ? await effective(ident) : await entOf(t.uid);
  const free = ent.plan === 'free' && ent.role !== 'tutor' && !(ent.trial && !ent.trial_expired);
  let subs = [...new Set((b.subjects && b.subjects.length ? b.subjects : (free ? ['maths'] : ent.subjects)).map(String))];
  if (free) subs = subs.filter((s) => s === 'maths');
  else subs = subs.filter((s) => (ent.subjects || []).includes(s));
  subs = subs.filter((s) => { try { subjectOk(s); return true; } catch { return false; } });
  if (!subs.length) throw new HttpError(402, 'LOCKED', 'Choose subjects that are on your plan.');
  const hours = Math.max(1, Math.min(40, Number(b.hours_per_week) || 5));
  const exam = b.exam_date ? new Date(b.exam_date) : new Date(Date.now() + 8 * 7 * 864e5);
  if (isNaN(exam) || exam < new Date()) throw new HttpError(400, 'DATE', 'Please choose an exam date in the future.');
  let weeks = Math.max(1, Math.min(26, Math.ceil((exam - Date.now()) / (7 * 864e5))));
  if (free) weeks = 1;
  const sessionsPerWeek = Math.max(1, Math.round((hours * 60) / 45));
  // weakest topics first, weighted by RAG + open mistakes
  const pool = [];
  for (const s of subs) {
    const hm = await heatmap(ident, { subject: s, student: t.self ? undefined : t.uid });
    for (const x of hm.topics) if (x.questions) pool.push({ subject: s, topic: x.topic, name: x.name, rag: x.rag, w: WEIGHT[x.rag] + Math.min(3, x.open_mistakes) });
  }
  const due = (await one("select count(*)::int n from kms.mistakes where user_id=$1 and status='open'", [t.uid])).n;
  // group by subject (weakest topics first inside each subject), then round-robin across subjects so every
  // subject appears from Week 1; subjects with weaker topics go first in each round
  const bySub = new Map(subs.map((x) => [x, []]));
  for (const p of pool) bySub.get(p.subject).push(p);
  for (const arr of bySub.values()) arr.sort((a, b2) => b2.w - a.w || a.topic.localeCompare(b2.topic));
  const order = subs.filter((x) => bySub.get(x).length).sort((a, b2) => Math.max(...bySub.get(b2).map((p) => p.w)) - Math.max(...bySub.get(a).map((p) => p.w)));
  const out = []; let si = 0; const ti = new Map(), credit = new Map(pool.map((p) => [p.subject + '|' + p.topic, p.w]));
  const start = new Date(); start.setUTCHours(0, 0, 0, 0);
  for (let w = 0; w < weeks; w++) {
    const sessions = [];
    const last = w === weeks - 1 && weeks > 1;
    if (due && sessionsPerWeek > 1) sessions.push({ kind: 'mistakes', title: 'Review your Mistake Book', minutes: 30 });
    // final week: timed mocks, at most one week's worth; with more subjects than sessions the mock subjects rotate week to week
    if (last) {
      const ms = order.length ? order : subs, n = Math.min(ms.length, sessionsPerWeek);
      for (let k = 0; k < n; k++) { const s = ms[(w * sessionsPerWeek + k) % ms.length]; sessions.push({ kind: 'mock', subject: s, title: 'Timed mock paper', minutes: 90 }); }
    }
    while (sessions.length < sessionsPerWeek && pool.length) {
      // pick the next subject in the rotation that still has credit, then its next topic (weakest first) that still has credit
      let p = null;
      for (let k = 0; k < order.length && !p; k++) {
        const sj = order[(si + k) % order.length], arr = bySub.get(sj);
        const j0 = ti.get(sj) || 0;
        for (let j = 0; j < arr.length; j++) { const c = arr[(j0 + j) % arr.length]; if (credit.get(c.subject + '|' + c.topic) > 0) { p = c; ti.set(sj, (j0 + j + 1) % arr.length); si = (si + k + 1) % order.length; break; } }
      }
      if (!p) { for (const c of pool) credit.set(c.subject + '|' + c.topic, c.w); continue; }
      credit.set(p.subject + '|' + p.topic, credit.get(p.subject + '|' + p.topic) - 1);
      sessions.push({ kind: 'practice', subject: p.subject, topic: p.topic, title: p.name, rag: p.rag, minutes: 45 });
    }
    out.push({ week: w + 1, starts: new Date(start.getTime() + w * 7 * 864e5).toISOString().slice(0, 10), sessions: sessions.slice(0, Math.max(sessionsPerWeek, sessions.length)) });
  }
  const plan = { subjects: subs, hours_per_week: hours, exam_date: exam.toISOString().slice(0, 10), weeks: out, preview: free, made_by: t.self ? 'student' : 'tutor' };
  await q('insert into kms.study_plans(user_id,plan,made_by,updated_at) values($1,$2::jsonb,$3,now()) on conflict (user_id) do update set plan=excluded.plan, made_by=excluded.made_by, updated_at=now()', [t.uid, JSON.stringify(plan), needUser(ident).id]);
  return { ok: true, plan };
}
async function getPlan(ident, { student } = {}) {
  return (await import('./daily-plan.mjs')).refreshDailyPlan(ident, student);
}


// ---------- sharing with a tutor ----------
async function share(ident, b, on) {
  const u = needUser(ident);
  const email = String(b.tutor_email || '').trim().toLowerCase();
  const tu = await one('select id from kms.users where lower(email)=$1', [email]);
  if (on) {
    const e = tu && await one('select role, plan, expires_at from kms.entitlements where user_id=$1', [tu.id]);
    if (!tu || !e || e.role !== 'tutor') throw new HttpError(404, 'NO_TUTOR', 'No tutor account has that email.');
    if (tu.id === u.id) throw new HttpError(400, 'SELF', 'That is your own account.');
    await q('insert into kms.tutor_shares(tutor_id,student_id) values($1,$2) on conflict do nothing', [tu.id, u.id]);
  } else if (tu) await q('delete from kms.tutor_shares where tutor_id=$1 and student_id=$2', [tu.id, u.id]);
  return { ok: true, tutors: await q('select u.email, u.name from kms.tutor_shares s join kms.users u on u.id=s.tutor_id where s.student_id=$1', [u.id]) };
}
async function students(ident) {
  const u = needUser(ident);
  const ent = await effective(ident);
  if (ent.role !== 'tutor') throw new HttpError(403, 'TUTOR_ONLY', 'Only tutors have a student list.');
  const list = await q("select u.id, u.email, u.name, (select count(*)::int from kms.mistakes m where m.user_id=u.id and m.status='open') open_mistakes from kms.tutor_shares s join kms.users u on u.id=s.student_id where s.tutor_id=$1 order by u.email", [u.id]);
  for (const s of list) s.subjects = ((await entOf(s.id)).subjects || []);   // the tutor's subject chips show only this student's subjects
  return { students: list };
}
async function myTutors(ident) {
  const u = needUser(ident);
  return { tutors: await q('select u.email, u.name from kms.tutor_shares s join kms.users u on u.id=s.tutor_id where s.student_id=$1', [u.id]) };
}

export async function studyRoute(p, m, ident, url, readBody) {
  const sp = Object.fromEntries(url.searchParams);
  let mm;
  if (p === '/api/study/attempt' && m === 'POST') return attempt(ident, await readBody());
  if (p === '/api/study/heatmap') return heatmap(ident, sp);
  if (p === '/api/study/mistakes' && m === 'GET') return listMistakes(ident, sp);
  if (p === '/api/study/mistakes' && m === 'POST') return addMistake(ident, await readBody());
  if ((mm = p.match(/^\/api\/study\/mistakes\/(\d+)$/)) && m === 'POST') return reviewMistake(ident, mm[1], await readBody());
  if (p === '/api/study/hint' && m === 'GET') return hint(ident, sp);
  if (p === '/api/study/hint/ai' && m === 'POST') return hintAI(ident, await readBody());
  if (p === '/api/study/plan' && m === 'GET') return getPlan(ident, sp);
  if (p === '/api/study/plan/topics' && m === 'GET') return (await import('./daily-plan.mjs')).getPlanTopics(ident, sp);
  if (p === '/api/study/plan/day' && m === 'POST') return (await import('./daily-plan.mjs')).markPlanDay(ident, await readBody());
  if (p === '/api/study/plan' && m === 'POST') return makePlan(ident, await readBody());
  if (p === '/api/study/share' && m === 'POST') return share(ident, await readBody(), true);
  if (p === '/api/study/unshare' && m === 'POST') return share(ident, await readBody(), false);
  if (p === '/api/study/tutors') return myTutors(ident);
  if (p === '/api/study/students') return students(ident);
  const r2 = await study2Route(p, m, ident, url, readBody);
  if (r2) return r2;
  const r3 = await study3Route(p, m, ident, url, readBody);
  if (r3) return r3;
  throw new HttpError(404, 'NOT_FOUND', 'Not found');
}
