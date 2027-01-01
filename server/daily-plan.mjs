import { q, one } from './db.mjs';
import { effective, TRIAL_MSG } from './ent.mjs';
import { HttpError } from './util.mjs';
import { needUser, target, entOf, subjectOk, visible, topicOf, topicName, heatmap } from './study.mjs';
import { customTopics, mainTopic } from './custom-mock.mjs';
import { content } from './content.mjs';
import { addDays, validDate, dateAt, buildSchedule , adaptPlan, weakTopics } from './study-plan.mjs';

const parse = (v) => (typeof v === 'string' ? JSON.parse(v) : v);
const bad = (code, message) => { throw new HttpError(400, code, message); };

async function context(ident, student) {
  const t = await target(ident, student);
  const ent = t.self ? await effective(ident) : await entOf(t.uid);
  if (ent?.trial_expired) throw new HttpError(402, 'TRIAL_EXPIRED', TRIAL_MSG);
  const free = ent.plan === 'free' && ent.role !== 'tutor' && !(ent.trial && !ent.trial_expired);
  return { t, ent, free };
}
const allowedSubject = (s, ent, free) => {
  try { subjectOk(s); } catch { return false; }
  return free ? s === 'maths' : (ent.subjects || []).includes(s);
};

export function planTopics(subject, all) {
  const data = customTopics(subject, all.filter((x) => !x.locked));
  const merged = new Map();
  for (const list of Object.values(data.tiers)) for (const t of list) {
    if (!merged.has(t.id)) merged.set(t.id, { ...t });
    else { const m = merged.get(t.id); m.count += t.count; m.marks += t.marks; }
  }
  // Keep each parent topic immediately before its sub-topics.
  const values = [...merged.values()], out = [], seen = new Set();
  for (const t of values) {
    const root = t.parent || t.id;
    if (seen.has(root)) continue;
    seen.add(root);
    out.push(...values.filter((x) => (x.parent || x.id) === root).sort((a, b) => Number(!!a.parent) - Number(!!b.parent)));
  }
  return { topics: out };
}

export async function getPlanTopics(ident, sp) {
  const { ent, free } = await context(ident, sp.student);
  const s = subjectOk(String(sp.subject || 'maths'));
  if (!allowedSubject(s, ent, free)) throw new HttpError(402, 'LOCKED', 'Choose subjects that are on your plan.');
  return planTopics(s, await visible(s, ent));
}

async function activityData(uid) {
  return {
    attempts: (await q('select id,subject,question_id,topic,correct,ts from kms.study_attempts where user_id=$1 order by id desc limit 3000', [uid])).reverse(),
    reviews: await q('select subject,question_id,topic,reviewed_at from kms.mistakes where user_id=$1 and reviewed_at is not null', [uid]),
    mocks: await q("select subject,status,submitted_at from kms.mocks where user_id=$1 and status='done'", [uid]),
  };
}

async function mapActivity(uid, ent, subjects, cache = new Map()) {
  const data = await activityData(uid);
  const need = new Set([...data.attempts, ...data.reviews].map((x) => x.subject).filter((s) => subjects.includes(s)));
  for (const s of need) if (!cache.has(s)) {
    try { cache.set(s, await visible(s, ent)); } catch { cache.set(s, []); }
  }
  const maps = new Map([...cache].map(([s, xs]) => [s, new Map(xs.map((x) => [x.id, topicOf(x)]))]));
  const map = (r) => ({ ...r, id: Number(r.id || 0), topic: maps.get(r.subject)?.get(r.question_id) || r.topic });
  return {
    attempts: data.attempts.filter((a) => subjects.includes(a.subject)).map(map),
    reviews: data.reviews.filter((a) => subjects.includes(a.subject)).map(map),
    mocks: data.mocks,
  };
}

