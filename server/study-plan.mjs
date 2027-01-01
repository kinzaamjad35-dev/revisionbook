// Dated study plans and progress-based adjustments. Deterministic, no AI.
export const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const validDate = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d + 'T00:00:00Z')) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;
export const dateAt = (ts, tz = 0) => new Date(new Date(ts).getTime() + tz * 60000).toISOString().slice(0, 10);
export const weekday = (d) => new Date(d + 'T00:00:00Z').getUTCDay();
export const topicKey = (x) => x.subject + '|' + x.topic;
export const questionTarget = (minutes) => Math.max(1, Math.round(minutes / 5.5));

export function distribute(total, weights) {
  if (!weights.length) return [];
  total = Math.round(total);
  if (total % 5 === 0 && total >= weights.length * 5) {
    return divide(total / 5, weights).map((n) => n * 5);
  }
  return divide(total, weights);
}
function divide(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0);
  const raw = weights.map((w) => total * (sum ? w / sum : 1 / weights.length));
  const out = raw.map(Math.floor);
  let rest = total - out.reduce((a, b) => a + b, 0);
  const order = raw.map((v, i) => i).sort((a, b) => (raw[b] - out[b]) - (raw[a] - out[a]) || a - b);
  for (let i = 0; rest > 0; i++, rest--) out[order[i % order.length]]++;
  return out;
}
const activity = (p) => (p.rag === 'green' ? 'Independent practice' : 'Practice with hints');
export function session(p, minutes, kind = 'practice', extra = {}) {
  return { kind, subject: p.subject, topic: p.topic, title: p.name || p.title, rag: p.rag || 'grey', minutes, target: questionTarget(minutes), done: 0, ...(p.focus?.length ? { focus: p.focus } : {}), ...extra };
}
function setMinutes(s, minutes) { s.minutes = minutes; s.target = questionTarget(minutes); return s; }

