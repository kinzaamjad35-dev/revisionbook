// Wave 2 study tools: Timed Mocks (auto-marking + predicted grade), Streaks, Flashcards, Daily Warm-up, Urdu explanations.
// Same rules as Wave 1: only questions/papers the account can already see; tutors read shared students only; AI is server-side,
// needs a plan "with AI" and spends credits.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { q, one } from './db.mjs';
import { effective } from './ent.mjs';
import { content } from './content.mjs';
import { aiCall } from './ai.mjs';
import { BANKS, bankPrefix } from './banks.mjs';
import { HttpError, sha256 } from './util.mjs';
import { needUser, target, entOf, subjectOk, visible, question, topicOf, topicName, addMistake } from './study.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
let GB = null;
const gb = () => (GB ||= JSON.parse(readFileSync(path.join(here, 'grade_boundaries.json'), 'utf8')));
const GRADES = ['9', '8', '7', '6', '5', '4', '3', '2', '1'];
export const dayKey = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
async function specOf(subject) {
  if (subject === 'maths') return '8300';
  try { return JSON.parse(readFileSync(path.join(process.env.CONTENT_DIR || path.join(here, '..', 'data'), bankPrefix(subject) + 'original_papers.json'), 'utf8')).spec_code; } catch { return null; }
}
async function papersFor(subject, ent) {
  const f = subject === 'maths' ? 'original_papers.json' : bankPrefix(subjectOk(subject)) + 'original_papers.json';
  return (await content(f, ent)).papers || [];
}
export async function activity(uid, kind) { await q('insert into kms.study_activity(user_id,day,kinds) values($1,$2,$3::jsonb) on conflict (user_id,day) do update set kinds=(select jsonb_agg(distinct v) from jsonb_array_elements(kms.study_activity.kinds || excluded.kinds) v)', [uid, dayKey(), JSON.stringify([kind])]); }

// ---------- auto-marking ----------
const strip = (s) => String(s ?? '').toLowerCase().replace(/\\(text|mathrm|left|right|,|;|!)/g, '').replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '$1/$2').replace(/\\times/g, 'x').replace(/\\div/g, '/').replace(/[$£€\s{}\\]/g, '').replace(/,(?=\d{3}\b)/g, '').replace(/^(x|y|n|a|answer)=/, '').replace(/\.$/, '');
export const autoMarkable = (p) => p && ['short', 'num', 'calc', 'mcq'].includes(p.kind || 'short') && p.answer != null && String(p.answer).length <= 40 && !/shown|see |explain|show that|any |e\.g\./i.test(String(p.answer));
export function sameAnswer(given, p) {
  const g = strip(given); if (!g) return false;
  for (const a of [p.answer, ...(p.alternatives || []).map((x) => (typeof x === 'string' ? x : x && x.answer))]) {
    const w = strip(a); if (!w) continue;
    if (g === w) return true;
    const gn = Number(g.replace(/[^0-9.\-\/]/g, '')), wn = Number(w.replace(/[^0-9.\-\/]/g, ''));
    if (/^-?[\d.]+$/.test(w) && /^-?[\d.]+[a-z%]*$/.test(g) && Math.abs(gn - wn) <= Math.max(1e-9, Math.abs(wn) * 1e-6)) return true;
  }
  return false;
}
export const partsOf = (x) => (x.parts && x.parts.length ? x.parts : [{ label: null, marks: x.marks, answer: x.answer, kind: x.type === 'mcq' ? 'mcq' : 'short' }]);
export const publicQ = (x) => ({ id: x.id, n: x.n, text: x.text, images: x.images || [], marks: x.marks, topic: topicOf(x), parts: partsOf(x).map((p, i) => ({ i, label: p.label, marks: p.marks, auto: autoMarkable(p) })) });

