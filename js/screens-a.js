const SCREENS = {};
const WS = { items: [] };
SCREENS.home = (root) => {
  const s = S.store.settings || {};
  root.append(h("h1", {}, greetingText()), h("p", { class: "sub" }, "What would you like to do today? Click a big button to start."));
  const T = (id, ico, col, title, desc) => h("button", { class: "tile", onclick: () => go(id) }, h("div", { class: "ti", style: { background: col } }, ico), h("b", {}, title), h("span", {}, desc));
  root.append(h("h2", {}, "Teach & prepare"), h(
    "div",
    { class: "tiles" },
    T("papers", "📄", "#5b5bf0", "Past paper questions", "Type a topic → get every AQA question on it (2017–2025), with mark schemes."),
    T("explain", "🧠", "#8a5cf6", "Explain a topic", "Stuck on a topic? Get a simple step-by-step explanation + YouTube videos."),
    T("solve", "✅", "#17a673", "Solve a question", "Type it or upload a photo. Explained simply, every step shown."),
    T("practice", "✏️", "#ff6b8b", "Make practice questions", "Fresh exam-style questions with answers, for any topic."),
    T("notes", "🎬", "#f59e0b", "Notes → animated slides", "Turn rough notes into colourful animated slides for class."),
    T("insights", "🔍", "#0ea5e9", "Examiner reports", "Common mistakes students make, by topic and by year."),
    T("tips", "💡", "#16b3a6", "Teaching tips", "Ideas, methods and activities for teaching each topic.")
  ), h("h2", {}, "Plan & organise"), h(
    "div",
    { class: "tiles" },
    T("topicplan", "🗺️", "#e11d48", "Plan one topic", "Detailed lesson-by-lesson plan for a topic, e.g. quadratic graphs."),
    T("planner", "📅", "#9333ea", "Plan the whole course", "Tell me what is left + how much time → a day-by-day plan."),
    T("calendar", "🗓️", "#0891b2", "My timetable", "Class timetable you can share with students (calendar file / PDF)."),
    T("calc", "🧮", "#334155", "Calculator", "Scientific calculator with fractions, degrees and standard form.")
  ));
  const n = S.papers.filter((p) => p.files && p.files.QP).length;
  root.append(h("div", { class: "card", style: { marginTop: "20px" } }, h("b", {}, "📦 Saved in the app: "), `${n} question papers, ${S.allQuestions.length} individual questions, ${S.papers.filter((p) => p.files && p.files.MS).length} mark schemes, ${S.data.papers.reports.length} examiner reports and ${S.data.papers.snapshots.length} results-snapshot notes, plus the full AQA 8300 specification (${S.data.spec.spec.length} content points, ${S.units.length} teaching topics).`));
};
function paperOk(p, f) {
  if (!p) return false;
  if (f.source === "original" && !isOriginal(p)) return false;
  if (f.source === "aqa" && isOriginal(p)) return false;
  if (f.tier !== "B" && p.tier[0] !== f.tier) return false;
  if (f.paper !== "any" && p.paper !== f.paper) return false;
  if (p.year < f.from || p.year > f.to) return false;
  return true;
}
function questionCard(q, opts = {}) {
  if (isOriginal(q) && typeof originalCard === "function") return originalCard(q, opts);
  const p = S.paperById[q.paper];
  const card = h("div", { class: "card qcard" });
  const ex = h("div", { class: "examiner hidden" }, q.examiner || "No examiner comment saved for this question.");
  const inWS = () => WS.items.some((x) => x.id === q.id);
  const wsBtn = h("button", { class: "btn line sm", onclick: () => {
    if (inWS()) WS.items = WS.items.filter((x) => x.id !== q.id);
    else WS.items.push(q);
    wsBtn.textContent = inWS() ? "✓ In worksheet" : "＋ Add to worksheet";
    updateWS();
  } }, inWS() ? "✓ In worksheet" : "＋ Add to worksheet");
  card.append(
    h(
      "div",
      { class: "qhead" },
      h(
        "div",
        {},
        h("b", {}, `Question ${q.n}`),
        " · ",
        h("span", { class: "muted" }, paperLabel(p)),
        " ",
        h("span", { class: "tag " + (p ? p.tier[0] : "") }, p ? p.tier : ""),
        p && p.calculator === false ? h("span", { class: "tag" }, "non-calculator") : h("span", { class: "tag" }, "calculator"),
        q.marks ? h("span", { class: "tag y" }, q.marks + " marks") : null,
        opts.extra ? h("span", { class: "tag H" }, opts.extra) : null
      ),
      h(
        "div",
        { class: "qbtns" },
        p && p.files.MS ? h("button", { class: "btn ghost sm", onclick: () => api.openPdf(p.files.MS, q.ms_page) }, "📝 Mark scheme" + (q.ms_page ? " (p." + q.ms_page + ")" : "")) : h("span", { class: "muted small" }, "no mark scheme"),
        q.examiner ? h("button", { class: "btn ghost sm", onclick: () => ex.classList.toggle("hidden") }, "🔍 Examiner says") : null,
        p && p.files.QP ? h("button", { class: "btn line sm", onclick: () => api.openPdf(p.files.QP, q.qp_page) }, "Open paper") : null,
        h("button", { class: "btn line sm", onclick: () => solveFromQuestion(q) }, "✅ Solve with AI"),
        wsBtn
      )
    ),
    h("div", { class: "chips" }, (q.units || []).map((id) => S.unitById[id] ? h("span", { class: "tag" }, S.unitById[id].title) : null))
  );
  for (const im of q.images || []) card.append(h("img", { class: "qimg", src: imgSrc(im), loading: "lazy" }));
  if (!(q.images || []).length && q.text) card.append(h("pre", { style: { whiteSpace: "pre-wrap", fontFamily: "inherit" } }, q.text));
  card.append(ex);
  return card;
}
function imgSrc(f) {
  return /^file:|^data:|^blob:/.test(f) ? f : /^original\//.test(f) ? "data/" + f : "data/qimg/" + f;
}
function updateWS() {
  const b = $("#ws-bar");
  if (!b) return;
  b.classList.toggle("hidden", !WS.items.length);
  $("#ws-count").textContent = WS.items.length;
}
async function exportWorksheet() {
  if (!WS.items.length) return;
  const nO = WS.items.filter(isOriginal).length, nA = WS.items.length - nO;
  let body = '<p class="muted">' + [nA ? "Questions marked with a paper series are taken from AQA GCSE Mathematics 8300 past papers. © AQA. For private tutoring use." : "", nO ? "Original Mock questions © " + BRAND.name + " — independent practice material written in the style of AQA GCSE Mathematics (8300); not produced or endorsed by AQA." : ""].filter(Boolean).join(" ") + "</p>";
  WS.items.forEach((q, i) => {
    const p = S.paperById[q.paper];
    body += `<div style="break-inside:avoid;margin:14px 0"><h3>Q${i + 1}. <span class="muted small">(${esc(paperLabel(p))}, question ${q.n}, ${q.marks || "?"} mark${q.marks === 1 ? "" : "s"})</span></h3>${(q.images || []).map((im) => `<img class="qimg" src="${imgSrc(im)}" style="max-width:100%">`).join("")}</div>`;
  });
  body += '<div style="page-break-before:always"><h2>Answer references (mark schemes)</h2><table class="t"><tr><th>#</th><th>Paper</th><th>Question</th><th>Mark scheme page</th><th>Answer (originals)</th></tr>' + WS.items.map((q, i) => `<tr><td>${i + 1}</td><td>${esc(paperLabel(S.paperById[q.paper]))}</td><td>${q.n}</td><td>${q.ms_page || "-"}</td><td>${isOriginal(q) ? esc(q.answer) : ""}</td></tr>`).join("") + "</table></div>";
  await exportHtmlPdf("Practice worksheet", body, "worksheet.pdf");
}
SCREENS.papers = (root) => {
  const student = S.edition === "student";
  const st = S.paperState = S.paperState || { q: "", tier: "B", paper: "any", from: 2017, to: 2026, extras: true, source: student ? "original" : "aqa", band: "any" };
  root.append(h("h1", {}, student ? "📄 Exam questions by topic" : "📄 AQA original papers"), h("p", { class: "sub" }, student ? "Type a topic and press Search. You get every matching original exam-style question, with a hint, a full worked solution and the mark scheme." : "The real AQA GCSE Maths 8300 past papers (2017–2025): search by topic, or browse paper by paper. “Source” can also mix in the AQA-style papers."));
  if (!student && typeof categoryBar === "function") root.append(categoryBar("aqa"));
  const pick = unitPicker({ value: st.q });
  const tierS = h("select", {}, [["B", "Both tiers"], ["F", "Foundation"], ["H", "Higher"]].map(([v, l]) => h("option", { value: v, selected: st.tier === v }, l)));
  const paperS = h("select", {}, [["any", "Any paper"], ["1", "Paper 1 (non-calc)"], ["2", "Paper 2 (calc)"], ["3", "Paper 3 (calc)"]].map(([v, l]) => h("option", { value: v, selected: st.paper === v }, l)));
  const fromS = h("select", {}, [2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026].map((y) => h("option", { value: y, selected: st.from === y }, y)));
  const toS = h("select", {}, [2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026].map((y) => h("option", { value: y, selected: st.to === y }, y)));
  const extrasC = h("input", { type: "checkbox", checked: st.extras });
  const sourceS = h("select", {}, [["all", "All questions"], ["original", "📝 Original bank only"], ["aqa", "AQA past papers only"]].map(([v, l]) => h("option", { value: v, selected: st.source === v }, l)));
  const bandS = h("select", {}, [["any", "Any difficulty"], ["1–2", gradeDiffLabel("1–2")], ["3", gradeDiffLabel("3")], ["4–5", gradeDiffLabel("4–5")], ["6–7", gradeDiffLabel("6–7")], ["8–9", gradeDiffLabel("8–9")]].map(([v, l]) => h("option", { value: v, selected: st.band === v }, l)));
  const out = h("div", {});
  const run = () => {
    Object.assign(st, { q: pick.get(), tier: tierS.value, paper: paperS.value, from: +fromS.value, to: +toS.value, extras: extrasC.checked, source: student ? "original" : sourceS.value, band: bandS.value });
    out.innerHTML = "";
    if (!st.q) {
      out.append(h("div", { class: "muted" }, "Type a topic above, for example “circle theorems”, “quadratic graphs”, “ratio”, “A13” or “histograms”."));
      return;
    }
    const sub = findSubtopic(st.q);
    const units = sub ? [] : pick.units();
    const words = normQ(st.q).split(" ").filter((w) => w.length > 3);
    const f = st;
    let main = [], extra = [];
    const ids = new Set(units.map((u) => u.id));
    const kw = units.flatMap((u) => u.keywords.map((k) => {
      try {
        return new RegExp(k, "i");
      } catch (e) {
        return null;
      }
    }).filter(Boolean));
    for (const q of S.allQuestions) {
      const p = S.paperById[q.paper];
      if (!p) continue;
      if (f.source === "original" && !isOriginal(q) || f.source === "aqa" && isOriginal(q)) continue;
      if (f.band !== "any" && (!isOriginal(q) || q.grade_band !== f.band)) continue;
      const tagged = sub ? (isOriginal(q) ? inSubtopic(q, sub) : sub.re.test(q.text || "")) : (q.units || []).some((u) => ids.has(u));
      const textHit = !tagged && (kw.length && kw.filter((r) => r.test(q.text)).length >= 2 || !units.length && words.length && words.every((w) => normQ(q.text).includes(w)));
      if (tagged && paperOk(p, f)) main.push(q);
      else if (f.extras && (tagged || textHit)) {
        const pp = { ...f, tier: "B", from: 2017, to: 2026, paper: "any", source: f.source };
        if (paperOk(p, pp)) extra.push({ q, why: tagged ? p.tier[0] !== f.tier && f.tier !== "B" ? p.tier === "Higher" ? "stretch: Higher tier" : "Foundation tier" : p.year < f.from || p.year > f.to ? "outside chosen years" : "other paper" : "related / mixed topic" });
      }
    }
    // AQA: newest first. Originals: after AQA, ordered by mock set, paper, question number — never by a fake year
    const sorter = (a, b) => {
      const qa = a.q || a, qb = b.q || b, pa = S.paperById[qa.paper], pb = S.paperById[qb.paper];
      const oa = isOriginal(pa), ob = isOriginal(pb);
      if (oa !== ob) return oa ? 1 : -1;
      if (oa) return pa.set - pb.set || pa.paper.localeCompare(pb.paper) || qa.n - qb.n;
      return pb.year - pa.year || (pb.series > pa.series ? 1 : -1) || qa.n - qb.n;
    };
    main.sort(sorter);
    extra.sort(sorter);
    // Originals: within each difficulty band, mix sub-types instead of grouping by mock set
    const mix = (arr) => {
      const orig = arr.filter((x) => isOriginal((x.q || x).paper));
      if (orig.length < 2) return arr;
      const mixed = interleaveSubtypes(orig.map((x) => x.q || x));
      const wrap = arr.length && arr[0].q ? (q) => ({ q }) : (q) => q;
      const byId = new Map(orig.map((x) => [(x.q || x).id, x]));
      let i = 0;
      return arr.map((x) => isOriginal((x.q || x).paper) ? byId.get(mixed[i++].id) : x);
    };
    main = mix(main);
    extra = mix(extra);
    out.append(h(
      "div",
      { class: "card" },
      units.length ? h("div", {}, h("b", {}, "Matched topics: "), units.map((u) => h("span", { class: "tag " + (u.tier === "H" ? "H" : "F") }, u.title + " (" + u.refs.join(", ") + ")"))) : h("div", {}, "No exact topic matched — showing questions whose wording matches your search."),
      h("div", { style: { marginTop: "6px" } }, h("b", {}, main.length), " questions found", f.extras ? [" + ", h("b", {}, extra.length), " extra practice questions (other tier, other years or related topics) at the bottom."] : "."),
      units[0] ? h("div", { class: "row", style: { marginTop: "10px" } }, h("button", { class: "btn ghost sm", onclick: () => {
        S.explainTopic = units[0].title;
        go("explain");
      } }, "🧠 Explain this topic"), h("button", { class: "btn ghost sm", onclick: () => {
        S.practiceTopic = units[0].title;
        go("practice");
      } }, "✏️ Make new practice questions"), h("button", { class: "btn ghost sm", onclick: () => {
        S.insightUnit = units[0].id;
        go("insights");
      } }, "🔍 Common mistakes")) : null
    ));
    const list = h("div", {});
    out.append(list);
    let shown = 0;
    const all = main.map((q) => ({ q })).concat([{ sep: true }], extra);
    const more = h("button", { class: "btn line", onclick: () => page() }, "Show more");
    function page() {
      const end = shown + 15;
      for (; shown < Math.min(end, all.length); shown++) {
        const it = all[shown];
        if (it.sep) {
          if (extra.length) list.append(h("h2", {}, "➕ Extra practice (out of your filters / syllabus stretch)"));
          continue;
        }
        list.append(questionCard(it.q, { extra: it.why }));
      }
      more.classList.toggle("hidden", shown >= all.length);
    }
    page();
    out.append(more);
    if (!main.length && !extra.length) out.append(h("div", { class: "muted" }, "Nothing found. Try a simpler word (e.g. “percentages”)."));
  };
  pick.input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") run();
  });
  const tabs = h("div", { class: "chips", style: { marginBottom: "12px" } });
  const searchView = h("div", {}, h(
    "div",
    { class: "card" },
    h("div", { class: "row" }, field("Topic", pick.el), h("button", { class: "btn big", onclick: run }, "🔎 Search")),
    h("div", { class: "row", style: { marginTop: "12px" } }, field("Tier", tierS), field("Paper", paperS), student ? null : field("Source", sourceS), field("Difficulty (GCSE grade)", bandS), student ? null : field("From year", fromS), student ? null : field("To year", toS), h("label", { class: "row", style: { gap: "6px", alignItems: "center", paddingBottom: "10px" } }, extrasC, "Include extra practice (other tier / related topics)"),
    h("div", { style: { marginTop: "8px" } }, h("b", { class: "small" }, "Or pick a sub-topic:"), subtopicChips((pickSub) => { pick.input.value = pickSub.name; run(); })))), out);
  const browseView = h("div", { class: "hidden" });
  tabs.append(
    h("button", { class: "chip on", onclick: (e) => {
      searchView.classList.remove("hidden");
      browseView.classList.add("hidden");
      $$(".chip", tabs).forEach((c) => c.classList.remove("on"));
      e.target.classList.add("on");
    } }, student ? "Search by topic" : "By topic"),
    h("button", { class: "chip", onclick: (e) => {
      browseView.classList.remove("hidden");
      searchView.classList.add("hidden");
      $$(".chip", tabs).forEach((c) => c.classList.remove("on"));
      e.target.classList.add("on");
      renderBrowse(browseView);
    } }, student ? "All mock papers" : "By paper (all papers & updates)")
  );
  root.append(
    tabs,
    searchView,
    browseView,
    h("div", { id: "ws-bar", class: "banner hidden", style: { position: "sticky", bottom: "0", marginTop: "10px" } }, h("div", {}, h("b", {}, "Worksheet: "), h("span", { id: "ws-count" }, "0"), " questions"), h("div", { class: "row" }, h("button", { class: "btn line", onclick: exportWorksheet }, "⬇️ Save worksheet as PDF"), h("button", { class: "btn line", onclick: () => {
      WS.items = [];
      updateWS();
      go("papers");
    } }, "Clear")))
  );
  updateWS();
  if (st.q) run();
};
function renderBrowse(root) {
  root.innerHTML = "";
  if (S.edition === "student" && typeof renderOriginalPapers === "function") {
    const box = h("div", {});
    renderOriginalPapers(box);
    root.append(box);
  }
  if (S.edition === "student") return;
  const series = {};
  for (const p of S.papers.filter((p) => !isOriginal(p))) {
    const k = p.year + " " + p.series;
    (series[k] = series[k] || []).push(p);
  }
  const keys = Object.keys(series).sort((a, b) => {
    const [ya, sa] = a.split(" "), [yb, sb] = b.split(" ");
    return yb - ya || (sb > sa ? 1 : -1);
  });
  const status = h("div", {});
  root.append(h(
    "div",
    { class: "card" },
    h("h3", {}, "🔄 Get newly published papers"),
    h("p", { class: "muted" }, "AQA puts papers on its website about a year after the exam (for example, November 2025 papers came out on 30 October 2026 and are already included here). Press this button any time you are online to download new ones automatically."),
    h("div", { class: "row" }, h("button", { class: "btn", onclick: () => checkNewPapers(status) }, "Check AQA for new papers"), h("button", { class: "btn line", onclick: () => importPaperPdf(status) }, "Add a paper PDF myself")),
    status
  ));
  const t = h("table", { class: "t" }, h("tr", {}, ["Series", "Paper", "Tier", "Questions", "Question paper", "Mark scheme", "Examiner report"].map((x) => h("th", {}, x))));
  for (const k of keys) for (const p of series[k].sort((a, b) => a.tier + a.paper > b.tier + b.paper ? 1 : -1)) {
    const B = (t2, l) => p.files[t2] ? h("button", { class: "btn ghost sm", onclick: () => api.openPdf(p.files[t2]) }, l) : h("span", { class: "muted small" }, "—");
    t.append(h("tr", {}, h("td", {}, k + (p.unsat ? " (unsat paper)" : "")), h("td", {}, "Paper " + p.paper), h("td", {}, p.tier), h("td", {}, p.questions || "—"), h("td", {}, B("QP", "Open")), h("td", {}, B("MS", "Open")), h("td", {}, B("WRE", "Open"))));
  }
  const snaps = [...new Set(S.data.papers.snapshots.map((s) => s.file))];
  root.append(
    h("div", { class: "card" }, h("h3", {}, "All papers saved in the app"), t),
    h("div", { class: "card" }, h("h3", {}, "AQA results snapshots (examiner insights published for newer series)"), h("div", { class: "row" }, snaps.map((f) => h("button", { class: "btn ghost sm", onclick: () => api.openPdf(f) }, f.replace("-results-snapshot.pdf", "").replace("-", " ")))))
  );
}
let pdfjs = null;
async function getPdfjs() {
  if (!pdfjs) {
    pdfjs = await import("../vendor/pdf.min.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("vendor/pdf.worker.min.mjs", location.href).href;
  }
  return pdfjs;
}
function tagText(text) {
  const t = text.replace(/−|–/g, "-").toLowerCase().replace(/^\s*circle\b/gm, " ").replace(/circle (your|the) answers?/g, " ");
  const sc = {};
  for (const u of S.units) {
    let s = 0;
    for (const k of u.keywords) {
      try {
        const n = (t.match(new RegExp(k, "gi")) || []).length;
        if (n) s += 1 + Math.min(n, 3) * 0.3;
      } catch (e) {
      }
    }
    if (s) sc[u.id] = s * (u.tier === "H" ? 1.5 : 1);
  }
  const mx = Math.max(0, ...Object.values(sc));
  return Object.entries(sc).filter(([k, v]) => v >= mx * 0.6).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k);
}
async function processPdfPaper(meta, status) {
  const lib = await getPdfjs();
  const b64 = await api.readExtraPdf(meta.file);
  const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const doc = await lib.getDocument({ data: bin }).promise;
  const starts = [];
  let cur = 0;
  const pageText = [];
  for (let pn = 2; pn <= doc.numPages; pn++) {
    const page = await doc.getPage(pn);
    const tc = await page.getTextContent();
    const vp = page.getViewport({ scale: 1 });
    const items = tc.items.map((it) => ({ s: it.str, x: it.transform[4], y: vp.height - it.transform[5] })).sort((a, b) => a.y - b.y || a.x - b.x);
    pageText[pn] = items;
    for (const it of items) {
      const m = it.s.match(/^\s*(\d{1,2})(\s|\(|$)/);
      if (m && it.x < 68 && it.y > 50 && it.y < 780 && +m[1] === cur + 1) {
        cur++;
        starts.push({ n: cur, pn, y: it.y - 14 });
      }
    }
  }
  const qs = [];
  for (let i = 0; i < starts.length; i++) {
    const s = starts[i], e = starts[i + 1] || { pn: doc.numPages, y: 800 };
    const imgs = [];
    let text = "";
    for (let pn = s.pn; pn <= Math.min(e.pn, s.pn + 3); pn++) {
      const y0 = pn === s.pn ? s.y : 58, y1 = pn === e.pn ? e.y : 782;
      if (y1 - y0 < 20) continue;
      const its = (pageText[pn] || []).filter((it) => it.y >= y0 && it.y <= y1);
      const tx = its.map((it) => it.s).join(" ");
      if (/Turn over for the next question|There are no questions printed/i.test(tx) && tx.length < 200) continue;
      text += tx + "\n";
      const page = await doc.getPage(pn);
      const scale = 1.35;
      const vp = page.getViewport({ scale });
      const c = document.createElement("canvas");
      c.width = vp.width;
      c.height = vp.height;
      await page.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
      const crop = document.createElement("canvas");
      crop.width = (548 - 30) * scale;
      crop.height = (y1 - y0) * scale;
      crop.getContext("2d").drawImage(c, 30 * scale, y0 * scale, crop.width, crop.height, 0, 0, crop.width, crop.height);
      const name = meta.file.replace(".pdf", "") + `-q${s.n}-${imgs.length}.png`;
      imgs.push(await api.saveImage(name, crop.toDataURL("image/png").split(",")[1]));
    }
    const marks = (text.match(/\[(\d+) marks?\]/g) || []).reduce((a, m) => a + +m.match(/\d+/)[0], 0);
    qs.push({ id: meta.pid + "-q" + s.n, paper: meta.pid, n: s.n, marks, units: tagText(text), text: text.slice(0, 1500), images: imgs, qp_page: s.pn, ms_page: null, examiner: "", mistakes: [] });
    status && (status.textContent = `Reading ${meta.pid}: question ${s.n}…`);
  }
  return qs;
}
async function checkNewPapers(status) {
  status.innerHTML = "";
  status.append(h("div", { class: "loading" }, h("span", { class: "spinner" }), "Checking aqa.org.uk…"));
  const prog = h("div", { class: "muted small" });
  status.append(prog);
  api.onPapersProgress((m) => prog.textContent = m);
  const r = await api.checkNewPapers();
  if (!r.ok) {
    status.innerHTML = "";
    status.append(r.url ? h("div", { class: "banner warn" }, h("div", {}, r.error), h("button", { class: "btn line", onclick: () => api.openUrl(r.url) }, "Open AQA papers page ↗")) : errorBox(r));
    return;
  }
  if (!r.downloaded.length) {
    status.innerHTML = "";
    status.append(h("div", { class: "okbox" }, `You already have everything AQA has published (${r.totalOnSite} files checked).`));
    return;
  }
  const extra = S.data.extra;
  extra.papers = extra.papers || [];
  extra.questions = extra.questions || [];
  const groups = {};
  for (const it of r.downloaded) {
    const pid = `${it.year}-${it.series.toLowerCase()}-${it.comp}`;
    (groups[pid] = groups[pid] || { pid, it, files: {} }).files[it.type] = it.file;
  }
  for (const g of Object.values(groups)) {
    let p = S.paperById[g.pid];
    if (!p) {
      p = { id: g.pid, year: g.it.year, series: g.it.series, paper: g.it.comp[0], tier: g.it.comp[1] === "H" ? "Higher" : "Foundation", component: "8300/" + g.it.comp, calculator: g.it.comp[0] !== "1", files: {}, source: { all: "aqa.org.uk (downloaded in app)" } };
      extra.papers.push(p);
      S.papers.push(p);
      S.paperById[p.id] = p;
    }
    Object.assign(p.files, g.files);
    if (g.files.QP) {
      try {
        const qs = await processPdfPaper({ file: g.files.QP, pid: g.pid }, prog);
        extra.questions = extra.questions.filter((q) => q.paper !== g.pid).concat(qs);
        p.questions = qs.length;
      } catch (e) {
        console.error(e);
      }
    }
  }
  await api.saveExtra(extra);
  S.allQuestions = S.data.questions.concat(S.originalQuestions || [], extra.questions);
  status.innerHTML = "";
  status.append(h("div", { class: "okbox" }, `Downloaded ${r.downloaded.length} new files: ` + r.downloaded.map((x) => x.title).join("; ")));
}
async function importPaperPdf(status) {
  const files = await api.importPdf();
  if (!files.length) return;
  const extra = S.data.extra;
  extra.papers = extra.papers || [];
  extra.questions = extra.questions || [];
  for (const f of files) {
    const m = f.original.match(/(20\d\d).*?(jun|nov)/i) || [];
    const c = f.original.match(/([123])\s*([FH])/i) || [];
    const pid = "import-" + uid();
    const p = { id: pid, year: +(m[1] || (/* @__PURE__ */ new Date()).getFullYear()), series: (m[2] || "").toLowerCase() === "nov" ? "November" : "June", paper: c[1] || "1", tier: (c[2] || "H").toUpperCase() === "F" ? "Foundation" : "Higher", calculator: (c[1] || "1") !== "1", files: { QP: f.file }, source: { QP: "added by you: " + f.original } };
    extra.papers.push(p);
    S.papers.push(p);
    S.paperById[pid] = p;
    status.textContent = "Reading " + f.original + "…";
    try {
      const qs = await processPdfPaper({ file: f.file, pid }, status);
      extra.questions.push(...qs);
      p.questions = qs.length;
    } catch (e) {
      toast("Could not split that PDF into questions, but it is saved.", "bad");
    }
  }
  await api.saveExtra(extra);
  S.allQuestions = S.data.questions.concat(S.originalQuestions || [], extra.questions);
  status.innerHTML = "";
  status.append(h("div", { class: "okbox" }, "Added " + files.length + " PDF(s). Their questions now appear in topic search."));
}
SCREENS.insights = (root) => {
  root.append(h("h1", {}, "🔍 Examiner reports: common mistakes"), h("p", { class: "sub" }, "What AQA examiners said students got wrong — pick a topic, or pick an exam series."));
  const tabs = h("div", { class: "chips", style: { marginBottom: "12px" } });
  const body = h("div", {});
  const mk = (l, f) => h("button", { class: "chip", onclick: (e) => {
    $$(".chip", tabs).forEach((c) => c.classList.remove("on"));
    e.target.classList.add("on");
    body.innerHTML = "";
    f(body);
  } }, l);
  tabs.append(mk("By topic", byTopic), mk("By year / exam series", byYear));
  root.append(tabs, body);
  tabs.firstChild.click();
  function byTopic(b) {
    const pick = unitPicker({ value: S.insightUnit ? S.unitById[S.insightUnit].title : "" });
    const out = h("div", {});
    const run = () => {
      const us = pick.units();
      out.innerHTML = "";
      if (!us.length) {
        out.append(h("div", { class: "muted" }, "Type a topic and press Show."));
        return;
      }
      const u = us[0];
      S.insightUnit = u.id;
      const rows = [];
      for (const q of S.allQuestions) if (!isOriginal(q) && (q.units || []).includes(u.id) && (q.mistakes || []).length) rows.push(q);
      const snaps = S.data.papers.snapshots.filter((s) => (s.units || []).includes(u.id) && !rows.some((q) => q.paper === s.paper && q.n === s.n));
      const byY = {};
      rows.forEach((q) => {
        const p = S.paperById[q.paper];
        const k = p.year + " " + p.series;
        (byY[k] = byY[k] || []).push(q);
      });
      snaps.forEach((s) => {
        const k = s.year + " " + s.series;
        (byY[k] = byY[k] || []).push({ snap: s });
      });
      const aiOut = h("div", {});
      out.append(h(
        "div",
        { class: "card" },
        h("h2", { style: { marginTop: 0 } }, u.title),
        h("div", {}, u.refs.map((r) => h("span", { class: "tag" }, r))),
        h("h3", {}, "Typical misconceptions (teacher knowledge)"),
        h("ul", {}, u.misconceptions.map((m) => h("li", {}, m))),
        h("div", { class: "muted" }, `${rows.length + snaps.length} examiner comments found across ${Object.keys(byY).length} exam series.`),
        h("div", { class: "row", style: { marginTop: "10px" } }, h("button", { class: "btn", onclick: async () => {
          const sample = rows.slice(0, 40).map((q) => {
            const p = S.paperById[q.paper];
            return `- ${p.series} ${p.year} ${p.tier} P${p.paper} Q${q.n}: ${q.mistakes.slice(0, 2).join(" ")}`;
          }).concat(snaps.slice(0, 10).map((s) => `- ${s.series} ${s.year} ${s.paper} Q${s.n}: ${s.text.slice(0, 300)}`)).join("\n");
          const t = await askAI({ system: aqaSystem(), prompt: `${unitContext(u)}

Here are real AQA examiner-report comments about questions on this topic:
${sample}

Write a short teacher briefing in markdown: 1) "Top 5 mistakes students make" (each with a one-line fix), 2) "How it changed over the years" (trend by year if visible), 3) "What to drill before the exam" (5 bullet points). Be concise and practical.` }, aiOut);
          if (t) {
            aiOut.innerHTML = "";
            aiOut.append(h("div", { class: "card" }, md(t)));
          }
        } }, "✨ Summarise these mistakes with AI"))
      ), aiOut);
      for (const k of Object.keys(byY).sort((a, b2) => b2.localeCompare(a))) {
        const c = h("div", { class: "card" }, h("h3", { style: { marginTop: 0 } }, k));
        byY[k].forEach((q) => {
          if (q.snap) {
            c.append(h("div", { class: "examiner", style: { marginBottom: "8px" } }, h("b", {}, `${q.snap.paper} Q${q.snap.n}${q.snap.part} (AQA results snapshot): `), q.snap.text));
            return;
          }
          const p = S.paperById[q.paper];
          c.append(h("div", { class: "examiner", style: { marginBottom: "8px" } }, h("b", {}, `${p.tier} Paper ${p.paper}, Q${q.n}: `), q.mistakes.slice(0, 3).join(" "), " ", h("button", { class: "btn line sm", onclick: () => modal(questionCard(q)) }, "See question")));
        });
        out.append(c);
      }
    };
    pick.input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") run();
    });
    b.append(h("div", { class: "card row" }, field("Topic", pick.el), h("button", { class: "btn big", onclick: run }, "Show")), out);
    if (S.insightUnit) run();
  }
  function byYear(b) {
    const reps = S.data.papers.reports;
    const keys = [...new Set(reps.map((r) => r.year + " " + r.series).concat(S.data.papers.snapshots.map((s) => s.year + " " + s.series)))].sort((a, b2) => b2.localeCompare(a));
    const sel = h("select", {}, keys.map((k) => h("option", { value: k }, k)));
    const out = h("div", {});
    const run = () => {
      out.innerHTML = "";
      const [y, s] = sel.value.split(" ");
      const rs = reps.filter((r) => r.year == y && r.series === s).sort((a, b2) => a.component.localeCompare(b2.component));
      const topicCount = {};
      for (const q of S.allQuestions) {
        const p = S.paperById[q.paper];
        if (p && p.year == y && p.series === s && (q.mistakes || []).length) (q.units || []).forEach((u) => topicCount[u] = (topicCount[u] || 0) + 1);
      }
      const top = Object.entries(topicCount).sort((a, b2) => b2[1] - a[1]).slice(0, 12);
      if (top.length) out.append(h("div", { class: "card" }, h("h3", { style: { marginTop: 0 } }, "Topics with the most examiner comments this series"), h("div", { class: "chips" }, top.map(([u, n]) => h("button", { class: "chip", onclick: () => {
        S.insightUnit = u;
        go("insights");
      } }, `${S.unitById[u].title} (${n})`)))));
      for (const r of rs) {
        const c = h("div", { class: "card" }, h("div", { class: "qhead" }, h("h3", { style: { margin: 0 } }, `${r.component} — ${r.tier}`), S.paperById[r.paper] && S.paperById[r.paper].files.WRE ? h("button", { class: "btn ghost sm", onclick: () => api.openPdf(S.paperById[r.paper].files.WRE) }, "Open full report") : null));
        if (r.summary.general) c.append(h("p", {}, r.summary.general.slice(0, 700) + (r.summary.general.length > 700 ? "…" : "")));
        if (r.summary.excelled) c.append(h("div", { class: "cols" }, h("div", {}, h("b", { style: { color: "var(--ok)" } }, "👍 Students did well on"), h("ul", {}, r.summary.excelled.map((x) => h("li", {}, x)))), h("div", {}, h("b", { style: { color: "var(--bad)" } }, "👎 Students struggled with"), h("ul", {}, (r.summary.struggled || []).map((x) => h("li", {}, x))))));
        const qs = S.allQuestions.filter((q) => q.paper === r.paper && (q.mistakes || []).length);
        if (qs.length) {
          const d = h("details", {}, h("summary", {}, `Question-by-question mistakes (${qs.length})`));
          qs.forEach((q) => d.append(h("div", { class: "examiner", style: { margin: "6px 0" } }, h("b", {}, "Q" + q.n + ": "), q.mistakes.slice(0, 3).join(" "))));
          c.append(d);
        }
        out.append(c);
      }
      const sn = S.data.papers.snapshots.filter((x) => x.year == y && x.series === s);
      if (sn.length) {
        const c = h("div", { class: "card" }, h("h3", { style: { marginTop: 0 } }, "AQA results snapshot insights"), h("button", { class: "btn ghost sm", onclick: () => api.openPdf(sn[0].file) }, "Open snapshot PDF"));
        sn.forEach((x) => c.append(h("div", { class: "examiner", style: { margin: "6px 0" } }, h("b", {}, `Paper ${x.paper.split("-").pop()} Q${x.n}${x.part}: `), x.text)));
        out.append(c);
      }
      if (!rs.length && !sn.length) out.append(h("div", { class: "muted" }, "No report saved for this series."));
    };
    sel.addEventListener("change", run);
    b.append(h("div", { class: "card row" }, field("Exam series", sel)), out);
    run();
  }
};
