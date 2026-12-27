// Welcome tour (spotlight + tooltip) and the "How it works" page. Look and wording only; no ids/classes/data attributes of existing elements are changed.
(function () {
  "use strict";
  const TOUR_KEY = "rb.tour.done"; // new key: JSON map of user id -> true
  const signedIn = () => typeof Account !== "undefined" && Account.enabled && Account.signedIn;
  const userKey = () => { try { const u = Account.me && Account.me.user; return String((u && (u.id || u.email)) || "device"); } catch (e) { return "device"; } };
  const readDone = () => { try { return JSON.parse(localStorage.getItem(TOUR_KEY) || "{}") || {}; } catch (e) { return {}; } };
  const markDone = () => { try { const d = readDone(); d[userKey()] = true; localStorage.setItem(TOUR_KEY, JSON.stringify(d)); } catch (e) {} };
  const isDone = () => !!readDone()[userKey()];
  const narrow = () => window.matchMedia("(max-width: 960px)").matches;
  const drawer = (open) => { const btn = document.getElementById("menu-btn"); if (btn && narrow() && document.body.classList.contains("nav-open") !== open) btn.click(); };
  const navBtn = (id) => document.querySelector('#nav button[data-go="' + id + '"]');
  const pkr = (n) => "Rs " + Number(n || 0).toLocaleString("en-PK");

  // ---------- tour steps ----------
  // tag: Free / Paid / AI. Targets are sidebar buttons (data-go) or selectors.
  const STEPS = [
    { title: "Welcome!", text: "Let's take a quick look around. Use Next, Back or Skip at any time.", tag: "Free", target: () => document.querySelector("#main h1") },
    { title: "Maths papers and AQA-style papers", text: "Find real AQA past paper questions by topic, and try original AQA-style mock papers with hints and worked solutions.", tag: "Free", note: "Free trial: every question for 14 days. After that, choose a plan.", targets: ["papers", "originals"] },
    { title: "Other subjects", text: "Science, English, Computer Science and many more subjects each have their own original practice questions.", tag: "Paid", targets: () => [...document.querySelectorAll('#nav button[id^="nav-"]')].filter((b) => b.dataset.go !== "study").map((b) => b.dataset.go) },
    { title: "AI tools", text: "Explain a topic, solve a question step by step, make practice questions, turn notes into slides, and get teaching tips.", tag: "Paid", ai: true, note: "Needs a plan with AI. Each use takes AI credits.", targets: ["explain", "solve", "practice", "notes", "tips"] },
    { title: "Examiner reports", text: "See the mistakes examiners keep noticing, so you know what to practise before the exam.", tag: "Free", targets: ["insights"] },
    { title: "Planning", text: "Plan one topic or the whole course, and keep your lessons and revision in My timetable.", tag: "Free", targets: ["topicplan", "planner", "calendar"] },
    { title: "Calculator and Settings", text: "Use the built-in calculator, change your name, and find this tour again under Settings.", tag: "Free", targets: ["calc", "settings"] },
    { title: "My study: practice and hints", text: "Practise questions and open hints one step at a time when you get stuck.", tag: "Free", targets: ["study"], tab: "practice" },
    { title: "My study: AI help", text: "Ask the AI coach for a hint, have a photo of your working marked, or read an explanation in Urdu.", tag: "Paid", ai: true, targets: ["study"], tab: "practice" },
    { title: "Flashcards and study tracking", text: "Revise with flashcards, and follow your progress with the topic heatmap, Mistake Book, timed mocks and daily warm-up.", tag: "Free", note: "Free: a small set of flashcards. Paid: every card.", targets: ["study"], tab: "heatmap" },
    { title: "My plan and How it works", text: "See your plan, compare Free and paid plans on “How it works”, and upgrade when you are ready.", tag: "Free", targets: ["account", "howitworks", "plans"] },
  ];
  const stepsFor = () => STEPS.filter((s) => { const t = targetsOf(s); return !s.targets || t.length; });
  function targetsOf(s) {
    if (s.target) { const el = s.target(); return el ? [el] : []; }
    const ids = typeof s.targets === "function" ? s.targets() : s.targets || [];
    return ids.map(navBtn).filter((b) => b && b.offsetParent !== null || (b && narrow()));
  }

  let tour = null;
  function startTour(replay) {
    if (tour) endTour(false);
    if (!signedIn()) return;
    const steps = stepsFor();
    tour = { steps, i: 0, replay: !!replay, layer: null };
    tour.layer = h("div", { id: "tour-layer", role: "dialog", "aria-modal": "false", "aria-label": "Welcome tour" });
    document.body.append(tour.layer);
    show();
  }
  function endTour(done) {
    if (!tour) return;
    tour.layer.remove();
    tour = null;
    drawer(false);
    window.removeEventListener("resize", reposition);
    if (done !== false) markDone();
  }
  async function show() {
    if (!tour) return;
    const s = tour.steps[tour.i];
    const els = targetsOf(s);
    const inNav = els.length && els.every((e) => e.closest("#nav") || e.closest("#sidebar"));
    drawer(!!inNav && narrow());
    if (s.tab && navBtn("study")) {
      // show the matching My study tab so the step points at the real screen
      if (S.screen !== "study") { go("study"); await new Promise((r) => setTimeout(r, 700)); }
    }
    if (narrow()) await new Promise((r) => setTimeout(r, 260));
    if (!tour) return;
    if (els[0]) els[0].scrollIntoView({ block: "nearest" });
    draw(s, targetsOf(s));
  }
  function draw(s, els) {
    const L = tour.layer;
    L.innerHTML = "";
    const rects = els.map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height);
    let box = null;
    if (rects.length) {
      const x1 = Math.min(...rects.map((r) => r.left)), y1 = Math.min(...rects.map((r) => r.top)), x2 = Math.max(...rects.map((r) => r.right)), y2 = Math.max(...rects.map((r) => r.bottom));
      box = { left: x1 - 4, top: y1 - 4, width: x2 - x1 + 8, height: y2 - y1 + 8 };
    }
    if (box) L.append(h("div", { class: "tour-spot", style: { left: box.left + "px", top: box.top + "px", width: box.width + "px", height: box.height + "px" } }));
    else L.append(h("div", { class: "tour-dim" }));
    const last = tour.i === tour.steps.length - 1;
    const tags = h("div", { class: "tour-tags" }, h("span", { class: "tour-tag " + (s.tag === "Free" ? "free" : "paid") }, s.tag), s.ai ? h("span", { class: "ai-badge tour-ai" }, "AI") : null);
    const card = h("div", { class: "tour-card", id: "tour-card" },
      tags,
      h("h2", { class: "tour-title" }, s.title),
      h("p", { class: "tour-text" }, s.text),
      s.note ? h("p", { class: "tour-note" }, s.note) : null,
      h("div", { class: "tour-foot" },
        h("span", { class: "tour-count", id: "tour-count" }, (tour.i + 1) + " / " + tour.steps.length),
        h("div", { class: "tour-btns" },
          h("button", { class: "btn ghost sm", id: "tour-skip", onclick: () => endTour(true) }, "Skip"),
          tour.i ? h("button", { class: "btn line sm", id: "tour-back", onclick: () => { tour.i--; show(); } }, "Back") : null,
          h("button", { class: "btn sm", id: "tour-next", onclick: () => { if (last) endTour(true); else { tour.i++; show(); } } }, last ? "Finish" : "Next"))));
    L.append(card);
    place(card, box);
  }
  function place(card, box) {
    // keep the card in the bottom-right corner so it never covers dialogs or the controls being toured
    card.style.left = "auto";
    card.style.top = "auto";
    card.style.right = "16px";
    card.style.bottom = "16px";
  }
  function reposition() { if (tour) show(); }
  window.addEventListener("resize", reposition);
  document.addEventListener("keydown", (e) => { if (tour && e.key === "Escape") endTour(true); });

  // ---------- How it works page ----------
  let catCache = null;
  async function catalog() { if (!catCache) catCache = await Account.apiJson("catalog"); return catCache; }
  function goPlans() {
    const ov = document.getElementById("how-overlay"); if (ov) ov.remove();
    if (signedIn()) go("plans"); else { const g = document.getElementById("access-gate"); if (g) { const e = g.querySelector("#acct-email"); if (e) e.focus(); } }
  }
  async function renderHow(root, signedOut) {
    root.append(h("h1", {}, "How it works"));
    const intro = h("p", { class: "sub" }, "Start with a 14-day free trial · All subjects & AI included. After that, choose a monthly plan. Here is what each one gives you.");
    root.append(intro);
    const box = h("div", { id: "how-body" }, h("div", { class: "loading" }, h("span", { class: "spinner" }), "Loading plans…"));
    root.append(box);
    let cat;
    try { cat = await catalog(); } catch (e) { box.innerHTML = ""; box.append(h("div", { class: "err" }, "Could not load the plans. Please try again.")); return; }
    box.innerHTML = "";
    const plans = (cat.plans || []).filter((p) => p.active !== false);
    const free = plans.find((p) => p.id === "free");
    const paid = plans.filter((p) => p.id !== "free");
    const subjects = (cat.subjects || []).filter((s) => s.available !== false).length;
    // Free
    box.append(h("div", { class: "card how-free", id: "how-free" },
      h("div", { class: "tour-tags" }, h("span", { class: "tour-tag free" }, "Free")),
      h("h2", {}, free ? free.name : "Free"),
      h("ul", { class: "how-list" },
        h("li", {}, "14-day free trial: every subject, every question and mock paper, and AI help (with trial AI credits), so you can test the whole software."),
        h("li", {}, "Practice and hints, the Mistake Book, timed mocks and the daily warm-up in My study."),
        h("li", {}, "A small set of flashcards, examiner reports, planning tools and the calculator."))));
    // Paid comparison
    const tbl = h("table", { class: "how-table", id: "how-plans" },
      h("thead", {}, h("tr", {}, h("th", {}, "Plan"), h("th", {}, "Subjects"), h("th", {}, "Price / month"), h("th", {}, "With AI / month"), h("th", {}, "AI uses / month"))));
    const tb = h("tbody", {});
    for (const p of paid) tb.append(h("tr", { "data-plan": p.id }, h("td", {}, h("b", {}, p.name)), h("td", {}, p.id === "all" || p.subjects_count >= subjects ? "All (" + subjects + ")" : String(p.subjects_count)), h("td", {}, pkr(p.price_pkr)), h("td", {}, pkr(p.ai_price_pkr)), h("td", {}, Number(p.ai_credits || 0).toLocaleString("en-PK"))));
    tbl.append(tb);
    box.append(h("h2", {}, "Paid plans add"),
      h("div", { class: "card" },
        h("ul", { class: "how-list" },
          h("li", {}, "Every question, mock paper and flashcard in the subjects you choose."),
          h("li", {}, "With AI: AI explanations, step-by-step solving, practice questions, slides, photo marking and Urdu explanations, with a monthly number of AI uses.")),
        h("div", { class: "how-scroll" }, tbl),
        cat.group_discount_pct ? h("p", { class: "small muted" }, "Brothers, sisters and friends who join together get " + cat.group_discount_pct + "% off.") : null));
    // Paying
    const pi = cat.payment_instructions || {};
    box.append(h("h2", {}, "How paying works"),
      h("div", { class: "card", id: "how-pay" },
        h("ol", { class: "how-list" },
          h("li", {}, "Open Plans and choose your subjects, and whether you want AI."),
          h("li", {}, "Send the amount by Meezan Bank transfer, using the bank details shown on the Pay screen."),
          h("li", {}, "Paste the transaction ID from your receipt and press “I've paid”."),
          h("li", {}, "Kinza or Nimrah checks the payment and switches your plan on, usually the same day.")),
        pi.note ? h("p", { class: "small muted" }, pi.note) : null));
    box.append(h("div", { class: "row", style: { marginTop: "16px" } },
      h("button", { class: "btn big", id: "how-upgrade", onclick: goPlans }, signedOut ? "Sign in to see plans" : "Upgrade"),
      signedIn() ? h("button", { class: "btn line", id: "how-tour", onclick: () => startTour(true) }, "Show the welcome tour") : null));
  }
  function openSignedOutHow() {
    let ov = document.getElementById("how-overlay");
    if (!ov) { ov = h("div", { id: "how-overlay" }, h("div", { class: "how-overlay-inner", id: "main-how" }, h("button", { class: "btn line sm how-close", id: "how-close", onclick: () => ov.remove() }, "← Back to sign in"))); document.body.append(ov); }
    const inner = ov.querySelector("#main-how");
    [...inner.querySelectorAll(":scope > :not(.how-close)")].forEach((n) => n.remove());
    renderHow(inner, true);
  }

  // ---------- wiring ----------
  function addNav() {
    const nav = document.getElementById("nav");
    if (!nav || nav.querySelector('button[data-go="howitworks"]')) return;
    const b = h("button", { "data-go": "howitworks", id: "nav-howitworks", onclick: () => go("howitworks") }, h("span", { class: "ico" }, "❓"), "How it works");
    const settings = nav.querySelector('button[data-go="settings"]');
    if (settings) settings.after(b); else nav.append(b);
  }
  function boot() {
    if (typeof SCREENS !== "undefined") SCREENS.howitworks = (root) => { renderHow(root, false); };
    addNav();
    // signed-out: link on the sign-in card
    const gate = document.getElementById("access-gate");
    if (gate && !gate.querySelector("#gate-how")) {
      const card = gate.querySelector(".gate-card") || gate;
      card.append(h("p", { class: "small gate-how" }, h("a", { href: "#", id: "gate-how", onclick: (e) => { e.preventDefault(); openSignedOutHow(); } }, "How it works: free and paid plans")));
    }
    // replay button in Settings (replaces the old tour button)
    if (typeof SCREENS !== "undefined" && SCREENS.settings && !SCREENS.settings.__tour) {
      const prev = SCREENS.settings;
      const wrapped = function (root) {
        prev(root);
        const old = [...root.querySelectorAll("button")].find((b) => /welcome tour again/.test(b.textContent));
        const btn = h("button", { class: "btn ghost", id: "tour-replay", onclick: () => startTour(true) }, "👋 Replay welcome tour");
        if (old) old.replaceWith(btn);
        else { const about = [...root.querySelectorAll("h2")].find((x) => x.textContent.trim() === "About"); if (about) about.before(h("div", { class: "card" }, btn)); else root.append(h("div", { class: "card" }, btn)); }
      };
      wrapped.__tour = true;
      SCREENS.settings = wrapped;
    }
    // first sign-in: start automatically once the app is ready (sign-in can happen after this script loads)
    const t = setInterval(() => {
      if (window.__ready === true && signedIn()) { clearInterval(t); addNav(); setTimeout(() => { if (!isDone() && !tour && (!navigator.webdriver || /[?&]tour=1/.test(location.search))) startTour(false); }, 600); }
    }, 250);
  }
  // stop the old modal walkthrough from opening on top of the new tour
  try { walkthrough = () => {}; } catch (e) {}
  window.Tour = { start: startTour, steps: STEPS };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