export async function makeDailyPlan(ident, b) {
  const { t, ent, free } = await context(ident, b.student);
  let subs = [...new Set((Array.isArray(b.subjects) && b.subjects.length ? b.subjects : (free ? ['maths'] : ent.subjects || [])).map(String))];
  subs = subs.filter((s) => allowedSubject(s, ent, free));
  if (!subs.length) throw new HttpError(402, 'LOCKED', 'Choose subjects that are on your plan.');

  const hours = Math.max(1, Math.min(40, Number(b.hours_per_week) || 5));
  const tz = b.tz == null ? 0 : Number(b.tz);
  if (!Number.isInteger(tz) || tz < -840 || tz > 840) bad('DATE', 'Invalid time zone.');
  const today = dateAt(Date.now(), tz);
  const start = b.start_date || today;
  if (!validDate(start) || start < today) bad('DATE', 'Please choose today or a future start date.');
  const exam = b.exam_date || addDays(start, 56);
  if (!validDate(exam) || exam <= start) bad('DATE', 'Please choose a test date after your start date.');
  const weekdays = b.weekdays == null ? [0, 1, 2, 3, 4, 5, 6] : b.weekdays;
  if (!Array.isArray(weekdays) || !weekdays.length || weekdays.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) bad('DAYS', 'Choose at least one study day.');

  const selected = {};
  if (b.topics != null) {
    if (typeof b.topics !== 'object' || Array.isArray(b.topics)) bad('TOPICS', 'Choose topics from the list.');
    for (const [s, list] of Object.entries(b.topics)) {
      if (!Array.isArray(list) || list.length > 500 || list.some((x) => typeof x !== 'string')) bad('TOPICS', 'Choose topics from the list.');
      if (list.length) selected[s] = [...new Set(list)];
    }
  }
  const limited = Object.keys(selected).length > 0;
  if (limited) {
    // Only subjects containing chosen topics are included.
    for (const s of Object.keys(selected)) {
      if (!subs.includes(s)) delete selected[s];
    }
    subs = subs.filter((s) => selected[s]);
    if (!subs.length) throw new HttpError(402, 'LOCKED', 'Choose topics from subjects that are on your plan.');
  }

  const spec = subs.includes('maths') ? await content('spec_student.json', ent) : null;
  const units = new Map((spec?.units || []).map((u) => [u.id, u]));
  const items = [], cache = new Map();
  for (const s of subs) {
    const all = (await visible(s, ent)).filter((x) => !x.locked);
    cache.set(s, all);
    const want = limited ? new Set(selected[s]) : null;
    if (want) {
      const available = new Set(all.flatMap((x) => [mainTopic(x), topicOf(x)]));
      if ([...want].some((k) => !available.has(k))) bad('TOPICS', 'One or more chosen topics have no questions available to this account.');
    }
    const hm = await heatmap(ident, { subject: s, student: t.self ? undefined : t.uid });
    const heat = new Map(hm.topics.map((x) => [x.topic, x]));
    const groups = new Map();
    for (const x of all) {
      const k = topicOf(x);
      if (want && !want.has(k) && !want.has(mainTopic(x))) continue;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(x);
    }
    for (const [k, xs] of groups) {
      const h = heat.get(k) || {};
      let focus = [];
      const unit = s === 'maths' ? units.get(k) : null;
      if (unit?.progression?.length) focus = unit.progression.slice(0, 8);
      items.push({
        subject: s, topic: k,
        name: heat.get(k)?.name || (s === 'maths' && units.get(k)?.title) || topicName(xs[0]),
        rag: h.rag || 'grey', count: xs.length,
        grade: xs.reduce((n, x) => n + (Number(x.grade) || 4), 0) / xs.length,
        mistakes: h.open_mistakes || 0,
        tiers: [...new Set(xs.map((x) => x.tier).filter(Boolean))],
        focus,
      });
    }
  }
  if (!items.length) bad('TOPICS', 'There are no practice questions available for these subjects.');

  const data = await mapActivity(t.uid, ent, subs, cache);
  const weak = weakTopics(data.attempts);
  let weeks;
  try {
    weeks = buildSchedule({ items, start, exam, hours, weekdays: [...new Set(weekdays)], free, today, weak });
  } catch (e) { bad('DAYS', e.message); }

  // Prefill mocks with the exact selection, or with the main topics of a whole-subject plan.
  for (const w of weeks) for (const d of w.days) for (const s of d.sessions) if (s.kind === 'mock') {
    const all = cache.get(s.subject) || [];
    const want = limited ? new Set(selected[s.subject]) : null;
    const relevant = all.filter((x) => !want || want.has(topicOf(x)) || want.has(mainTopic(x)));
    const topics = limited ? selected[s.subject] : [...new Set(relevant.map(mainTopic))];
    if (s.tier !== 'Untiered') {
      const coverage = (tier) => topics.filter((k) => relevant.some((x) => x.tier === tier && (topicOf(x) === k || mainTopic(x) === k))).length;
      s.tier = coverage('Higher') >= coverage('Foundation') ? 'Higher' : 'Foundation';
      s.topics = topics.filter((k) => relevant.some((x) => x.tier === s.tier && (topicOf(x) === k || mainTopic(x) === k))).slice(0, 200);
    } else s.topics = topics.slice(0, 200);
  }

  const plan = {
    version: 2, subjects: subs, hours_per_week: hours, start_date: start, exam_date: exam,
    weekdays: [...new Set(weekdays)], tz, topics: limited ? selected : {},
    weeks, preview: free, made_by: t.self ? 'student' : 'tutor', created_at: new Date().toISOString(),
    items: items.map(({ subject, topic, name, rag }) => ({ subject, topic, name, rag })),
  };
  adaptPlan(plan, { today, ...data, initial: true });
  await q('insert into kms.study_plans(user_id,plan,made_by,updated_at) values($1,$2::jsonb,$3,now()) on conflict (user_id) do update set plan=excluded.plan, made_by=excluded.made_by, updated_at=now()', [t.uid, JSON.stringify(plan), needUser(ident).id]);
  return { ok: true, plan, today };
}