// full mark scheme for a part: mark steps (with comments), levels-of-response descriptors (and English AO grids), so no row is empty
export function markSchemeLines(p) {
  const out = (p.markscheme || []).map((s) => (typeof s === 'string' ? s : (s.mark != null ? s.mark + ': ' : '') + (s.answer ?? '') + (s.comment ? ' (' + s.comment + ')' : '')));
  const lv = (l) => 'Level ' + l.level + (l.min != null && l.max != null ? ' (' + l.min + '–' + l.max + ' marks)' : '') + ': ' + (l.title ? l.title + ' — ' : '') + (l.desc || '');
  for (const l of p.levels || []) out.push(lv(l));
  for (const g of p.grids || []) { if (g.title) out.push(g.title + (g.marks != null ? ' (' + g.marks + ' marks)' : '')); for (const l of g.levels || []) out.push(lv(l)); }
  if (!out.length && p.answer != null) out.push('Answer: ' + p.answer);
  return out;
}

// ---------- predicted grade ----------
const tierKey = (t) => (t === 'Foundation' ? 'F' : t === 'Higher' ? 'H' : '');
function gradeFrom(score, max, row, scale) {
  for (const g of GRADES) { const b = row.grades[g]; if (b == null) continue; if (score >= (scale ? Math.ceil((b / row.max) * max) : b)) return g; }
  return 'U';
}
export function predict(spec, paper, score, max) {
  const G = gb();
  const t = tierKey(paper.tier);
  if (spec === '8300' && paper.paper) {
    const c = G.components[`8300/${paper.paper}${t}`];
    if (c && c.max === max) return { grade: gradeFrom(score, max, c, false), basis: 'aqa-notional-component', estimate: false, boundary: `AQA 8300/${paper.paper}${t} notional component boundaries, June 2024`, grades: c.grades, source: G.source, note: G.component_note };
  }
  const s = G.subjects[spec + t] || G.subjects[spec];
  if (!s) return { grade: null, basis: 'none', estimate: true, note: 'No published AQA boundary is on file for this subject, so no grade is predicted.' };
  return { grade: gradeFrom(score, max, s, true), basis: 'scaled-subject-boundary', estimate: true, boundary: `AQA ${spec}${t} subject boundaries (out of ${s.max}), June 2024, scaled to this paper`, source: G.source, note: 'Estimate: one paper scaled against the whole-qualification boundary. Real grades depend on all papers and each year’s boundaries.' };
}
function predictSet(spec, tier, score, max) {
  const s = gb().subjects[spec + tierKey(tier)];
  if (!s || s.max !== max) return null;
  return { grade: gradeFrom(score, max, s, false), basis: 'aqa-subject', estimate: false, boundary: `AQA ${spec}${tierKey(tier)} subject boundaries (out of ${s.max}), June 2024`, source: gb().source, note: 'Based on all papers of one mock set against the real June 2024 boundaries. Boundaries change every year.' };
}
const minutesOf = (subject, p) => { const m = /(\d+)\s*hour[s]?(?:\s*(\d+)\s*min)?/i.exec(p.time || ''); if (m) return Number(m[1]) * 60 + Number(m[2] || 0); const n = /(\d+)\s*min/i.exec(p.time || ''); if (n) return Number(n[1]); return subject === 'maths' ? 90 : Math.round((p.total_marks || 60) * 1.1); };

