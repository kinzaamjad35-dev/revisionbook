// Server-side AI proxy. The provider key only ever lives in server env vars.
// Every call is checked against: the student's AI flag, monthly credits, the student's own cost ceiling,
// and the global monthly spend cap. Cost is logged from the provider's token counts.
import { q, one } from './db.mjs';
import { settings, effective } from './ent.mjs';
import { monthKey, HttpError } from './util.mjs';

const env = (k, d) => process.env[k] || d;
export function aiConfig() {
  const provider = env('AI_PROVIDER', process.env.GEMINI_API_KEY ? 'gemini' : process.env.XAI_API_KEY ? 'xai' : (process.env.AI_ALLOW_MOCK ? 'mock' : 'none'));
  const models = provider === 'xai'
    ? { text: env('XAI_MODEL_TEXT', 'grok-4.3'), photo: env('XAI_MODEL_PHOTO', 'grok-4.3') }
    : { text: env('GEMINI_MODEL_TEXT', 'gemini-3.5-flash-lite'), photo: env('GEMINI_MODEL_PHOTO', 'gemini-3.8-flash') };
  return { provider, models, envCap: process.env.AI_MONTHLY_CAP_USD ? Number(process.env.AI_MONTHLY_CAP_USD) : null };
}
// USD per 1M tokens. Admin-editable in settings.ai_prices; env AI_PRICES_JSON overrides. Unknown models use the most expensive price.
const BUILTIN = {
  'gemini-3.5-flash-lite': { in: 0.30, out: 2.50 }, 'gemini-3.1-flash-lite': { in: 0.25, out: 1.50 }, 'gemini-2.5-flash-lite': { in: 0.10, out: 0.40 },
  'gemini-3.8-flash': { in: 1.50, out: 7.50 }, 'gemini-3.6-flash': { in: 1.50, out: 7.50 }, 'gemini-3.5-flash': { in: 1.50, out: 7.50 },
  'grok-4.3': { in: 1.25, out: 2.50 }, 'mock-text': { in: 0.30, out: 2.50 }, 'mock-photo': { in: 1.50, out: 7.50 },
};
export function priceFor(model, st) {
  let t = { ...BUILTIN, ...((st && st.ai_model_prices) || {}) };
  try { if (process.env.AI_PRICES_JSON) t = { ...t, ...JSON.parse(process.env.AI_PRICES_JSON) }; } catch {}
  return t[model] || { in: 3, out: 15 };
}
const costOf = (p, tin, tout) => (tin * p.in + tout * p.out) / 1e6;

async function callProvider(cfg, model, req) {
  const key = cfg.provider === 'gemini' ? process.env.GEMINI_API_KEY : process.env.XAI_API_KEY;
  if (cfg.provider === 'mock') {
    const tin = Math.ceil((req.prompt.length + (req.system || '').length) / 4) + (req.images || []).length * 1300;
    // photo marking asks for {steps, marks_awarded, feedback}: the mock answers in that shape so the flow can be tested without a key
    if (req.json && /"marks_awarded"/.test(req.prompt)) return { text: JSON.stringify({ steps: [{ step: 'Working read from the photo (demo)', verdict: 'correct', mark: 'M1', comment: 'Demo marking — mock AI, no key configured.' }, { step: 'Final answer (demo)', verdict: 'error', mark: '', comment: 'Demo: accuracy mark not given.' }], marks_awarded: 1, feedback: 'Demo feedback (mock AI).' }), tin, tout: 220 };
    const text = req.json ? JSON.stringify({ mock: true, answer: 'Demo answer (mock AI — no key configured).' }) : '**Demo answer (mock AI).** This preview has no AI key yet, so this reply is simulated. In the real site the AI explains here.';
    return { text, tin, tout: 180 };
  }
  if (cfg.provider === 'gemini') {
    const parts = [{ text: req.prompt }];
    for (const im of req.images || []) parts.push({ inline_data: { mime_type: im.mime, data: im.base64 } });
    const body = { contents: [{ role: 'user', parts }], generationConfig: { temperature: req.temperature ?? 0.6, maxOutputTokens: req.maxTokens } };
    if (req.system) body.systemInstruction = { parts: [{ text: req.system }] };
    if (req.json) body.generationConfig.responseMimeType = 'application/json';
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => null);
    if (!r.ok) throw providerErr(r.status, j);
    const c = j && j.candidates && j.candidates[0];
    const text = c ? (c.content && c.content.parts || []).map(p => p.text || '').join('') : '';
    const um = j.usageMetadata || {};
    return { text, tin: um.promptTokenCount || 0, tout: (um.candidatesTokenCount || 0) + (um.thoughtsTokenCount || 0) };
  }
  if (cfg.provider === 'xai') {
    const content = [{ type: 'text', text: req.prompt }];
    for (const im of req.images || []) content.push({ type: 'image_url', image_url: { url: `data:${im.mime};base64,${im.base64}`, detail: 'high' } });
    const messages = [];
    if (req.system) messages.push({ role: 'system', content: req.system });
    messages.push({ role: 'user', content: (req.images || []).length ? content : req.prompt });
    const body = { model, messages, temperature: req.temperature ?? 0.6, max_tokens: req.maxTokens };
    if (req.json) body.response_format = { type: 'json_object' };
    const r = await fetch('https://api.x.ai/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => null);
    if (!r.ok) throw providerErr(r.status, j);
    const u = j.usage || {};
    return { text: j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content || '', tin: u.prompt_tokens || 0, tout: u.completion_tokens || 0 };
  }
  throw new HttpError(503, 'AI_OFF', 'AI is not switched on for this site yet.');
}
function providerErr(status, j) {
  if (status === 429) return new HttpError(429, 'RATE_LIMIT', 'The AI is busy right now. Wait a minute and try again.');
  if (status >= 500) return new HttpError(502, 'SERVER', 'The AI service is having problems right now. Please try again in a few minutes.');
  return new HttpError(502, 'ERR', 'The AI request failed (' + status + ').');
}

