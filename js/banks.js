// ===== Original GCSE subject banks (accounts site only) =====
// One browser for every non-Maths subject. Subjects are grouped into screens (Science, English, …); each subject's
// original mock papers and questions come from /api/content/<group>/<subject>/…, so a student sees the full bank only
// when that subject is in their plan (tutors see everything); others get the free sample (Original Mock Set 1).
// Adding a subject: add it to GROUPS below (and to server/banks.mjs) and export its bank to data/<group>/<subject>/.
const Banks = (() => {
  const GROUPS = {
    science: { title: "Science", ico: "🔬", blurb: "Original AQA-style GCSE science mock papers. Biology (8461), Chemistry (8462) and Physics (8463): Paper 1 and Paper 2, Foundation and Higher, 100 marks each. Combined Science: Trilogy (8464): six papers (Biology, Chemistry and Physics Papers 1 and 2), Foundation and Higher, 70 marks and 1 hour 15 minutes each, Trilogy content only, with original cell, enzyme, quadrat, atomic-structure, dot-and-cross, electrolysis, rates, chromatography, circuit, I–V, velocity–time, wave and motor-effect figures, an original Physics equations sheet, worked calculations and 6-mark questions. Combined Science: Synergy (8465): four papers (Papers 1 and 2: Life and environmental sciences; Papers 3 and 4: Physical sciences), Foundation and Higher, 100 marks and 1 hour 45 minutes each, Synergy content only, with practical-focused Papers 2 and 4, original graphs, quadrat, Bohr, dot-and-cross, electrolysis, circuit, wave and motor-effect figures and an original Physics equations sheet. All with mark schemes, worked explanations, hints and common mistakes.",
      subjects: { biology: ["Biology", "🧬"], chemistry: ["Chemistry", "⚗️"], physics: ["Physics", "🧲"], "combined-trilogy": ["Combined Science: Trilogy", "🔬"], "combined-synergy": ["Combined Science: Synergy", "🧪"] } },
    english: { title: "English", ico: "📚", blurb: "Original AQA-style GCSE English Language (Papers 1 and 2, 80 marks each) and English Literature (Paper 1, 64 marks; Paper 2, 96 marks) mock papers — with level-based mark schemes, indicative content and Grade 8–9 model answers.",
      subjects: { "english-lang": ["English Language", "✍️"], "english-lit": ["English Literature", "📖"] } },
    computing: { title: "Computer Science", ico: "💻", blurb: "Original AQA-style GCSE Computer Science mock papers — Paper 1 (computational thinking and Python programming) and Paper 2 (computing concepts), 90 marks each — with point-based mark schemes, model code, worked explanations and Grade 8–9 stretch parts.",
      subjects: { "computer-science": ["Computer Science", "💻"] } },
    business: { title: "Business & Economics", ico: "💼", blurb: "Original AQA-style GCSE Business (8132) and Economics (8136) mock papers — Business: operations, HR, marketing and finance (90 marks, two case studies per paper); Economics: how markets work and how the economy works (80 marks, data-response extract per paper) — with mark schemes, levels of response, Grade 8–9 model answers, supply-and-demand diagrams and fully checked calculations.",
      subjects: { business: ["Business", "💼"], economics: ["Economics", "📈"] } },
    humanities: { title: "Humanities", ico: "🌍", blurb: "Original AQA-style GCSE History (8145), Geography (8035), Religious Studies A (8062) and Religious Studies B (8063) mock papers. History: Paper 1 (understanding the modern world – Germany 1890–1945 and Conflict and tension 1918–1939, 84 marks) and Paper 2 (shaping the nation – Health and the people and Elizabethan England, 84 marks), with interpretations by fictional historians, illustrative cartoons and sources, chronologies, 4-mark SPaG grids and Grade 8–9 model essays. Geography: — Paper 1 (living with the physical environment, 88 marks), Paper 2 (challenges in the human environment, 88 marks) and Paper 3 (geographical applications: issue evaluation and fieldwork, 76 marks) — with OS-style maps, climate graphs, hydrographs and population pyramids, level-marked 6- and 9-mark questions with SPaG grids, Grade 8–9 model answers and worked calculations. Religious Studies A: Paper 1 (Christianity and Islam beliefs and practices, 102 marks including 6 SPaG) and Paper 2 (thematic studies – relationships and families, religion and life, peace and conflict, crime and punishment, 99 marks including 3 SPaG), with KJV and Qur'an surah:ayah references, revision diagrams, 3-mark SPaG grids and two-sided Grade 8–9 model essays (Christianity and Islam). Religious Studies B is the Catholic course: Paper 1 (Catholic Christianity – creation, incarnation, the Triune God, redemption, Church and the Kingdom of God, eschatology; 99 marks including 3 SPaG) and Paper 2 (perspectives on faith – Judaism beliefs and practices, plus Theme A relationships and families and Theme C human rights and social justice; 102 marks including 6 SPaG), with verified Bible, Catechism, Vatican II and Talmud references and Grade 8–9 model essays.",
      subjects: { history: ["History", "📜"], geography: ["Geography", "🌍"], "religious-studies-a": ["Religious Studies A", "🕊️"], "religious-studies-b": ["Religious Studies B", "✝️"] } },
    social: { title: "Social Sciences", ico: "🧠", blurb: "Original AQA-style GCSE Psychology (8182), Sociology (8192) and Citizenship Studies (8100) mock papers. Psychology: Paper 1 (cognition and behaviour – memory, perception, development and research methods) and Paper 2 (social context and behaviour – social influence, language, thought and communication, brain and neuropsychology, psychological problems), 100 marks each in four 25-mark sections, with fictional research scenarios and data, original graphs, brain, synapse, illusion and multi-store model figures, worked research-methods calculations, AO1/AO2/AO3 levels for 6- and 9-mark questions and Grade 8–9 model answers. Sociology: Paper 1 (families and education) and Paper 2 (crime and deviance and social stratification), 100 marks each in two 50-mark sections, with fictional data Items and illustrative summaries of named research, original charts, research methods in context, full-mark answers for every point-marked question and two-sided Grade 8–9 model essays for every 12-mark question. Citizenship Studies: Paper 1 (active citizenship and politics and participation) and Paper 2 (life in modern Britain and rights and responsibilities), 80 marks each in two 40-mark sections, with fictional campaign case studies and data, original charts, a Bill flowchart, a court hierarchy and an international organisations chart, own-investigation questions with labelled example answers, full-mark answers for every point-marked question and two-sided Grade 8–9 model essays for every 8- and 12-mark question.",
      subjects: { psychology: ["Psychology", "🧠"], sociology: ["Sociology", "👥"], citizenship: ["Citizenship Studies", "🏛️"] } },
    statistics: { title: "Statistics", ico: "📊", blurb: "Original AQA-style GCSE Statistics (8382) mock papers — Paper 1 (collecting, processing, representing and analysing data; probability; the statistical enquiry cycle) and Paper 2 (time series, index numbers, rates, correlation, the binomial and Normal distributions, quality assurance and estimation), Foundation and Higher, calculator allowed, 80 marks each — with M/A/B mark schemes, worked solutions and Grade 8–9 stretch solutions on Higher.",
      subjects: { statistics: ["Statistics", "📊"] } },
    practical: { title: "Practical & PE", ico: "🏃", blurb: "Original AQA-style GCSE Physical Education (8582) mock papers — Paper 1 (the human body and movement in physical activity and sport: applied anatomy and physiology, movement analysis, physical training and use of data) and Paper 2 (socio-cultural influences and well-being: sports psychology, socio-cultural influences, health, fitness and well-being and use of data), 78 marks and 1 hour 15 minutes each — with fictional performers and data, original lever, muscle, spirometer, heart-rate, inverted-U and participation figures, worked heart-rate-zone, cardiac-output, BMI and data calculations, AO1/AO2/AO3 levels for every 6- and 9-mark question and Grade 8–9 model answers. Plus original AQA-style GCSE Design and Technology (8552) mock papers — one 2-hour, 100-mark written paper per set (Section A core technical principles, Section B specialist technical principles, Section C designing and making principles), calculator allowed — with fictional products, original gear-train, pulley, cam, lever, block-diagram, working-drawing, isometric, nesting and life-cycle figures, worked gear-ratio, mechanical-advantage, tolerance, waste, cost and scale calculations, AO3/AO4 levels for every 6-, 8- and 12-mark question and Grade 8–9 model answers. Plus original AQA-style GCSE Food Preparation and Nutrition (8585) mock papers — one 1 hour 45 minute, 100-mark written paper per set (Section A multiple choice, Section B structured and extended questions on nutrition and health, food science, food safety, food choice and food provenance) — with fictional people, recipes and businesses, original nutrition-label, Eatwell, thermometer, emulsion, gelatinisation, shortening and food-miles figures, worked nutrition, energy, scaling, cost and bacterial-growth calculations, AO1/AO2/AO4 levels for every 6-, 8- and 12-mark question and Grade 8–9 model answers.",
      subjects: { "physical-education": ["Physical Education", "🏃"], "design-technology": ["Design and Technology", "🛠️"], "food-nutrition": ["Food Preparation and Nutrition", "🍳"] } },
    arts: { title: "Arts & Media", ico: "🎭", blurb: "Original AQA-style GCSE Media Studies (8572), Drama (8261) and Art and Design (8201) mock papers. Media Studies: Paper 1 (Media One: Section A media language and representations, Section B media industries and audiences) and Paper 2 (Media Two: Section A television, Section B newspapers, online, social and participatory media and music videos), 84 marks and 1 hour 30 minutes each — with fictional brands, programmes, artists and audience figures, original advert, magazine-cover, front-page, film-poster, social-media, storyboard, ownership and audience-chart stimuli, worked audience, engagement and front-page calculations, checked UK regulator facts (Ofcom, IPSO, ASA, BBFC, PEGI) and media theories, AO1/AO2 levels for every 8-, 9-, 12- and 20-mark question and Grade 8–9 model answers. Drama: Component 1 (Understanding drama), 80 marks and 1 hour 45 minutes — Section A theatre roles and terminology (4 multiple-choice marks), Section B four questions on an original practice play extract with a shaded section and whole-play synopsis (44 marks), and Section C one 32-mark live theatre question chosen from three — with original stage-position grids, staging floor plans, lighting rigs, ground plans and costume sketches, checked stage-position and theatre-role facts, four-level AO3/AO4 mark schemes and Grade 8–9 model answers. Art and Design: Component 2-style Externally set assignments (Art, craft and design), 96 marks over a preparatory period and 10 hours of supervised time — seven original starting points per set and four 24-mark tasks (AO1 Develop, AO2 Refine, AO3 Record, AO4 Present) — with original composition grids, colour wheels, tonal scales, chiaroscuro, perspective, layout-grid, textile-repeat, orthographic and camera-exposure diagrams, checked colour, perspective, photography, printmaking, ceramics and textile facts, six-band AO1–AO4 mark schemes and illustrative Grade 8–9 responses.",
      subjects: { "media-studies": ["Media Studies", "🎬"], "drama": ["Drama", "🎭"], "art-design": ["Art & Design", "🎨"] } },
    languages: { title: "Languages", ico: "🌐", blurb: "Original AQA-style GCSE language mock papers for Urdu (8648), French (8658), Spanish (8698), German (8668) and Chinese (spoken Mandarin) (8673). Each language has Paper 3 Reading (Foundation 45 minutes, Higher 1 hour; 60 marks each — questions in English, questions in the target language where the specification sets them, and translation into English) and Paper 4 Writing (Foundation 1 hour, 50 marks; Higher 1 hour 15 minutes, 60 marks — photo card, short, medium and extended writing tasks and translation into the target language): ~40-, ~90- and ~150-word tasks for Urdu, French, Spanish and German, and for Chinese, counted in characters, a Section B translation into English (at least 35 characters Foundation / 50 Higher) with ~30-, ~75- and ~125-character writing tasks in Simplified characters. Every paper has answer keys, chunk-by-chunk translation grids, AQA-style writing grids and Grade 8–9 model answers with English meanings; Urdu is set right-to-left in Nastaliq.",
      subjects: { urdu: ["Urdu", "🇵🇰"], french: ["French", "🇫🇷"], spanish: ["Spanish", "🇪🇸"], german: ["German", "🇩🇪"], chinese: ["Chinese", "🇨🇳"] } },
  };
  const GROUP_OF = {}, NAMES = {}, ICON = {};
  for (const [g, G] of Object.entries(GROUPS)) for (const [s, [n, i]] of Object.entries(G.subjects)) { GROUP_OF[s] = g; NAMES[s] = n; ICON[s] = i; }
  const blankF = () => ({ unit: "", tier: "", band: "", ext: false, code: false, paper: "" });
  const st = { subject: {}, data: {}, tab: "papers", f: blankF(), limit: 20 };
  let ready = null;
  async function available(group) {
    if (!ready) ready = Account.apiJson("catalog").then((c) => c.subjects.filter((s) => NAMES[s.id] && s.available)).catch(() => []);
    const all = await ready;
    return group ? all.filter((s) => GROUP_OF[s.id] === group) : all;
  }
  async function load(subject) {
    if (!st.data[subject]) {
      const base = "content/" + GROUP_OF[subject] + "/" + subject + "/";
      const [papers, questions] = await Promise.all([Account.apiJson(base + "original_papers.json"), Account.apiJson(base + "original_questions.json")]);
      st.data[subject] = { meta: papers, papers: papers.papers || [], questions, byId: Object.fromEntries((papers.papers || []).map((p) => [p.id, p])), tiered: papers.tiered !== false, parts: papers.layout === "parts" };
    }
    return st.data[subject];
  }
  const full = (subject) => { const e = Account.me && Account.me.ent; return !!e && (e.role === "tutor" || (e.subjects || []).includes(subject)); };
  function unlockPrompt(subject) {
    modal(h("div", { class: "unlock-modal" }, h("h2", {}, "🔒 This is part of the full plan"), h("p", {}, `Unlock ${NAMES[subject]} to open every mock paper, mark scheme and question.`),
      h("div", { class: "row" }, h("button", { class: "btn", id: "sci-unlock-go", onclick: () => { closeModal(); Account._pre = subject; go("plans"); } }, "🔓 Unlock " + NAMES[subject]), h("button", { class: "btn ghost", onclick: closeModal }, "Not now"))));
  }
  function openFile(path, page, subject) {
    const w = window.open("", "_blank");
    return Account.apiFetch("file-url?path=" + encodeURIComponent(path)).then(async (r) => {
      const j = await r.json().catch(() => ({}));
      if (r.ok) { const u = j.url + (page ? "#page=" + page : ""); if (w) w.location.href = u; else location.href = u; return; }
      if (w) w.close();
      if (j.code === "LOCKED") unlockPrompt(subject); else toast(j.error || "Could not open the file.", "bad");
    });
  }
  // allow a small whitelist of formatting tags (and trace-table markup in Computer Science mark schemes); everything else stays escaped
  const html = (s) => esc(String(s == null ? "" : s)).replace(/&lt;(\/?)(b|i|br|sub|sup|p|ul|li|code|table|tr|td|th)\s*\/?&gt;/g, "<$1$2>").replace(/&lt;table class=&quot;qt trace&quot;&gt;/g, '<table class="qt trace">').replace(/&amp;(#x?[0-9a-f]+|[a-z]+);/gi, "&$1;")
    .replace(/&lt;(span|div) dir=&quot;rtl&quot; lang=&quot;ur&quot; class=&quot;ur&quot;&gt;/g, '<$1 dir="rtl" lang="ur" class="ur">')
    .replace(/&lt;span lang=&quot;zh-Hans&quot; class=&quot;zhs&quot;&gt;/g, '<span lang="zh-Hans" class="zhs">').replace(/&lt;div lang=&quot;zh-Hans&quot; class=&quot;zhb&quot;&gt;/g, '<div lang="zh-Hans" class="zhb">').replace(/&lt;\/(span|div)&gt;/g, "</$1>");
  function levelsBox(levels, title, marks) {
    return h("div", { class: "lvbox" }, title ? h("div", { class: "small", style: { fontWeight: "bold", margin: "6px 0 2px" } }, `${title} · ${marks} marks`) : null,
      [...levels].sort((a, b) => b.level - a.level).filter((l) => l.level > 0).map((l) => h("div", { class: "small", style: { margin: "4px 0" } }, h("b", {}, (l.min === l.max ? `${l.min} mark${l.min === 1 ? "" : "s"}` : `Level ${l.level} (${l.min}–${l.max} marks)`) + (l.title ? " · " + l.title : "") + ": "), l.desc)));
  }
  function msFig(pt, lab) {
    const tl = /data-kind="timeline"/.test(pt.ms_svg), rv = /data-kind="(pillars|articles|roots|acts|compare|balance|criteria|shield)"/.test(pt.ms_svg), ps = /data-kind="(bar|histogram|scatter|line|serial|distribution|brain|synapse|msm|ponzo|muller-lyer|necker)"/.test(pt.ms_svg);
    const cap = tl ? "Chronology of key dates" : rv ? "Revision diagram" : ps ? "Figure for the mark scheme" : "Model diagram";
    return h("tr", { class: "ms-fig" }, h("td", {}, lab), h("td", { colspan: 3 }, h("div", { class: "small", style: { fontWeight: "bold" } }, cap),
      h("img", { class: "ms-diagram", alt: tl || rv || ps ? cap : "Model supply and demand diagram", "data-kind": tl ? "timeline" : rv ? "revision" : ps ? "figure" : "diagram", src: "data:image/svg+xml;charset=utf-8," + encodeURIComponent(pt.ms_svg), style: { maxWidth: "100%", background: "#fff" } })));
  }
  function msTable(q, d) {
    const codes = !!(d && d.meta && d.meta.mark_codes);
    const t = h("table", { class: "t mst" }, h("tr", {}, h("th", {}, "Part"), h("th", {}, "Answer"), h("th", {}, "Mark"), h("th", {}, "Extra information")));
    for (const pt of q.parts) {
      const lab = pt.label ? (/^\d+(\.\d+)?$/.test(pt.label) ? pt.label : "(" + pt.label + ")") : "";
      const grids = pt.grids || (pt.levels ? [{ levels: pt.levels }] : null);
      if (grids) {
        const lv = h("div", {}, grids.map((g) => levelsBox(g.levels, g.title, g.marks)),
          h("div", { class: "small", style: { marginTop: "6px" } }, h("b", {}, "Indicative content")), h("ul", { class: "small" }, (pt.indicative || []).map((x) => h("li", { html: html(x) }))));
        t.append(h("tr", {}, h("td", {}, lab), h("td", { colspan: 2 }, lv), h("td", { class: "muted small" }, pt.stretch && pt.model_answer ? h("div", {}, h("span", { class: "tag H stretch" }, "Stretch · Grade 8–9")) : null, `Levels of response — ${pt.marks} marks` + (grids.length > 1 ? " (" + grids.map((g) => g.ao + " " + g.marks).join(" + ") + ")" : ""))));
        if (pt.ms_svg) t.append(msFig(pt, lab));
        if (pt.model_answer && pt.model_answer.length) t.append(h("tr", { class: "model-ans" }, h("td", {}, lab), h("td", { colspan: 3 }, h("div", { class: "small", style: { fontWeight: "bold" } }, "⭐ Grade 8–9 model answer"), h("div", { class: "model small" }, pt.model_answer.map((x) => h("p", { html: html(x) }))))));
        continue;
      }
      if (pt.ms_note) t.append(h("tr", {}, h("td", {}, lab), h("td", { colspan: 3, class: "small", html: html(pt.ms_note) })));
      pt.markscheme.forEach((r, i) => t.append(h("tr", {}, h("td", {}, lab), h("td", { html: html(r.answer) }), h("td", { class: "mk" }, codes ? String(r.mark) : String((/\d+/.exec(r.mark) || [""])[0])),
        h("td", { class: "muted small" }, i === 0 && pt.stretch ? h("span", { class: "tag H stretch" }, "Stretch · Grade 8–9") : null, h("span", { html: html(r.comment || "") })))));
      if (pt.ms_svg) t.append(msFig(pt, lab));
      if (pt.model_answer && pt.model_answer.length) t.append(h("tr", { class: "full-ans" }, h("td", {}, lab), h("td", { colspan: 3 }, h("div", { class: "small", style: { fontWeight: "bold" } }, "⭐ Full-mark answer"), h("div", { class: "model small" }, pt.model_answer.map((x) => h("p", { html: html(x) }))))));
      if (pt.stretch_solution && pt.stretch_solution.length) t.append(h("tr", { class: "stretch-sol" }, h("td", {}, lab), h("td", { colspan: 3 }, h("div", { class: "small", style: { fontWeight: "bold" } }, "⭐ Grade 8–9 stretch solution"), h("div", { class: "model small" }, pt.stretch_solution.map((x) => h("p", { html: html(x) }))))));
      if (pt.model) t.append(h("tr", { class: "model-code" }, h("td", {}, lab), h("td", { colspan: 3 }, h("div", { class: "small", style: { fontWeight: "bold" } }, "Model answer (one possible solution)"), h("pre", { class: "code" }, pt.model))));
    }
    return t;
  }
  // reading source with line numbers; lines inside the question's range are highlighted
  function sourceView(p, q) {
    const box = h("div", { class: "srcview" });
    for (const s of (p && p.sources) || []) {
      if (q.sources.length && !q.sources.includes(s.key)) continue;
      const hiOn = q.line_from && q.sources[0] === s.key;
      const lo = q.line_from || 0, hi = q.to_end ? s.lines.length : (q.line_to || 0);
      const numbered = s.numbered !== false;
      box.append(h("div", { class: "small", style: { fontWeight: "bold", marginTop: "8px" } }, s.label ? `${s.label}: ${s.title}` : `Source ${s.key}: ${s.title}`), h("p", { class: "small muted", html: html(s.intro) }),
        h("div", { class: "srclines" + (numbered ? "" : " poem") }, s.lines.map((l, i) => h("div", { class: "sl" + (hiOn && i + 1 >= lo && i + 1 <= hi ? " hl" : "") + (l.trim() ? "" : " gap") }, h("span", { class: "ln" }, numbered && (i + 1) % 5 === 0 ? String(i + 1) : ""), l))));
    }
    if (!box.children.length) box.append(h("p", { class: "muted small" }, p && p.locked ? "Unlock this subject to read the source." : "This question has no reading source."));
    return box;
  }
  function card(q, d, subject) {
    const p = d.byId[q.paper];
    const eng = !d.tiered && !d.parts;
    const c = h("div", { class: "card qcard orig sci-q" + (d.meta.rtl ? " rtl-" + (d.meta.lang || "ur") : "") + (d.meta.lang === "zh-Hans" ? " lang-zh" : ""), "data-qid": q.id });
    const panels = {};
    const panel = (key, title, build) => { const el = h("div", { class: "opanel hidden" }); panels[key] = { el, build, built: false, title }; return el; };
    const toggle = (key) => { const pn = panels[key]; if (!pn.built) { pn.el.append(h("div", { class: "opanel-h" }, pn.title), pn.build()); pn.built = true; } pn.el.classList.toggle("hidden"); };
    const src = (eng || d.meta.group === "arts") && q.sources && q.sources.length ? panel("src", "📖 Source" + (q.sources.length > 1 ? "s" : ""), () => sourceView(p, q)) : null;
    const hint = panel("hint", "💡 Hint", () => h("p", { html: html(q.hint) }));
    const sol = panel("sol", eng ? "🪜 How to answer" : "🪜 Worked explanation", () => h("ol", { class: "steps" }, q.solution.map((s) => h("li", { html: html(s) }))));
    const ms = panel("ms", "📝 Mark scheme", () => h("div", {}, msTable(q, d)));
    const model = eng && q.model ? panel("model", "⭐ " + (q.model_title || "Grade 8–9 model answer"), () => h("div", { class: "model" }, q.model.map((x) => h("p", { html: html(x) })),
      q.model2 ? h("div", {}, h("div", { class: "opanel-h", style: { marginTop: "10px" } }, "⭐ " + q.model2_title), q.model2.map((x) => h("p", { html: html(x) }))) : null)) : null;
    const pModels = d.parts ? q.parts.filter((x) => x.model_answer && x.model_answer.length) : [];
    const pmodel = pModels.length ? panel("model", "⭐ Grade 8–9 model answer" + (pModels.length > 1 ? "s" : ""), () => h("div", { class: "model" }, pModels.map((x) => h("div", {},
      h("div", { class: "small", style: { fontWeight: "bold", marginTop: "6px" } }, `${x.label} · ${x.marks} marks`), x.model_answer.map((y) => h("p", { html: html(y) })))))) : null;
    const tips = panel("tips", "⚠️ Common mistakes & tip", () => h("div", {}, h("ul", {}, (q.mistakes || []).map((m) => h("li", { html: html(m) }))), h("p", { class: "small" }, h("b", {}, "Exam tip: "), html(q.examiner || q.tip || ""))));
    const tags = d.parts
      ? [q.tier && q.tier !== "Untiered" ? h("span", { class: "tag " + q.tier[0] }, q.tier) : null, h("span", { class: "tag y" }, q.marks + (q.marks === 1 ? " mark" : " marks")), h("span", { class: "tag g", title: GRADE_TIP }, "Grade " + q.grade_band), q.has_stretch ? h("span", { class: "tag H" }, "Grade 8–9 stretch") : null,
        q.parts.some((x) => x.model) ? h("span", { class: "tag" }, "Write code") : null, q.has_extended ? h("span", { class: "tag H" }, Math.max(...q.parts.filter((x) => x.levels).map((x) => x.marks - (x.spag || 0))) + "-mark question" + (q.spag ? " (+" + q.spag + " SPaG)" : q.parts.some((x) => x.spag_shared) ? " (SPaG assessed)" : "")) : null,
        q.case ? h("span", { class: "tag" }, (d.meta.group === "humanities" || d.meta.group === "social" ? "Resource: " : "Case study: ") + q.case) : q.section && pModels.length === 0 && d.meta.group === "business" ? h("span", { class: "tag" }, "Section " + q.section) : null]
      : eng
      ? [h("span", { class: "tag" }, "Section " + q.section), h("span", { class: "tag y" }, q.marks + " marks"), ...Object.entries(q.aos || {}).map(([a, m]) => h("span", { class: "tag g" }, `${a}${Object.keys(q.aos).length > 1 ? " " + m : ""}`)), h("span", { class: "tag", title: GRADE_TIP }, "Grade " + q.grade_band)]
      : [h("span", { class: "tag " + q.tier[0] }, q.tier), h("span", { class: "tag y" }, q.marks + (q.marks === 1 ? " mark" : " marks")), h("span", { class: "tag g", title: GRADE_TIP }, "Grade " + q.grade_band), q.has_extended ? h("span", { class: "tag H" }, "6-mark question") : null, q.has_stretch ? h("span", { class: "tag H" }, "Grade 8–9 stretch") : null];
    c.append(h("div", { class: "qhead" },
      h("div", {}, h("span", { class: "tag orig" }, "📝 Original"), " ", h("b", {}, `Question ${q.qlabel || (eng ? "0" + q.n : q.n)}`), " · ", h("span", { class: "muted" }, p ? p.label.replace(/^🔒 /, "") : ""), " ", ...tags),
      h("div", { class: "qbtns" },
        src ? h("button", { class: "btn ghost sm sci-src", onclick: () => toggle("src") }, "📖 Source") : null,
        h("button", { class: "btn ghost sm", onclick: () => toggle("hint") }, "💡 Hint"), h("button", { class: "btn ghost sm", onclick: () => toggle("sol") }, eng ? "🪜 How to answer" : "🪜 Explanation"),
        h("button", { class: "btn ghost sm sci-ms", onclick: () => toggle("ms") }, "📝 Mark scheme"),
        model || pmodel ? h("button", { class: "btn ghost sm sci-model", onclick: () => toggle("model") }, "⭐ Model answer") : null,
        h("button", { class: "btn ghost sm", onclick: () => toggle("tips") }, "⚠️ Mistakes"),
        p && !p.locked ? h("button", { class: "btn line sm", onclick: () => openFile(p.files.QP, q.qp_page, subject) }, "Open paper") : null)));
    c.append(h("div", { class: "chips" }, (q.unit_names || []).map((u, i) => h("span", { class: "tag" }, (eng || d.parts ? "" : q.units[i] + " ") + u))));
    // question paper images; if one can't load, show the question's own text in their place instead of a broken box
    const body = h("div", { class: "qbody" });
    let textShown = false;
    const showText = () => { if (textShown || !q.text) return; textShown = true; body.replaceChildren(h("div", { class: "qtext" }, q.text)); };
    for (const im of q.images || []) body.append(h("img", { class: "qimg", src: imgSrc(im), loading: "lazy", alt: "Question " + (q.qlabel || q.n), onerror: showText }));
    c.append(body);
    if (!(q.images || []).length) showText();
    c.append(...[src, hint, sol, ms, model || pmodel, tips].filter(Boolean));
    return c;
  }
  function papersView(root, d, subject) {
    const sets = [...new Set(d.papers.map((p) => p.set))].sort((a, b) => a - b);
    const btn = (p, k) => h("button", { class: "btn ghost sm", onclick: () => (p.locked ? unlockPrompt(subject) : openFile(p.files[k], 0, subject)) }, p.locked ? "🔒 Unlock" : "Open");
    const head = d.tiered ? ["Mock set", "Paper", "Tier", "Topics", "Marks", "Question paper", "Mark scheme"] : d.parts ? ["Mock set", "Paper", "Topics", "Marks", "Time", "Question paper", "Mark scheme"] : ["Mock set", "Paper", "Sections", "Marks", "Question paper", "Mark scheme"];
    const t = h("table", { class: "t", id: "sci-papers" }, h("tr", {}, head.map((x) => h("th", {}, x))));
    for (const s of sets) for (const p of d.papers.filter((x) => x.set === s).sort((a, b) => (a.paper + a.tier).localeCompare(b.paper + b.tier))) {
      const cells = d.tiered
        ? [h("td", {}, p.paper_name || "Paper " + p.paper), h("td", {}, h("span", { class: "tag " + p.tier[0] }, p.tier)), h("td", { class: "small muted" }, (p.units || []).map((u) => d.meta.units[u]).join(", "))]
        : [h("td", {}, h("b", {}, "Paper " + p.paper), h("div", { class: "small muted" }, p.title || "")), h("td", { class: "small muted" }, (p.sections || []).map((x) => `${x.name} (${x.marks})`).join(" · "))];
      if (d.parts) { t.append(h("tr", { "data-paper": p.id }, h("td", {}, p.series || "Original Mock Set " + p.set), h("td", {}, h("b", {}, "Paper " + p.paper), h("div", { class: "small muted" }, p.component || "")),
        h("td", { class: "small muted" }, (p.units || []).map((u) => d.meta.units[u]).join(", ")), h("td", {}, String(p.total_marks)), h("td", { class: "small" }, p.time || ""), h("td", {}, btn(p, "QP")), h("td", {}, btn(p, "MS")))); continue; }
      t.append(h("tr", { "data-paper": p.id }, h("td", {}, p.series || "Original Mock Set " + p.set), ...cells, h("td", {}, String(p.total_marks)), h("td", {}, btn(p, "QP")), h("td", {}, btn(p, "MS"))));
    }
    root.append(h("div", { class: "card", style: { overflowX: "auto" } }, t));
  }
  function questionsView(root, d, subject) {
    const f = st.f;
    const sel = (id, label, opts, key) => h("label", { class: "small" }, label + " ", h("select", { id, onchange: (e) => { f[key] = e.target.value; st.limit = 20; render(); } }, opts.map(([v, t]) => { const o = h("option", { value: v }, t); if (f[key] === v) o.selected = true; return o; })));
    const units = Object.entries(d.meta.units || {});
    const bands = [...new Set(d.questions.map((q) => q.grade_band))].sort();
    const hasCode = d.questions.some((q) => (q.parts || []).some((x) => x.model));
    const bar = h("div", { class: "row", style: { flexWrap: "wrap", gap: "12px", margin: "6px 0 12px" } },
      sel("sci-unit", d.meta.unit_label || (d.tiered ? "Topic" : "Skill"), [["", d.meta.unit_label ? "All " + d.meta.unit_label.toLowerCase() + "s" : d.tiered ? "All topics" : "All skills"], ...units.map(([k, v]) => [k, d.tiered ? k + " " + v : v])], "unit"),
      d.tiered || d.meta.tiers ? sel("sci-tier", "Tier", [["", "Both tiers"], ["Foundation", "Foundation"], ["Higher", "Higher"]], "tier") : null,
      d.tiered ? null : sel("sci-paper", "Paper", (() => { const ps = [...new Set(d.papers.map((p) => p.paper))].sort(); return [["", ps.length === 2 ? "Both papers" : "All papers"], ...ps.map((p) => [p, "Paper " + p])]; })(), "paper"),
      sel("sci-band", "Difficulty (GCSE grade)", [["", "Any difficulty"], ...bands.map((b) => [b, gradeDiffLabel(b)])], "band"),
      d.tiered ? h("label", { class: "small" }, (() => { const cb = h("input", { type: "checkbox", id: "sci-ext", onchange: (e) => { f.ext = e.target.checked; st.limit = 20; render(); } }); cb.checked = f.ext; return cb; })(), " " + (d.meta.ext_label || "6-mark questions only")) : null,
      d.parts && !hasCode ? h("label", { class: "small" }, (() => { const cb = h("input", { type: "checkbox", id: "sci-ext", onchange: (e) => { f.ext = e.target.checked; st.limit = 20; render(); } }); cb.checked = f.ext; return cb; })(), " " + (d.meta.ext_label || "Extended-writing (6-mark and longer) questions only")) : null,
      d.parts && hasCode ? h("label", { class: "small" }, (() => { const cb = h("input", { type: "checkbox", id: "sci-code", onchange: (e) => { f.code = e.target.checked; st.limit = 20; render(); } }); cb.checked = f.code; return cb; })(), " Write-code questions only") : null);
    const list = h("div", { id: "sci-list" });
    root.append(bar, list);
    function render() {
      list.innerHTML = "";
      const qs = d.questions.filter((q) => (!f.unit || q.units.includes(f.unit)) && (!f.tier || q.tier === f.tier) && (!f.band || q.grade_band === f.band) && (!f.ext || q[(d.tiered && d.meta.ext_key) || "has_extended"]) && (!f.code || q.parts.some((x) => x.model)) && (!f.paper || (d.byId[q.paper] || {}).paper === f.paper));
      list.append(h("p", { class: "muted small", id: "sci-count" }, `${qs.length} question${qs.length === 1 ? "" : "s"}` + (full(subject) ? "" : " in the free sample")));
      qs.slice(0, st.limit).forEach((q) => list.append(card(q, d, subject)));
      if (qs.length > st.limit) list.append(h("button", { class: "btn line", onclick: () => { st.limit += 20; render(); } }, "Show more"));
    }
    render();
  }
  async function screen(root, group) {
    const G = GROUPS[group];
    const subs = await available(group);
    root.append(h("h1", {}, G.ico + " " + G.title), h("p", { class: "sub" }, G.blurb));
    if (!subs.length) { root.append(h("div", { class: "card" }, G.title + " banks are on the way.")); return; }
    let cur = st.subject[group];
    if (!cur || !subs.some((s) => s.id === cur)) cur = st.subject[group] = subs[0].id;
    root.append(h("div", { class: "chips", id: "sci-subjects", style: { marginBottom: "12px" } }, subs.map((s) => h("button", { class: "chip" + (s.id === cur ? " on" : ""), "data-subject": s.id, onclick: () => { st.subject[group] = s.id; st.f = blankF(); go(group); } }, ICON[s.id] + " " + s.name + " (" + s.spec + ")"))));
    const body = h("div", {}, h("p", { class: "muted" }, "Loading…"));
    root.append(body);
    const subject = cur;
    const d = await load(subject);
    body.innerHTML = "";
    if (!full(subject)) body.append(h("div", { class: "banner info", id: "sci-free" }, h("div", {}, h("b", {}, "Free sample"), h("div", {}, (d.meta.free_note || `You're seeing the free sample: Original Mock Set 1 (${((n) => (n === 1 ? "1 paper" : "all " + n + " papers"))(d.papers.filter((p) => p.set === 1).length)}).`) + ` Unlock ${NAMES[subject]} for every question and mock paper.`)), h("button", { class: "btn", onclick: () => { Account._pre = subject; go("plans"); } }, "🔓 Unlock " + NAMES[subject])));
    const nP = d.papers.length, nQ = d.questions.length;
    const extra = d.tiered ? (d.meta.extra || "every question has a hint, worked explanation, mark scheme and common mistakes.") : d.parts && d.meta.extra ? d.meta.extra : d.parts ? "every question has a hint, worked explanation, point-based mark scheme (with model code where needed), Grade 8–9 stretch parts and common mistakes — every program, trace table, calculation, truth table and SQL query has been checked by running it." : "every question has its source, a hint, how-to-answer steps, a level-based mark scheme, a Grade 8–9 model answer and common mistakes.";
    body.append(h("div", { class: "card", style: { marginBottom: "12px" } }, h("b", {}, `${ICON[subject]} AQA GCSE ${NAMES[subject]} (${d.meta.spec_code}) · `), `${nP} mock papers · ${full(subject) ? nQ + " questions" : "sample questions"} · ${extra}`,
      h("p", { class: "muted small", style: { margin: "8px 0 0" } }, `Independent practice material written in the style of AQA GCSE ${NAMES[subject]} (${d.meta.spec_code}). Not produced or endorsed by AQA.` + (d.tiered ? "" : " " + (d.meta.source_note || "All reading sources are original texts.")))));
    const tabs = h("div", { class: "chips", style: { marginBottom: "12px" } });
    const pane = h("div", {});
    const show = (t) => { st.tab = t; [...tabs.children].forEach((c) => c.classList.toggle("on", c.dataset.tab === t)); pane.innerHTML = ""; (t === "papers" ? papersView : questionsView)(pane, d, subject); };
    tabs.append(h("button", { class: "chip", "data-tab": "papers", id: "sci-tab-papers", onclick: () => show("papers") }, "📄 Mock papers"), h("button", { class: "chip", "data-tab": "questions", id: "sci-tab-questions", onclick: () => show("questions") }, d.tiered ? "🧩 Questions by topic" : d.meta.unit_label ? "🧩 Questions by " + d.meta.unit_label.toLowerCase() : "🧩 Questions by skill"));
    body.append(tabs, pane);
    show(st.tab);
  }
  function open(subject) { const g = GROUP_OF[subject]; st.subject[g] = subject; go(g); }
  for (const g of Object.keys(GROUPS)) SCREENS[g] = (root) => { screen(root, g).catch((e) => root.append(h("div", { class: "err" }, e.message))); };
  return { open, available, NAMES, GROUPS, GROUP_OF };
})();
const Science = Banks;   // older name used by account.js and tests