// ---------- timed mocks ----------
async function mockPapers(ident, { subject = 'maths' }) {
  needUser(ident); subjectOk(subject);
  const ent = await effective(ident);
  return { papers: (await papersFor(subject, ent)).map((p) => ({ id: p.id, label: p.label, set: p.set, paper: p.paper, tier: p.tier, total_marks: p.total_marks, minutes: minutesOf(subject, p), locked: !!p.locked })) };
}
async function mockStart(ident, b) {
  const u = needUser(ident);
  const subject = subjectOk(String(b.subject || 'maths'));
  const ent = await effective(ident);
  const p = (await papersFor(subject, ent)).find((x) => x.id === b.paper);
  if (!p) throw new HttpError(404, 'NOT_FOUND', 'No such paper.');
  if (p.locked) throw new HttpError(402, 'LOCKED', 'This mock paper is part of a plan you have not unlocked.', { subject });
  const qs = (await visible(subject, ent)).filter((x) => x.paper === p.id).sort((a, c) => a.n - c.n);
  const minutes = minutesOf(subject, p);
  const r = await one("insert into kms.mocks(user_id,subject,paper_id,ends_at,max_marks) values($1,$2,$3,now()+($4||' minutes')::interval,$5) returning id, started_at, ends_at", [u.id, subject, p.id, String(minutes), qs.reduce((s, x) => s + (Number(x.marks) || 0), 0)]);
  return { ok: true, id: r.id, paper: { id: p.id, label: p.label, tier: p.tier, total_marks: p.total_marks }, minutes, started_at: r.started_at, ends_at: r.ends_at, questions: qs.map(publicQ) };
}
async function finish(mock, uid, rows, ent) {
  const spec = await specOf(mock.subject);
  const papers = await papersFor(mock.subject, ent);
  const paper = papers.find((x) => x.id === mock.paper_id) || {};
  const score = rows.reduce((s, r) => s + r.got, 0), max = rows.reduce((s, r) => s + r.max, 0);
  const pending = rows.filter((r) => !r.auto && r.self == null).length;
  const prediction = predict(spec, paper, score, max);
  return { score, max, pct: max ? Math.round((score / max) * 100) : 0, pending_self_marks: pending, prediction };
}
async function mockSubmit(ident, id, b) {
  const u = needUser(ident);
  const mk = await one('select * from kms.mocks where id=$1 and user_id=$2', [Number(id), u.id]);
  if (!mk) throw new HttpError(404, 'NOT_FOUND', 'No such mock.');
  if (mk.status !== 'open') throw new HttpError(409, 'DONE', 'This mock has already been submitted.');
  const ent = await effective(ident);
  const qs = (await visible(mk.subject, ent)).filter((x) => x.paper === mk.paper_id);
  const ans = b.answers || {};
  const late = Date.now() > new Date(mk.ends_at).getTime() + 2 * 60e3;
  const rows = [];
  for (const x of qs) partsOf(x).forEach((p, i) => {
    const given = String((ans[x.id] || {})[i] ?? '').slice(0, 200);
    const auto = autoMarkable(p);
    rows.push({ q: x.id, i, label: p.label, topic: topicOf(x), max: Number(p.marks) || 0, auto, given, got: auto && sameAnswer(given, p) ? Number(p.marks) || 0 : 0, answer: p.answer ?? null, markscheme: markSchemeLines(p), q_num: x.n ?? null, self: null });
  });
  const res = await finish(mk, u.id, rows, ent);
  await q("update kms.mocks set status=$2, submitted_at=now(), late=$3, rows=$4::jsonb, score=$5, result=$6::jsonb where id=$1", [mk.id, res.pending_self_marks ? 'marking' : 'done', late, JSON.stringify(rows), res.score, JSON.stringify(res)]);
  if (!res.pending_self_marks) await logMock(u.id, mk.subject, rows, ident);
  await activity(u.id, 'mock');
  return { ok: true, late, rows, ...res };
}
async function mockSelfMark(ident, id, b) {
  const u = needUser(ident);
  const mk = await one('select * from kms.mocks where id=$1 and user_id=$2', [Number(id), u.id]);
  if (!mk) throw new HttpError(404, 'NOT_FOUND', 'No such mock.');
  if (mk.status !== 'marking') throw new HttpError(409, 'DONE', mk.status === 'open' ? 'Submit the mock first.' : 'This mock is already marked.');
  const rows = typeof mk.rows === 'string' ? JSON.parse(mk.rows) : mk.rows;
  const marks = b.marks || {};
  for (const r of rows) if (!r.auto) { const v = marks[r.q + '|' + r.i]; r.self = Math.max(0, Math.min(r.max, Math.round(Number(v)) || 0)); r.got = r.self; }
  const ent = await effective(ident);
  const res = await finish(mk, u.id, rows, ent);
  await q("update kms.mocks set status='done', rows=$2::jsonb, score=$3, result=$4::jsonb where id=$1", [mk.id, JSON.stringify(rows), res.score, JSON.stringify(res)]);
  await logMock(u.id, mk.subject, rows, ident);
  return { ok: true, rows, ...res };
}
async function logMock(uid, subject, rows, ident) {
  const byQ = new Map();
  for (const r of rows) { const o = byQ.get(r.q) || { got: 0, max: 0, topic: r.topic }; o.got += r.got; o.max += r.max; byQ.set(r.q, o); }
  for (const [qid, o] of byQ) {
    await q('insert into kms.study_attempts(user_id,subject,question_id,topic,marks,max_marks,correct) values($1,$2,$3,$4,$5,$6,$7)', [uid, subject, qid, o.topic, o.got, o.max || 1, o.got >= o.max]);
    if (o.got < o.max) await addMistake(ident, { subject, question_id: qid, reason: 'other', auto: true }).catch(() => null);
  }
}
async function mocks(ident, { student } = {}) {
  const t = await target(ident, student);
  const list = await q("select id, subject, paper_id, status, started_at, ends_at, submitted_at, late, score, max_marks, result from kms.mocks where user_id=$1 order by id desc limit 100", [t.uid]);
  for (const m of list) if (typeof m.result === 'string') m.result = JSON.parse(m.result);
  // whole-set prediction when every paper of a maths set/tier is done
  const sets = [];
  const done = list.filter((m) => m.status === 'done' && m.subject === 'maths');
  const groups = new Map();
  for (const m of done) { const k = m.paper_id.replace(/-(\d)([FH])$/, '|$2'); const pn = (/-(\d)[FH]$/.exec(m.paper_id) || [])[1]; if (!pn) continue; const g = groups.get(k) || {}; if (!g[pn]) g[pn] = m; groups.set(k, g); }
  for (const [k, g] of groups) if (g['1'] && g['2'] && g['3']) {
    const score = g['1'].score + g['2'].score + g['3'].score, max = g['1'].max_marks + g['2'].max_marks + g['3'].max_marks;
    const tier = k.endsWith('|F') ? 'Foundation' : 'Higher';
    sets.push({ set: k.split('|')[0], tier, score, max, prediction: predictSet('8300', tier, score, max) });
  }
  return { student: t.self ? null : t.uid, mocks: list, sets };
}

