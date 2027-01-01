// Wave 1 study tools (accounts site only): Topic Heatmap (RAG), Practice with the Hint Ladder + Worked Solutions,
// Smart Mistake Book (spaced review) and a Personal Study Plan. Tutors can open any student who shared with them.
const Study = (() => {
  const st = { tab: "heatmap", subject: "maths", student: "", q: null, hintLevel: 0 };
  const api = (p, body) => Account.apiJson("study/" + p, body ? { method: "POST", body } : undefined);
  const qs = (o) => Object.entries(o).filter(([, v]) => v).map(([k, v]) => k + "=" + encodeURIComponent(v)).join("&");
  const subjName = (s) => (s === "maths" ? "Maths" : (typeof Banks !== "undefined" && Banks.NAMES && Banks.NAMES[s]) || s);
  const isTutor = () => Account.me && Account.me.ent.role === "tutor";
  const RAGC = { red: "#e5484d", amber: "#f5a524", green: "#30a46c", grey: "#c9ccd6" };
  const errBox = (e) => h("div", { class: e.status === 402 ? "banner warn study-locked" : "err" }, h("div", {}, e.message), e.status === 402 ? h("button", { class: "btn line sm", onclick: () => go("plans") }, "See plans") : null);
  function subjects() {
    const me = Account.me, set = new Set(["maths"]);
    const who = st.student && st.students ? st.students.find((x) => x.id === st.student) : null;
    for (const s of (who ? who.subjects : (me && me.ent.subjects)) || []) if (s === "maths" || (typeof Banks !== "undefined" && Banks.NAMES && Banks.NAMES[s])) set.add(s);
    return [...set];
  }
  async function questionsFor(subject) {
    if (subject === "maths") return Account.apiJson("content/original_questions.json");
    const pre = typeof Banks !== "undefined" && Banks.GROUP_OF[subject] ? Banks.GROUP_OF[subject] + "/" + subject + "/" : null;
    return pre ? Account.apiJson("content/" + pre + "original_questions.json") : [];
  }

  const fileSrc = (f) => "api/file?path=" + encodeURIComponent(/^(original\/|[a-z]+\/[a-z-]+\/(pdfs|qimg|img)\/)/.test(f) ? f : "qimg/" + f) + "&t=" + encodeURIComponent(Account.me.fileToken);
  let fileRefresh = null;
  const refreshFiles = () => {
    if (!fileRefresh) fileRefresh = Account.refresh().catch(() => null).finally(() => { fileRefresh = null; });
    return fileRefresh;
  };
  const qImages = (x, lazy = false) => (x.images || []).map((f) => {
    const img = h("img", { class: "qimg", src: fileSrc(f), style: { maxWidth: "100%" }, alt: "Question " + (x.n || "") + " and its diagrams", loading: lazy ? "lazy" : null });
    let retried = false;
    img.addEventListener("error", async () => {
      if (!retried) {
        retried = true;
        await refreshFiles();
        if (Account.me && Account.me.fileToken) { img.src = fileSrc(f) + "&retry=1"; return; }
      }
      if (img.style.display === "none") return;
      const notice = h("div", { class: "err qimg-error" }, "The question image could not be loaded. ",
        h("button", { class: "btn line sm", onclick: async () => {
          await refreshFiles();
          notice.remove();
          img.style.display = "";
          img.src = fileSrc(f) + "&retry=" + Date.now();
        } }, "Retry image"));
      img.style.display = "none";
      img.after(notice);
    });
    return img;
  });

  async function heatmapTab(box) {
    const hm = await api("heatmap?" + qs({ subject: st.subject, student: st.student }));
    const s = hm.summary;
    box.append(h("p", { class: "muted" }, "🟥 " + s.red + " to fix · 🟧 " + s.amber + " getting there · 🟩 " + s.green + " secure · ⬜ " + s.grey + " not tried yet"));
    box.append(h("div", { class: "heat-grid", id: "heatmap" }, hm.topics.map((t) => h("button", {
      class: "heat-cell rag-" + t.rag, "data-topic": t.topic, title: t.name + (t.pct == null ? " — not tried" : " — " + t.pct + "% over " + t.attempts + " attempts"),
      style: { background: RAGC[t.rag] }, onclick: () => { if (st.student) return; st.planSession = null; st.tab = "practice"; st.topic = t.topic; st.q = null; st.hintLevel = 0; render(); },
    }, h("b", {}, t.name), h("span", {}, t.pct == null ? "—" : t.pct + "%"), t.open_mistakes ? h("small", {}, "📕 " + t.open_mistakes) : null))));
  }

  async function practiceTab(box) {
    if (st.student) return box.append(h("p", { class: "muted" }, "Practice is for the student's own account."));
    const all = await questionsFor(st.subject);
    const hm = await api("heatmap?" + qs({ subject: st.subject }));
    const rank = { red: 0, grey: 1, amber: 2, green: 3 };
    const weak = hm.topics.filter((t) => t.questions).sort((a, b) => rank[a.rag] - rank[b.rag])[0];
    const topic = st.topic || (weak && weak.topic);
    const topicKey = (x) => { const u = (x.units || [])[0]; const split = { "G-angles": ["polygons", "parallel-lines", "triangles", "angle-facts", "circle-properties"], "S-cumfreq": ["cumulative-frequency", "box-plots", "histograms"], "S-averages": ["averages", "sampling"], "G-shapes": ["plans-elevations", "shape-properties"], "G-construct": ["constructions", "loci"] }; const s0 = x.subtopics && x.subtopics[0]; return u && s0 && (split[u] || []).includes(s0) ? u + "/" + s0 : (u && s0 && split[u] ? u + "/" + split[u][split[u].length - 1] : (u || x.topic || "other")); };
    const pool = all.filter((x) => topicKey(x) === topic);
    const inTopic = (y) => !topic || topicKey(y) === topic;
    const cur = st.q && all.find((y) => y.id === st.q && inTopic(y));
    const x = cur || pool[Math.floor(Math.random() * pool.length)] || (topic ? null : all[0]);
    if (!x) return box.append(h("p", {}, "No questions for this topic yet. Pick another topic on the heatmap."));
    st.q = x.id;
    const ps = st.planSession;
    if (ps && ps.subject === st.subject && ps.topic === topic) {
      const cur = await api("plan").catch(() => null);
      const d = cur && planDays(cur.plan).find((v) => v.date === ps.date);
      const sess = d && d.sessions.find((v) => v.id === ps.id);
      if (sess) {
        const complete = d.done || sess.done >= sess.target;
        const next = d.sessions.find((v) => v.id !== sess.id && v.done < v.target);
        box.append(h("div", { class: "card", id: "plan-session-progress", style: { marginBottom: "12px" } },
          h("b", {}, ps.title + " · " + hoursText(sess.minutes)), " · ",
          h("span", { id: "plan-session-count" }, progressText(sess)),
          complete ? h("div", { class: "small" }, d.done ? "✅ Today's session is complete." : "✅ This part of your session is complete.") : null,
          h("div", { class: "row", style: { display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "8px" } },
            sess.kind === "catchup" ? h("button", { class: "btn line sm", onclick: () => openPlanSession(sess, d, true) }, "Review " + sess.title + " mistakes") : null,
            complete && next ? h("button", { class: "btn sm", onclick: () => openPlanSession(next, d) }, "Next: " + next.title) : null,
            h("button", { class: "btn line sm", onclick: () => { st.planSession = null; st.tab = "plan"; render(); } }, "Back to study plan"))));
      }
    } else if (ps) st.planSession = null;
    const ladder = h("div", { class: "hint-ladder", id: "hint-ladder" });
    const showHints = async (lvl) => {
      // the steps can take a couple of seconds on the preview: show that they are on their way
      ladder.querySelectorAll(".hint-loading").forEach((x) => x.remove());
      const wait = h("div", { class: "loading hint-loading" }, h("span", { class: "spinner" }), "Loading the steps…");
      ladder.append(wait);
      try {
        const r = await api("hint?" + qs({ subject: st.subject, q: x.id, level: lvl }));
        st.hintLevel = r.level;
        ladder.innerHTML = "";
        for (const s of r.steps) ladder.append(h("div", { class: "card hint-step", "data-level": s.level }, h("b", {}, "Step " + s.level + " · " + s.title), h("div", { style: { whiteSpace: "pre-wrap" } }, s.text), s.answer != null ? h("div", {}, h("b", {}, "Answer: "), String(s.answer)) : null));
        if (typeof renderMath === "function") renderMath(ladder);
      } catch (e) { wait.remove(); ladder.append(errBox(e)); }
    };
    const reasonSel = h("select", { id: "mistake-reason", title: "Why was it wrong?" }, [["concept", "Didn't know the idea"], ["method", "Wrong method"], ["careless", "Careless slip"], ["misread", "Misread the question"], ["time", "Ran out of time"], ["other", "Other"]].map(([v, t]) => h("option", { value: v }, t)));
    const mark = async (correct) => {
      try {
        const r = await api("attempt", { subject: st.subject, question_id: x.id, correct, reason: correct ? undefined : reasonSel.value });
        toast(correct ? "Nice! Logged ✅" : "Logged — added to your Mistake Book 📕" + (r.mistake && r.mistake.limited ? " (book full on Free)" : ""), correct ? "ok" : "");
        st.q = null; st.hintLevel = 0; render();
      } catch (e) { box.append(errBox(e)); }
    };
    box.append(h("div", { class: "card", id: "study-q", "data-q": x.id },
      h("div", { class: "muted small" }, (x.label || "") + " · " + (x.marks || 1) + " mark" + ((x.marks || 1) > 1 ? "s" : "")),
      h("div", { style: { whiteSpace: "pre-wrap", margin: "8px 0" } }, x.text),
      qImages(x),
      h("div", { class: "row", style: { display: "flex", gap: "8px", flexWrap: "wrap" } },
        h("button", { class: "btn ghost sm", id: "hint-next", onclick: () => showHints(Math.min(3, st.hintLevel + 1)) }, "💡 Next hint"),
        h("button", { class: "btn ghost sm", id: "hint-solution", onclick: () => showHints(3) }, "📖 Worked solution"),
        h("button", { class: "btn ghost sm", id: "hint-ai", onclick: async () => { try { const r = await api("hint/ai", { subject: st.subject, question_id: x.id }); ladder.append(h("div", { class: "card hint-step", "data-level": 4 }, h("b", {}, "Step 4 · AI coach"), h("div", { html: typeof marked !== "undefined" ? marked.parse(r.text) : esc(r.text) }))); } catch (e) { ladder.append(errBox(e)); } } }, "🤖 AI coach"),
        h("button", { class: "btn ok sm", id: "mark-right", onclick: () => mark(true) }, "✅ I got it right"),
        reasonSel,
        h("button", { class: "btn bad sm", id: "mark-wrong", onclick: () => mark(false) }, "❌ I got it wrong"),
        photoButton(ladder, x),
        h("button", { class: "btn line sm", id: "urdu-toggle", title: "Explain in Urdu (AI)", onclick: () => urduFor(ladder, x) }, "اردو"),
        h("button", { class: "btn line sm", onclick: () => { st.q = null; st.hintLevel = 0; render(); } }, "↻ Another")),
      ladder));
    if (typeof renderMath === "function") renderMath(box);
  }

  async function mistakesTab(box) {
    const r = await api("mistakes?" + qs({ subject: st.subject, student: st.student }));
    const filter = st.mistakeFilter;
    if (filter) {
      let own = [];
      try { own = await questionsFor(filter.subject); } catch {}
      const map = new Map(own.map((x) => [x.id, x]));
      // The server stores attempts' topics at the time of the attempt; use current question data where available.
      r.mistakes = r.mistakes.filter((m) => {
        if (m.subject !== filter.subject) return false;
        const x = map.get(m.question_id);
        if (!x) return m.topic === filter.topic || filter.topic.startsWith(m.topic + "/");
        const u = (x.units || [])[0], sub = x.subtopics && x.subtopics[0];
        const split = { "G-angles": ["polygons", "parallel-lines", "triangles", "angle-facts", "circle-properties"], "S-cumfreq": ["cumulative-frequency", "box-plots", "histograms"], "S-averages": ["averages", "sampling"], "G-shapes": ["plans-elevations", "shape-properties"], "G-construct": ["constructions", "loci"] };
        const k = u && sub && split[u] ? u + "/" + (split[u].includes(sub) ? sub : split[u][split[u].length - 1]) : (u || x.topic || "other");
        return k === filter.topic;
      });
      r.open = r.mistakes.filter((m) => m.status === "open").length;
      r.due = r.mistakes.filter((m) => m.status === "open" && new Date(m.next_review) <= new Date()).length;
      box.append(h("div", { class: "card", id: "mistake-filter" }, h("b", {}, "Mistake Book · " + filter.title), " ",
        h("button", { class: "btn line sm", onclick: () => { st.tab = "practice"; st.subject = filter.subject; st.topic = filter.topic; st.q = null; st.hintLevel = 0; st.mistakeFilter = null; render(); } }, "Practise " + filter.title), " ",
        h("button", { class: "btn line sm", onclick: () => { st.mistakeFilter = null; render(); } }, "Show all mistakes"), " ",
        h("button", { class: "btn line sm", onclick: () => { st.mistakeFilter = null; st.tab = "plan"; render(); } }, "Back to study plan")));
    }
    box.append(h("p", { class: "muted", id: "mistake-summary" }, r.open + " open · " + r.due + " due for review"));
    const list = h("div", { id: "mistake-list" });
    // The server returns only questions this account can see, so locked questions stay hidden.
    const questionMaps = new Map();
    await Promise.all([...new Set(r.mistakes.map((m) => m.subject))].map(async (subject) => {
      try { questionMaps.set(subject, new Map((await questionsFor(subject)).map((x) => [x.id, x]))); }
      catch (e) { questionMaps.set(subject, new Map()); }
    }));
    for (const m of r.mistakes) list.append(h("div", { class: "card mistake " + m.status, "data-id": m.id },
      h("b", {}, m.question_id), " · ", m.topic, " · ", h("span", { class: "muted" }, m.reason + " · box " + Math.min(m.box, 5) + (m.status === "fixed" ? " · fixed ✅" : " · next " + new Date(m.next_review).toLocaleDateString())),
      m.note ? h("div", { class: "small" }, m.note) : null,
      (() => {
        const x = questionMaps.get(m.subject)?.get(m.question_id);
        if (!x) return null;
        return h("div", { class: "mistake-question" },
          (x.images || []).length ? qImages(x, true) : h("div", { style: { whiteSpace: "pre-wrap", margin: "6px 0" } }, x.text));
      })(),
      !st.student && m.status === "open" ? h("div", { class: "row", style: { display: "flex", gap: "6px", marginTop: "6px" } },
        h("button", { class: "btn ok sm review-ok", onclick: async () => { await api("mistakes/" + m.id, { got_it: true }); render(); } }, "Got it now"),
        h("button", { class: "btn line sm review-again", onclick: async () => { await api("mistakes/" + m.id, { got_it: false }); render(); } }, "Still wrong"),
        h("button", { class: "btn line sm", onclick: () => { st.tab = "practice"; st.subject = m.subject; st.q = m.question_id; if (filter) st.topic = filter.topic; render(); } }, "Try again")) : null));
    if (!r.mistakes.length) list.append(h("p", { class: "muted" }, "No mistakes logged yet. Wrong answers in Practice land here automatically."));
    box.append(list);
    if (typeof renderMath === "function") renderMath(list);
  }

  // Shared topic + sub-topic tick list for Build my own mock and the study plan.
  function topicPicker(prefix, chosen, current, onChange) {
    const search = h("input", { type: "search", id: prefix + "-search", placeholder: "Search topics, e.g. functions, polygons", "aria-label": "Search topics", style: { width: "100%", boxSizing: "border-box" } });
    const list = h("div", { id: prefix + "-topics", style: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 280px), 1fr))", gap: "4px 12px", maxHeight: "300px", overflowY: "auto", margin: "8px 0" } });
    const summary = h("div", { class: "small", id: prefix + "-selected", style: { margin: "6px 0" } });
    const matches = () => {
      const terms = search.value.toLowerCase().split(/[,;]/).map((s) => s.trim()).filter(Boolean);
      return current().filter((t) => {
        if (!terms.length) return true;
        const text = (t.name + " " + t.group + " " + t.search + " " + t.id).toLowerCase();
        return terms.some((term) => text.includes(term) || (term.length > 3 && term.endsWith("s") && text.includes(term.slice(0, -1))));
      });
    };
    const drawSummary = () => {
      summary.innerHTML = "";
      summary.append(h("b", {}, chosen.size + " topic" + (chosen.size === 1 ? "" : "s") + " selected"));
      if (chosen.size) summary.append(": " + current().filter((t) => chosen.has(t.id)).map((t) => t.name).join(", "));
    };
    const draw = () => {
      list.innerHTML = "";
      for (const t of matches()) {
        list.append(h("label", { style: { display: "flex", gap: "6px", alignItems: "flex-start", padding: "4px", cursor: "pointer" } },
          h("input", { type: "checkbox", class: prefix + "-topic", style: { flex: "none", marginTop: "4px" }, value: t.id, checked: chosen.has(t.id), onchange: (e) => { if (e.target.checked) chosen.add(t.id); else chosen.delete(t.id); onChange(); drawSummary(); } }),
          h("span", {}, (t.parent ? t.group + " → " : "") + t.name, h("span", { class: "muted small" }, " (" + t.count + ")"))));
      }
      if (!list.children.length) list.append(h("p", { class: "muted" }, "No topics found."));
      drawSummary();
    };
    search.addEventListener("input", draw);
    return { search, list, summary, matches, draw, drawSummary };
  }

  const localDay = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const dayLabel = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).replace(",", "");
  const hoursText = (m) => {
    const v = Number(m) || 0;
    if (v % 15 === 0) return v / 60 + " h";
    const whole = Math.floor(v / 60), rest = v % 60;
    return (whole ? whole + " h " : "") + rest + " min";
  };
  const sessionActivity = (s) => s.activity || (s.kind === "mock" ? "Timed mock" : s.kind === "mistakes" ? "Mistake Book review" : s.kind === "catchup" ? "Catch-up practice with hints + Mistake Book review" : "Practice with hints");
  const planDays = (P) => (P && P.weeks ? P.weeks.flatMap((w) => w.days || []) : []);

  function openPlanSession(s, d, mistakes = false) {
    if (st.student) return;
    st.q = null; st.hintLevel = 0; st.planSession = null; st.mistakeFilter = null;
    if (s.subject) st.subject = s.subject;
    if (s.kind === "mock") {
      st.mock = null; st.tab = "mock";
      st.mockPreset = { subject: st.subject, tier: s.tier, topics: s.topics || [], minutes: Math.max(5, Math.min(180, Math.round(s.minutes))) };
    } else if (mistakes || s.kind === "mistakes") {
      st.tab = "mistakes";
      if (s.topic) st.mistakeFilter = { subject: s.subject, topic: s.topic, title: s.title };
    } else {
      st.tab = "practice"; st.topic = s.topic;
      if (d) st.planSession = { date: d.date, id: s.id, subject: s.subject, topic: s.topic, title: s.title };
    }
    render();
  }

  function progressText(s) {
    if (s.kind === "mock") return s.done ? "Mock completed" : "Mock not completed yet";
    return (s.done || 0) + " / " + s.target + " questions";
  }

  function todayCard(cur) {
    const P = cur && cur.plan;
    if (!P || P.version !== 2) return null;
    const today = cur.today || localDay();
    const days = planDays(P), d = days.find((x) => x.date === today);
    const card = h("div", { class: "card plan-today", id: "plan-today", style: { border: "2px solid #7c6cf2", margin: "12px 0" } },
      h("h3", { style: { margin: "0 0 8px" } }, "Today · " + dayLabel(today) + (d && d.done ? " ✅" : "")));
    if (!d || d.rest || !d.sessions.length) {
      card.append(h("p", {}, !d ? (today < P.start_date ? "Your plan starts on " + dayLabel(P.start_date) + "." : today >= P.exam_date ? "This plan has reached its test date." : "No study session is planned for today.") : "Rest day — no study planned."));
      const next = days.find((x) => x.date > today && x.sessions.length);
      if (next) card.append(h("p", { class: "muted small" }, "Next: " + dayLabel(next.date) + " · " + next.sessions.map((s) => s.title + " · " + hoursText(s.minutes)).join("; ")));
      return card;
    }
    card.append(h("ul", { style: { margin: "0 0 8px", paddingLeft: "20px" } }, d.sessions.map((s) =>
      h("li", { style: { margin: "6px 0" } }, h("b", {}, (s.subject ? subjName(s.subject) + " · " : "") + s.title), " · " + hoursText(s.minutes) + " · " + sessionActivity(s),
        h("div", { class: "muted small plan-progress" }, progressText(s)),
        !st.student && d.sessions.length > 1 ? h("button", { class: "btn line sm", onclick: () => openPlanSession(s, d) }, s.kind === "mock" ? "Open timed mock" : s.kind === "mistakes" ? "Review mistakes" : "Practise") : null,
        !st.student && s.kind === "catchup" ? [" ", h("button", { class: "btn line sm", onclick: () => openPlanSession(s, d, true) }, "Review " + s.title + " mistakes")] : null))));
    const next = d.sessions.find((s) => (s.done || 0) < s.target) || d.sessions[0];
    if (!st.student) card.append(h("button", { class: "btn", id: "plan-start-today", onclick: () => openPlanSession(next, d) }, d.done ? "Start today's session again" : "Start today's session"));
    return card;
  }

  async function planTab(box) {
    const cur = await api("plan?" + qs({ student: st.student }));
    const exam = h("input", { type: "date", id: "plan-exam", value: (cur.plan && cur.plan.exam_date) || "" });
    const hrs = h("input", { type: "number", id: "plan-hours", min: 1, max: 40, value: (cur.plan && cur.plan.hours_per_week) || 5, style: { width: "80px" } });
    const unlocked = subjects();
    const saved = cur.plan && cur.plan.subjects && cur.plan.subjects.length ? cur.plan.subjects.filter((x) => unlocked.includes(x)) : [];
    const chosen = new Set(saved.length ? saved : unlocked);
    const boxes = {};
    const allBox = h("input", { type: "checkbox", id: "plan-all-subjects" });
    const syncAll = () => { allBox.checked = unlocked.every((x) => chosen.has(x)); allBox.indeterminate = !allBox.checked && chosen.size > 0; };
    allBox.onchange = () => { chosen.clear(); if (allBox.checked) unlocked.forEach((x) => chosen.add(x)); for (const x of unlocked) boxes[x].checked = chosen.has(x); syncAll(); refreshTopicSubjects(); };
    const picker = h("div", { class: "plan-subjects", id: "plan-subjects", style: { display: "flex", flexWrap: "wrap", gap: "6px 14px", margin: "8px 0" } },
      h("b", { style: { width: "100%" } }, "Subjects in your plan"),
      unlocked.length > 1 ? h("label", {}, allBox, " All subjects") : null,
      unlocked.map((x) => h("label", { class: "plan-subject" }, boxes[x] = h("input", { type: "checkbox", class: "plan-subject-box", "data-subject": x, checked: chosen.has(x), onchange: (e) => { if (e.target.checked) chosen.add(x); else chosen.delete(x); syncAll(); refreshTopicSubjects(); } }), " " + subjName(x))));
    const today = localDay();
    const startDate = h("input", { type: "date", id: "plan-start", min: today, value: cur.plan && cur.plan.start_date && cur.plan.start_date >= today ? cur.plan.start_date : today });
    const weekdays = new Set(cur.plan && cur.plan.weekdays ? cur.plan.weekdays : [0, 1, 2, 3, 4, 5, 6]);
    const dayPicker = h("div", { id: "plan-weekdays", style: { display: "flex", flexWrap: "wrap", gap: "6px 12px", margin: "8px 0" } },
      h("b", { style: { width: "100%" } }, "Days you study"),
      [[1, "Mon"], [2, "Tue"], [3, "Wed"], [4, "Thu"], [5, "Fri"], [6, "Sat"], [0, "Sun"]].map(([n, label]) =>
        h("label", {}, h("input", { type: "checkbox", class: "plan-weekday", value: n, checked: weekdays.has(n), onchange: (e) => { if (e.target.checked) weekdays.add(n); else weekdays.delete(n); } }), " " + label)));

    const limited = new Map();
    for (const [subject, list] of Object.entries((cur.plan && cur.plan.topics) || {})) if (chosen.has(subject) && Array.isArray(list)) limited.set(subject, new Set(list));
    const topicData = new Map();
    const topicSubject = h("select", { id: "plan-topic-subject", "aria-label": "Subject for topic selection" });
    const topicList = h("div", {});
    const topicTotal = h("div", { class: "small", id: "plan-topic-total", style: { margin: "8px 0" } });
    const topicTotals = () => {
      topicTotal.innerHTML = "";
      const parts = [];
      for (const [subject, set] of limited) if (set.size && chosen.has(subject)) {
        const names = (topicData.get(subject) || []).filter((t) => set.has(t.id)).map((t) => t.name);
        parts.push(subjName(subject) + ": " + (names.length === set.size ? names.join(", ") : set.size + " topic" + (set.size === 1 ? "" : "s")));
      }
      topicTotal.append(parts.length ? "Only these topics — " + parts.join(" · ") : "No topics selected — your plan will include all topics in the chosen subjects.");
    };
    let topicRequest = 0;
    const drawPlanTopics = async () => {
      const request = ++topicRequest, subject = topicSubject.value;
      topicList.innerHTML = "";
      if (!subject) { topicList.append(h("p", { class: "muted" }, "Choose a subject first.")); return; }
      topicList.append(h("p", { class: "muted small" }, "Loading topics…"));
      try {
        if (!topicData.has(subject)) {
          const data = await api("plan/topics?" + qs({ subject, student: st.student }));
          topicData.set(subject, data.topics || []);
        }
        if (request !== topicRequest) return;
        if (!limited.has(subject)) limited.set(subject, new Set());
        const set = limited.get(subject);
        const tp = topicPicker("plan", set, () => topicData.get(subject) || [], topicTotals);
        topicList.innerHTML = "";
        topicList.append(tp.search, tp.list,
          h("div", { style: { display: "flex", gap: "8px", flexWrap: "wrap" } },
            h("button", { class: "btn line sm", onclick: () => { for (const t of tp.matches()) set.add(t.id); tp.draw(); topicTotals(); } }, "Select all shown topics"),
            h("button", { class: "btn line sm", onclick: () => { set.clear(); tp.draw(); topicTotals(); } }, "Clear selection")),
          tp.summary);
        tp.draw(); topicTotals();
      } catch (e) {
        if (request !== topicRequest) return;
        topicList.innerHTML = ""; topicList.append(errBox(e));
      }
    };
    const onlyTopics = h("details", { id: "plan-only-topics", open: [...limited.values()].some((x) => x.size > 0), style: { margin: "10px 0" } },
      h("summary", { style: { cursor: "pointer", fontWeight: "700" } }, "Only these topics (optional)"),
      h("p", { class: "muted small" }, "Tick whole topics or individual sub-topics, such as Polygons or Box plots. If you choose topics, only those topics and their subjects go into your plan."),
      h("label", {}, "Subject ", topicSubject), h("div", { style: { height: "8px" } }), topicList, topicTotal);
    const refreshTopicSubjects = () => {
      for (const subject of [...limited.keys()]) if (!chosen.has(subject)) limited.delete(subject);
      const available = unlocked.filter((x) => chosen.has(x));
      const previous = topicSubject.value;
      topicSubject.innerHTML = "";
      for (const subject of available) topicSubject.append(h("option", { value: subject }, subjName(subject)));
      const initial = available.includes(previous) ? previous : (available.find((x) => limited.get(x)?.size) || (available.includes(st.subject) ? st.subject : available[0]));
      if (initial) topicSubject.value = initial;
      topicTotals();
      if (onlyTopics.open && (previous !== topicSubject.value || !topicList.children.length)) drawPlanTopics();
    };
    topicSubject.addEventListener("change", drawPlanTopics);
    onlyTopics.addEventListener("toggle", () => { if (onlyTopics.open && !topicList.children.length) { refreshTopicSubjects(); } });
    refreshTopicSubjects();

    syncAll();
    const todayBox = todayCard(cur);
    if (todayBox) box.append(todayBox);
    const make = h("button", { class: "btn sm", id: "plan-make", onclick: async () => {
        const sel = unlocked.filter((x) => chosen.has(x));
        if (!sel.length) return box.append(h("div", { class: "err" }, "Pick at least one subject for your plan."));
        if (!weekdays.size) return box.append(h("div", { class: "err" }, "Choose at least one study day."));
        const topics = Object.fromEntries(sel.filter((x) => limited.get(x)?.size).map((x) => [x, [...limited.get(x)]]));
        make.disabled = true;
        try {
          await api("plan", { daily: true, start_date: startDate.value || today, exam_date: exam.value || undefined, hours_per_week: Number(hrs.value), weekdays: [...weekdays], subjects: sel, topics, tz: -new Date().getTimezoneOffset(), student: st.student || undefined });
          toast("Plan ready 🗓️", "ok"); render();
        } catch (e) { box.append(errBox(e)); make.disabled = false; }
      } }, cur.plan ? "Rebuild my plan" : "Make my plan");
    box.append(h("div", { class: "card" }, h("label", {}, "Start date ", startDate), " ", h("label", {}, "Exam / test date ", exam), " ", h("label", {}, "Hours a week ", hrs), picker, onlyTopics, dayPicker, make));
    if (onlyTopics.open) drawPlanTopics();
    if (!cur.plan) return box.append(h("p", { class: "muted" }, "Your plan puts your red and amber topics first, with Mistake Book reviews and a timed mock before the exam."));
    const P = cur.plan;
    if (P.preview && P.version === 2) box.append(h("div", { class: "banner info study-locked" }, h("div", {}, "Free accounts see the first week. Unlock a plan for the full schedule up to your exam."), h("button", { class: "btn line sm", onclick: () => go("plans") }, "See plans")));
    if (P.version === 2) return dailyPlanView(box, cur);
    if (P.preview) box.append(h("div", { class: "banner info study-locked" }, h("div", {}, "Free accounts see the first week. Unlock a plan for the full schedule up to your exam."), h("button", { class: "btn line sm", onclick: () => go("plans") }, "See plans")));
    box.append(h("div", { id: "plan-weeks" }, P.weeks.map((w) => h("div", { class: "card plan-week" }, h("b", {}, "Week " + w.week + " · from " + w.starts),
      h("ul", {}, w.sessions.map((s) => h("li", { class: "plan-session " + s.kind }, (s.kind === "mock" ? "📝 " : s.kind === "mistakes" ? "📕 " : "✏️ ") + (s.subject ? subjName(s.subject) + " · " : "") + s.title + " (" + s.minutes + " min)")))))));
    box.append(h("p", { class: "muted small" }, "Made by " + P.made_by + " · " + P.subjects.map(subjName).join(", ")));
  }

  function dailyPlanView(box, cur) {
    const P = cur.plan;
    const titleOf = (s) => (s.subject ? subjName(s.subject) + " · " : "") + s.title;
    const weekTotal = (w) => w.days.reduce((n, d) => n + (d.minutes || 0), 0);
    const print = h("button", { class: "btn line sm", id: "plan-print", onclick: () => {
      const w = window.open("", "_blank");
      if (!w) { box.append(h("div", { class: "err" }, "Allow pop-ups to print your study plan, or save it as a PDF.")); return; }
      w.opener = null;
      w.document.write('<!doctype html><html><head><title>My study plan</title><style>body{font-family:Arial,sans-serif;padding:20px}table{width:100%;border-collapse:collapse;margin-bottom:20px}th,td{border:1px solid #ccc;padding:7px;text-align:left}tr{break-inside:avoid}</style></head><body><h1>My study plan</h1>' + exportBody() + '</body></html>');
      w.document.close(); w.focus(); w.print();
    } }, "Print");
    function exportBody() {
      let body = "<p>" + esc(P.subjects.map(subjName).join(", ")) + " · " + esc(P.hours_per_week) + " hours a week · " + esc(dayLabel(P.start_date)) + " until " + esc(dayLabel(P.exam_date)) + "</p>";
      for (const w of P.weeks) {
        body += "<h3>Week " + w.week + " · from " + esc(dayLabel(w.starts)) + " · " + esc(hoursText(weekTotal(w))) + '</h3><table style="width:100%;border-collapse:collapse"><thead><tr><th style="text-align:left">Date</th><th style="text-align:left">Sub-topic</th><th style="text-align:left">Hours</th><th style="text-align:left">Activity</th><th>Done</th></tr></thead><tbody>';
        for (const d of w.days) {
          if (!d.sessions.length) {
            body += '<tr><td style="padding:5px;border-bottom:1px solid #ddd">' + esc(dayLabel(d.date)) + '</td><td colspan="4" style="padding:5px;border-bottom:1px solid #ddd">Rest</td></tr>';
            continue;
          }
          for (const s of d.sessions) body += '<tr><td style="padding:5px;border-bottom:1px solid #ddd">' + esc(dayLabel(d.date)) + '</td><td style="padding:5px;border-bottom:1px solid #ddd">' + esc(titleOf(s)) + (s.focus ? "<br><small>Focus: " + esc(s.focus) + "</small>" : "") + '</td><td style="padding:5px;border-bottom:1px solid #ddd">' + esc(hoursText(s.minutes)) + '</td><td style="padding:5px;border-bottom:1px solid #ddd">' + esc(sessionActivity(s)) + '</td><td style="padding:5px;text-align:center;border-bottom:1px solid #ddd">' + (d.done ? "✓" : "") + "</td></tr>";
        }
        body += "</tbody></table>";
      }
      return body;
    }
    const pdf = h("button", { class: "btn line sm", id: "plan-pdf", onclick: async () => {
      pdf.disabled = true;
      try { await exportHtmlPdf("My study plan", exportBody(), "study-plan.pdf"); } catch (e) { pdf.after(errBox(e)); }
      pdf.disabled = false;
    } }, "⬇️ Save plan PDF");

    const weeksEl = h("div", { id: "plan-weeks" });
    const toolbar = h("div", { class: "row", style: { display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center", margin: "12px 0" } },
      h("b", { style: { marginRight: "auto" } }, "Your day-by-day plan · " + P.hours_per_week + " hours a week · test on " + dayLabel(P.exam_date)), pdf, print);
    const draw = (planCur) => {
      weeksEl.innerHTML = "";
      const plan = planCur.plan;
      for (const w of plan.weeks) {
        const table = h("table", { class: "plan-table", style: { width: "100%", borderCollapse: "collapse", marginTop: "8px", minWidth: "620px" } },
          h("thead", {}, h("tr", {}, ["Date", "Sub-topic", "Hours", "Activity", "Done"].map((x) => h("th", { style: { textAlign: "left", padding: "6px", borderBottom: "1px solid #ccc" } }, x)))));
        const tbody = h("tbody", {});
        const cell = (content, attrs = {}) => h("td", { style: { padding: "7px 6px", borderBottom: "1px solid rgba(128,128,128,.25)", verticalAlign: "top" }, ...attrs }, content);
        for (const d of w.days) {
          if (!d.sessions.length) {
            tbody.append(h("tr", { class: "plan-day plan-rest", "data-date": d.date }, cell(dayLabel(d.date)), cell(h("span", { class: "muted" }, "Rest day"), { colspan: 4 })));
            continue;
          }
          const tick = h("input", { type: "checkbox", class: "plan-day-done", checked: !!d.done, disabled: !!st.student, "aria-label": "Mark " + dayLabel(d.date) + " as done",
            onchange: async (e) => {
              e.target.disabled = true;
              try {
                const updated = await api("plan/day", { date: d.date, done: e.target.checked });
                draw(updated);
                const old = document.getElementById("plan-today");
                const next = todayCard(updated);
                if (old && next) old.replaceWith(next);
              } catch (err) { e.target.checked = !!d.done; e.target.disabled = false; box.append(errBox(err)); }
            } });
          d.sessions.forEach((s, i) => {
            const icon = s.kind === "mock" ? "📝 " : s.kind === "mistakes" ? "📕 " : "✏️ ";
            const link = st.student ? h("b", {}, titleOf(s)) : h("button", { class: "btn line sm plan-practice", "data-topic": s.topic || null, style: { whiteSpace: "normal", textAlign: "left" }, onclick: () => openPlanSession(s, d) }, titleOf(s));
            tbody.append(h("tr", { class: "plan-day plan-session " + s.kind, "data-date": d.date, style: d.date === planCur.today ? { background: "rgba(124,108,242,.10)" } : null },
              i === 0 ? cell(h("div", {}, h("b", {}, dayLabel(d.date)),
                d.missed ? h("div", { class: "muted small" }, d.rolled_to ? "Missed · moved to " + dayLabel(d.rolled_to) : "Missed") : null), { rowspan: d.sessions.length }) : null,
              cell(h("div", {}, icon, link,
                s.rag === "red" || s.rag === "amber" ? h("span", { title: s.rag === "red" ? "Needs more practice" : "Getting there", style: { display: "inline-block", width: "9px", height: "9px", borderRadius: "50%", background: RAGC[s.rag], marginLeft: "6px" } }) : null,
                s.focus ? h("div", { class: "muted small", style: { marginTop: "4px" } }, "Focus: " + s.focus) : null,
                s.rolled_from ? h("div", { class: "muted small" }, "Moved from " + dayLabel(s.rolled_from)) : null)),
              cell(hoursText(s.minutes), { style: { padding: "7px 6px", borderBottom: "1px solid rgba(128,128,128,.25)", verticalAlign: "top", whiteSpace: "nowrap" } }),
              cell(h("div", {}, sessionActivity(s),
                d.date === planCur.today || s.done ? h("div", { class: "muted small" }, progressText(s)) : null,
                !st.student && s.kind === "catchup" ? h("div", {}, h("button", { class: "btn line sm", style: { marginTop: "4px" }, onclick: () => openPlanSession(s, d, true) }, "Review mistakes")) : null)),
              i === 0 ? cell(h("label", { title: d.auto ? "Completed automatically when you reached the target" : "Mark this day as done" }, tick, d.auto ? h("span", { class: "muted small" }, " auto") : null), { rowspan: d.sessions.length }) : null));
          });
        }
        table.append(tbody);
        weeksEl.append(h("div", { class: "card plan-week" }, h("b", {}, "Week " + w.week + " · from " + dayLabel(w.starts) + " · " + hoursText(weekTotal(w))),
          h("div", { style: { overflowX: "auto" } }, table)));
      }
    };
    box.append(toolbar, weeksEl);
    draw(cur);
    box.append(h("p", { class: "muted small" }, "Made by " + P.made_by + " · " + P.subjects.map(subjName).join(", ") + (P.exam_date && planDays(P).length >= 182 ? " · Shows the first 26 weeks" : "")));
  }

  async function shareTab(box) {
    if (isTutor()) {
      const r = await api("students");
      box.append(h("p", {}, "Students who shared their progress with you appear here. Pick one above to see their heatmap, Mistake Book and plan."));
      box.append(h("ul", { id: "tutor-students" }, r.students.map((s) => h("li", {}, s.email + " · " + s.open_mistakes + " open mistakes"))));
      return;
    }
    const r = await api("tutors");
    const em = h("input", { type: "email", id: "share-email", placeholder: "tutor@email" });
    box.append(h("div", { class: "card" }, h("p", {}, "Share your heatmap, Mistake Book and plan with your tutor. They can see it and set your plan; they can't change your answers."), em, " ",
      h("button", { class: "btn sm", id: "share-go", onclick: async () => { try { await api("share", { tutor_email: em.value }); toast("Shared ✅", "ok"); render(); } catch (e) { box.append(errBox(e)); } } }, "Share")));
    box.append(h("ul", { id: "my-tutors" }, r.tutors.map((t) => h("li", {}, t.email, " ", h("button", { class: "btn line sm", onclick: async () => { await api("unshare", { tutor_email: t.email }); render(); } }, "Stop sharing")))));
  }


  // ---------- Wave 2 ----------
  const qCard = (x, inputs) => h("div", { class: "card mock-q", "data-q": x.id },
    h("div", { class: "muted small" }, "Q" + (x.n || "") + " · " + x.marks + " mark" + (x.marks > 1 ? "s" : "")),
    h("div", { style: { whiteSpace: "pre-wrap", margin: "6px 0" } }, x.text),
    qImages(x),
    x.parts.map((p) => h("label", { class: "mock-part", style: { display: "block", margin: "4px 0" } }, (p.label ? "(" + p.label + ") " : "Answer ") + "[" + p.marks + "] ",
      inputs[x.id + "|" + p.i] = h("input", { type: "text", class: "mock-in", "data-k": x.id + "|" + p.i, placeholder: p.auto ? "your answer" : "write it on paper — you self-mark after", style: { width: "320px" } }))));
  const collect = (inputs) => { const a = {}; for (const [k, el] of Object.entries(inputs)) { const [qid, i] = k.split("|"); (a[qid] ||= {})[i] = el.value; } return a; };
  const gradeBox = (pr) => !pr ? null : h("div", { class: "card", id: "mock-grade" }, h("b", {}, pr.grade ? (pr.estimate ? "Estimated grade: " : "Predicted grade: ") + pr.grade : "No grade prediction"),
    h("div", { class: "small muted" }, (pr.boundary ? pr.boundary + ". " : "") + (pr.note || "")), pr.source ? h("div", { class: "small" }, h("a", { href: pr.source.url, target: "_blank", rel: "noopener" }, pr.source.title)) : null);

  // ---------- build my own mock ----------
  async function customPdf(M) {
    await refreshFiles();
    const absolute = (f) => new URL(fileSrc(f), new URL(".", location.href)).href;
    let body = "<p>" + esc(subjName(M.subject || st.subject)) + " · " + M.minutes + " minutes · " + M.paper.total_marks + " marks</p>";
    M.questions.forEach((x, i) => {
      const content = x.images && x.images.length
        ? x.images.map((im) => '<img class="qimg" src="' + esc(absolute(im)) + '" style="max-width:100%">').join("")
        : '<div style="white-space:pre-wrap">' + esc(x.text) + "</div>";
      body += '<div style="margin:18px 0"><h3>Question ' + (i + 1) + ' <span class="muted small">(' + x.marks + (x.marks === 1 ? " mark" : " marks") + ")</span></h3>" + content + '<div style="height:60px"></div></div>';
    });
    if (M.questions.some((x) => x.answers)) {
      body += '<div style="page-break-before:always"><h2>Mark scheme and worked solutions</h2>';
      M.questions.forEach((x, i) => {
        body += "<h3>Question " + (i + 1) + "</h3>";
        const clean = (v) => esc(String(v ?? "").split("<br>").join(" "));
        body += "<ul>" + (x.answers || []).map((a) => "<li>" + clean(a) + "</li>").join("") + "</ul>";
        if (x.solution && x.solution.length) body += "<p><b>Worked solution</b></p><ol>" + x.solution.map((a) => "<li>" + clean(a) + "</li>").join("") + "</ol>";
      });
      body += "</div>";
    }
    await exportHtmlPdf("Custom mock worksheet", body, "custom-mock.pdf");
  }
  const customPdfButton = (get, id) => {
    const b = h("button", { class: "btn line sm", id: id || null, onclick: async () => {
      b.disabled = true;
      try { await customPdf(await get()); } catch (e) { b.after(errBox(e)); }
      b.disabled = false;
    } }, "⬇️ Save worksheet PDF");
    return b;
  };
  const mockLabel = (m) => m.result && m.result.custom ? m.result.custom.label : m.paper_id;
  const savedCustomPdf = (id, student) => customPdfButton(async () => {
    const subject = st.subject;
    const w = await api("mock/custom/worksheet?" + qs({ id: String(id), student }));
    return { ...w, subject: w.subject || subject };
  }, null);

  function customBuilder() {
    const subject = st.subject;
    const body = h("div", {});
    const card = h("details", { class: "card", id: "custom-mock", open: !!(st.mockPreset && st.mockPreset.subject === st.subject), style: { marginBottom: "12px" } },
      h("summary", { style: { cursor: "pointer", fontWeight: "700", fontSize: "1.1em" } }, "🛠️ Build my own mock"),
      h("p", { class: "muted small" }, "Choose the topics in your upcoming test. Your timed mock is made from RevisionBook's AQA-style questions, at about one mark per minute."), body);
    let loaded = false;
    card.addEventListener("toggle", async () => {
      if (!card.open || loaded) return;
      loaded = true;
      try {
        const data = await api("mock/custom?" + qs({ subject }));
        const chosen = new Set();
        const preset = st.mockPreset && st.mockPreset.subject === subject ? st.mockPreset : null;
        let preview = null, request = null;
        const tier = h("select", { id: "custom-tier" }, Object.keys(data.tiers).map((t) => h("option", { value: t, selected: t === "Higher" }, t)));
        if (data.tiers.Higher) tier.value = "Higher";
        if (preset) {
          const coverage = (t) => (data.tiers[t] || []).filter((x) => preset.topics.includes(x.id)).length;
          if (data.tiers[preset.tier]) tier.value = preset.tier;
          if (!coverage(preset.tier) || !data.tiers[preset.tier]) {
            const best = Object.keys(data.tiers).sort((a, b) => coverage(b) - coverage(a))[0];
            if (best) tier.value = best;
          }
          for (const t of data.tiers[tier.value] || []) if (preset.topics.includes(t.id)) chosen.add(t.id);
        }
        const length = h("select", { id: "custom-length" }, [30, 45, 60, 90].map((n) => h("option", { value: String(n) }, n + " minutes (about " + n + " marks)")), h("option", { value: "marks" }, "Choose a marks target"));
        const marks = h("input", { type: "number", id: "custom-marks", min: 5, max: 180, step: 1, value: 30, "aria-label": "Marks target", style: { width: "90px" } });
        if (preset) {
          if ([30, 45, 60, 90].includes(preset.minutes)) length.value = String(preset.minutes);
          else { length.value = "marks"; marks.value = String(preset.minutes); }
        }
        const marksBox = h("label", { hidden: length.value !== "marks" }, " Marks ", marks);
        const messages = h("div", {});
        const out = h("div", { id: "custom-preview" });
        const current = () => data.tiers[tier.value] || [];
        const invalidate = () => { preview = null; request = null; out.innerHTML = ""; };
        const { search, list, summary, matches, draw, drawSummary } = topicPicker("custom", chosen, current, invalidate);
        tier.addEventListener("change", () => {
          const ids = new Set(current().map((t) => t.id));
          let removed = 0;
          for (const id of [...chosen]) if (!ids.has(id)) { chosen.delete(id); removed++; }
          messages.innerHTML = "";
          if (removed) messages.append(h("p", { class: "muted small" }, removed + " selected topic" + (removed === 1 ? " was" : "s were") + " removed because no questions are available at this tier."));
          invalidate(); draw();
        });
        length.addEventListener("change", () => { marksBox.hidden = length.value !== "marks"; invalidate(); });
        marks.addEventListener("input", invalidate);
        const build = h("button", { class: "btn", id: "custom-build", onclick: async () => {
          messages.innerHTML = "";
          if (!chosen.size) { messages.append(h("div", { class: "err" }, "Choose at least one topic.")); return; }
          const n = Number(length.value === "marks" ? marks.value : length.value);
          if (!Number.isInteger(n) || n < 5 || n > 180) { messages.append(h("div", { class: "err" }, "Enter a whole number from 5 to 180.")); return; }
          const req = { subject, tier: tier.value, topics: [...chosen], ...(length.value === "marks" ? { marks: n } : { minutes: n }) };
          build.disabled = true;
          try {
            const p = await api("mock/custom", { ...req, action: "preview" });
            preview = p; request = { ...req, subject };
            out.innerHTML = "";
            const start = h("button", { class: "btn", id: "custom-start", onclick: async () => {
              start.disabled = true;
              try {
                st.mock = { ...(await api("mock/custom", { ...request, action: "start", question_ids: preview.questions.map((x) => x.id) })), subject };
                render();
              } catch (e) { out.append(errBox(e)); start.disabled = false; }
            } }, "⏱️ Start this timed mock");
            out.append(h("div", { class: "card", style: { marginTop: "12px" } },
              h("h3", {}, "Your mock is ready"),
              h("p", {}, p.questions.length + " questions · " + p.paper.total_marks + " marks · " + p.minutes + " minutes. The timer starts when you start the mock."),
              p.warnings.map((w) => h("p", { class: "banner warn" }, w)),
              h("ol", { class: "small" }, p.questions.map((x) => h("li", {}, (subject === "maths" && S.unitById[x.topic] ? S.unitById[x.topic].title : x.topic_name || x.topic) + " · " + x.marks + (x.marks === 1 ? " mark" : " marks") + (x.grade_band ? " · " + gradeDiffLabel(x.grade_band) : "")))),
              h("div", { class: "row", style: { display: "flex", flexWrap: "wrap", gap: "8px" } }, start, customPdfButton(async () => ({ ...p, subject }), "custom-pdf"))));
          } catch (e) { messages.append(errBox(e)); }
          build.disabled = false;
        } }, "Build mock");
        body.append(
          h("div", { style: { display: "flex", flexWrap: "wrap", gap: "12px", alignItems: "center", margin: "10px 0" } },
            data.tiered ? h("label", {}, "Tier ", tier) : null, h("label", {}, "Length ", length), marksBox),
          h("label", { style: { display: "block" } }, "Topics ", search),
          h("p", { class: "muted small" }, "Search for one or more topics (separate them with commas), then tick the ones in your test."),
          list,
          h("div", { style: { display: "flex", gap: "8px", flexWrap: "wrap" } },
            h("button", { class: "btn line sm", id: "custom-select-shown", onclick: () => { for (const t of matches()) chosen.add(t.id); invalidate(); draw(); } }, "Select all shown topics"),
            h("button", { class: "btn line sm", onclick: () => { chosen.clear(); invalidate(); draw(); } }, "Clear selection")),
          summary, build, messages, out);
        draw();
        if (preset) st.mockPreset = null;
      } catch (e) { loaded = false; body.innerHTML = ""; body.append(errBox(e)); }
    });
    return card;
  }

  async function mockTab(box) {
    if (st.student) {
      const r = await api("mocks?" + qs({ student: st.student }));
      return box.append(h("ul", { id: "mock-history" }, r.mocks.map((m) => h("li", {}, mockLabel(m) + " · " + m.status + (m.score != null ? " · " + m.score + "/" + m.max_marks : "") + (m.result && m.result.prediction && m.result.prediction.grade ? " · grade " + m.result.prediction.grade : "")))));
    }
    if (st.mock) return mockRun(box);
    const [pp, hist] = await Promise.all([api("mock/papers?" + qs({ subject: st.subject })), api("mocks")]);
    const sel = h("select", { id: "mock-paper" }, pp.papers.map((p) => h("option", { value: p.id, disabled: p.locked }, (p.locked ? "🔒 " : "") + p.label + " · " + p.minutes + " min")));
    box.append(h("div", { class: "card" }, h("p", {}, "Sit a full paper against the clock. Short answers are marked for you; longer answers you mark yourself against the mark scheme. You get a grade from AQA's published June 2024 boundaries."),
      sel, " ", h("button", { class: "btn sm", id: "mock-start", onclick: async () => { try { st.mock = await api("mock/start", { subject: st.subject, paper: sel.value }); render(); } catch (e) { box.append(errBox(e)); } } }, "⏱️ Start timed mock")));
    const builder = customBuilder();
    box.append(builder);
    if (builder.open) builder.dispatchEvent(new Event("toggle"));
    if (st.mockPreset) setTimeout(() => builder.scrollIntoView({ block: "start" }), 0);
    if (hist.sets.length) box.append(h("div", { class: "card", id: "mock-sets" }, hist.sets.map((s) => h("div", {}, "Set " + s.set + " (" + s.tier + "): " + s.score + "/" + s.max + " → " + (s.prediction ? "grade " + s.prediction.grade + " · " + s.prediction.boundary : "no boundary")))));
    box.append(h("ul", { id: "mock-history" }, hist.mocks.filter((m) => m.subject === st.subject).map((m) => h("li", { "data-id": m.id }, mockLabel(m) + " · " + m.status + (m.score != null ? " · " + m.score + "/" + m.max_marks : "") + (m.result && m.result.prediction && m.result.prediction.grade ? " · grade " + m.result.prediction.grade : "") + (m.late ? " · late" : ""),
      m.status !== "open" ? [" ", h("button", { class: "btn line sm mock-view", onclick: async () => { try { const r = await api("mock/" + m.id); st.mock = null; box.innerHTML = ""; mockResult(box, m.id, r, true); } catch (e) { box.append(errBox(e)); } } }, m.status === "marking" ? "Finish marking" : "View mark scheme")] : null))));
  }
  function mockRun(box) {
    const M = st.mock, inputs = {};
    const clock = h("b", { id: "mock-clock" });
    const tick = () => { const s = Math.max(0, Math.round((new Date(M.ends_at) - Date.now()) / 1000)); clock.textContent = Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); if (!document.body.contains(clock)) clearInterval(t); };
    const t = setInterval(tick, 1000); tick();
    box.append(h("div", { class: "card", style: { position: "sticky", top: "0", zIndex: 2 } }, M.paper.label + " · ⏱️ ", clock, " left · ", h("button", { class: "btn sm", id: "mock-submit", onclick: async () => {
      clearInterval(t);
      try { const r = await api("mock/" + M.id + "/submit", { answers: collect(inputs) }); st.mock = null; box.innerHTML = ""; mockResult(box, M.id, r); } catch (e) { box.append(errBox(e)); }
    } }, "Submit")));
    if (M.paper.custom) box.append(h("div", { style: { margin: "8px 0" } }, h("span", { class: "muted small" }, M.paper.total_marks + " marks · "), customPdfButton(async () => M, "custom-running-pdf"), (M.warnings || []).map((w) => h("p", { class: "banner warn" }, w))));
    for (const x of M.questions) box.append(qCard(x, inputs));
    if (typeof renderMath === "function") renderMath(box);
  }
  function mockResult(box, id, r, fromHistory) {
    box.append(h("div", { class: "card", id: "mock-result" }, h("h3", {}, "Score: " + r.score + " / " + r.max + " (" + r.pct + "%)" + (r.late ? " · submitted late" : "")),
      r.pending_self_marks ? h("p", {}, r.pending_self_marks + " answers need you to mark them against the mark scheme below.") : null,
      h("p", { class: "muted small" }, "The full mark scheme for every question is shown below.")));
    const self = {};
    const list = h("div", { id: "mock-rows" });
    const msBlock = (w) => {
      const lines = (w.markscheme || []).filter(Boolean);
      return h("details", { class: "mock-ms", open: true, style: { marginTop: "6px", padding: "6px 10px", background: "rgba(0,0,0,.03)", borderRadius: "6px" } },
        h("summary", {}, h("b", {}, "Mark scheme")),
        lines.length ? h("ul", { style: { margin: "4px 0", paddingLeft: "20px" } }, lines.map((l) => h("li", {}, l))) : h("div", {}, "Answer: " + (w.answer ?? "—")),
        w.answer != null && lines.length && !lines.includes("Answer: " + w.answer) ? h("div", {}, h("b", {}, "Final answer: "), String(w.answer)) : null);
    };
    for (const w of r.rows) list.append(h("div", { class: "card small mock-row " + (w.auto ? (w.got === w.max ? "right" : "wrong") : "self") },
      h("b", {}, (w.q_num != null ? "Q" + w.q_num : w.q) + (w.label ? " (" + w.label + ")" : "")), " · ", w.auto ? (w.got === w.max ? "✅ " : "❌ ") + w.got + "/" + w.max + " · you: " + (w.given || "—") + " · answer: " + (w.answer ?? "") : "Self-mark: ",
      !w.auto && r.pending_self_marks ? (self[w.q + "|" + w.i] = h("input", { type: "number", min: 0, max: w.max, value: w.self ?? 0, class: "self-in", style: { width: "60px" } })) : null,
      !w.auto && !r.pending_self_marks && w.self != null ? w.self + "" : null, !w.auto ? " / " + w.max : null,
      msBlock(w), w.solution && w.solution.length ? h("div", { class: "mock-solution", style: { marginTop: "6px" } }, h("b", {}, "Worked solution"), h("ol", {}, w.solution.map((x) => h("li", {}, String(x).split("<br>").join(" "))))) : null));
    box.append(list);
    if (r.pending_self_marks) box.append(h("button", { class: "btn", id: "mock-finish", onclick: async () => {
      const marks = {}; for (const [k, el] of Object.entries(self)) marks[k] = Number(el.value);
      try { const f = await api("mock/" + id + "/selfmark", { marks }); box.innerHTML = ""; mockResult(box, id, f, fromHistory); } catch (e) { box.append(errBox(e)); }
    } }, "Finish marking"));
    else box.append(gradeBox(r.prediction));
    if (r.custom) box.append(h("div", { style: { marginTop: "8px" } }, savedCustomPdf(id)));
    box.append(h("div", { style: { marginTop: "8px" } }, h("button", { class: "btn line sm", id: "mock-back", onclick: () => render() }, "← Back to timed mocks")));
    if (typeof renderMath === "function") renderMath(box);
  }

  async function warmupTab(box) {
    if (st.student) return box.append(h("p", { class: "muted" }, "Warm-ups are for the student's own account."));
    const w = await api("warmup?" + qs({ subject: st.subject }));
    if (w.done) { box.append(h("div", { class: "card", id: "warmup-done" }, h("h3", {}, "Today's warm-up: " + w.result.score + " / " + w.result.of + " ✅"), h("p", { class: "muted" }, "Come back tomorrow to keep your streak going 🔥"))); return; }
    const inputs = {};
    box.append(h("p", {}, "10 quick questions, picked from your weaker topics and due mistakes. Do it every day to build your streak."));
    const wrap = h("div", { id: "warmup-qs" }); for (const x of w.questions) wrap.append(qCard(x, inputs));
    box.append(wrap, h("button", { class: "btn", id: "warmup-submit", onclick: async () => {
      try { const r = await api("warmup", { subject: st.subject, answers: collect(inputs) }); toast("Warm-up done: " + r.score + "/" + r.of + " · streak " + r.streak.current + " 🔥", "ok"); render(); } catch (e) { box.append(errBox(e)); }
    } }, "Check my answers"));
    if (typeof renderMath === "function") renderMath(box);
  }

  async function flashTab(box) {
    if (st.student) return box.append(h("p", { class: "muted" }, "Flashcards are for the student's own account."));
    const d = await api("flashcards?" + qs({ deck: st.deck || "maths-formulas" }));
    box.append(h("div", { class: "chips", id: "flash-decks" }, d.decks.map((k) => h("button", { class: "chip" + (k.id === d.deck ? " on" : ""), onclick: () => { st.deck = k.id; render(); } }, k.title))));
    box.append(h("p", { class: "muted", id: "flash-summary" }, d.cards.length + " cards · " + d.due + " due" + (d.locked ? " · " + d.locked + " more in the full plan" : "")));
    if (d.locked) box.append(h("div", { class: "banner info study-locked" }, h("div", {}, "Free accounts get the first " + d.cards.length + " cards. Unlock Maths for the whole deck."), h("button", { class: "btn line sm", onclick: () => go("plans") }, "See plans")));
    const c = d.cards.find((x) => x.due) || d.cards[0];
    if (!c) return;
    const back = h("div", { class: "flash-back hidden", style: { marginTop: "10px", fontSize: "18px" } }, c.back);
    box.append(h("div", { class: "card flash-card", id: "flash-card", "data-id": c.id, style: { textAlign: "center", padding: "30px" } }, h("div", { style: { fontSize: "20px", fontWeight: 700 } }, c.front), back,
      h("div", { style: { marginTop: "14px", display: "flex", gap: "8px", justifyContent: "center" } },
        h("button", { class: "btn ghost sm", id: "flash-flip", onclick: () => back.classList.remove("hidden") }, "Flip"),
        h("button", { class: "btn ok sm", id: "flash-ok", onclick: async () => { await api("flashcards/review", { deck: d.deck, card_id: c.id, got_it: true }); render(); } }, "I knew it"),
        h("button", { class: "btn line sm", id: "flash-again", onclick: async () => { await api("flashcards/review", { deck: d.deck, card_id: c.id, got_it: false }); render(); } }, "Again"))));
    if (typeof renderMath === "function") renderMath(box);
  }
  async function urduFor(ladder, x) {
    try {
      const r = await api("urdu", { subject: st.subject, question_id: x.id, level: Math.max(1, st.hintLevel || 3) });
      ladder.append(h("div", { class: "card hint-step urdu", id: "urdu-box", dir: "rtl", lang: "ur" }, h("b", {}, "اردو وضاحت"), h("div", { style: { whiteSpace: "pre-wrap" } }, r.text)));
      if (typeof renderMath === "function") renderMath(ladder);
    } catch (e) { ladder.append(errBox(e)); }
  }

  // ---------- Wave 3 ----------
  function shrink(file) {   // phone photos are big: resize to ≤1600 px JPEG before upload (keeps requests small)
    return new Promise((res, rej) => {
      const img = new Image(), url = URL.createObjectURL(file);
      img.onload = () => { const k = Math.min(1, 1600 / Math.max(img.width, img.height)); const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); res({ mime: "image/jpeg", base64: c.toDataURL("image/jpeg", 0.85).split(",")[1] }); };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("That file is not a photo we can read.")); };
      img.src = url;
    });
  }
  function photoButton(ladder, x) {
    const inp = h("input", { type: "file", accept: "image/*", capture: "environment", id: "photo-file", style: { display: "none" }, onchange: async () => {
      const f = inp.files[0]; if (!f) return;
      const wait = h("div", { class: "card muted", id: "photo-wait" }, "📸 Marking your working… (uses " + ((Account.me && Account.me.ent && 4) || 4) + " AI credits)"); ladder.append(wait);
      try {
        const image = await shrink(f);
        const r = await api("photo-mark", { subject: st.subject, question_id: x.id, image });
        wait.remove();
        ladder.append(h("div", { class: "card hint-step", id: "photo-result" }, h("b", {}, "📸 Photo marking: " + r.marks + " / " + r.max),
          h("ol", {}, r.steps.map((s) => h("li", { class: "photo-step " + s.verdict }, (s.verdict === "correct" ? "✅ " : s.verdict === "missing" ? "➖ " : "❌ ") + (s.mark ? "[" + s.mark + "] " : "") + s.step + (s.comment ? " — " + s.comment : "")))),
          r.feedback ? h("p", {}, r.feedback) : null, h("div", { class: "muted small" }, r.credits_left + " AI credits left this month")));
        if (typeof renderMath === "function") renderMath(ladder);
      } catch (e) { wait.remove(); ladder.append(errBox(e)); }
      inp.value = "";
    } });
    return [inp, h("button", { class: "btn ghost sm", id: "photo-mark", title: "Take or upload a photo of your working; AI marks it against the mark scheme (4 credits)", onclick: () => inp.click() }, "📸 Mark my working")];
  }

  async function homeworkTab(box) {
    if (st.hw) {
      const H = await api("homework/" + st.hw);
      box.append(h("div", { class: "card" }, h("b", {}, H.title), " · due " + new Date(H.due_at).toLocaleString(), " ", h("button", { class: "btn line sm", onclick: () => { st.hw = null; render(); } }, "← All homework")));
      if (H.status === "done") {
        box.append(h("div", { class: "card", id: "hw-result" }, h("h3", {}, "Score: " + H.score + " / " + H.max + (H.late ? " · handed in late" : "")), h("ul", {}, (H.result || []).map((i) => h("li", {}, (i.correct ? "✅ " : "❌ ") + i.q + " · " + i.got + "/" + i.max + " · answer: " + (i.answers || []).join("; "))))));
        if (typeof renderMath === "function") renderMath(box);
        return;
      }
      if (isTutor() && !st.student) return;
      const inputs = {}; const wrap = h("div", { id: "hw-qs" });
      for (const x of H.questions) wrap.append(qCard(x, inputs));
      box.append(wrap, h("button", { class: "btn", id: "hw-submit", onclick: async () => { try { const r = await api("homework/" + H.id + "/submit", { answers: collect(inputs) }); toast("Handed in: " + r.score + "/" + r.max, "ok"); render(); } catch (e) { box.append(errBox(e)); } } }, "Hand in"));
      if (typeof renderMath === "function") renderMath(box);
      return;
    }
    const r = await api("homework?" + qs({ student: isTutor() ? "me" : "" }));
    if (!r.homework.length) return box.append(h("p", { class: "muted", id: "hw-empty" }, "No homework yet. When your tutor sets some, it shows up here."));
    box.append(h("div", { id: "hw-list" }, r.homework.map((w) => h("div", { class: "card hw-item " + w.status, "data-id": w.id },
      h("b", {}, w.title), " · " + w.n + " questions · from " + w.tutor_email + " · due " + new Date(w.due_at).toLocaleDateString(),
      w.status === "done" ? " · ✅ " + w.score + "/" + w.max_marks + (w.late ? " (late)" : "") : (new Date(w.due_at) < new Date() ? " · ⚠️ overdue" : ""), " ",
      h("button", { class: "btn sm hw-open", onclick: () => { st.hw = w.id; render(); } }, w.status === "done" ? "See results" : "Start")))));
  }

  async function reportTab(box) {
    const [pv, L] = await Promise.all([api("report/preview?" + qs({ student: st.student })), api("report/links?" + qs({ student: st.student }))]);
    box.append(h("div", { class: "card" }, h("p", {}, "A weekly report parents can open without logging in. It shows only a first name and study numbers — no email or account details. You can switch a link off at any time."),
      h("p", { class: "muted small" }, "This week: " + pv.questions + " questions · " + (pv.accuracy == null ? "—" : pv.accuracy + "%") + " · streak " + pv.streak + " days"),
      h("button", { class: "btn sm", id: "report-create", onclick: async () => {
        try {
          const r = await api("report/share", { student: st.student || undefined });
          const url = new URL(r.path, location.href.split("#")[0]).href;
          const text = "Weekly study report from " + BRAND.name + ": " + url;
          out.innerHTML = "";
          out.append(h("div", { class: "card", id: "report-new" }, h("p", {}, "New link (copy it now — it is only shown once):"), h("input", { id: "report-url", value: url, readonly: true, style: { width: "100%" } }),
            h("div", { style: { marginTop: "8px", display: "flex", gap: "8px" } }, h("a", { class: "btn ok sm", id: "report-wa", href: "https://wa.me/?text=" + encodeURIComponent(text), target: "_blank", rel: "noopener" }, "Share on WhatsApp"), h("a", { class: "btn line sm", href: url, target: "_blank", rel: "noopener" }, "Open"))));
          list.replaceWith(linkList((await api("report/links?" + qs({ student: st.student }))).links));
        } catch (e) { box.append(errBox(e)); }
      } }, "🔗 Make a parent link")));
    const out = h("div"); box.append(out);
    const linkList = (links) => (list = h("ul", { id: "report-links" }, links.map((l) => h("li", { "data-id": l.id }, "…" + l.hint + " · made " + new Date(l.created_at).toLocaleDateString() + " · " + l.views + " views" + (l.revoked_at ? " · switched off" : ""), " ",
      l.revoked_at ? null : h("button", { class: "btn line sm report-revoke", onclick: async () => { await api("report/revoke", { id: l.id, student: st.student || undefined }); render(); } }, "Switch off")))));
    let list; box.append(linkList(L.links));
  }

  async function dashboardTab(box) {
    const d = await api("dashboard");
    box.append(h("p", {}, d.students.length + " students · " + d.behind + " falling behind"));
    if (!d.students.length) return box.append(h("p", { class: "muted" }, "No students yet. Students share their progress with you from their 👥 Share with tutor tab."));
    const tbl = h("table", { class: "dash", id: "dash-table" }, h("tr", {}, ["Student", "Last active", "Streak", "This week", "Latest mock", "Weak topics", "Homework", ""].map((t) => h("th", {}, t))),
      d.students.map((s) => h("tr", { class: s.behind ? "behind" : "", "data-id": s.id },
        h("td", {}, s.name || s.email, s.behind ? h("div", { class: "small bad-txt" }, "⚠️ " + s.behind_reasons.join(", ")) : null),
        h("td", {}, s.last_active ? new Date(s.last_active).toLocaleDateString() : "never"),
        h("td", {}, "🔥 " + s.streak),
        h("td", {}, s.questions + " q · " + (s.accuracy == null ? "—" : s.accuracy + "%")),
        h("td", {}, s.mocks[0] ? s.mocks[0].score + "/" + s.mocks[0].max + (s.mocks[0].grade ? " · " + (s.mocks[0].estimate ? "~" : "") + s.mocks[0].grade : "") : "—"),
        h("td", {}, s.weak_topics.map((t) => t.topic + " " + t.pct + "%").join(", ") || "—"),
        h("td", {}, s.homework.done + " done · " + s.homework.open + " open · " + s.homework.overdue + " overdue"),
        h("td", {}, h("button", { class: "btn sm dash-assign", onclick: () => assignForm(s) }, "Set homework")))));
    box.append(h("div", { style: { overflowX: "auto" } }, tbl));
    const form = h("div", { id: "assign-box" }); box.append(form);
    const hw = await api("homework");
    box.append(h("h3", {}, "Homework you've set"), h("ul", { id: "tutor-hw" }, hw.homework.map((w) => h("li", { "data-id": w.id }, w.student_email + " · " + w.title + " · " + w.status + (w.status === "done" ? " · " + w.score + "/" + w.max_marks + (w.late ? " (late)" : "") : " · due " + new Date(w.due_at).toLocaleDateString()), " ",
      w.status === "set" ? h("button", { class: "btn line sm", onclick: async () => { await api("homework/" + w.id + "/cancel", {}); render(); } }, "Cancel") : null))));
    function assignForm(s) {
      form.innerHTML = "";
      const sub = h("select", { id: "assign-subject" }, (s.subjects.length ? s.subjects : ["maths"]).filter((x) => x === "maths" || (typeof Banks !== "undefined" && Banks.NAMES[x])).map((x) => h("option", { value: x }, subjName(x))));
      const title = h("input", { id: "assign-title", value: "Homework", style: { width: "180px" } });
      const topic = h("input", { id: "assign-topic", placeholder: "topic code (optional)", value: (s.weak_topics[0] && s.weak_topics[0].topic) || "", style: { width: "150px" } });
      const count = h("input", { id: "assign-count", type: "number", min: 1, max: 30, value: 5, style: { width: "60px" } });
      const due = h("input", { id: "assign-due", type: "date", value: new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10) });
      form.append(h("div", { class: "card" }, h("b", {}, "Set homework for " + (s.name || s.email)), h("div", { style: { display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "8px" } }, sub, title, topic, count, due,
        h("button", { class: "btn sm", id: "assign-go", onclick: async () => {
          try { const r = await api("homework", { student: s.id, subject: sub.value, title: title.value, topic: topic.value || undefined, count: Number(count.value), due_at: new Date(due.value + "T23:59:00").toISOString() }); toast("Homework set: " + r.questions + " questions", "ok"); render(); } catch (e) { form.append(errBox(e)); }
        } }, "Set"))));
    }
  }

  let root = null;
  async function render() {
    if (!root) return;
    root.innerHTML = "";
    const title = h("h1", {}, "🎯 My study ");
    root.append(title);
    api("streak?" + qs({ student: st.student })).then((k) => title.append(h("span", { class: "pill ok", id: "streak-pill", title: "Best: " + k.best + " days" }, "🔥 " + k.current + "-day streak" + (k.today_done ? "" : " · do something today!")))).catch(() => {});
    if (isTutor()) {
      const r = await api("students").catch(() => ({ students: [] }));
      st.students = r.students;
      if (st.student && !subjects().includes(st.subject)) st.subject = "maths";
      root.append(h("div", { class: "card" }, h("label", {}, "Viewing ", h("select", { id: "study-student", onchange: (e) => { st.student = e.target.value; st.planSession = null; st.mockPreset = null; st.mistakeFilter = null; if (st.student && st.tab === "practice") st.tab = "heatmap"; render(); } },
        h("option", { value: "" }, "my own account"), r.students.map((s) => h("option", { value: s.id, selected: st.student === s.id }, s.email))))));
    }
    root.append(h("div", { class: "chips", id: "study-subjects" }, subjects().map((s) => h("button", { class: "chip" + (s === st.subject ? " on" : ""), "data-s": s, onclick: () => { st.subject = s; st.q = null; st.topic = null; st.planSession = null; st.mockPreset = null; st.mistakeFilter = null; render(); } }, subjName(s)))));
    const TABS = [["heatmap", "🌡️ Topic heatmap"], ["practice", "✏️ Practice + hints"], ["mistakes", "📕 Mistake Book"], ["mock", "⏱️ Timed mock"], ["warmup", "🔥 Daily warm-up"], ["flash", "🃏 Flashcards"], ["plan", "🗓️ Study plan"], ["share", isTutor() ? "👥 My students" : "👥 Share with tutor"]].concat(isTutor() && !st.student ? [["dashboard", "📊 Dashboard"]] : [], !isTutor() ? [["homework", "📚 Homework"]] : [], [["report", "👪 Parent report"]]);
    root.append(h("div", { class: "chips", id: "study-tabs", style: { margin: "12px 0" } }, TABS.map(([k, t]) => h("button", { class: "chip" + (k === st.tab ? " on" : ""), "data-tab": k, onclick: () => { st.tab = k; st.planSession = null; st.mockPreset = null; st.mistakeFilter = null; render(); } }, t))));
    const box = h("div", { id: "study-body" });
    root.append(box);
    if (st.tab === "heatmap") {
      const holder = h("div", { id: "study-today-home" });
      root.insertBefore(holder, box);
      api("plan?" + qs({ student: st.student })).then((cur) => {
        if (!holder.isConnected) return;
        const card = todayCard(cur);
        if (card) holder.append(card);
      }).catch(() => {});
    }
    try { await ({ dashboard: dashboardTab, homework: homeworkTab, report: reportTab, mock: mockTab, warmup: warmupTab, flash: flashTab, heatmap: heatmapTab, practice: practiceTab, mistakes: mistakesTab, plan: planTab, share: shareTab })[st.tab](box); }
    catch (e) { box.append(errBox(e)); }
    root.dataset.ready = "1";
  }
  if (typeof SCREENS !== "undefined") SCREENS.study = (r) => { root = r; render(); };
  return { render, st };
})();