export function buildSchedule(opts) {
  const { items, start, exam, hours, weekdays = [0, 1, 2, 3, 4, 5, 6], free = false, today = start } = opts;
  const allowed = new Set(weekdays);
  let dates = [];
  for (let d = start; d < exam && dates.length < 182; d = addDays(d, 1)) dates.push(d);
  if (!dates.some((d) => allowed.has(weekday(d)))) throw new Error('No study days fall before your test. Choose other study days or a later test date.');
  const span = dates.length;
  const all = new Map(items.map((p) => [topicKey(p), p]));
  const recent = opts.weak || new Set();
  for (const p of items) {
    const rag = recent.has(topicKey(p)) ? 'red' : p.rag;
    const need = { red: 3, amber: 2, grey: 1.75, green: 1 }[rag] || 1.75;
    const size = Math.min(1.6, Math.max(0.8, 0.8 + 0.12 * Math.log2(1 + (p.count || 1) / 5)));
    const difficulty = 0.75 + 0.5 * Math.min(9, Math.max(0, Number(p.grade) || 4)) / 9;
    p.weight = (need + 0.25 * Math.min(4, p.mistakes || 0)) * size * difficulty;
  }
  const weeks = [];
  for (let i = 0; i < dates.length; i += 7) {
    const ds = dates.slice(i, i + 7);
    const days = ds.map((date) => ({ date, rest: !allowed.has(weekday(date)), minutes: 0, done: false, sessions: [] }));
    const active = days.filter((d) => !d.rest);
    // Long plans get a weekly rest day; its time is shared across the other study days.
    if (span >= 10 && active.length >= 4) {
      const rest = active.find((d) => weekday(d.date) === 0) || active[active.length - 1];
      rest.rest = true;
    }
    const studying = days.filter((d) => !d.rest);
    const eligibleDays = allowed.size;
    // Partial weeks are proportional to the share of chosen weekdays they contain.
    const full = ds.length === 7;
    const fraction = full ? 1 : ds.filter((d) => allowed.has(weekday(d))).length / eligibleDays;
    const total = studying.length ? Math.round(hours * 60 * Math.min(1, fraction)) : 0;
    const mins = distribute(total, studying.map(() => 1));
    studying.forEach((d, j) => { d.minutes = mins[j]; });
    weeks.push({ week: i / 7 + 1, starts: ds[0], days });
  }
  // The free preview still needs a sensible mock inside the preview week only if the test is that soon;
  // schedule the free week's content independently below.
  let days = weeks.flatMap((w) => w.days);
  if (free) { weeks.splice(1); days = weeks.flatMap((w) => w.days); }
  const active = days.filter((d) => !d.rest && d.minutes > 0);
  const subjects = [...new Set(items.map((p) => p.subject))];

  // Timed mock(s) on the last study day(s) before the test. Free previews include a mock only for a near test
  // is unnecessary; still give the preview a mock when the plan itself ends within the preview.
  const mocksByDay = new Map();
  const showMock = !free || span <= 7;
  if (showMock && active.length && subjects.length) {
    // Put mocks at the end, preserving at least half of the days for learning when possible.
    const maxDays = Math.max(1, Math.min(active.length, Math.floor(active.length / 3)));
    const mockDays = active.slice(-Math.min(maxDays, subjects.length));
    const groups = mockDays.map(() => []);
    subjects.forEach((s, i) => groups[i % groups.length].push(s));
    mockDays.forEach((d, i) => mocksByDay.set(d.date, groups[i]));
  }

  const allocated = new Map(items.map((p) => [topicKey(p), 0]));
  const visits = new Map();
  const subjectLoad = new Map(subjects.map((s) => [s, 0]));
  const subjectWeight = new Map(subjects.map((s) => [s, items.filter((p) => p.subject === s).reduce((a, p) => a + p.weight, 0)]));
  let seq = 0;

  function pick(exclude, preferred) {
    const candidates = items.filter((p) => !exclude.has(topicKey(p)));
    if (!candidates.length) return null;
    if (preferred && candidates.includes(preferred)) return preferred;
    // Balance subjects by their total weight, while giving unseen sub-topics a first session.
    let best = null, bestScore = -Infinity;
    for (const p of candidates) {
      const k = topicKey(p), used = allocated.get(k);
      const sl = subjectLoad.get(p.subject);
      const sw = subjectWeight.get(p.subject) || 1;
      // Across subjects, favour each subject early in the plan rather than letting the largest subject dominate.
      const subjectBalance = subjects.length > 1 ? Math.sqrt(sw) / (sl + 60) : 1;
      const score = (p.weight / (used + 45)) * subjectBalance * (used === 0 ? 1.15 : 1);
      if (score > bestScore) { best = p; bestScore = score; }
    }
    return best;
  }

  // Count practice slots so a focused plan can cover every chosen sub-topic.
  const practiceDays = active.filter((d) => !mocksByDay.has(d.date));
  const perDay = (d) => {
    if (d.minutes < 40) return 1;
    if (items.length > practiceDays.length * 2 && d.minutes >= 60) return 3;
    if (items.length > practiceDays.length || (d.minutes >= 120 && items.length > 1)) return 2;
    return 1;
  };

  for (const w of weeks) {
    const wa = w.days.filter((d) => !d.rest && d.minutes > 0);
    const candidates = wa.filter((d) => !mocksByDay.has(d.date));
    let reviewDay = null;
    if (items.length && candidates.length) {
      if (candidates.length >= 2) reviewDay = candidates[candidates.length - 1];
      else if (active.length >= 2 && w.week > 1) reviewDay = candidates[0];
    }
    // A very short plan with one practice day and a mock day still gets a short mistake review.
    if (!reviewDay && items.length && candidates.length === 1 && active.length >= 2) reviewDay = candidates[0];

    for (const d of w.days) {
      if (d.rest || !d.minutes || !items.length) continue;
      if (mocksByDay.has(d.date)) {
        const ss = mocksByDay.get(d.date).slice(0, Math.max(1, Math.floor(d.minutes / 5)));
        const mins = distribute(d.minutes, ss.map(() => 1));
        d.sessions = ss.map((s, i) => {
          const sub = items.filter((p) => p.subject === s);
          return { kind: 'mock', subject: s, title: 'Timed mock', minutes: mins[i], target: 1, done: 0, topics: sub.map((p) => p.topic).slice(0, 200), ...mockTier(sub, opts.tiers?.[s]) };
        });
        // If minutes are tiny, trim zero-length sessions.
        d.sessions = d.sessions.filter((s) => s.minutes > 0);
        continue;
      }
      let review = d === reviewDay && d.minutes >= 10 ? Math.max(5, Math.min(45, Math.round(d.minutes * 0.25 / 5) * 5)) : 0;
      if (review >= d.minutes) review = 0;
      const practice = d.minutes - review;
      const n = Math.min(items.length, perDay({ minutes: practice }));
      // If practice time itself is small, don't create multiple tiny sessions.
      const count = Math.max(1, Math.min(n, Math.floor(practice / 15) || 1));
      const chosen = [], ex = new Set();
      for (let i = 0; i < count; i++) {
        const p = pick(ex);
        if (!p) break;
        chosen.push(p); ex.add(topicKey(p));
      }
      const mins = distribute(practice, chosen.map((p) => p.weight));
      d.sessions = chosen.map((p, i) => {
        const k = topicKey(p);
        allocated.set(k, allocated.get(k) + mins[i]);
        subjectLoad.set(p.subject, subjectLoad.get(p.subject) + mins[i]);
        const v = visits.get(k) || 0; visits.set(k, v + 1);
        const s = session(p, mins[i]);
        delete s.focus;
        if (p.focus?.length) s.focus = p.focus[v % p.focus.length];
        s.activity = activity(p);
        return s;
      });
      if (review) {
        const practised = [...items].filter((p) => allocated.get(topicKey(p)) > 0);
        const pool = practised.length ? practised : items;
        // Review the most in-need topic that has already been practised.
        const ranked = [...pool].sort((a, b) => ((b.mistakes || 0) * 2 + (b.rag === 'red' ? 3 : b.rag === 'amber' ? 2 : 0)) - ((a.mistakes || 0) * 2 + (a.rag === 'red' ? 3 : a.rag === 'amber' ? 2 : 0)) || b.weight - a.weight);
        const p = ranked[seq++ % Math.min(ranked.length, 3)];
        const s = session(p, review, 'mistakes', { activity: 'Mistake Book review' });
        delete s.focus;
        d.sessions.push(s);
      }
    }
  }
  let id = 0;
  for (const d of days) for (const s of d.sessions) s.id = 's' + (++id);
  for (const w of weeks) w.sessions = w.days.flatMap((d) => d.sessions);
  // Avoid duplicating stored sessions: daily plans read days; older plans keep sessions.
  for (const w of weeks) delete w.sessions;
  void all; void today;
  return weeks;
}
function mockTier(items, tier) {
  if (tier) return { tier };
  const higher = items.filter((p) => (p.tiers || []).includes('Higher')).length;
  const foundation = items.filter((p) => (p.tiers || []).includes('Foundation')).length;
  if (higher || foundation) {
    const t = higher >= foundation ? 'Higher' : 'Foundation';
    return { tier: t };
  }
  return { tier: 'Untiered' };
}

