// Custom timed mocks from the original questions an account can already see. No AI calls.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { HttpError } from './util.mjs';
import { topicOf, topicName } from './study.mjs';
import { TRIAL_MSG } from './ent.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const parseMock = (v) => (typeof v === 'string' ? JSON.parse(v) : v) || null;
export const customOf = (m) => parseMock(m.result)?.custom || null;
export const mainTopic = (x) => (x.units || [])[0] || x.topic || 'other';
export function customEnt(ent) {
  if (ent?.trial_expired) throw new HttpError(402, 'TRIAL_EXPIRED', TRIAL_MSG);
  return ent;
}
export const originalPool = (qs) => qs.filter((x) => !x.locked && (x.origin === 'original' || x.source === 'original') && Number(x.marks) > 0);
export const isTiered = (subject, qs) => subject === 'maths' || qs.some((x) => x.tier === 'Foundation' || x.tier === 'Higher');

function topicsFor(x) {
  const main = mainTopic(x), sub = topicOf(x);
  return sub === main ? [main] : [main, sub];
}
export function assignedTopic(x, selected) {
  const sub = topicOf(x), main = mainTopic(x);
  return selected.has(sub) ? sub : selected.has(main) ? main : null;
}

export function customTopics(subject, all) {
  const qs = originalPool(all);
  const spec = subject === 'maths' ? JSON.parse(readFileSync(path.join(process.env.CONTENT_DIR || path.join(here, '..', 'data'), 'spec_student.json'), 'utf8')) : null;
  const units = new Map((spec?.units || []).map((u) => [u.id, u]));
  const tiered = isTiered(subject, qs);
  const tiers = tiered ? ['Foundation', 'Higher'] : ['Untiered'];
  const maps = Object.fromEntries(tiers.map((t) => [t, new Map()]));
  for (const x of qs) {
    const t = tiered ? x.tier : 'Untiered';
    if (!maps[t]) continue;
    for (const id of topicsFor(x)) {
      const u = units.get(id);
      if (!maps[t].has(id)) {
        const parent = id.includes('/') && id !== mainTopic(x) ? mainTopic(x) : null;
        maps[t].set(id, {
          id, parent,
          name: parent ? topicName(x) : (u?.title || mainName(x)),
          group: parent ? (units.get(parent)?.title || mainName(x)) : (spec?.strands?.[u?.strand]?.name || ''),
          search: u ? (u.refs || []).join(' ') : '',
          count: 0, marks: 0,
        });
      }
      const item = maps[t].get(id);
      item.count++; item.marks += Number(x.marks);
    }
  }
  const order = new Map((spec?.units || []).map((u, i) => [u.id, i]));
  const out = {};
  for (const t of tiers) out[t] = [...maps[t].values()].sort((a, b) => {
    const am = a.parent || a.id, bm = b.parent || b.id;
    return (order.get(am) ?? 999) - (order.get(bm) ?? 999) || am.localeCompare(bm) * (order.has(am) ? 0 : 1) || Number(!!a.parent) - Number(!!b.parent) || a.name.localeCompare(b.name);
  });
  return { tiered, tiers: out };
}
function mainName(x) {
  const i = (x.units || []).indexOf(mainTopic(x));
  return (x.unit_names && x.unit_names[Math.max(0, i)]) || x.topic || mainTopic(x);
}

const patternOf = (x) => x.gen || x.family || x.template || (topicOf(x) + ':' + (x.type || '') + ':' + String(x.text || '').replace(/[0-9]+/g, '').slice(0, 90));
const bandOf = (x) => {
  if (x.grade_band) return String(x.grade_band).replace('-', '–');
  const g = Number(x.grade) || 4;
  return g <= 2 ? '1–2' : g === 3 ? '3' : g <= 5 ? '4–5' : g <= 7 ? '6–7' : '8–9';
};
const WEIGHTS = {
  Foundation: { '1–2': 0.22, '3': 0.28, '4–5': 0.5, '6–7': 0.03 },
  Higher: { '1–2': 0.02, '3': 0.08, '4–5': 0.35, '6–7': 0.30, '8–9': 0.25 },
  Untiered: { '1–2': 0.2, '3': 0.2, '4–5': 0.2, '6–7': 0.2, '8–9': 0.2 },
};
const fingerprint = (x) => String(x.text || '').trim().split(' ').filter(Boolean).join(' ').toLowerCase();

