// ===== Original question bank (Kinza's Maths Studio originals) =====
// Original AQA-style questions written for the studio: full mock papers (Set N · Paper 1F/2F/3F/1H/2H/3H), each question with
// a hint, a step-by-step worked solution, an AQA-style mark scheme and tips. In the "student" edition these are the ONLY questions.
const BAND_ORDER = ['1–2', '3', '4–5', '6–7', '8–9'];
function msTable(parts) {
  const t = h('table', { class: 't mst' }, h('tr', {}, h('th', {}, 'Part'), h('th', {}, 'Answer / working'), h('th', {}, 'Mark'), h('th', {}, 'Comments')));
  for (const pt of parts) {
    const methods = [pt.markscheme].concat(pt.alternatives || []);
    methods.forEach((rows, k) => {
      if (methods.length > 1) t.append(h('tr', { class: 'alt' }, h('td', {}, pt.label ? '(' + pt.label + ')' : ''), h('td', { colspan: 3 }, h('i', {}, 'Alternative method ' + (k + 1)))));
      rows.forEach(r => t.append(h('tr', {}, h('td', {}, pt.label ? '(' + pt.label + ')' : ''), h('td', { html: esc(r.answer).replace(/&lt;br&gt;/g, '<br>') }), h('td', { class: 'mk' }, r.mark), h('td', { class: 'muted small' }, r.comment || ''))));
    });
    for (const g of pt.guidance || []) t.append(h('tr', {}, h('td', {}, ''), h('td', { colspan: 3, class: 'small' }, h('b', {}, 'Guidance: '), g.case + ' → ', h('b', {}, g.award))));
  }
  renderMath(t); return t;
}
function originalCard(q, opts = {}) {
  const p = S.paperById[q.paper];
  const card = h('div', { class: 'card qcard orig' });
  const inWS = () => WS.items.some(x => x.id === q.id);
  const wsBtn = h('button', { class: 'btn line sm', onclick: () => { if (inWS()) WS.items = WS.items.filter(x => x.id !== q.id); else WS.items.push(q); wsBtn.textContent = inWS() ? '✓ In worksheet' : '＋ Add to worksheet'; updateWS(); } }, inWS() ? '✓ In worksheet' : '＋ Add to worksheet');
  const panels = {};
  const panel = (key, title, build) => { const el = h('div', { class: 'opanel hidden' }); panels[key] = { el, build, built: false, title }; return el; };
  const toggle = key => { const pn = panels[key]; if (!pn.built) { pn.el.append(h('div', { class: 'opanel-h' }, pn.title), pn.build()); renderMath(pn.el); pn.built = true; } pn.el.classList.toggle('hidden'); };
  const hint = panel('hint', '💡 Hint', () => h('p', { html: esc(q.hint) }));
  const sol = panel('sol', '🪜 Worked solution', () => h('ol', { class: 'steps' }, q.solution.map(sx => h('li', { html: esc(sx).replace(/&lt;br&gt;/g, '<br>') }))));
  const ms = panel('ms', '📝 Mark scheme', () => h('div', {}, msTable(q.parts), h('div', { class: 'small', style: { marginTop: '6px' } }, h('b', {}, 'Answer: '), h('span', { html: esc(q.answer) }))));
  const tips = panel('tips', '⚠️ Common mistakes & tip', () => h('div', {}, h('ul', {}, (q.mistakes || []).map(m => h('li', { html: esc(m) }))), q.tip ? h('p', { class: 'small' }, h('b', {}, 'Tip: '), h('span', { html: esc(q.tip) })) : null));
  card.append(h('div', { class: 'qhead' },
    h('div', {}, h('span', { class: 'tag orig' }, '📝 Original'), ' ', h('b', {}, `Question ${q.n}`), ' · ', h('span', { class: 'muted' }, paperLabel(p)), ' ',
      h('span', { class: 'tag ' + (p ? p.tier[0] : '') }, p ? p.tier : ''), h('span', { class: 'tag' }, p && p.calculator === false ? 'non-calculator' : 'calculator'),
      q.marks ? h('span', { class: 'tag y' }, q.marks + (q.marks === 1 ? ' mark' : ' marks')) : null, h('span', { class: 'tag g', title: GRADE_TIP }, 'Grade ' + q.grade_band),
      opts.extra ? h('span', { class: 'tag H' }, opts.extra) : null),
    h('div', { class: 'qbtns' },
      h('button', { class: 'btn ghost sm', onclick: () => toggle('hint') }, '💡 Hint'),
      h('button', { class: 'btn ghost sm', onclick: () => toggle('sol') }, '🪜 Worked solution'),
      h('button', { class: 'btn ghost sm', onclick: () => toggle('ms') }, '📝 Mark scheme'),
      h('button', { class: 'btn ghost sm', onclick: () => toggle('tips') }, '⚠️ Tips'),
      p && p.files.QP ? h('button', { class: 'btn line sm', onclick: () => api.openPdf(p.files.QP, q.qp_page) }, 'Open paper') : null,
      p && p.files.MS ? h('button', { class: 'btn line sm', onclick: () => api.openPdf(p.files.MS, q.ms_page) }, 'Mark scheme PDF' + (q.ms_page ? ' (p.' + q.ms_page + ')' : '')) : null,
      h('button', { class: 'btn line sm', onclick: () => solveFromQuestion(q) }, '✅ Solve with AI'), wsBtn)),
    h('div', { class: 'chips' }, (q.units || []).map(id => S.unitById[id] ? h('span', { class: 'tag' }, S.unitById[id].title) : null)));
  for (const im of q.images || []) card.append(h('img', { class: 'qimg', src: imgSrc(im), loading: 'lazy', alt: 'Question ' + q.n }));
  card.append(hint, sol, ms, tips);
  return card;
}