async function mockGet(ident, id, { student } = {}) {
  const t = await target(ident, student);
  const mk = await one('select * from kms.mocks where id=$1 and user_id=$2', [Number(id), t.uid]);
  if (!mk) throw new HttpError(404, 'NOT_FOUND', 'No such mock.');
  if (mk.status === 'open') throw new HttpError(409, 'OPEN', 'This mock has not been submitted yet.');
  let rows = (typeof mk.rows === 'string' ? JSON.parse(mk.rows) : mk.rows) || [];
  const res = (typeof mk.result === 'string' ? JSON.parse(mk.result) : mk.result) || {};
  // older mocks were saved without mark-scheme comments / levels: rebuild their mark scheme from the questions
  try {
    const ent = await entOf(t.uid);
    const qs = (await visible(mk.subject, ent)).filter((x) => x.paper === mk.paper_id);
    const byId = new Map(qs.map((x) => [x.id, x]));
    rows = rows.map((r) => { const x = byId.get(r.q); const pt = x && partsOf(x)[r.i]; return { ...r, q_num: r.q_num ?? (x ? x.n ?? null : null), markscheme: pt ? markSchemeLines(pt) : r.markscheme || [] }; });
  } catch {}
  return { ok: true, id: mk.id, subject: mk.subject, paper_id: mk.paper_id, status: mk.status, late: mk.late, rows, score: mk.score, max: mk.max_marks, ...res };
}