// Insert a session into a day by sharing that day's existing time. The day's and week's totals stay unchanged.
function insertInto(plan, d, incoming) {
  const existing = d.sessions.filter((s) => s.minutes > 0);
  const duplicate = existing.find((s) => s.subject === incoming.subject && s.topic === incoming.topic && s.kind === incoming.kind);
  if (duplicate) return false;
  const s = { ...incoming, id: 'a' + (plan.next_id = (plan.next_id || 1) + 1), done: 0 };
  if (!existing.length) {
    d.sessions = [setMinutes(s, d.minutes)];
    d.done = false;
    return true;
  }
  // Replace a later practice session if the day is already full, preferring a topic planned elsewhere.
  if (existing.length >= 3) {
    let idx = -1;
    for (let i = existing.length - 1; i >= 0; i--) {
      const e = existing[i];
      if (e.kind === 'practice' && !e.done) { idx = i; break; }
    }
    if (idx < 0) idx = existing.length - 1;
    setMinutes(s, existing[idx].minutes);
    existing[idx] = s;
    d.sessions = existing;
    return true;
  }
  const share = Math.max(1, Math.min(d.minutes - existing.length, d.minutes >= 30 ? Math.max(10, Math.round(d.minutes / (existing.length + 1) / 5) * 5) : Math.floor(d.minutes / (existing.length + 1))));
  const rest = distribute(d.minutes - share, existing.map((e) => e.minutes));
  existing.forEach((e, i) => setMinutes(e, rest[i]));
  d.sessions = [setMinutes(s, share), ...existing].filter((e) => e.minutes > 0);
  return true;
}