// ---- Original mock papers: browse by set/paper (no exam years) ----
function renderOriginalPapers(root) {
  const papers = S.originalPapers || [];
  if (!papers.length) { root.append(h('div', { class: 'card muted' }, 'The Original question bank is not installed.')); return; }
  const st = S.origState = S.origState || { tier: 'B' };
  const tierS = h('select', {}, [['B', 'Both tiers'], ['F', 'Foundation'], ['H', 'Higher']].map(([v, l]) => h('option', { value: v, selected: st.tier === v }, l)));
  const sets = [...new Set(papers.map(p => p.set))].sort((a, b) => a - b);
  const nq = S.originalQuestions.length;
  const box = h('div', { class: 'card' });
  const draw = () => {
    st.tier = tierS.value; box.innerHTML = '';
    box.append(h('div', { class: 'qhead' }, h('h3', { style: { margin: 0 } }, '📝 Original mock papers'), field('Tier', tierS)),
      h('p', { class: 'muted small' }, `${papers.length} full papers (80 marks, 1 h 30 min each) · ${nq} original questions, each with a hint, worked solution and mark scheme. Independent practice material written in the style of AQA GCSE Mathematics (8300) — not produced or endorsed by AQA.`));
    const t = h('table', { class: 't' }, h('tr', {}, ['Mock set', 'Paper', 'Tier', 'Questions', 'Marks', 'Question paper', 'Mark scheme', ''].map(x => h('th', {}, x))));
    for (const s of sets) for (const p of papers.filter(p => p.set === s && (st.tier === 'B' || p.tier[0] === st.tier)).sort((a, b) => (a.tier + a.paper > b.tier + b.paper ? 1 : -1))) {
      const lk = p.locked; // accounts site: papers outside the free sample (server marks them)
      t.append(h('tr', { class: lk ? 'locked-row' : '' }, h('td', {}, (lk ? '🔒 ' : '') + 'Original Mock Set ' + s), h('td', {}, `Paper ${p.paper}${p.tier[0]} (${p.calculator ? 'calculator' : 'non-calculator'})`), h('td', {}, p.tier), h('td', {}, p.questions), h('td', {}, p.total_marks),
        h('td', {}, h('button', { class: 'btn ghost sm', onclick: () => api.openPdf(p.files.QP) }, lk ? '🔒 Unlock' : 'Open')), h('td', {}, h('button', { class: 'btn ghost sm', onclick: () => api.openPdf(p.files.MS) }, lk ? '🔒 Unlock' : 'Open')),
        h('td', {}, h('button', { class: 'btn line sm', onclick: () => { S.origPaper = p.id; go('originals'); } }, 'Questions →'))));
    }
    box.append(t);
  };
  tierS.addEventListener('change', draw); draw(); root.append(box);
}