// ---------- streaks ----------
async function streak(ident, { student } = {}) {
  const t = await target(ident, student);
  return streakFor(t.uid);
}
export async function streakFor(uid) {
  const days = (await q('select day from kms.study_activity where user_id=$1 order by day desc limit 400', [uid])).map((r) => r.day);
  const set = new Set(days);
  const dayBefore = (d) => dayKey(new Date(new Date(d + 'T12:00:00+05:00').getTime() - 864e5));
  const today = dayKey();
  let cur = 0, d = set.has(today) ? today : dayBefore(today);
  while (set.has(d)) { cur++; d = dayBefore(d); }
  let best = 0, run = 0, prev = null;
  for (const x of [...days].sort()) { run = prev && dayBefore(x) === prev ? run + 1 : 1; best = Math.max(best, run); prev = x; }
  return { current: cur, best, today_done: set.has(today), last30: days.filter((x) => x >= dayKey(new Date(Date.now() - 29 * 864e5))).length };
}

// ---------- flashcards (formulae + key terms) ----------
let DECKS = null;
const decks = () => (DECKS ||= JSON.parse(readFileSync(path.join(here, 'flashcards.json'), 'utf8')));
export const FREE_CARDS = 8;
async function flashcards(ident, { deck = 'maths-formulas' }) {
  const u = needUser(ident);
  const D = decks()[deck];
  if (!D) throw new HttpError(404, 'NOT_FOUND', 'No such deck.');
  const ent = await effective(ident);
  const full = ent.role === 'tutor' || (ent.subjects || []).includes(D.subject);
  const cards = full ? D.cards : D.cards.slice(0, FREE_CARDS);
  const prog = new Map((await q('select card_id, box, next_review from kms.flash_progress where user_id=$1 and deck=$2', [u.id, deck])).map((r) => [r.card_id, r]));
  const now = Date.now();
  const out = cards.map((c) => { const p = prog.get(c.id); return { ...c, box: p ? p.box : 0, due: !p || new Date(p.next_review).getTime() <= now }; });
  return { deck, title: D.title, subject: D.subject, cards: out, total: D.cards.length, locked: full ? 0 : D.cards.length - cards.length, due: out.filter((c) => c.due).length, decks: Object.entries(decks()).map(([k, v]) => ({ id: k, title: v.title, subject: v.subject })) };
}
async function flashReview(ident, b) {
  const u = needUser(ident);
  const D = decks()[b.deck];
  if (!D) throw new HttpError(404, 'NOT_FOUND', 'No such deck.');
  const ent = await effective(ident);
  const full = ent.role === 'tutor' || (ent.subjects || []).includes(D.subject);
  const idx = D.cards.findIndex((c) => c.id === b.card_id);
  if (idx < 0) throw new HttpError(404, 'NOT_FOUND', 'No such card.');
  if (!full && idx >= FREE_CARDS) throw new HttpError(402, 'LOCKED', 'The full deck is part of the ' + (D.subject === 'maths' ? 'Maths' : D.subject) + ' plan.', { subject: D.subject });
  const cur = await one('select box from kms.flash_progress where user_id=$1 and deck=$2 and card_id=$3', [u.id, b.deck, b.card_id]);
  const box = b.got_it ? Math.min(5, (cur ? cur.box : 0) + 1) : 1;
  const days = [0, 1, 2, 4, 8, 16][box];
  await q("insert into kms.flash_progress(user_id,deck,card_id,box,next_review) values($1,$2,$3,$4,now()+($5||' days')::interval) on conflict (user_id,deck,card_id) do update set box=excluded.box, next_review=excluded.next_review", [u.id, b.deck, b.card_id, box, String(days)]);
  await activity(u.id, 'flashcards');
  return { ok: true, box, next_in_days: days };
}

