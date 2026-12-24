// Admin (Kinza + Nimrah): payments, users, plans & prices, unlock codes, AI usage vs revenue, settings.
// The server checks admin rights on every call; this screen is only the interface.
(() => {
  if (typeof SCREENS === "undefined") return;
  const api_ = (p, body) => Account.apiJson("admin/" + p, body ? { method: "POST", body } : undefined);
  const pkr = (n) => Account.pkr(n);
  const d = (x) => (x ? new Date(x).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—");
  const dt = (x) => (x ? new Date(x).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
  let tab = "payments";
  function showCode(code, what) {
    const box = h("input", { type: "text", readonly: true, value: code, class: "code-out", id: "new-code" });
    modal(h("div", {}, h("h2", {}, "🔑 Unlock code"), h("p", {}, what), box, h("p", { class: "small muted" }, "This code is shown only once and works once. Send it to the student; they enter it on “My plan”."),
      h("div", { class: "row" }, h("button", { class: "btn", onclick: () => { box.select(); navigator.clipboard && navigator.clipboard.writeText(code); toast("Copied", "ok"); } }, "Copy"), h("button", { class: "btn ghost", onclick: closeModal }, "Done"))));
  }
  SCREENS.admin = (root) => {
    root.append(h("h1", {}, "🛠️ Admin"));
    if (!Account.signedIn || !Account.me.user.isAdmin) { root.append(h("div", { class: "card muted" }, "Admins only.")); return; }
    const tabs = h("div", { class: "row admin-tabs" });
    const body = h("div", { id: "admin-body" });
    const T = [["payments", "💳 Payments"], ["users", "👥 Users"], ["plans", "🏷️ Plans & prices"], ["codes", "🔑 Unlock codes"], ["money", "📊 AI & money"], ["settings", "⚙️ Settings"]];
    for (const [id, label] of T) tabs.append(h("button", { class: "btn line sm tab" + (tab === id ? " on" : ""), "data-tab": id, onclick: () => { tab = id; go("admin"); } }, label));
    root.append(tabs, body);
    body.append(h("div", { class: "loading" }, h("span", { class: "spinner" }), "Loading…"));
    api_("overview").then((ov) => { body.innerHTML = ""; render(body, ov); }).catch((e) => { body.innerHTML = ""; body.append(h("div", { class: "err" }, e.message)); });
  };
  const subjName = (ov, ids) => (ids || []).map((x) => (x === "*" ? "All" : (ov.subjects.find((s) => s.id === x) || { name: x }).name)).join(", ");
  function render(body, ov) {
    const warnPlans = ov.byPlan.filter((b) => b.thin);
    if (warnPlans.length) body.append(h("div", { class: "banner warn", id: "margin-warn" }, h("div", {}, h("b", {}, "⚠️ AI margin is getting thin"), h("div", {}, warnPlans.map((b) => `${b.name}: AI cost ${pkr(b.ai_cost_pkr)} vs AI revenue ${pkr(b.ai_revenue_pkr)}`).join(" · ")))));
    if (ov.ai.spent_usd >= ov.ai.cap_usd * 0.8) body.append(h("div", { class: "banner warn" }, h("b", {}, `AI spend this month is $${ov.ai.spent_usd.toFixed(2)} of the $${ov.ai.cap_usd} cap.`)));
    ({ payments, users, plans, codes, money, settings })[tab](body, ov);
  }
  function payments(body, ov) {
    const pend = ov.payments.filter((p) => p.status === "pending");
    body.append(h("h2", {}, `Waiting for confirmation (${pend.length})`));
    if (!pend.length) body.append(h("div", { class: "card muted" }, "Nothing waiting."));
    for (const p of pend) {
      body.append(h("div", { class: "card pay-row", "data-ref": p.ref },
        h("div", { class: "row", style: { justifyContent: "space-between" } },
          h("div", {}, h("b", {}, p.ref), " · ", p.email, h("div", { class: "small" }, `${(ov.plans.find((x) => x.id === p.plan) || {}).name || p.plan}${p.ai ? " + AI" : ""} · ${subjName(ov, p.subjects)} · ${p.kind}`),
            h("div", { class: "small" }, h("b", {}, pkr(p.amount_pkr)), ` by ${p.method === "bank" ? "bank transfer" : "JazzCash"} · TID `, h("code", {}, p.txn_id || "—"), p.discount_pct ? ` · ${p.discount_pct}% discount` : "", p.payer_note ? " · “" + p.payer_note + "”" : ""),
            h("div", { class: "muted small" }, dt(p.created_at))),
          h("div", { class: "row" },
            h("button", { class: "btn sm confirm-activate", onclick: async () => { await api_(`payments/${p.id}/confirm`, { mode: "activate" }); toast("Confirmed — plan is active", "ok"); go("admin"); } }, "✓ Confirm & activate"),
            h("button", { class: "btn line sm confirm-code", onclick: async () => { const r = await api_(`payments/${p.id}/confirm`, { mode: "code" }); showCode(r.code, `For ${p.email} · ${p.ref}`); setTimeout(() => go("admin"), 50); } }, "✓ Confirm & make code"),
            h("button", { class: "btn ghost sm", onclick: async () => { if (!confirm("Reject this payment?")) return; await api_(`payments/${p.id}/reject`, {}); go("admin"); } }, "Reject")))));
    }
    const done = ov.payments.filter((p) => p.status !== "pending").slice(0, 50);
    if (done.length) body.append(h("h2", {}, "Recent"), h("table", { class: "t tbl" }, h("tr", {}, ...["Ref", "Student", "Plan", "Amount", "Status", "When"].map((x) => h("th", {}, x))),
      ...done.map((p) => h("tr", {}, h("td", {}, p.ref), h("td", {}, p.email), h("td", {}, p.plan + (p.ai ? "+AI" : "")), h("td", {}, pkr(p.amount_pkr)), h("td", {}, p.status + (p.decided_by ? " by " + p.decided_by.split("@")[0] : "")), h("td", {}, dt(p.decided_at))))));
  }
  function users(body, ov) {
    const search = h("input", { type: "search", placeholder: "Search email", class: "grow" });
    const list = h("div", {});
    const draw = () => {
      list.innerHTML = "";
      for (const u of ov.users.filter((x) => !search.value || x.email.includes(search.value.toLowerCase()))) {
        const active = u.plan !== "free" && (!u.expires_at || new Date(u.expires_at) > new Date());
        list.append(h("div", { class: "card user-row", "data-email": u.email }, h("div", { class: "row", style: { justifyContent: "space-between" } },
          h("div", {}, h("b", {}, u.email), u.name ? " · " + u.name : "", h("div", { class: "small" }, `${u.role} · ${u.plan}${u.ai ? " + AI" : ""}${active ? "" : u.plan !== "free" ? " (ended)" : ""} · ${subjName(ov, u.subjects)} · ends ${d(u.expires_at)}${u.group_discount ? " · sibling discount" : ""}`),
            h("div", { class: "muted small" }, `AI this month: ${u.credits_used} credits · ${pkr(u.cost_pkr)} ($${u.cost_usd.toFixed(4)}) · joined ${d(u.created_at)}`)),
          h("button", { class: "btn line sm", onclick: () => editUser(u, ov) }, "Edit"))));
      }
    };
    search.oninput = draw;
    body.append(h("div", { class: "row" }, search, h("span", { class: "muted small" }, ov.users.length + " accounts")), list);
    draw();
  }
  function editUser(u, ov) {
    const plan = h("select", {}, ...ov.plans.map((p) => h("option", { value: p.id, selected: p.id === u.plan }, p.name)));
    const role = h("select", {}, h("option", { value: "student", selected: u.role !== "tutor" }, "Student"), h("option", { value: "tutor", selected: u.role === "tutor" }, "Tutor (sees AQA originals)"));
    const ai = h("input", { type: "checkbox" }); ai.checked = !!u.ai;
    const gd = h("input", { type: "checkbox" }); gd.checked = !!u.group_discount;
    const exp = h("input", { type: "date", value: u.expires_at ? new Date(u.expires_at).toISOString().slice(0, 10) : "" });
    const bonus = h("input", { type: "number", value: u.bonus_credits || 0, style: { width: "100px" } });
    const subs = new Set(u.subjects || []);
    const chips = h("div", { class: "chips" }, ...ov.subjects.map((s) => { const cb = h("input", { type: "checkbox" }); cb.checked = subs.has(s.id) || subs.has("*"); cb.onchange = () => (cb.checked ? subs.add(s.id) : subs.delete(s.id)); return h("label", { class: "chip" }, cb, " " + s.name); }));
    modal(h("div", { class: "edit-user" }, h("h2", {}, u.email), field("Plan", plan), field("Role", role), h("label", { class: "row" }, ai, " AI on"), h("label", { class: "row" }, gd, " Sibling / group discount"),
      field("Ends on (empty = never)", exp), field("Bonus AI credits this month (can be negative)", bonus), h("div", { class: "small" }, "Subjects"), chips,
      h("div", { class: "row", style: { marginTop: "12px" } }, h("button", { class: "btn", onclick: async () => {
        const all = subs.has("*") || ov.subjects.every((s) => subs.has(s.id));
        await api_("users/" + encodeURIComponent(u.id), { plan: plan.value, role: role.value, ai: ai.checked, group_discount: gd.checked, expires_at: exp.value ? new Date(exp.value + "T23:59:59+05:00").toISOString() : null, bonus_credits: Number(bonus.value) || 0, subjects: all ? ["*"] : [...subs].filter((x) => x !== "*") });
        closeModal(); toast("Saved", "ok"); go("admin");
      } }, "Save"), h("button", { class: "btn ghost", onclick: closeModal }, "Cancel"))));
  }
  function plans(body, ov) {
    const rows = ov.plans.filter((p) => p.id !== "free").map((p) => ({ p, price: h("input", { type: "number", value: p.price_pkr }), ai: h("input", { type: "number", value: p.ai_price_pkr }), cr: h("input", { type: "number", value: p.ai_credits }) }));
    body.append(h("p", { class: "muted" }, "Monthly prices in rupees. Changes apply to new payments and renewals."),
      h("table", { class: "t tbl", id: "plans-table" }, h("tr", {}, ...["Plan", "Price", "With AI", "AI credits / month"].map((x) => h("th", {}, x))), ...rows.map((r) => h("tr", { "data-plan": r.p.id }, h("td", {}, r.p.name), h("td", {}, r.price), h("td", {}, r.ai), h("td", {}, r.cr)))),
      h("button", { class: "btn", id: "save-plans", onclick: async () => { await api_("plans", { plans: rows.map((r) => ({ id: r.p.id, price_pkr: r.price.value, ai_price_pkr: r.ai.value, ai_credits: r.cr.value })) }); toast("Prices saved", "ok"); go("admin"); } }, "Save prices"));
  }
  function codes(body, ov) {
    const plan = h("select", { id: "code-plan" }, ...ov.plans.filter((p) => p.id !== "free").map((p) => h("option", { value: p.id }, p.name)));
    const ai = h("input", { type: "checkbox", id: "code-ai" });
    const months = h("input", { type: "number", value: 1, min: 0, style: { width: "80px" } });
    const dur = h("select", { id: "code-duration" }, h("option", { value: "" }, "Months (as typed)"), h("option", { value: "14" }, "14 days"));
    dur.onchange = () => { months.disabled = !!dur.value; };
    const subs = new Set(["maths"]);
    const chips = h("div", { class: "chips" }, ...ov.subjects.map((s) => { const cb = h("input", { type: "checkbox" }); cb.checked = subs.has(s.id); cb.onchange = () => (cb.checked ? subs.add(s.id) : subs.delete(s.id)); return h("label", { class: "chip" }, cb, " " + s.name); }));
    body.append(h("h2", {}, "Make a single-use unlock code"), h("div", { class: "card" }, field("Plan", plan), h("label", { class: "row" }, ai, " With AI"), field("Months (0 = never ends)", months), field("Duration", dur), h("div", { class: "small" }, "Subjects (ignored for All / Tutor)"), chips,
      h("button", { class: "btn", id: "make-code", onclick: async () => { const r = await api_("codes", { plan: plan.value, ai: ai.checked, months: Number(months.value), ...(dur.value ? { days: Number(dur.value) } : {}), subjects: plan.value === "all" || plan.value === "tutor" ? ["*"] : [...subs], role: plan.value === "tutor" ? "tutor" : "student" }); showCode(r.code, `${plan.selectedOptions[0].textContent}${ai.checked ? " + AI" : ""}`); } }, "Make code")));
    body.append(h("h2", {}, "Codes"), h("table", { class: "t tbl" }, h("tr", {}, ...["Ends in", "Plan", "Status", "Made", "Used by", ""].map((x) => h("th", {}, x))),
      ...ov.codes.map((c) => { const who = c.redeemed_by && ov.users.find((u) => u.id === c.redeemed_by); return h("tr", {}, h("td", {}, "…" + c.hint), h("td", {}, c.plan + (c.ai ? "+AI" : "") + " · " + (Number(c.days) > 0 ? c.days + " days" : (c.months || "∞") + " mo")), h("td", {}, c.status), h("td", {}, dt(c.created_at) + " · " + (c.created_by || "").split("@")[0]), h("td", {}, who ? who.email : "—"), h("td", {}, c.status === "active" ? h("button", { class: "btn ghost sm", onclick: async () => { await api_(`codes/${c.id}/revoke`, {}); go("admin"); } }, "Revoke") : "")); })));
  }
  function money(body, ov) {
    const rate = Number(ov.settings.usd_to_pkr || 280);
    body.append(h("div", { class: "card", id: "ai-spend" }, h("b", {}, `AI this month (${ov.month}): $${ov.ai.spent_usd.toFixed(4)} ≈ ${pkr(Math.round(ov.ai.spent_usd * rate))}`), ` of the $${ov.ai.cap_usd} monthly cap`, h("div", { class: "muted small" }, `Provider: ${ov.ai.provider} · everyday model ${ov.ai.models.text} · photo marking ${ov.ai.models.photo}${ov.ai.env_cap_usd != null ? ` · server hard cap $${ov.ai.env_cap_usd}` : ""}`)));
    body.append(h("h2", {}, "Revenue vs AI cost per plan (active plans this month)"), h("table", { class: "t tbl", id: "money-table" }, h("tr", {}, ...["Plan", "Active", "With AI", "Monthly revenue", "AI part", "AI cost", "AI margin", "Paid this month"].map((x) => h("th", {}, x))),
      ...ov.byPlan.filter((b) => b.plan !== "free").map((b) => h("tr", { class: b.thin ? "thin" : "" }, h("td", {}, b.name), h("td", {}, b.active_users), h("td", {}, b.ai_users), h("td", {}, pkr(b.revenue_pkr)), h("td", {}, pkr(b.ai_revenue_pkr)), h("td", {}, pkr(b.ai_cost_pkr)), h("td", {}, b.margin_pct == null ? "—" : b.margin_pct + "%" + (b.thin ? " ⚠️" : "")), h("td", {}, pkr(b.paid_pkr_month))))));
    const top = [...ov.users].filter((u) => u.cost_usd > 0).sort((a, b) => b.cost_usd - a.cost_usd).slice(0, 30);
    body.append(h("h2", {}, "AI use per student"), top.length ? h("table", { class: "t tbl", id: "usage-table" }, h("tr", {}, ...["Student", "Plan", "Credits used", "Cost"].map((x) => h("th", {}, x))), ...top.map((u) => h("tr", {}, h("td", {}, u.email), h("td", {}, u.plan + (u.ai ? "+AI" : "")), h("td", {}, u.credits_used), h("td", {}, pkr(u.cost_pkr) + ` ($${u.cost_usd.toFixed(4)})`)))) : h("div", { class: "card muted" }, "No AI use yet this month."));
    body.append(h("p", { class: "muted small" }, "Safety rails: credits per plan, a per-student limit (a student's AI cost can't pass " + ov.settings.user_cost_ceiling_pct + "% of what they paid for AI), and the global monthly cap. Costs use paid-tier list prices, so on a free key real cost is lower."));
  }
  function settings(body, ov) {
    const s = ov.settings;
    const pi = s.payment_instructions || {};
    const jc = h("textarea", { rows: 2, id: "set-jazzcash" }, pi.jazzcash || "");
    const bk = h("textarea", { rows: 2, id: "set-bank" }, pi.bank || "");
    const nt = h("textarea", { rows: 2 }, pi.note || "");
    const num = (k, w) => { const i = h("input", { type: "number", value: s[k], step: "any", style: { width: w || "110px" }, "data-k": k }); return i; };
    const nums = ["group_discount_pct", "free_per_topic", "free_mock_sets", "usd_to_pkr", "margin_warn_pct", "user_cost_ceiling_pct", "ai_cap_usd", "photo_credits", "legacy_student_months", "renew_warn_days"].map((k) => [k, num(k)]);
    const labels = { group_discount_pct: "Sibling / group discount %", free_per_topic: "Free questions per topic", free_mock_sets: "Free mock sets", usd_to_pkr: "USD → PKR rate", margin_warn_pct: "Warn when AI cost reaches % of AI revenue", user_cost_ceiling_pct: "Per-student AI cost limit (% of their AI payment)", ai_cap_usd: "Global AI cap per month (USD)", photo_credits: "Credits per photo marking", legacy_student_months: "Months given when an old student code is moved to an account", renew_warn_days: "Renewal reminder (days before end)" };
    body.append(h("h2", {}, "Payment details shown to students"), h("div", { class: "card" }, field("JazzCash", jc), field("Bank transfer", bk), field("Note", nt)),
      h("h2", {}, "Rules"), h("div", { class: "card" }, ...nums.map(([k, i]) => field(labels[k], i))),
      h("button", { class: "btn", id: "save-settings", onclick: async () => {
        const out = { payment_instructions: { jazzcash: jc.value, bank: bk.value, note: nt.value } };
        for (const [k, i] of nums) out[k] = Number(i.value);
        await api_("settings", { settings: out }); toast("Settings saved", "ok"); go("admin");
      } }, "Save settings"),
      Account.cfg && Account.cfg.demo ? h("div", { class: "card", style: { marginTop: "18px" } }, h("b", {}, "Preview only: "), "wipe all demo accounts, payments and codes and start again. ",
        h("button", { class: "btn bad sm", id: "demo-reset", onclick: async () => { if (!confirm("Delete ALL demo data on this preview?")) return; await api_("demo-reset", {}); toast("Demo data reset", "ok"); setTimeout(() => location.reload(), 500); } }, "Reset demo data")) : null);
  }
})();