SCREENS.originals = (root) => {
  const student = S.edition === 'student';
  root.append(h('h1', {}, student ? '📝 Mock papers' : '📝 AQA-style papers'), h('p', { class: 'sub' }, 'Original AQA-style GCSE Maths mock papers and questions with hints, full worked solutions and mark schemes. Browse a whole mock paper, or practise one topic at a time.'));
  if (!student) root.append(categoryBar('style'));
  const tabs = h('div', { class: 'chips', style: { marginBottom: '12px' } }); const view = h('div', {});
  const st = S.origView = S.origView || { tab: S.origPaper ? 'paper' : 'topic', tier: 'B', band: 'any', q: '' };
  if (S.origPaper) st.tab = 'paper';
  const tab = (id, label) => h('button', { class: 'chip' + (st.tab === id ? ' on' : ''), onclick: () => { st.tab = id; go('originals'); } }, label);
  tabs.append(tab('topic', 'Practise by topic'), tab('paper', 'Practise by paper'), tab('all', 'All mock papers'));
  root.append(tabs, view);
  if (st.tab === 'all') { renderOriginalPapers(view); }
  else if (st.tab === 'paper') {
    const papers = (S.originalPapers || []).slice().sort((a, b) => a.set - b.set || (a.tier + a.paper > b.tier + b.paper ? 1 : -1));
    const sel = h('select', {}, papers.map(p => h('option', { value: p.id, selected: p.id === S.origPaper }, p.label)));
    const out = h('div', {});
    const run = () => { S.origPaper = sel.value; out.innerHTML = ''; const p = S.paperById[sel.value]; const qs = S.originalQuestions.filter(q => q.paper === sel.value).sort((a, b) => a.n - b.n);
      out.append(h('div', { class: 'card row' }, h('b', {}, p.label), h('span', { class: 'muted' }, `${qs.length} questions · ${p.total_marks} marks · 1 hour 30 minutes · ${p.calculator ? 'calculator allowed' : 'non-calculator'}`),
        h('button', { class: 'btn ghost sm', onclick: () => api.openPdf(p.files.QP) }, 'Open question paper'), h('button', { class: 'btn ghost sm', onclick: () => api.openPdf(p.files.MS) }, 'Open mark scheme')));
      if (p.locked && !qs.length) out.append(h('div', { class: 'card row locked-paper' }, h('span', {}, '🔒 This mock paper is part of the full Maths plan.'), h('button', { class: 'btn sm', onclick: () => go('plans') }, '🔓 Unlock Maths')));
      qs.forEach(q => out.append(originalCard(q))); };
    sel.addEventListener('change', run);
    view.append(h('div', { class: 'card row' }, field('Mock paper', sel)), out); if (papers.length) run();
  } else {
    const pick = unitPicker({ value: st.q });
    const tierS = h('select', {}, [['B', 'Both tiers'], ['F', 'Foundation'], ['H', 'Higher']].map(([v, l]) => h('option', { value: v, selected: st.tier === v }, l)));
    const bandS = h('select', {}, [['any', 'Any difficulty']].concat(BAND_ORDER.map(b => [b, gradeDiffLabel(b)])).map(([v, l]) => h('option', { value: v, selected: st.band === v }, l)));
    const out = h('div', {});
    const run = () => {
      Object.assign(st, { q: pick.get(), tier: tierS.value, band: bandS.value }); out.innerHTML = '';
      const sub = findSubtopic(st.q);
      const units = pick.units(); if (!st.q || (!units.length && !sub)) { out.append(h('div', { class: 'muted' }, 'Type a topic, e.g. “ratio”, “circle theorems”, “polygons” or a spec reference like “A13”.')); return; }
      const ids = new Set(units.map(u => u.id));
      const qs = interleaveSubtypes(S.originalQuestions.filter(q => (sub ? inSubtopic(q, sub) : (q.units || []).some(u => ids.has(u))) && (st.tier === 'B' || q.tier[0] === st.tier) && (st.band === 'any' || q.grade_band === st.band))
        .sort((a, b) => BAND_ORDER.indexOf(a.grade_band) - BAND_ORDER.indexOf(b.grade_band) || a.set - b.set || a.n - b.n));
      out.append(h('div', { class: 'card' }, h('b', {}, 'Topics: '), sub ? h('span', { class: 'tag' }, sub.name) : units.map(u => h('span', { class: 'tag ' + (u.tier === 'H' ? 'H' : 'F') }, u.title)), h('div', { style: { marginTop: '6px' } }, h('b', {}, qs.length), ' original questions, easiest first.'),
        h('div', { class: 'chips', style: { marginTop: '6px' } }, BAND_ORDER.map(b => { const n = qs.filter(q => q.grade_band === b).length; return n ? h('span', { class: 'tag g', title: GRADE_TIP }, `Grade ${b}: ${n}`) : null; }))));
      const list = h('div', {}); out.append(list); let shown = 0; const more = h('button', { class: 'btn line', onclick: () => page() }, 'Show more');
      function page() { const end = shown + 15; for (; shown < Math.min(end, qs.length); shown++) list.append(originalCard(qs[shown])); more.classList.toggle('hidden', shown >= qs.length); }
      page(); out.append(more);
      if (qs.length) out.append(h('div', { class: 'row', style: { marginTop: '10px' } }, h('button', { class: 'btn', onclick: () => saveTopicPack(qs, sub ? sub.name : units.map(u => u.title).join(', ')) }, '⬇️ Save all as PDF')));
    };
    pick.input.addEventListener('keydown', e => { if (e.key === 'Enter') run(); });
    const chips = subtopicChips((s) => { pick.input.value = s.name; run(); });
    view.append(h('div', { class: 'card' }, h('div', { class: 'row' }, field('Topic', pick.el), h('button', { class: 'btn big', onclick: run }, '🔎 Search')), h('div', { class: 'row', style: { marginTop: '12px' } }, field('Tier', tierS), field('Difficulty (GCSE grade)', bandS)), h('div', { style: { marginTop: '10px' } }, h('b', { class: 'small' }, 'Or pick a sub-topic:'), chips)), out);
    if (st.q) run();
  }
  root.append(h('div', { id: 'ws-bar', class: 'banner hidden', style: { position: 'sticky', bottom: '0', marginTop: '10px' } }, h('div', {}, h('b', {}, 'Worksheet: '), h('span', { id: 'ws-count' }, '0'), ' questions'), h('div', { class: 'row' }, h('button', { class: 'btn line', onclick: exportWorksheet }, '⬇️ Save worksheet as PDF'), h('button', { class: 'btn line', onclick: () => { WS.items = []; updateWS(); go('originals'); } }, 'Clear'))));
  updateWS();
};