// ---------- daily warm-up (10 quick auto-marked questions) ----------
function rng(seed) { let h = parseInt(sha256(seed).slice(0, 8), 16); return () => ((h = (h * 1103515245 + 12345) >>> 0) / 4294967296); }
async function warmupSet(uid, subject, ent) {
  const day = dayKey();
  const ex = await one('select * from kms.warmups where user_id=$1 and day=$2 and subject=$3', [uid, day, subject]);
  const all = await visible(subject, ent);
  if (ex) { const ids = typeof ex.question_ids === 'string' ? JSON.parse(ex.question_ids) : ex.question_ids; return { day, row: ex, qs: ids.map((i) => all.find((x) => x.id === i)).filter(Boolean) }; }
  const quick = all.filter((x) => (Number(x.marks) || 0) <= 3 && partsOf(x).every(autoMarkable));
  const stats = new Map((await q('select topic, sum(marks)::float / greatest(sum(max_marks),1) pct from kms.study_attempts where user_id=$1 and subject=$2 group by topic', [uid, subject])).map((r) => [r.topic, r.pct]));
  const due = (await q("select question_id from kms.mistakes where user_id=$1 and subject=$2 and status='open' and next_review<=now() order by next_review limit 3", [uid, subject])).map((r) => r.question_id);
  const R = rng(uid + '|' + day + '|' + subject);
  const scored = quick.map((x) => { const p = stats.get(topicOf(x)); return { x, w: (p == null ? 0.6 : 1 - p) + R() * 0.5 }; }).sort((a, c) => c.w - a.w);
  const pick = [], topics = new Map();
  for (const id of due) { const x = quick.find((y) => y.id === id); if (x) pick.push(x); }
  for (const { x } of scored) { if (pick.length >= 10) break; if (pick.includes(x) || (topics.get(topicOf(x)) || 0) >= 2) continue; pick.push(x); topics.set(topicOf(x), (topics.get(topicOf(x)) || 0) + 1); }
  await q('insert into kms.warmups(user_id,day,subject,question_ids) values($1,$2,$3,$4::jsonb) on conflict do nothing', [uid, day, subject, JSON.stringify(pick.map((x) => x.id))]);
  return { day, row: null, qs: pick };
}
async function warmup(ident, { subject = 'maths' }) {
  const u = needUser(ident); subjectOk(subject);
  const ent = await effective(ident);
  const w = await warmupSet(u.id, subject, ent);
  const res = w.row && w.row.result ? (typeof w.row.result === 'string' ? JSON.parse(w.row.result) : w.row.result) : null;
  return { day: w.day, subject, done: !!res, result: res, questions: w.qs.map(publicQ) };
}
async function warmupSubmit(ident, b) {
  const u = needUser(ident);
  const subject = subjectOk(String(b.subject || 'maths'));
  const ent = await effective(ident);
  const w = await warmupSet(u.id, subject, ent);
  if (w.row && w.row.result) throw new HttpError(409, 'DONE', 'Today’s warm-up is already done. Come back tomorrow!');
  const ans = b.answers || {};
  const items = [];
  for (const x of w.qs) {
    const ps = partsOf(x);
    const got = ps.reduce((s, p, i) => s + (sameAnswer((ans[x.id] || {})[i], p) ? Number(p.marks) || 0 : 0), 0), max = ps.reduce((s, p) => s + (Number(p.marks) || 0), 0);
    items.push({ q: x.id, topic: topicOf(x), got, max, correct: got >= max, answers: ps.map((p) => p.answer) });
    await q('insert into kms.study_attempts(user_id,subject,question_id,topic,marks,max_marks,correct) values($1,$2,$3,$4,$5,$6,$7)', [u.id, subject, x.id, topicOf(x), got, max || 1, got >= max]);
    if (got < max) await addMistake(ident, { subject, question_id: x.id, reason: 'other', auto: true }).catch(() => null);
  }
  const result = { score: items.filter((i) => i.correct).length, of: items.length, items };
  await q('update kms.warmups set result=$4::jsonb, done_at=now() where user_id=$1 and day=$2 and subject=$3', [u.id, w.day, subject, JSON.stringify(result)]);
  await activity(u.id, 'warmup');
  return { ok: true, ...result, streak: await streak(ident, {}) };
}