export async function spendThisMonth() {
  const r = await one('select coalesce(sum(cost_usd),0)::float as usd from kms.ai_usage where month=$1', [monthKey()]);
  return r.usd;
}

export async function aiCall(ident, body) {
  if (!ident) throw new HttpError(401, 'SESSION', 'Please sign in to use AI tools.');
  if (ident.kind === 'legacy') throw new HttpError(403, 'OWN_KEY', 'Access-code devices use the AI key saved in Settings.');
  const ent = await effective(ident);
  if (!ent.ai) throw new HttpError(402, 'NO_AI', ent.expired ? 'Your plan has ended. Renew to switch AI back on.' : 'AI tools are part of the plans “with AI”. Upgrade to use them.');
  const st = await settings();
  const cfg = aiConfig();
  const images = Array.isArray(body.images) ? body.images.slice(0, 4) : [];
  const kind = images.length ? 'photo' : 'text';
  const credits = kind === 'photo' ? Number(st.photo_credits || 4) : 1;
  if (ent.credits_left < credits) throw new HttpError(402, 'NO_CREDITS', `You've used all your AI credits for this month (${ent.credits_total}). AI comes back on the 1st of next month.`, { credits_left: ent.credits_left });
  const prompt = String(body.prompt || '').slice(0, 60000), system = body.system ? String(body.system).slice(0, 20000) : '';
  if (!prompt) throw new HttpError(400, 'EMPTY', 'Nothing to ask.');
  const maxTokens = Math.min(Number(body.maxTokens) || 4096, 8192);
  const model = cfg.models[kind];
  const price = priceFor(cfg.provider === 'mock' ? 'mock-' + kind : model, st);
  const estIn = Math.ceil((prompt.length + system.length) / 3) + images.length * 1800;
  const worst = costOf(price, estIn, maxTokens);
  // 1) global monthly cap (lower of env and admin setting)
  const caps = [cfg.envCap, Number(st.ai_cap_usd)].filter(x => x != null && !isNaN(x));
  const cap = caps.length ? Math.min(...caps) : 0;
  const spent = await spendThisMonth();
  if (spent + worst > cap) throw new HttpError(503, 'CAP', 'AI is paused for everyone until next month (monthly AI budget reached).');
  // 2) this student's AI cost may never pass a share of what they paid for AI
  const planRow = await one('select * from kms.plans where id=$1', [ent.plan]);
  if (planRow && planRow.id !== 'tutor' && planRow.id !== 'free') {   // trial accounts are limited by their 200 credits + the global cap
    const aiRevenueUsd = (planRow.ai_price_pkr - planRow.price_pkr) * (ent.group_discount ? (100 - Number(st.group_discount_pct || 0)) / 100 : 1) / Number(st.usd_to_pkr || 280);
    const ceiling = aiRevenueUsd * Number(st.user_cost_ceiling_pct || 80) / 100;
    if ((ent.cost_usd_month || 0) + worst > ceiling) throw new HttpError(402, 'NO_CREDITS', 'You have reached this month’s AI limit for your plan. AI comes back on the 1st of next month.');
  }
  const r = await callProvider(cfg, model, { prompt, system, images, json: !!body.json, temperature: body.temperature, maxTokens });
  const cost = costOf(price, r.tin, r.tout);
  await q('insert into kms.ai_usage(user_id,month,provider,model,kind,credits,in_tokens,out_tokens,cost_usd,plan) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
    [ident.user.id, monthKey(), cfg.provider, cfg.provider === 'mock' ? 'mock-' + kind : model, kind, credits, r.tin, r.tout, cost, ent.plan]);
  if (!r.text) throw new HttpError(502, 'EMPTY', 'The AI returned an empty answer. Please try again.');
  return { ok: true, text: r.text, provider: cfg.provider, model, credits_used: credits, credits_left: ent.credits_left - credits };
}