// ---- tutor view: two clear categories of papers ----
function categoryBar(active) {
  const nA = (S.papers || []).filter(p => !isOriginal(p)).length, nO = (S.originalPapers || []).length;
  const C = (id, ico, title, desc, target) => h('button', { class: 'catbtn' + (active === id ? ' on' : ''), onclick: () => { if (active !== id) go(target); } },
    h('span', { class: 'ico' }, ico), h('span', {}, h('b', {}, title), h('small', {}, desc)));
  return h('div', { class: 'catbar' },
    C('aqa', '📄', 'AQA original papers', `${nA} real past papers (2017–2025) · by topic or by paper`, 'papers'),
    C('style', '📝', 'AQA-style papers', `${nO} original mock papers · by topic or by paper`, 'originals'));
}
// ---- navigation + student edition ----
(function setupOriginalsNav() {
  // student (sellable) edition: no AQA-only screens
  const _init = initData;
  initData = function (d) {
    _init(d);
    if (S.edition === 'student') {
      document.body.classList.add('student');
      // tutor-only / AQA-only screens are not part of the student edition
      const HIDE = ['insights', 'notes', 'tips', 'topicplan', 'calendar'];
      for (const id of HIDE) { const b = document.querySelector(`#nav button[data-go="${id}"]`); if (b) b.remove(); SCREENS[id] = r => r.append(h('div', { class: 'card muted' }, 'Not available in this edition.')); }
      [...document.querySelectorAll('#nav .sep')].forEach(sp => { let n = sp.nextElementSibling; if (!n || n.classList.contains('sep')) sp.remove(); });
      const pb = document.querySelector('#nav button[data-go="papers"]'); if (pb) pb.lastChild.textContent = 'Questions by topic';
      const s0 = document.querySelector('#nav .sep'); if (s0) s0.textContent = 'Practise';
      const br = document.querySelector('.brand div:last-child'); if (br) br.innerHTML = "<b>" + BRAND.name + "</b>";
      const ft = document.querySelector('.side-foot .muted'); if (ft) ft.textContent = 'GCSE Maths practice';
      document.title = BRAND.name + " — GCSE Maths";
      walkthrough = () => {};
      SCREENS.home = studentHome;
      const ob = document.querySelector('#nav button[data-go="originals"]'); if (ob) ob.lastChild.textContent = 'Mock papers';
      const pl = document.querySelector('#nav button[data-go="planner"]'); if (pl) pl.lastChild.textContent = 'Revision plan';
    } else {
      // tutor view: two clearly named categories
      const pb = document.querySelector('#nav button[data-go="papers"]'); if (pb) pb.lastChild.textContent = 'AQA original papers';
      const ob = document.querySelector('#nav button[data-go="originals"]'); if (ob) ob.lastChild.textContent = 'AQA-style papers';
    }
  };
})();