// ---------- Urdu explanations (AI, server-side, plans with AI only) ----------
async function urdu(ident, b) {
  needUser(ident);
  const subject = subjectOk(String(b.subject || 'maths'));
  const ent = await effective(ident);
  if (!ent.ai) throw new HttpError(402, 'NO_AI', ent.expired ? 'Your plan has ended. Renew to switch AI back on.' : 'Urdu explanations use AI, which is part of the plans “with AI”. Upgrade to use them.');
  const x = await question(subject, String(b.question_id || ''), ent);
  const level = Math.max(1, Math.min(3, Number(b.level) || 3));
  const src = [x.hint, level >= 2 ? (x.tip || '') : '', level >= 3 ? (x.solution || []).join('\n') : ''].filter(Boolean).join('\n\n');
  const key = sha256(['urdu', subject, x.id, level, src].join('|'));
  const hit = await one('select text from kms.urdu_cache where key=$1', [key]);
  if (hit) return { ok: true, text: hit.text, dir: 'rtl', lang: 'ur', cached: true, credits_used: 0 };
  const r = await aiCall(ident, {
    system: 'You translate GCSE explanations into clear, simple Urdu (Nastaliq script) for students in Pakistan. Keep all maths, numbers, symbols and LaTeX between $ signs exactly as they are, left-to-right. Keep subject terms in English in brackets after the Urdu where helpful. Reply with the Urdu explanation only.',
    prompt: 'Question:\n' + String(x.text || '').slice(0, 3000) + '\n\nExplanation to put into Urdu:\n' + src.slice(0, 4000), maxTokens: 1200,
  });
  await q('insert into kms.urdu_cache(key,text) values($1,$2) on conflict do nothing', [key, r.text]);
  return { ok: true, text: r.text, dir: 'rtl', lang: 'ur', cached: false, credits_used: r.credits_used, credits_left: r.credits_left };
}

export async function study2Route(p, m, ident, url, readBody) {
  const sp = Object.fromEntries(url.searchParams);
  let mm;
  if (p === '/api/study/mock/papers') return mockPapers(ident, sp);
  if (p === '/api/study/mock/start' && m === 'POST') return mockStart(ident, await readBody());
  if ((mm = p.match(/^\/api\/study\/mock\/(\d+)\/submit$/)) && m === 'POST') return mockSubmit(ident, mm[1], await readBody());
  if ((mm = p.match(/^\/api\/study\/mock\/(\d+)\/selfmark$/)) && m === 'POST') return mockSelfMark(ident, mm[1], await readBody());
  if ((mm = p.match(/^\/api\/study\/mock\/(\d+)$/)) && m === 'GET') return mockGet(ident, mm[1], sp);
  if (p === '/api/study/mocks') return mocks(ident, sp);
  if (p === '/api/study/_test/age-mock' && m === 'POST' && process.env.STUDY_TEST_HOOKS === '1' && !process.env.DATABASE_URL && !process.env.SUPABASE_URL) {
    const b = await readBody(); const u = needUser(ident);
    await q("update kms.mocks set started_at=started_at-($3||' minutes')::interval, ends_at=ends_at-($3||' minutes')::interval where id=$1 and user_id=$2", [Number(b.id), u.id, String(Math.max(0, Number(b.minutes) || 0))]);
    return { ok: true };
  }
  if (p === '/api/study/streak') return streak(ident, sp);
  if (p === '/api/study/flashcards' && m === 'GET') return flashcards(ident, sp);
  if (p === '/api/study/flashcards/review' && m === 'POST') return flashReview(ident, await readBody());
  if (p === '/api/study/warmup' && m === 'GET') return warmup(ident, sp);
  if (p === '/api/study/warmup' && m === 'POST') return warmupSubmit(ident, await readBody());
  if (p === '/api/study/urdu' && m === 'POST') return urdu(ident, await readBody());
  return null;
}