export async function refreshDailyPlan(ident, student, change = null) {
  const t = await target(ident, student);
  for (let tries = 0; tries < 3; tries++) {
    const r = await one('select plan, updated_at from kms.study_plans where user_id=$1', [t.uid]);
    if (!r) return { plan: null, updated_at: null };
    const plan = parse(r.plan);
    if (plan?.version !== 2) {
      if (change) bad('PLAN', 'Make a new day-by-day plan first.');
      return { plan, updated_at: r.updated_at };
    }
    const original = JSON.stringify(plan);
    const ent = t.self ? await effective(ident) : await entOf(t.uid);
    if (ent?.trial_expired) throw new HttpError(402, 'TRIAL_EXPIRED', TRIAL_MSG);
    const today = dateAt(Date.now(), plan.tz || 0);
    const data = await mapActivity(t.uid, ent, plan.subjects);
    adaptPlan(plan, { today, ...data });
    if (change) change(plan, t, today);
    const next = JSON.stringify(plan);
    if (next === original) return { plan, updated_at: r.updated_at, today };
    const saved = await q('update kms.study_plans set plan=$2::jsonb, updated_at=now() where user_id=$1 and plan=$3::jsonb returning updated_at', [t.uid, next, original]);
    if (saved.length) return { plan, updated_at: saved[0].updated_at, today };
  }
  throw new HttpError(409, 'CONFLICT', 'Your study plan changed. Please open it again.');
}


export async function markPlanDay(ident, b) {
  const u = needUser(ident);
  if (b.student && b.student !== u.id) throw new HttpError(403, 'STUDENT_ONLY', 'Only the student can mark their study days as done.');
  return refreshDailyPlan(ident, undefined, (plan, t, today) => {
    const d = plan.weeks.flatMap((w) => w.days).find((x) => x.date === b.date);
    if (!d || d.rest) bad('DATE', 'Choose a study day from your plan.');
    d.done = !!b.done;
    d.manual = true;
    delete d.auto;
  });
}

export async function syncDailyPlan(uid) {
  try {
    const r = await one('select plan from kms.study_plans where user_id=$1', [uid]);
    if (!r || parse(r.plan)?.version !== 2) return;
    const u = await one('select id,email,name from kms.users where id=$1', [uid]);
    if (u) await refreshDailyPlan({ kind: 'account', user: u }, undefined);
  } catch (e) {
    // A plan update must not prevent a practice attempt from being saved.
    console.error('Study plan update failed:', e.message);
  }
}