const finished = (s) => s.done >= s.target;

export function adaptPlan(plan, { today, attempts = [], reviews = [], mocks = [], initial = false }) {
  if (!plan || plan.version !== 2) return false;
  const before = JSON.stringify(plan);
  const days = plan.weeks.flatMap((w) => w.days);
  const tz = plan.tz || 0;
  const created = plan.created_at ? new Date(plan.created_at).getTime() : 0;

  // Progress for each day comes from the student's own activity on that date.
  const byDay = new Map();
  for (const a of attempts) {
    if (new Date(a.ts).getTime() < created) continue;
    const d = dateAt(a.ts, tz);
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d).push(a);
  }
  for (const d of days) {
    if (d.rest || d.missed || d.date > today || d.date < plan.start_date) continue;
    // Past completed days are history; don't change them.
    const counts = new Map();
    for (const a of byDay.get(d.date) || []) {
      const k = a.subject + '|' + a.topic;
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    const rev = new Map();
    for (const r of reviews) if (r.reviewed_at && new Date(r.reviewed_at).getTime() >= created && dateAt(r.reviewed_at, tz) === d.date) {
      const k = r.subject + '|' + r.topic;
      rev.set(k, (rev.get(k) || 0) + 1);
    }
    const completedMocks = [...mocks].filter((m) => m.status === 'done' && m.submitted_at && new Date(m.submitted_at).getTime() >= created && dateAt(m.submitted_at, tz) === d.date);
    // Count catch-up first: it is shown first and uses the same sub-topic questions.
    for (const s of d.sessions) {
      if (s.kind === 'mock') {
        const i = completedMocks.findIndex((m) => m.subject === s.subject);
        s.done = i >= 0 ? 1 : 0;
        if (i >= 0) completedMocks.splice(i, 1);
        continue;
      }
      const k = s.subject + '|' + s.topic;
      let available = counts.get(k) || 0;
      if (s.kind === 'mistakes' || s.kind === 'catchup') {
        available += rev.get(k) || 0;
        rev.delete(k);
      }
      s.done = Math.min(s.target, available);
      counts.set(k, available - s.done);
    }
    if (d.sessions.length && d.sessions.every(finished) && !d.manual) {
      d.done = true;
      d.auto = true;
    }
  }

  // Recent performance: last five attempts per sub-topic.
  const recent = new Map();
  for (const a of [...attempts].sort((a, b) => Number(a.id) - Number(b.id))) {
    const k = a.subject + '|' + a.topic;
    if (!recent.has(k)) recent.set(k, []);
    recent.get(k).push(a);
  }
  plan.catchups ||= {};
  const end = plan.exam_date;

  const candidateDays = (topic) => {
    const eligible = days.filter((d) => d.date >= today && d.date < end && !d.rest && d.minutes >= 10 && !d.done &&
      !d.sessions.some((s) => s.kind === 'mock'));
    // Prefer the next upcoming day, leaving today's session stable unless there is no later day.
    const fresh = (d) => !d.sessions.some((s) => s.done > 0);
    const untouched = (d) => !d.sessions.some((s) => s.kind === 'catchup' || s.rolled_from);
    return [
      ...eligible.filter((d) => d.date > today && fresh(d) && untouched(d)),
      ...(initial ? eligible.filter((d) => d.date === today && fresh(d) && untouched(d)) : []),
      ...eligible.filter((d) => d.date > today && fresh(d) && !untouched(d) && d.sessions.length < 3),
      ...eligible.filter((d) => d.date === today && fresh(d) && (!initial ? !d.sessions.some((s) => s.kind === 'catchup') : true) && d.sessions.length < 3),
      ...eligible.filter((d) => d.date > today && fresh(d)),
    ].filter((d, i, a) => a.indexOf(d) === i);
  };

  // Missed days roll forward once, preserving the missed day's history without adding hours.
  if (!initial) {
    for (const d of days) {
      if (d.date >= today || d.rest || d.done || d.missed || !d.sessions.length) continue;
      d.missed = true;
      const unfinished = d.sessions.filter((s) => !finished(s));
      for (const old of unfinished) {
        if (today >= end) break;
        let dest;
        if (old.kind === 'mock') {
          dest = days.find((x) => x.date >= today && x.date < end && !x.rest && x.minutes > 0 && !x.done && !x.sessions.some((s) => s.done > 0 || s.kind === 'mock'));
        } else {
          dest = candidateDays().find((x) => !(x.sessions.length >= 3 && x.sessions.every((s) => s.kind !== 'practice')));
          // Prefer a destination that already includes this topic? No: keep rolling to the next free day.
        }
        if (!dest) continue;
        const incoming = { ...old, rolled_from: old.rolled_from || d.date, done: 0 };
        let placed = insertInto(plan, dest, incoming);
        if (!placed) {
          // The destination already has the same session: it covers this work.
          placed = dest.sessions.some((s) => s.subject === old.subject && s.topic === old.topic && s.kind === old.kind);
        }
        if (placed) { old.rolled_to = dest.date; d.rolled_to = dest.date; }
      }
    }
  }

  const planned = new Map((plan.items || []).map((p) => [topicKey(p), p]));
  for (const [k, list] of recent) {
    const p = planned.get(k);
    if (!p || list.length < 5) continue;
    const last = list.slice(-5);
    const ratio = last.filter((a) => a.correct).length / last.length;
    if (ratio >= 0.5) {
      // Once the student recovers, a later dip may trigger a new catch-up session.
      if (plan.catchups[k] && Number(last[last.length - 1].id) > plan.catchups[k].attempt) {
        const pending = days.some((d) => d.date >= today && d.sessions.some((s) => s.kind === 'catchup' && topicKey(s) === k && !d.done));
        if (!pending) delete plan.catchups[k];
      }
      continue;
    }
    const latest = Number(last[last.length - 1].id);
    const prev = plan.catchups[k];
    if (prev) {
      const pending = days.some((d) => d.date >= today && d.sessions.some((s) => s.kind === 'catchup' && topicKey(s) === k && !d.done));
      if (pending) continue;
      // Require five new attempts before adding another catch-up for the same sub-topic.
      if (list.filter((a) => Number(a.id) > prev.attempt).length < 5) continue;
    }
    const dest = candidateDays().find((d) => !d.sessions.some((s) => s.kind === 'catchup' && topicKey(s) === k));
    if (!dest) continue;
    const s = session({ ...p, rag: 'red' }, 30, 'catchup', { activity: 'Catch-up practice with hints + Mistake Book review', review_mistakes: true });
    delete s.focus;
    if (insertInto(plan, dest, s)) plan.catchups[k] = { attempt: latest, date: dest.date };
  }
  return before !== JSON.stringify(plan);
}

export function weakTopics(attempts) {
  const recent = new Map();
  for (const a of [...attempts].sort((a, b) => Number(a.id) - Number(b.id))) {
    const k = a.subject + '|' + a.topic;
    if (!recent.has(k)) recent.set(k, []);
    recent.get(k).push(a);
  }
  const weak = new Set();
  for (const [k, list] of recent) {
    if (list.length < 5) continue;
    const last = list.slice(-5);
    if (last.filter((a) => a.correct).length / last.length < 0.5) weak.add(k);
  }
  return weak;
}