export function chooseCustom(pool, topics, target, tier, seen = new Set()) {
  const selected = new Set(topics);
  // Higher mocks use grades 4–9 where the topic has enough of those questions.
  const harder = new Map();
  if (tier === 'Higher') for (const x of pool) {
    const t = assignedTopic(x, selected);
    if (t && Number(x.grade) >= 4) harder.set(t, (harder.get(t) || 0) + Number(x.marks));
  }
  const suitable = (x) => {
    const t = assignedTopic(x, selected);
    return !(tier === 'Higher' && Number(x.grade) > 0 && Number(x.grade) < 4 && (harder.get(t) || 0) >= target / Math.max(1, topics.length));
  };
  const candidates = pool.filter(suitable).filter((x) => assignedTopic(x, selected) && Number(x.marks) > 0)
    .map((x) => ({ x, r: Math.random() })).sort((a, b) => a.r - b.r).map((o) => o.x);
  const picked = [], used = new Set(), texts = new Set();
  const topicMarks = new Map(), topicCount = new Map(), patterns = new Map(), subs = new Map(), bands = new Map(), types = new Map();
  const inc = (m, k, n = 1) => m.set(k, (m.get(k) || 0) + n);
  const val = (m, k) => m.get(k) || 0;
  const weights = WEIGHTS[tier] || WEIGHTS.Untiered;
  const availableBands = new Set(candidates.map(bandOf));
  const weightSum = [...availableBands].reduce((s, b) => s + (weights[b] ?? 0.1), 0) || 1;
  let total = 0;

  const add = (x) => {
    const t = assignedTopic(x, selected), m = Number(x.marks);
    picked.push(x); used.add(x.id); texts.add(fingerprint(x)); total += m;
    inc(topicMarks, t, m); inc(topicCount, t); inc(patterns, patternOf(x));
    inc(subs, topicOf(x)); inc(bands, bandOf(x), m); inc(types, x.type || 'short');
  };

  while (total < target) {
    const remaining = target - total;
    let best = null, bestCost = Infinity;
    const uncovered = topics.filter((t) => !topicCount.has(t) && candidates.some((x) => assignedTopic(x, selected) === t && !used.has(x.id)));
    for (const x of candidates) {
      if (used.has(x.id) || texts.has(fingerprint(x))) continue;
      const m = Number(x.marks), t = assignedTopic(x, selected);
      if (m > remaining && m - remaining > remaining) continue;
      const share = target / Math.max(1, topics.length);
      const b = bandOf(x), desired = (weights[b] ?? 0.1) / weightSum;
      let cost =
        8 * (val(topicMarks, t) / Math.max(1, share)) +
        5 * val(patterns, patternOf(x)) +
        1.5 * val(subs, topicOf(x)) / Math.max(1, topics.length) +
        4 * (val(bands, b) / target) / Math.max(desired, 0.04) -
        3 * desired +
        0.8 * val(types, x.type || 'short') / Math.max(3, picked.length) +
        (seen.has(x.id) ? 1.5 : 0);
      if (uncovered.length) {
        if (topicCount.has(t)) cost += 100;
        // Leave room for the other selected topics during the first pass.
        else if (topics.length > 1 && m > Math.max(1, remaining / uncovered.length)) cost += Math.min(6, (m - remaining / uncovered.length) * 0.6);
      }
      if (remaining <= Math.max(6, target * 0.2) || m > remaining) cost += Math.abs(remaining - m) * 0.65;
      if (cost < bestCost) { bestCost = cost; best = x; }
    }
    if (!best) break;
    add(best);
  }
  // A very large first question is still better than an empty mock; the UI warns about the difference.
  if (!picked.length && candidates.length) add([...candidates].sort((a, b) => Number(a.marks) - Number(b.marks))[0]);
  return picked.map((x, i) => ({ x, i })).sort((a, b) => (Number(a.x.grade) || 0) - (Number(b.x.grade) || 0) || a.i - b.i).map((o) => o.x);
}