function studentHome(root) {
  const nP = (S.originalPapers || []).length, nQ = (S.originalQuestions || []).length;
  const nm = typeof tutorName === 'function' ? tutorName() : '';
  root.append(h('h1', {}, nm ? `Hello ${nm} 👋` : 'Hello 👋'), h('p', { class: 'sub' }, 'GCSE Maths practice · Full mock papers and topic practice with hints, worked solutions and mark schemes.'));
  const T = (id, ico, col, title, desc) => h('button', { class: 'tile', onclick: () => go(id) }, h('div', { class: 'ti', style: { background: col } }, ico), h('b', {}, title), h('span', {}, desc));
  root.append(h('h2', {}, 'Practise'), h('div', { class: 'tiles' },
    T('originals', '📝', '#8a5cf6', 'Mock papers', `${nP} full papers (Foundation & Higher), 80 marks each, with mark schemes.`),
    T('papers', '📄', '#5b5bf0', 'Questions by topic', 'Pick a topic and grade — practise with hints and full worked solutions.'),
    T('practice', '✏️', '#ff6b8b', 'More practice (AI)', 'Fresh exam-style questions with answers, for any topic.'),
    T('solve', '✅', '#17a673', 'Solve a question', 'Type it or upload a photo. Every step explained.'),
    T('explain', '🧠', '#0ea5e9', 'Explain a topic', 'Simple step-by-step explanations + videos.'),
    T('planner', '📅', '#9333ea', 'Revision plan', 'What is left + how much time → a day-by-day plan.'),
    T('calc', '🧮', '#334155', 'Calculator', 'Scientific calculator with fractions and standard form.')));
  root.append(h('div', { class: 'card', style: { marginTop: '20px' } }, h('b', {}, '📦 In the app (works offline): '), `${nQ} original exam-style questions in ${nP} mock papers, every one with a hint, worked solution, mark scheme and common mistakes.`),
    h('p', { class: 'muted small', style: { marginTop: '10px' } }, 'Independent practice material written in the style of AQA GCSE Mathematics (8300). Not produced or endorsed by AQA.'));
}

async function saveTopicPack(items, title) {
  let body = '<p class="muted">Original Mock questions © ' + BRAND.name + ' — independent practice material written in the style of AQA GCSE Mathematics (8300); not produced or endorsed by AQA.</p>';
  items.forEach((q, i) => {
    const p = S.paperById[q.paper];
    body += `<div style="break-inside:avoid;margin:14px 0"><h3>Q${i + 1}. <span class="muted small">(${esc(paperLabel(p))}, question ${q.n}, ${q.marks || "?"} mark${q.marks === 1 ? "" : "s"}, Grade ${esc(q.grade_band || "")})</span></h3>${(q.images || []).map((im) => `<img class="qimg" src="${imgSrc(im)}" style="max-width:100%">`).join("")}</div>`;
  });
  body += '<div style="page-break-before:always"><h2>Answers and mark schemes</h2><table class="t"><tr><th>#</th><th>Paper</th><th>Question</th><th>Answer</th></tr>' + items.map((q, i) => `<tr><td>${i + 1}</td><td>${esc(paperLabel(S.paperById[q.paper]))}</td><td>${q.n}</td><td>${esc(q.answer || "")}</td></tr>`).join("") + "</table></div>";
  const safe = String(title || "topic").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "topic";
  await exportHtmlPdf(title || "Topic pack", body, safe + "-topic-pack.pdf");
}
