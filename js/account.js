// Student accounts: sign-in (Supabase Google/email, or demo email login on the preview), plans, Unlock & payment,
// AI through the server (credits), and content served by entitlement. On a site without /api (GitHub Pages)
// this file does nothing and the old access-code lock works exactly as before.
const Account = (() => {
  const BANK_FILE = /^(original\/|[a-z]+\/[a-z-]+\/(pdfs|qimg|img)\/)/;   // original Maths files and subject-bank files (science/…, english/…)
  const LS_TOKEN = "kms.session";
  let cfg = null, sb = null, token = null, me = null, enabled = false, lastEntSig = "";
  const pkr = (n) => "Rs " + Number(n || 0).toLocaleString("en-PK");
  const legacyHash = () => { try { return localStorage.getItem("nms.access"); } catch (e) { return null; } };
  const signedIn = () => !!(me && me.kind === "account");
  const usesApi = () => enabled && !!(me && (me.kind === "account" || me.kind === "legacy"));
  function headers(extra = {}) {
    const h = { ...extra };
    if (token) h.Authorization = "Bearer " + token;
    else if (legacyHash()) h["X-Legacy-Access"] = legacyHash();
    return h;
  }
  async function apiFetch(path, opts = {}) {
    const o = { ...opts, headers: headers(opts.headers || {}) };
    if (o.body && typeof o.body !== "string") { o.body = JSON.stringify(o.body); o.headers["Content-Type"] = "application/json"; }
    if (o.body && typeof o.body === "string") o.body = stripKeys(o.body);
    return fetch("api/" + path.replace(/^\/?(api\/)?/, ""), o);
  }
  async function apiJson(path, opts) {
    const r = await apiFetch(path, opts);
    let j = null;
    try { j = await r.json(); } catch (e) {}
    if (!r.ok) { const e = new Error((j && j.error) || "Request failed (" + r.status + ")"); e.code = j && j.code; e.status = r.status; e.data = j; throw e; }
    return j;
  }
  function loadScript(src) {
    return new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = rej; document.head.append(s); });
  }
  async function init() {
    wrapLate(); // go() and updateAIStatus() live in main.js, which loads after this file
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 5000);
      const r = await fetch("api/config", { cache: "no-store", signal: ctl.signal });
      clearTimeout(t);
      if (r.ok && /json/.test(r.headers.get("content-type") || "")) { cfg = await r.json(); enabled = !!(cfg && cfg.mode); }
    } catch (e) {}
    if (!enabled) return;
    document.body.classList.add("accounts");
    if (cfg.mode === "supabase") {
      try {
        await loadScript("vendor/supabase.js");
        sb = supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" } });
        const { data } = await sb.auth.getSession();
        token = data && data.session ? data.session.access_token : null;
        sb.auth.onAuthStateChange((ev, s) => { token = s ? s.access_token : null; });
        if (location.search.includes("code=")) history.replaceState(null, "", location.pathname);
      } catch (e) { console.error(e); }
    } else {
      try { token = localStorage.getItem(LS_TOKEN); } catch (e) {}
    }
    await refresh();
  }
  async function refresh() {
    if (!token && !legacyHash()) { me = { kind: "anon" }; return me; }
    try {
      me = await apiJson("me");
    } catch (e) {
      if (e.status === 401 && token) { token = null; try { localStorage.removeItem(LS_TOKEN); } catch (x) {} if (sb) await sb.auth.signOut().catch(() => {}); me = { kind: "anon" }; }
      else if (!me) me = { kind: "anon" };
    }
    return me;
  }
  function entSig() { const e = me && me.ent; return e ? [e.plan, e.role, e.ai, (e.subjects || []).join(",")].join("|") : ""; }
  function applyToAccess() {
    if (!enabled) return;
    if (signedIn()) Access.setAccount({ level: me.ent.ai ? "full" : "app", role: me.ent.role === "tutor" ? "tutor" : "student" });
    else Access.setAccount(null);
    lastEntSig = entSig();
  }
  async function recheck() {
    await refresh();
    if (!signedIn()) return location.reload();
    if (entSig() !== lastEntSig) return location.reload();
    applyToAccess();
    updateAIStatus();
  }
  async function signOut() {
    if (sb) await sb.auth.signOut().catch(() => {});
    token = null;
    try { localStorage.removeItem(LS_TOKEN); } catch (e) {}
    location.reload();
  }
  async function afterSignIn(tok) {
    if (tok) { token = tok; if (!sb) try { localStorage.setItem(LS_TOKEN, tok); } catch (e) {} }
    await refresh();
    applyToAccess();
    const g = document.getElementById("access-gate");
    if (g) g.remove();
    document.body.classList.remove("app-locked");
    startApp();
  }

  // ---------- sign-in screen ----------
  function showGate() {
    let mode = "signin";
    const msg = h("div", { class: "gate-msg", role: "alert" });
    const nameIn = h("input", { type: "text", id: "acct-name", placeholder: "Your name", autocomplete: "name" });
    const emailIn = h("input", { type: "email", id: "acct-email", placeholder: "Email", autocomplete: "email", required: true });
    const pwIn = h("input", { type: "password", id: "acct-password", placeholder: "Password (8+ characters)", autocomplete: "current-password", required: true });
    const submit = h("button", { class: "btn big", type: "submit", id: "acct-submit" }, "Sign in");
    const nameRow = h("div", { class: "hidden" }, nameIn);
    const switchBtn = h("button", { type: "button", class: "btn ghost sm", id: "acct-switch" }, "New here? Create an account");
    const setMode = (m) => {
      mode = m;
      nameRow.classList.toggle("hidden", m !== "signup");
      submit.textContent = m === "signup" ? "Create account" : "Sign in";
      switchBtn.textContent = m === "signup" ? "Already have an account? Sign in" : "New here? Create an account";
      pwIn.autocomplete = m === "signup" ? "new-password" : "current-password";
      msg.textContent = "";
    };
    switchBtn.onclick = () => setMode(mode === "signup" ? "signin" : "signup");
    const form = h("form", { class: "gate-form acct-form", onsubmit: async (e) => {
      e.preventDefault();
      msg.textContent = "";
      submit.disabled = true;
      try {
        if (sb) {
          if (mode === "signup") {
            const { data, error } = await sb.auth.signUp({ email: emailIn.value.trim(), password: pwIn.value, options: { data: { full_name: nameIn.value.trim() }, emailRedirectTo: location.origin + location.pathname } });
            if (error) throw error;
            if (!data.session) { msg.textContent = "Check your email and tap the link to confirm your account, then sign in."; return; }
            await afterSignIn(data.session.access_token);
          } else {
            const { data, error } = await sb.auth.signInWithPassword({ email: emailIn.value.trim(), password: pwIn.value });
            if (error) throw error;
            await afterSignIn(data.session.access_token);
          }
        } else {
          const r = await apiJson(mode === "signup" ? "auth/signup" : "auth/login", { method: "POST", body: { email: emailIn.value, password: pwIn.value, name: nameIn.value } });
          await afterSignIn(r.token);
        }
      } catch (err) {
        msg.textContent = err.message || "Something went wrong. Please try again.";
      } finally { submit.disabled = false; }
    } }, nameRow, emailIn, pwIn, submit);
    const google = h("button", { class: "btn big line google-btn", type: "button", id: "acct-google", onclick: async () => {
      if (!sb) { msg.textContent = "Google sign-in switches on when the site is connected to Supabase. On this preview, use email and password."; return; }
      const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname } });
      if (error) msg.textContent = error.message;
    } }, h("span", { class: "g-logo" }, "G"), " Continue with Google");
    const forgot = sb ? h("button", { type: "button", class: "btn ghost sm", onclick: async () => {
      if (!emailIn.value.trim()) { msg.textContent = "Type your email first, then tap “Forgot password”."; return; }
      const { error } = await sb.auth.resetPasswordForEmail(emailIn.value.trim(), { redirectTo: location.origin + location.pathname });
      msg.textContent = error ? error.message : "We've emailed you a link to reset your password.";
    } }, "Forgot password?") : null;
    // the old access-code login keeps working
    const codeIn = h("input", { type: "text", id: "access-code", placeholder: "Access code", autocomplete: "off", autocapitalize: "characters", spellcheck: "false", "aria-label": "Access code" });
    const codeMsg = h("div", { class: "gate-msg", role: "alert" });
    const codeForm = h("form", { class: "gate-form", onsubmit: async (e) => {
      e.preventDefault();
      if (!codeIn.value.trim()) { codeMsg.textContent = "Please type your access code."; return; }
      const r = await Access.tryCode(codeIn.value);
      if (r) { await refresh(); gate.remove(); document.body.classList.remove("app-locked"); startApp(); }
      else { codeMsg.textContent = "That code didn't work. Please check it and try again."; codeIn.select(); }
    } }, codeIn, h("button", { class: "btn", type: "submit" }, "Unlock"));
    const gate = h("div", { id: "access-gate" }, h("div", { class: "gate-card" },
      h("div", { class: "logo gate-logo" }, BRAND.mark),
      h("div", { class: "gate-brand" }, BRAND.name),
      cfg && cfg.demo ? h("div", { class: "demo-pill" }, "PREVIEW · demo accounts, data may reset") : null,
      h("h1", {}, "Sign in to start"),
      h("p", { class: "sub" }, "14-day free trial · All subjects & AI included. After 14 days, choose a monthly plan to keep revising."),
      google,
      h("div", { class: "or" }, "or"),
      form, h("div", { class: "row gate-links" }, switchBtn, forgot), msg,
      h("details", { class: "legacy-code", id: "legacy-details" }, h("summary", {}, "Have an access code from your tutor?"), codeForm, codeMsg),
      h("p", { class: "muted small gate-foot" }, "AQA GCSE · " + BRAND.name)));
    document.body.append(gate);
    setTimeout(() => emailIn.focus(), 50);
    window.__gateShown = true;
  }

  // ---------- nav, banners, AI pill ----------
  function decorateNav(nav) {
    // original subject banks (accounts site only): one nav entry per group (Science, English, …) for signed-in accounts and tutor devices
    if (typeof Banks !== "undefined" && (signedIn() || (usesApi() && Access.isTutor()))) {
      let after = nav.querySelector('button[data-go="originals"]');
      for (const [g, G] of Object.entries(Banks.GROUPS)) {
        const b = h("button", { "data-go": g, id: "nav-" + g, onclick: () => go(g) }, h("span", { class: "ico" }, G.ico), G.title);
        if (after) after.after(b); else nav.append(b);
        after = b;
      }
    }
    if (!signedIn()) return;
    nav.append(h("div", { class: "sep" }, "Account"));
    if (typeof Study !== "undefined") nav.append(h("button", { "data-go": "study", id: "nav-study", onclick: () => go("study") }, h("span", { class: "ico" }, "🎯"), "My study"));
    nav.append(h("button", { "data-go": "account", onclick: () => go("account") }, h("span", { class: "ico" }, "⭐"), "My plan"));
    if (me.user.isAdmin) nav.append(h("button", { "data-go": "admin", onclick: () => go("admin") }, h("span", { class: "ico" }, "🛠️"), "Admin"));
    nav.append(h("button", { id: "nav-signout", title: "Sign out of " + me.user.email, onclick: () => signOut() }, h("span", { class: "ico" }, "🚪"), "Sign out"));
    const foot = document.querySelector(".side-foot");
    if (foot) foot.append(h("div", { class: "acct-foot small" }, h("span", { class: "muted", title: me.user.email }, me.user.email), " · ", h("a", { href: "#", id: "acct-signout", onclick: (e) => { e.preventDefault(); signOut(); } }, "Sign out")));
  }
  function freeMaths() { return signedIn() && !(me.ent.subjects || []).includes("maths"); }
  function banners(id) {
    const m = document.getElementById("main");
    if (!m || !signedIn()) return;
    const add = (el) => m.prepend(el);
    const e = me.ent || {};
    if (e.trial_expired && !["plans", "account"].includes(id))
      add(h("div", { class: "banner warn acct-banner", id: "trial-banner" }, h("div", {}, h("b", {}, "⏳ Your 14-day free trial has ended"), h("div", {}, "Choose a plan to keep revising.")), h("button", { class: "btn", onclick: () => go("plans") }, "See plans")));
    else if (e.trial && !e.trial_expired && ["home", "papers", "originals", "practice", "account", "study"].includes(id))
      add(h("div", { class: "banner info acct-banner", id: "trial-banner" }, h("div", {}, h("b", {}, `Free trial · ${e.trial_days_left} day${e.trial_days_left === 1 ? "" : "s"} left`), h("div", {}, "14-day free trial · All subjects & AI included. Choose a plan before it ends to keep revising.")), h("button", { class: "btn line", onclick: () => go("plans") }, "See plans")));
    if (!e.trial_expired && freeMaths() && ["home", "papers", "originals", "practice"].includes(id))
      add(h("div", { class: "banner info acct-banner", id: "free-banner" }, h("div", {}, h("b", {}, "Free sample"), h("div", {}, "You're seeing a few questions per topic and one full mock set. Unlock Maths for every question and all 27 mock sets.")), h("button", { class: "btn", onclick: () => go("plans") }, "🔓 Unlock Maths")));
    if (me.renew) add(h("div", { class: "banner warn acct-banner", id: "renew-banner" }, h("div", {}, h("b", {}, me.renew.expired ? "Your plan has ended" : `Your plan ends in ${me.renew.days} day${me.renew.days === 1 ? "" : "s"}`), h("div", {}, me.renew.expired ? "Renew to get your subjects and AI back." : "Renew now so nothing gets locked.")), h("button", { class: "btn", onclick: () => go("plans") }, "Renew")));
    if (me.pending && me.pending.length && id === "home") add(h("div", { class: "banner info acct-banner" }, h("div", {}, h("b", {}, "Payment received — waiting for confirmation"), h("div", {}, "Reference " + me.pending[0].ref + ". Your plan switches on as soon as it is confirmed."))));
  }
  function afterStart() {
    if (cfg && cfg.demo && !document.getElementById("demo-flag")) document.body.append(h("div", { id: "demo-flag" }, "PREVIEW · demo data"));
    banners(S.screen);
  }
  function planBox(text) {
    return h("div", { class: "banner warn" }, h("div", {}, h("b", {}, "🔒 AI tools"), h("div", {}, text)), h("button", { class: "btn line", onclick: () => go("plans") }, "See plans"));
  }
  function showUnlockPrompt(subject) {
    modal(h("div", { class: "unlock-modal" }, h("h2", {}, "🔒 This is part of the full plan"), h("p", {}, "Unlock " + (subject === "maths" ? "Maths" : (typeof Banks !== "undefined" && Banks.NAMES[subject]) || "this subject") + " to open every mock paper, mark scheme and question."), h("div", { class: "row" }, h("button", { class: "btn", id: "unlock-go", onclick: () => { closeModal(); Account._pre = subject === "maths" ? null : subject; go("plans"); } }, "🔓 Unlock"), h("button", { class: "btn ghost", onclick: closeModal }, "Not now"))));
  }

  // Admins' own Gemini key: kept ONLY in this browser (localStorage "nms.settings"), never sent to our server.
  const KEY_FIELDS = /"(geminiKey|xaiKey|apiKey|api_key)"\s*:/;
  function stripKeys(body) {
    if (!KEY_FIELDS.test(body)) return body;
    try { const o = JSON.parse(body); const walk = (v) => { if (v && typeof v === "object") for (const k of Object.keys(v)) { if (["geminiKey", "xaiKey", "apiKey", "api_key"].includes(k)) delete v[k]; else walk(v[k]); } }; walk(o); return JSON.stringify(o); } catch (e) { return body; }
  }
  const isAdminUser = () => !!(signedIn() && me && me.user && me.user.isAdmin);
  function adminOwnKey() {
    if (!isAdminUser()) return "";
    try { return String((JSON.parse(localStorage.getItem("nms.settings") || "{}") || {}).geminiKey || "").trim(); } catch (e) { return ""; }
  }
  function setAdminOwnKey(v) {
    let s = {};
    try { s = JSON.parse(localStorage.getItem("nms.settings") || "{}") || {}; } catch (e) {}
    if (v) s.geminiKey = v; else delete s.geminiKey;
    localStorage.setItem("nms.settings", JSON.stringify(s));
    if (typeof S !== "undefined" && S.store) { S.store.settings = S.store.settings || {}; if (v) S.store.settings.geminiKey = v; else delete S.store.settings.geminiKey; }
  }
  // ---------- wrap the existing app (only when the site has accounts) ----------
  function wrapApp() {
    const _load = api.loadData, _open = api.openPdf, _ai = api.ai;
    api.loadData = async function () {
      if (!usesApi()) return _load.apply(this, arguments);
      const tutor = Access.isTutor();
      const trialOver = () => signedIn() && !!(me.ent && me.ent.trial_expired);
      if (trialOver()) return { spec: { units: [], spec: [] }, papers: { papers: [], reports: [], snapshots: [] }, questions: [], videos: [], extra: { papers: [], questions: [] }, edition: "student", originals: { questions: [], papers: [] }, dataDir: "", extraDir: "" };
      const get = (f) => apiJson("content/" + f);
      const [spec, papers, questions, videos, oq, op] = await Promise.all([
        get(tutor ? "spec.json" : "spec_student.json"), tutor ? get("papers.json") : { papers: [], reports: [], snapshots: [] }, tutor ? get("questions.json") : [],
        get("videos.json").catch(() => []), get("original_questions.json"), get("original_papers.json")]);
      return { spec, papers, questions, videos, extra: { papers: [], questions: [] }, edition: tutor ? "full" : "student", originals: { questions: oq, papers: op.papers || [] }, dataDir: "", extraDir: "" };
    };
    api.openPdf = function (name, page) {
      if (!usesApi() || /^import-/.test(name)) return _open.apply(this, arguments);
      const orig = BANK_FILE.test(name);
      if (!orig && !Access.isTutor()) return Promise.resolve({ ok: false });
      const w = window.open("", "_blank");
      return apiFetch("file-url?path=" + encodeURIComponent(orig ? name : "pdfs/" + name)).then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (r.ok) { const u = j.url + (page ? "#page=" + page : ""); if (w) w.location.href = u; else location.href = u; return { ok: true }; }
        if (w) w.close();
        if (j.code === "LOCKED") showUnlockPrompt(j.subject || "maths"); else toast(j.error || "Could not open the file.", "bad");
        return { ok: false, code: j.code };
      });
    };
    api.ai = async function (req) {
      if (!signedIn()) return _ai.apply(this, arguments);
      // Admin with their own key saved in this browser: call Google directly, no server AI, no credits.
      if (adminOwnKey()) return _ai.apply(this, arguments);
      try {
        const j = await apiJson("ai", { method: "POST", body: req });
        me.ent.credits_left = j.credits_left;
        updateAIStatus();
        return { ok: true, text: j.text, provider: j.provider, model: j.model, usedFallback: false };
      } catch (e) {
        return { ok: false, code: e.code || "ERR", error: e.message };
      }
    };
    const _imgSrc = imgSrc;
    imgSrc = function (f) {
      if (!usesApi() || /^file:|^data:|^blob:/.test(f)) return _imgSrc(f);
      return "api/file?path=" + encodeURIComponent(BANK_FILE.test(f) ? f : "qimg/" + f) + "&t=" + encodeURIComponent(me.fileToken);
    };
    const _aiLocked = aiLocked;
    aiLocked = function () { return adminOwnKey() ? false : _aiLocked(); };
    const _aiReady = aiReady;
    aiReady = function () { return adminOwnKey() ? true : signedIn() ? !!me.ent.ai : _aiReady(); };
    const _locked = lockedBox;
    lockedBox = function () { return signedIn() ? planBox(me.ent.expired ? "Your plan has ended. Renew to switch AI back on." : "AI help is part of the plans “with AI”.") : _locked(); };
    const _err = errorBox;
    errorBox = function (r) { return signedIn() && ["NO_AI", "NO_CREDITS", "CAP", "AI_OFF"].includes(r.code) ? planBox(r.error) : _err(r); };
    const _settings = SCREENS.settings;
    SCREENS.settings = function (root) {
      _settings(root);
      if (!signedIn()) return;
      // replace the "bring your own key" AI section and the device-code section with account info
      const hs = [...root.querySelectorAll("h2")];
      for (const title of ["AI tools", "Access on this device"]) {
        const h2 = hs.find((x) => x.textContent.trim() === title);
        if (!h2) continue;
        let n = h2.nextElementSibling;
        while (n && n.tagName !== "H2") { const nx = n.nextElementSibling; n.remove(); n = nx; }
        if (title === "AI tools") {
          h2.after(h("div", { class: "card" }, me.ent.ai ? h("div", {}, "AI is part of your plan. ", h("b", {}, me.ent.credits_left + " of " + me.ent.credits_total), " credits left this month (photo marking uses " + (4) + ").") : h("div", {}, "AI help is part of the plans “with AI”. "), h("div", { style: { marginTop: "10px" } }, h("button", { class: "btn line sm", onclick: () => go("account") }, "My plan"))));
          if (isAdminUser()) h2.nextElementSibling.after(adminKeyCard());
        } else { h2.textContent = "Your account"; h2.after(h("div", { class: "card" }, h("div", {}, "Signed in as ", h("b", {}, me.user.email)), h("div", { style: { marginTop: "10px" } }, h("button", { class: "btn line sm", onclick: signOut }, "Sign out")))); }
      }
    };
  }

    function adminKeyCard() {
      const cur = adminOwnKey();
      const inp = h("input", { type: "password", class: "grow", id: "admin-gemini-key", value: cur, placeholder: "Paste your own Gemini API key", autocomplete: "off" });
      const out = h("div", { id: "admin-gemini-out", style: { marginTop: "10px" } });
      const save = () => { setAdminOwnKey(inp.value.trim()); inp.value = adminOwnKey(); updateAIStatus(); toast(adminOwnKey() ? "Saved in this browser only" : "Key removed — AI uses the server again", "ok"); };
      const test = async () => {
        save();
        out.innerHTML = "";
        const t = await askAI({ prompt: "Reply with exactly: The AI is working.", maxTokens: 200 }, out, { loadingText: "Testing the connection…" });
        if (t) { out.innerHTML = ""; out.append(h("div", { class: "okbox" }, "🎉 It works! ", t)); }
      };
      return h("div", { class: "card", id: "admin-gemini-card" },
        h("b", {}, "🔑 Your own Gemini API key (admins only)"),
        h("p", { class: "small muted" }, "Saved only in this browser on this device. It is never sent to or stored on the " + BRAND.name + " server. When a key is saved, your AI features use it directly with Google and don't use plan credits. Leave it empty and press Save to go back to the normal server AI."),
        h("div", { class: "row", style: { marginTop: "10px" } }, field("Gemini API key", inp)),
        h("div", { class: "row", style: { marginTop: "12px" } }, h("button", { class: "btn", id: "admin-gemini-save", onclick: save }, "💾 Save"), h("button", { class: "btn line", id: "admin-gemini-test", onclick: test }, "Test"), h("button", { class: "btn ghost", id: "admin-gemini-clear", onclick: () => { inp.value = ""; save(); } }, "Remove key")),
        h("div", { class: "small muted", id: "admin-gemini-state", style: { marginTop: "8px" } }, cur ? "✅ A key is saved in this browser — your AI uses it." : "No key saved — AI uses the server."),
        out);
    }
  function wrapLate() {
    if (wrapLate.done) return;
    wrapLate.done = true;
    const _status = updateAIStatus;
    updateAIStatus = function () {
      if (!signedIn()) return _status();
      const el = document.getElementById("ai-status");
      if (!el) return;
      if (adminOwnKey()) { el.textContent = "AI: your own key"; el.className = "pill ok"; el.style.cursor = "pointer"; el.onclick = () => go("settings"); return; }
      const e = me.ent;
      el.textContent = e.ai ? "AI: " + e.credits_left + " credits" : "AI: not in plan";
      el.className = "pill " + (e.ai ? (e.credits_left > 0 ? "ok" : "bad") : "locked");
      el.style.cursor = "pointer";
      el.onclick = () => go("account");
    };
    const _go = go;
    const TRIAL_OPEN = new Set(["plans", "account", "settings", "admin", "howitworks"]);
    go = function (id) {
      if (signedIn() && me.ent && me.ent.trial_expired && !TRIAL_OPEN.has(id)) {
        S.screen = id;
        const m = document.getElementById("main");
        if (m) {
          m.innerHTML = "";
          document.querySelectorAll("#nav button").forEach((b) => b.classList.toggle("active", b.dataset.go === id));
          m.append(trialCard());
        }
        banners(id);
        return;
      }
      _go(id); banners(id);
    };
  }

  function trialCard() {
    const pending = me.pending && me.pending.length;
    return h("div", { class: "card trial-ended", id: "trial-ended", style: { maxWidth: "620px", margin: "30px auto", textAlign: "center", padding: "28px" } },
      h("div", { style: { fontSize: "44px" } }, "⏳"),
      h("h1", {}, "Your 14-day free trial has ended"),
      h("p", { class: "sub" }, "Your 14-day free trial has ended. Choose a plan to keep revising."),
      pending ? h("div", { class: "banner info" }, h("div", {}, h("b", {}, "Payment received — waiting for confirmation"), h("div", {}, "Reference " + me.pending[0].ref + ". Your plan switches on as soon as it is confirmed."))) : null,
      h("div", { class: "row", style: { justifyContent: "center", marginTop: "14px" } },
        h("button", { class: "btn big", id: "trial-plans", onclick: () => go("plans") }, "🔓 See plans & buy"),
        h("button", { class: "btn line", onclick: () => go("account") }, "My plan")));
  }

  // ---------- My plan ----------
  async function accountScreen(root) {
    await refresh();
    const e = me.ent;
    root.append(h("h1", {}, "⭐ My plan"));
    const exp = e.expires_at ? new Date(e.expires_at) : null;
    root.append(h("div", { class: "card plan-card", id: "my-plan" },
      h("div", { class: "row", style: { justifyContent: "space-between", alignItems: "center" } },
        h("div", {}, h("div", { class: "muted small" }, "Current plan"), h("div", { class: "plan-name" }, e.planName + (e.ai ? " + AI" : "")),
          h("div", { class: "muted small" }, e.role === "tutor" ? "Tutor account" : exp ? (e.expired ? "Ended " : "Renews / ends ") + fmtDate(exp) : e.plan === "free" ? (e.trial ? (e.trial_expired ? "Free trial ended — choose a plan to keep revising" : `Free trial · ${e.trial_days_left} day${e.trial_days_left === 1 ? "" : "s"} left`) : "Free") : "No end date")),
        h("button", { class: "btn", id: "change-plan", onclick: () => go("plans") }, e.plan === "free" ? "🔓 Unlock subjects" : "Change / renew plan")),
      e.ai ? h("div", { class: "credits" }, h("div", { class: "bar" }, h("i", { style: { width: Math.round(100 * e.credits_left / Math.max(1, e.credits_total)) + "%" } })), h("div", { class: "small", id: "credits-left" }, e.credits_left + " of " + e.credits_total + " AI credits left this month · a question costs 1, photo marking costs 4 · resets on the 1st")) : null));
    if (me.pending && me.pending.length) root.append(h("div", { class: "banner info" }, h("div", {}, h("b", {}, "Waiting for confirmation"), h("div", {}, me.pending.map((p) => p.ref + " · " + pkr(p.amount_pkr)).join(" · ")))));
    // redeem
    const codeIn = h("input", { type: "text", class: "grow", id: "redeem-code", placeholder: "Unlock code or old access code", autocomplete: "off", autocapitalize: "characters", spellcheck: "false" });
    const rmsg = h("div", { class: "small", style: { marginTop: "8px" } });
    const redeem = async (body) => {
      rmsg.textContent = "";
      try { const r = await apiJson("redeem", { method: "POST", body }); toast(r.message, "ok"); setTimeout(() => location.reload(), 600); }
      catch (err) { rmsg.textContent = err.message; rmsg.style.color = "var(--bad)"; }
    };
    root.append(h("h2", {}, "Have a code?"), h("div", { class: "card" }, h("div", { class: "row" }, codeIn, h("button", { class: "btn", id: "redeem-btn", onclick: () => redeem({ code: codeIn.value }) }, "Redeem")),
      legacyHash() ? h("div", { style: { marginTop: "10px" } }, h("button", { class: "btn line sm", id: "convert-device", onclick: () => redeem({ legacyHash: legacyHash() }) }, "Move this device's access code to my account")) : null, rmsg));
    // subjects
    const subs = (await apiJson("catalog")).subjects;
    root.append(h("h2", {}, "Subjects"));
    const grid = h("div", { class: "subj-grid", id: "subjects" });
    for (const s of subs) {
      const has = (e.subjects || []).includes(s.id);
      const state = has ? "unlocked" : s.id === "maths" ? "sample" : s.available ? "locked" : "soon";
      grid.append(h("div", { class: "subj " + state, "data-subject": s.id }, h("b", {}, s.name), h("span", { class: "muted small" }, "AQA " + (s.spec || "")),
        state === "unlocked" ? h("span", { class: "tag ok" }, "✓ Unlocked") : state === "sample" ? h("span", { class: "tag" }, "Free sample") : state === "soon" ? h("span", { class: "tag muted" }, "Coming soon") : null,
        state === "sample" || state === "locked" ? h("button", { class: "btn sm unlock-btn", onclick: () => { Account._pre = s.id; go("plans"); } }, "🔓 Unlock") : null,
        typeof Science !== "undefined" && Science.NAMES[s.id] && s.available ? h("button", { class: "btn line sm open-subj", onclick: () => Science.open(s.id) }, state === "unlocked" ? "Open" : "Free sample") : null));
    }
    root.append(grid, h("p", { class: "muted small" }, "More AQA GCSE subjects are on the way. Subjects you choose now unlock automatically as they arrive."));
    root.append(h("div", { style: { marginTop: "16px" } }, h("button", { class: "btn ghost", onclick: signOut }, "Sign out")));
  }

  // ---------- Plans & payment ----------
  async function plansScreen(root) {
    const cat = await apiJson("catalog");
    await refresh();
    const e = me.ent;
    if (e.trial_expired) root.append(h("div", { class: "banner warn acct-banner", id: "trial-ended-plans" }, h("div", {}, h("b", {}, "⏳ Your 14-day free trial has ended"), h("div", {}, "Your 14-day free trial has ended. Choose a plan to keep revising."))));
    root.append(h("h1", {}, "🔓 Plans"), h("p", { class: "sub" }, "Monthly plans. Pay by JazzCash or bank transfer — your plan switches on when the payment is confirmed. Upgrading only costs the difference."));
    const st = { plan: e.active && e.storedPlan !== "tutor" ? e.storedPlan : "s1", ai: e.active ? !!e.storedAi : false, subjects: new Set(e.active ? (e.chosenSubjects || []).filter((x) => x !== "*") : []) };
    if (Account._pre) { st.subjects.add(Account._pre); Account._pre = null; }
    if (!st.subjects.size) st.subjects.add("maths");
    const cards = h("div", { class: "plan-grid", id: "plan-grid" });
    const subjBox = h("div", { class: "card", id: "subject-picker" });
    const quoteBox = h("div", { class: "card quote", id: "quote" });
    const payBox = h("div", { id: "pay-box" });
    const aiToggle = h("input", { type: "checkbox", id: "with-ai" });
    aiToggle.checked = st.ai;
    aiToggle.onchange = () => { st.ai = aiToggle.checked; renderCards(); requote(); };
    const planOf = (id) => cat.plans.find((p) => p.id === id);
    function renderCards() {
      cards.innerHTML = "";
      for (const p of cat.plans.filter((x) => x.id !== "free")) {
        cards.append(h("button", { class: "plan " + (st.plan === p.id ? "on" : ""), "data-plan": p.id, onclick: () => { st.plan = p.id; renderCards(); renderSubjects(); requote(); } },
          h("b", {}, p.name), h("div", { class: "price" }, pkr(st.ai ? p.ai_price_pkr : p.price_pkr), h("span", { class: "muted small" }, " / month")),
          h("div", { class: "muted small" }, st.ai ? `with AI · ${p.ai_credits.toLocaleString()} credits` : `with AI: ${pkr(p.ai_price_pkr)}`)));
      }
    }
    function renderSubjects() {
      subjBox.innerHTML = "";
      const p = planOf(st.plan);
      if (p.subjects_count >= 999) { subjBox.append(h("div", {}, h("b", {}, "All subjects"), " — every subject, including new ones as they arrive.")); return; }
      while (st.subjects.size > p.subjects_count) st.subjects.delete([...st.subjects].pop());
      const head = h("div", { class: "small", id: "subj-count" });
      const upd = () => { head.textContent = `Choose ${p.subjects_count} subject${p.subjects_count > 1 ? "s" : ""} — ${st.subjects.size} chosen`; };
      subjBox.append(head);
      const wrap = h("div", { class: "chips" });
      for (const s of cat.subjects) {
        const cb = h("input", { type: "checkbox", value: s.id });
        cb.checked = st.subjects.has(s.id);
        cb.onchange = () => {
          if (cb.checked) { if (st.subjects.size >= p.subjects_count) { if (p.subjects_count === 1) { st.subjects.clear(); wrap.querySelectorAll("input").forEach((x) => { if (x !== cb) x.checked = false; }); } else { cb.checked = false; toast(`This plan has ${p.subjects_count} subjects. Untick one first, or choose a bigger plan.`); return; } } st.subjects.add(s.id); }
          else st.subjects.delete(s.id);
          upd(); requote();
        };
        wrap.append(h("label", { class: "chip subj-chip" + (s.available ? "" : " soon") }, cb, " " + s.name + (s.available ? "" : " (soon)")));
      }
      subjBox.append(wrap);
      upd();
    }
    let qseq = 0, lastQuote = null;
    async function requote() {
      const my = ++qseq;
      quoteBox.innerHTML = "";
      payBox.innerHTML = "";
      lastQuote = null;
      try {
        const r = await apiJson("quote", { method: "POST", body: { plan: st.plan, ai: st.ai, subjects: [...st.subjects] } });
        if (my !== qseq) return;
        lastQuote = r;
        const note = r.kind === "upgrade" ? `Upgrade: you pay the difference (full price ${pkr(r.full)}). Your renewal date stays the same.` : r.kind === "renew" ? "Renewal: adds one month after your current end date." : "Starts when your payment is confirmed and lasts one month.";
        quoteBox.append(h("div", { class: "row", style: { justifyContent: "space-between", alignItems: "center" } }, h("div", {}, h("div", { class: "muted small" }, "To pay"), h("div", { class: "price big", id: "quote-amount" }, pkr(r.amount)), h("div", { class: "small" }, note), r.discount_pct ? h("div", { class: "small ok-text" }, `Includes your ${r.discount_pct}% sibling/group discount.`) : null), h("button", { class: "btn big", id: "pay-next", onclick: showPay }, "Pay " + pkr(r.amount))));
      } catch (err) { if (my === qseq) quoteBox.append(h("div", { class: "muted" }, err.message)); }
    }
    function showPay() {
      if (!lastQuote) return;
      const pi = cat.payment_instructions || {};
      payBox.innerHTML = "";
      // JazzCash is only offered when a real JazzCash number is configured (the seed text is a 03XX-XXXXXXX placeholder).
      // Bank transfer (Meezan) is the default method.
      const jcOk = !!String(pi.jazzcash || "").trim() && !/X{3,}/i.test(String(pi.jazzcash));
      let method = "bank";
      const instr = h("div", { class: "pay-instr", id: "pay-instr" });
      const tabs = h("div", { class: "row" });
      const setM = (m) => { method = m; instr.textContent = m === "bank" ? pi.bank : pi.jazzcash; tabs.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.m === m)); };
      if (jcOk) tabs.append(h("button", { class: "btn line sm tab", "data-m": "jazzcash", onclick: () => setM("jazzcash") }, "JazzCash"));
      tabs.append(h("button", { class: "btn line sm tab", "data-m": "bank", onclick: () => setM("bank") }, "Bank transfer"));
      const txn = h("input", { type: "text", id: "txn-id", placeholder: "Transaction ID (TID) from your receipt", autocomplete: "off" });
      const note = h("input", { type: "text", id: "pay-note", placeholder: "Note (optional) — e.g. sender name", autocomplete: "off" });
      const pmsg = h("div", { class: "small" });
      const send = h("button", { class: "btn big", id: "pay-submit", onclick: async () => {
        send.disabled = true; pmsg.textContent = "";
        try {
          const r = await apiJson("payments", { method: "POST", body: { plan: st.plan, ai: st.ai, subjects: [...st.subjects], method, txn_id: txn.value, note: note.value } });
          payBox.innerHTML = "";
          payBox.append(h("div", { class: "card ok-card", id: "pay-done" }, h("h2", {}, "✅ Thank you!"), h("p", {}, "We've got your payment details. Your reference is ", h("b", { id: "pay-ref" }, r.ref), "."), h("p", {}, "Your plan switches on as soon as Kinza or Nimrah confirms it (usually the same day). If they send you an unlock code instead, enter it on “My plan”."), h("button", { class: "btn line", onclick: () => go("account") }, "Go to My plan")));
          refresh();
        } catch (err) { pmsg.textContent = err.message; pmsg.style.color = "var(--bad)"; send.disabled = false; }
      } }, "I've paid — send for confirmation");
      payBox.append(h("h2", {}, "Pay " + pkr(lastQuote.amount)), h("div", { class: "card" }, tabs, instr, h("p", { class: "small muted" }, pi.note || ""), field("Transaction ID", txn), field("Note", note), send, pmsg));
      setM("bank");
      payBox.scrollIntoView({ behavior: "smooth" });
    }
    root.append(h("label", { class: "row ai-toggle" }, aiToggle, h("span", {}, h("b", {}, "Add AI help"), h("span", { class: "muted small" }, " — AI explanations, practice questions and photo marking, with monthly credits"))), cards, h("h2", {}, "Subjects"), subjBox, quoteBox, payBox);
    renderCards(); renderSubjects(); requote();
  }

  if (typeof SCREENS !== "undefined") {
    SCREENS.account = (root) => { accountScreen(root).catch((e) => root.append(h("div", { class: "err" }, e.message))); };
    SCREENS.plans = (root) => { plansScreen(root).catch((e) => root.append(h("div", { class: "err" }, e.message))); };
  }
  return {
    init, refresh, applyToAccess, recheck, showGate, decorateNav, afterStart, signOut, apiJson, apiFetch, wrapApp, pkr,
    get enabled() { return enabled; }, get signedIn() { return signedIn(); }, get me() { return me; }, get cfg() { return cfg; }, _pre: null,
  };
})();
// Wrap the app's data/AI/file functions; each wrapper falls back to the original when the site has no accounts.
Account.wrapApp();
