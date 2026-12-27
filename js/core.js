const S = { data: null, store: {}, screen: "home", units: [], unitById: {}, specByRef: {} };
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k === "html") e.innerHTML = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "style" && typeof v === "object") Object.assign(e.style, v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat(9)) {
    if (k == null || k === false) continue;
    e.append(k.nodeType ? k : document.createTextNode(String(k)));
  }
  return e;
}
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
function toast(msg, kind = "") {
  const t = h("div", { class: "toast " + kind }, msg);
  $("#toasts").append(t);
  setTimeout(() => t.remove(), kind === "bad" ? 7e3 : 3500);
}
function modal(content) {
  const m = $("#modal");
  const b = $("#modal-body");
  b.innerHTML = "";
  b.append(content);
  m.classList.remove("hidden");
}
function closeModal() {
  $("#modal").classList.add("hidden");
}
document.addEventListener("click", (e) => {
  if (e.target.id === "modal" || e.target.classList.contains("modal-x")) closeModal();
});
async function saveStore() {
  await api.storeSet(S.store);
}
function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}
const fmtDate = (d) => new Date(d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const isoDate = (d) => {
  const x = new Date(d);
  return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
};
function renderMath(el) {
  try {
    renderMathInElement(el, { delimiters: [{ left: "$$", right: "$$", display: true }, { left: "\\[", right: "\\]", display: true }, { left: "$", right: "$", display: false }, { left: "\\(", right: "\\)", display: false }], throwOnError: false });
  } catch (e) {
  }
}
function md(text) {
  const store = [];
  let t = String(text || "");
  t = t.replace(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\$([^\n$]+?)\$|\\\(([\s\S]+?)\\\)/g, (m) => {
    store.push(m);
    return "@@M" + (store.length - 1) + "@@";
  });
  let html = marked.parse(t, { breaks: true });
  html = html.replace(/@@M(\d+)@@/g, (m, i) => esc(store[+i]));
  const div = h("div", { class: "answer", html });
  renderMath(div);
  div.querySelectorAll("a").forEach((a) => a.addEventListener("click", (e) => {
    e.preventDefault();
    api.openUrl(a.href);
  }));
  return div;
}
function initData(d) {
  S.data = d;
  S.units = d.spec.units;
  S.units.forEach((u) => S.unitById[u.id] = u);
  d.spec.spec.forEach((s) => S.specByRef[s.ref] = s);
  S.edition = d.edition || "full";
  const og = d.originals || { papers: [], questions: [] };
  S.originalQuestions = og.questions;
  S.originalPapers = og.papers;
  S.allQuestions = d.questions.concat(og.questions, d.extra.questions || []);
  S.papers = d.papers.papers.concat(og.papers, d.extra.papers || []);
  S.paperById = {};
  S.papers.forEach((p) => S.paperById[p.id] = p);
  const marks = {};
  let tot = { F: 0, H: 0 };
  for (const q of d.questions.length ? d.questions : og.questions) {
    const p = S.paperById[q.paper];
    if (!p) continue;
    const t = p.tier[0];
    const n = (q.units || []).length || 1;
    for (const u of q.units || []) {
      marks[u] = marks[u] || { F: 0, H: 0 };
      marks[u][t] += (q.marks || 1) / n;
    }
    tot[t] += q.marks || 1;
  }
  S.units.forEach((u) => {
    const m = marks[u.id] || { F: 0, H: 0 };
    u.examShare = { F: tot.F ? m.F / tot.F : 0, H: tot.H ? m.H / tot.H : 0 };
  });
}
const STRAND_COLORS = { N: "#3b44a8", A: "#a5544a", R: "#3e7d74", G: "#9a6f22", P: "#6a4f9b", S: "#3c6e9a" };
function unitTierOk(u, tier) {
  return tier === "H" ? true : u.tier !== "H";
}
function unitHours(u, tier) {
  return tier === "H" ? u.hoursH || u.hoursF || 2 : u.hoursF || 0;
}
function normQ(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9²³ ]+/g, " ").replace(/\s+/g, " ").trim();
}
const SYN = { "quadratic graphs": ["A-quadgraphs"], "circle theorem": ["G-circletheorems"], "sohcahtoa": ["G-trig"], "trig": ["G-trig", "G-sinecos"], "pythag": ["G-pythag"], "bidmas": ["N-ops"], "bodmas": ["N-ops"], "hcf": ["N-factors"], "lcm": ["N-factors"], "nth term": ["A-sequences"], "histogram": ["S-cumfreq"], "box plot": ["S-cumfreq"], "venn": ["P-diagrams"], "tree diagram": ["P-tree"], "surd": ["N-surds"], "index": ["N-powers"], "indices": ["N-powers"], "simultaneous": ["A-simeq"], "inequalit": ["A-ineq"], "bound": ["N-bounds"], "compound interest": ["R-growth"], "speed": ["R-units"], "density": ["R-units"], "pressure": ["R-units"], "vector": ["G-vectors"], "sector": ["G-circles"], "arc": ["G-circles"], "cone": ["G-volume"], "sphere": ["G-volume"], "prism": ["G-volume"], "standard form": ["N-standard"], "percentage": ["R-percent"], "ratio": ["R-ratio"], "proportion": ["R-proportion"], "enlargement": ["G-transform"], "loci": ["G-construct"], "construction": ["G-construct"], "bearing": ["G-bearings"], "iteration": ["A-iteration"], "function": ["A-functions"], "completing the square": ["A-quadgraphs", "A-quadeq"], "quadratic formula": ["A-quadeq"], "factoris": ["A-expand"], "expand": ["A-expand"], "rearrang": ["A-formulae"], "subject": ["A-formulae"], "proof": ["A-proof"], "scatter": ["S-scatter"], "mean": ["S-averages"], "median": ["S-averages"], "cumulative": ["S-cumfreq"], "transformation": ["G-transform", "A-transform"], "gradient": ["A-linear"], "straight line": ["A-linear"], "y mx c": ["A-linear"], "recurring": ["N-fdp"], "fraction": ["N-fractions"], "decimal": ["N-fdp"], "prime": ["N-factors"], "area": ["G-area"], "volume": ["G-volume"], "angle": ["G-angles"], "polygon": ["G-angles"], "probability": ["P-basic", "P-tree", "P-diagrams"], "sine rule": ["G-sinecos"], "cosine rule": ["G-sinecos"], "similar": ["G-similar"], "congruen": ["G-similar"], "distance time": ["A-reallife"], "velocity": ["A-reallife"], "cubic": ["A-othergraphs"], "reciprocal": ["A-othergraphs"], "exponential": ["A-othergraphs", "R-growth"], "equation of a circle": ["A-circle"], "sequence": ["A-sequences"], "rounding": ["N-rounding"], "estimat": ["N-rounding"], "significant": ["N-rounding"], "error interval": ["N-bounds"], "negative number": ["N-place"], "place value": ["N-place"], "pie chart": ["S-charts"], "bar chart": ["S-charts"], "sampling": ["S-charts"] };
function findUnits(query) {
  const q = normQ(query);
  if (!q) return [];
  const m = q.match(/^([nargps])(\d{1,2})$/i);
  const scores = {};
  if (m) {
    const ref = m[1].toUpperCase() + m[2];
    S.units.forEach((u) => {
      if (u.refs.includes(ref)) scores[u.id] = 10;
    });
  }
  for (const [k, ids] of Object.entries(SYN)) if (q.includes(k) || k.length > 4 && k.includes(q) && q.length > 3) ids.forEach((id) => scores[id] = (scores[id] || 0) + 6);
  const words = q.split(" ").filter((w) => w.length > 2 && !["and", "the", "for", "gcse", "maths", "aqa", "higher", "foundation", "questions", "with"].includes(w));
  for (const u of S.units) {
    const title = normQ(u.title);
    let s = 0;
    if (title.includes(q)) s += 8;
    for (const w of words) {
      if (title.includes(w)) s += 3;
      else if (u.progression.join(" ").toLowerCase().includes(w)) s += 1;
    }
    for (const r of u.keywords) {
      try {
        if (new RegExp(r, "i").test(query)) s += 2;
      } catch (e) {
      }
    }
    if (s) scores[u.id] = (scores[u.id] || 0) + s;
  }
  const best = Math.max(0, ...Object.values(scores));
  return Object.entries(scores).filter(([k, v]) => v >= Math.max(3, best * 0.45)).sort((a, b) => b[1] - a[1]).map(([k]) => S.unitById[k]).slice(0, 4);
}
function unitPicker(opts = {}) {
  const id = "dl" + uid();
  const inp = h("input", { type: "search", list: id, placeholder: opts.placeholder || "Type a topic, e.g. quadratic graphs, circle theorems, A13…", class: "grow", style: { minWidth: "320px" }, value: opts.value || "" });
  const dl = h("datalist", { id }, S.units.map((u) => h("option", { value: u.title })));
  return { el: h("div", { class: "grow", style: { display: "flex" } }, inp, dl), input: inp, get: () => inp.value.trim(), units: () => findUnits(inp.value) };
}
function tierSelect(v) {
  return h("select", {}, h("option", { value: "H", selected: v !== "F" }, "Higher"), h("option", { value: "F", selected: v === "F" }, "Foundation"));
}
function field(label, input, hint) {
  return h("label", { class: "f" }, h("span", {}, label), input, hint ? h("span", { class: "hint" }, hint) : null);
}
function aiLocked() {
  return typeof AILock === "undefined" || !AILock.isUnlocked();
}
function aiReady() {
  if (aiLocked()) return false;
  const s = S.store.settings || {};
  return (s.provider || "gemini") === "gemini" ? !!s.geminiKey : !!s.xaiKey;
}
async function askAI(req, outEl, opts = {}) {
  if (aiLocked()) {
    if (outEl) {
      outEl.innerHTML = "";
      outEl.append(lockedBox());
    }
    return null;
  }
  if (!aiReady()) {
    if (outEl) {
      outEl.innerHTML = "";
      outEl.append(noKeyBox());
    }
    return null;
  }
  if (outEl) {
    outEl.innerHTML = "";
    outEl.append(h("div", { class: "loading" }, h("span", { class: "spinner" }), opts.loadingText || "Thinking… this usually takes 10–40 seconds."));
  }
  const r = await api.ai(req);
  if (!r.ok) {
    if (outEl) {
      outEl.innerHTML = "";
      outEl.append(errorBox(r));
    }
    return null;
  }
  if (r.usedFallback) toast("The main model was busy, so a lighter model (" + r.model + ") answered.", "");
  return r.text;
}
function lockedBox() {
  return h("div", { class: "banner warn" }, h("div", {}, h("b", {}, "🔒 AI tools are locked"), h("div", {}, "AI tools are part of the paid plan — ask your tutor for an unlock code.")), h("button", { class: "btn line", onclick: () => go("settings") }, "Enter unlock code"));
}
function noKeyBox() {
  return h("div", { class: "banner warn" }, h("div", {}, h("b", {}, "AI is not set up yet"), h("div", {}, "No AI key is saved on this device yet. Add it in Settings.")), h("button", { class: "btn line", onclick: () => go("settings") }, "Open Settings"));
}
function errorBox(r) {
  if (r.code === "LOCKED") return lockedBox();
  const tips = { RATE_LIMIT: "Tip: the AI has a usage limit per minute. Waiting 60 seconds almost always fixes it.", OFFLINE: "AI features need internet. Everything else keeps working without internet once the site has loaded.", BAD_KEY: "", NO_KEY: "" };
  const box = h("div", { class: "err" }, h("b", {}, "😕 " + (r.error || "Something went wrong.")), tips[r.code] ? h("div", { class: "small", style: { marginTop: "6px" } }, tips[r.code]) : null);
  if (r.code === "BAD_KEY" || r.code === "NO_KEY" || r.code === "BAD_MODEL") box.append(h("div", { style: { marginTop: "8px" } }, h("button", { class: "btn sm", onclick: () => go("settings") }, "Open Settings")));
  return box;
}
function parseJSONLoose(text) {
  let t = String(text || "").trim();
  t = t.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try {
    return JSON.parse(t);
  } catch (e) {
  }
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a >= 0 && b > a) {
    try {
      return JSON.parse(t.slice(a, b + 1));
    } catch (e) {
    }
  }
  return null;
}
// Per-device name (Settings → "Your name"), stored in localStorage.
const LS_NAME = "nms.userName";
function tutorName() {
  try {
    return (localStorage.getItem(LS_NAME) || "").trim();
  } catch (e) {
    return "";
  }
}
function setTutorName(name) {
  name = String(name || "").trim().slice(0, 40);
  try {
    if (name) localStorage.setItem(LS_NAME, name);
    else localStorage.removeItem(LS_NAME);
  } catch (e) {
  }
  return name;
}
function greetingText() {
  const n = tutorName();
  return n ? "Hello " + n + " 👋" : "Hello 👋";
}
// who the AI is talking to: "the student" in the student edition, "the tutor" in the full edition
function who() {
  return S.edition === "student" ? "student" : "tutor";
}
function aqaSystem() {
  const helping = S.edition === "student" ? 'a GCSE student who is revising on their own (talk to them directly as "you")' : "an online maths tutor" + (tutorName() ? " called " + tutorName() : "");
  return `You are an expert, warm and encouraging AQA GCSE Mathematics (specification 8300) teacher and examiner helping ${helping}. Use UK English and UK maths conventions (e.g. "×", "÷", BIDMAS, "metres", "£"). Follow the AQA 8300 specification, its Foundation/Higher tier split, assessment objectives (AO1 use and apply standard techniques, AO2 reason/interpret/communicate, AO3 solve problems) and the AQA mark-scheme style (M = method marks, A = accuracy marks, B = independent marks). Write maths with LaTeX between $...$ (inline) or $$...$$ (display).`;
}
function unitContext(u, tier) {
  if (!u) return "";
  const refs = u.refs.map((r) => `${r}: ${S.specByRef[r] ? S.specByRef[r].text : ""}`).join("\n");
  return `Topic: ${u.title} (${u.tier === "H" ? "Higher tier only" : "both tiers"}). AQA 8300 spec references:
${refs}`;
}
function examinerMistakes(unitId, limit = 8) {
  const out = [];
  // real AQA examiner-report comments only — originals carry our own tips, never presented as examiner comments
  for (const q of S.allQuestions) if (!isOriginal(q) && (q.units || []).includes(unitId) && q.mistakes && q.mistakes.length) {
    const p = S.paperById[q.paper];
    out.push({ q, p, text: q.mistakes[0] });
  }
  out.sort((a, b) => (b.p ? b.p.year : 0) - (a.p ? a.p.year : 0));
  return out.slice(0, limit);
}
function isOriginal(x) {
  return !!x && (x.source === "original" || x.origin === "original");
}
function paperLabel(p) {
  if (!p) return "";
  if (isOriginal(p)) return p.label || `Original Mock Set ${p.set} · Paper ${p.paper}${p.tier[0]}`;
  return `${p.series} ${p.year}${p.unsat ? " (unsat)" : ""} · Paper ${p.paper}${p.tier[0]}`;
}
function imgSrc(f) {
  return /^file:|^data:|^blob:/.test(f) ? f : /^original\//.test(f) ? "data/" + f : "data/qimg/" + f;
}
function ytCard(v) {
  return h(
    "div",
    { class: "vid", onclick: () => api.openUrl("https://www.youtube.com/watch?v=" + v.id) },
    h("img", { src: `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`, alt: "", onerror: function() {
      this.style.visibility = "hidden";
    } }),
    h("div", {}, h("div", { class: "vt" }, v.title), h("div", { class: "muted small" }, [v.channel, v.length, v.views].filter(Boolean).join(" · ")), v.trusted ? h("span", { class: "tag F" }, "✓ trusted GCSE channel") : null)
  );
}
function videoPanel(u, extraQuery) {
  const box = h("div", {});
  const list = h("div", {});
  const cached = (S.data.videos[u.id] || {}).videos || [];
  const show = (vs) => {
    list.innerHTML = "";
    if (!vs.length) list.append(h("div", { class: "muted" }, "No videos saved yet — press “Find newest videos”."));
    vs.slice(0, 6).forEach((v) => list.append(ytCard(v)));
  };
  show(cached);
  const btn = h("button", { class: "btn ghost sm", onclick: async () => {
    if (window.IS_WEB) {
      api.openUrl("https://www.youtube.com/results?search_query=" + encodeURIComponent((extraQuery || u.title.split("(")[0]) + " GCSE maths AQA" + (u.tier === "H" ? " higher" : "")));
      return;
    }
    btn.disabled = true;
    btn.textContent = "Searching YouTube…";
    const r = await api.ytSearch((extraQuery || u.title.split("(")[0]) + " GCSE maths AQA" + (u.tier === "H" ? " higher" : ""));
    btn.disabled = false;
    btn.textContent = "🔄 Find newest videos";
    if (!r.ok) return toast(r.error, "bad");
    const T = ["corbettmaths", "maths genie", "1st class maths", "cognito", "gcse maths tutor", "save my exams", "justmaths", "mr barton", "hegarty", "mathsaurus", "dr frost", "maths kitchen", "mathswatch", "first class maths"];
    r.videos.forEach((v) => v.trusted = T.some((t) => v.channel.toLowerCase().includes(t)));
    r.videos.sort((a, b) => b.trusted - a.trusted);
    show(r.videos);
  } }, window.IS_WEB ? "🔄 Newest videos on YouTube ↗" : "🔄 Find newest videos");
  box.append(
    h("div", { class: "qhead" }, h("h3", {}, "▶️ YouTube videos"), btn),
    h("div", { class: "muted small" }, "Click a video to open it in a new tab."),
    list,
    h(
      "div",
      { class: "row", style: { marginTop: "6px" } },
      h("button", { class: "btn line sm", onclick: () => api.openUrl("https://www.youtube.com/results?search_query=" + encodeURIComponent("corbettmaths " + u.title.split("(")[0])) }, "Corbettmaths videos"),
      h("button", { class: "btn line sm", onclick: () => api.openUrl("https://www.youtube.com/results?search_query=" + encodeURIComponent("maths genie " + u.title.split("(")[0])) }, "Maths Genie videos")
    )
  );
  return box;
}
async function exportHtmlPdf(title, bodyHtml, name, landscape) {
  const css = await api.readAsset("renderer/styles.css");
  const base = new URL(".", location.href).href;
  bodyHtml = bodyHtml.replace(/src="(\.\.\/)?data\//g, 'src="' + base + "data/");
  const katexCss = `<link rel="stylesheet" href="${base}vendor/katex/katex.min.css">`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>${katexCss}<style>${css}
body{display:block;overflow:visible;background:#fff;padding:24px;font-size:13px}.btn,.qbtns{display:none!important}</style></head><body><h1>${esc(title)}</h1><div class="muted small">" + BRAND.name + " · AQA GCSE Mathematics 8300 · ${(/* @__PURE__ */ new Date()).toLocaleDateString("en-GB")}</div>${bodyHtml}</body></html>`;
  const f = await api.pdfFromHtml({ html, defaultName: name, landscape });
  if (f) toast("Saved: " + f, "ok");
}

// GCSE 1–9 grade bands = question difficulty (exam target grade), not school years.
const GRADE_DIFF = { "1–2": "Easiest (E–G)", "3": "Basic (D)", "4–5": "Medium (Pass / C)", "6–7": "Hard (B–A)", "8–9": "Hardest (A*)", "1–9": "All levels" };
const GRADE_TIP = "GCSE target grade (difficulty): 9 is hardest (A*), 4–5 is a pass (C), 1–3 is Foundation. Exam grades, not school years.";
function gradeDiffLabel(b) { return "Grade " + b + (GRADE_DIFF[b] ? " · " + GRADE_DIFF[b] : ""); }
