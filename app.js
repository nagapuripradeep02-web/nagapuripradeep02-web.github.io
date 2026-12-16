/* Page behaviour: procurement demo, Kiri example flows, job pipeline steps, small reveals.
   No libraries. Every sentence shown here is sourced in content/facts.md. */
(function () {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------------- Procurement ---------------- */
  const P = window.Procurement;
  const clone = (x) => JSON.parse(JSON.stringify(x));
  let state;

  function resetState() {
    const s = P.SAMPLE;
    state = {
      pos: clone(s.pos),
      inventory: clone(s.inventory),
      // one editable row per PO line; null = document missing
      rows: s.pos.map((po) => {
        const gr = s.receipts.find((r) => r.po_id === po.po_id && r.sku === po.sku);
        const inv = s.invoices.find((i) => i.po_id === po.po_id && i.sku === po.sku);
        return {
          gr: gr ? clone(gr) : null,
          grQty: gr ? gr.qty_received : null,
          invQty: inv ? inv.qty_billed : null,
          invPrice: inv ? inv.unit_price : null,
        };
      }),
    };
  }

  function currentDocs() {
    const receipts = [], invoices = [];
    state.pos.forEach((po, i) => {
      const r = state.rows[i];
      if (r.grQty !== null) {
        const base = r.gr || { receipt_date: po.promised_date, defects: 0 };
        receipts.push({ ...base, po_id: po.po_id, sku: po.sku, qty_received: r.grQty });
      }
      if (r.invQty !== null || r.invPrice !== null) {
        invoices.push({ po_id: po.po_id, sku: po.sku, qty_billed: r.invQty ?? 0, unit_price: r.invPrice ?? 0 });
      }
    });
    return { receipts, invoices };
  }

  const ISSUE_CLASS = { "missing GR": "bad", "over-billed qty": "bad", "price mismatch": "bad", "qty short": "warn", "missing invoice": "warn", "open PO": "warn" };

  function cell(field, val, i, step, extra = "") {
    return `<td class="edit ${extra}"><input type="number" inputmode="decimal" min="0" step="${step}" data-row="${i}" data-field="${field}"
      value="${val === null ? "" : step < 1 ? Number(val).toFixed(2) : val}" placeholder="—" aria-label="${field} for ${state.pos[i].po_id}"></td>`;
  }

  function renderMatchTable() {
    const tbody = $("#match-table tbody");
    tbody.innerHTML = state.pos.map((po, i) => {
      const r = state.rows[i];
      return `<tr data-po="${po.po_id}">
        <td class="mono">${po.po_id}</td><td>${po.supplier}</td><td class="mono">${po.sku}</td>
        <td class="grp num">${po.qty}</td><td class="num">${po.unit_price.toFixed(2)}</td>
        ${cell("grQty", r.grQty, i, 1, "grp")}
        ${cell("invQty", r.invQty, i, 1, "grp")}${cell("invPrice", r.invPrice, i, 0.01)}
        <td class="status"></td></tr>`;
    }).join("");
  }

  function updateMatch() {
    const { receipts, invoices } = currentDocs();
    const exc = P.threeWayMatch(state.pos, receipts, invoices);
    const byPo = new Map();
    exc.forEach((e) => { if (!byPo.has(e.po_id)) byPo.set(e.po_id, []); byPo.get(e.po_id).push(e); });

    $$("#match-table tbody tr").forEach((tr) => {
      const list = byPo.get(tr.dataset.po) || [];
      const st = $(".status", tr);
      st.innerHTML = list.length
        ? list.map((e) => `<span class="pill ${ISSUE_CLASS[e.issue] || "warn"}">${esc(e.issue)}</span>`).join(" ")
        : `<span class="pill ok">matched</span>`;
      tr.classList.toggle("has-exc", list.length > 0);
    });

    $("#exc-count").textContent = exc.length;
    $("#exc-list").innerHTML = exc.length
      ? exc.map((e) => `<li class="${ISSUE_CLASS[e.issue] || "warn"}"><span class="mono">${e.po_id} · ${e.sku}</span><strong>${esc(e.issue)}</strong><span>${esc(e.detail)}</span></li>`).join("")
      : `<li class="ok"><strong>Every line matches.</strong><span>All invoices can be paid.</span></li>`;

    renderKpi(receipts);
  }

  function renderKpi(receipts) {
    const rows = P.supplierScorecard(state.pos, receipts);
    $("#kpi-table tbody").innerHTML = rows.map((s) => `<tr>
      <td>${s.supplier}</td><td class="num">${s.lines}</td>
      <td><div class="meter"><span style="width:${s.on_time_pct}%"></span></div><span class="num">${s.on_time_pct.toFixed(1)}%</span></td>
      <td class="num">${s.avg_lead_days.toFixed(1)} days</td>
      <td class="num ${s.defect_rate_pct > 1 ? "warn-text" : ""}">${s.defect_rate_pct.toFixed(2)}%</td></tr>`).join("");
  }

  function renderReorder() {
    const rows = P.reorderPoints(state.inventory);
    $("#reorder-table tbody").innerHTML = rows.map((r, i) => `<tr class="${r.below ? "has-exc" : ""}">
      <td class="mono">${r.sku}</td><td>${r.description}</td>
      <td class="grp edit"><input type="number" min="0" step="1" data-inv="${i}" value="${r.on_hand}" aria-label="On hand for ${r.sku}"></td>
      <td class="num">${r.avg_daily_demand}</td><td class="num">${r.lead_time_days}</td><td class="num">${r.safety_stock}</td>
      <td class="num">${r.reorder_point}</td>
      <td>${r.below ? `<span class="pill warn">order ${r.suggested_order_qty}</span>` : `<span class="pill ok">ok</span>`}</td></tr>`).join("");
  }

  function initProcurement() {
    if (!P) return;
    resetState();
    renderMatchTable();
    updateMatch();
    renderReorder();

    $("#match-table").addEventListener("input", (ev) => {
      const t = ev.target;
      if (!t.matches("input[data-field]")) return;
      const v = t.value.trim() === "" ? null : Number(t.value);
      state.rows[+t.dataset.row][t.dataset.field] = Number.isFinite(v) ? v : null;
      updateMatch();
    });
    $("#reorder-table").addEventListener("change", (ev) => {
      const t = ev.target;
      if (!t.matches("input[data-inv]")) return;
      const v = Number(t.value);
      if (Number.isFinite(v) && v >= 0) state.inventory[+t.dataset.inv].on_hand = v;
      renderReorder();
    });
    $("#proc-reset").addEventListener("click", () => { resetState(); renderMatchTable(); updateMatch(); renderReorder(); });

    $$(".tabs [role=tab]").forEach((b) => b.addEventListener("click", () => {
      $$(".tabs [role=tab]").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
      $$(".tabpanel").forEach((p) => { p.hidden = p.dataset.panel !== b.dataset.tab; });
    }));
  }

  /* ---------------- Kiri example flows (illustration) ---------------- */
  const SCENARIOS = {
    task: [
      { who: "me", text: "Run the tests in FrontDesk and tell me if anything fails." },
      { who: "kiri", text: "Sending it to the FrontDesk session." },
      { who: "card", title: "Claude Code wants to run a command", body: "npm test", risk: null, actions: ["Allow", "Deny"], pick: "Allow" },
      { who: "kiri", text: "Started. I'll tell you when the session finishes and read you its reply." },
    ],
    post: [
      { who: "me", text: "Draft a LinkedIn post about what I learned testing prompts this week." },
      { who: "kiri", text: "Here's a draft. Nothing is posted until you tap." },
      { who: "card", title: "LinkedIn draft", body: "Your draft text appears here, ready to edit.", risk: null, actions: ["Post", "Edit"], pick: null },
      { who: "kiri", text: "Waiting for your tap." },
    ],
    morning: [
      { who: "kiri", text: "Good morning. Here's what's new." },
      { who: "card", title: "This morning", body: "AI news · new email · today's job list", risk: null, actions: ["Read it to me"], pick: "Read it to me" },
      { who: "me", text: "Any new emails?" },
      { who: "kiri", text: "Checking Gmail now. Any reply I draft goes only after your Allow tap." },
    ],
  };
  let kiriTimer = [];

  function bubble(step) {
    if (step.who === "card") {
      const risk = step.risk ? `<span class="risk">Risk: ${step.risk}</span>` : "";
      const acts = step.actions.map((a) => `<button type="button" tabindex="-1" class="${a === step.pick ? "picked" : ""}">${a}</button>`).join("");
      return `<div class="msg card-msg"><div class="card-title">${step.title}${risk}</div><div class="card-body mono">${step.body}</div><div class="card-acts">${acts}</div></div>`;
    }
    return `<div class="msg ${step.who}">${step.who === "me" ? '<span class="mic" aria-hidden="true">●</span>' : ""}${step.text}</div>`;
  }

  function playScenario(name) {
    kiriTimer.forEach(clearTimeout); kiriTimer = [];
    const chat = $("#kiri-chat");
    chat.innerHTML = "";
    SCENARIOS[name].forEach((step, i) => {
      const add = () => {
        chat.insertAdjacentHTML("beforeend", bubble(step));
        const last = chat.lastElementChild;
        if (step.pick) kiriTimer.push(setTimeout(() => last.classList.add("tapped"), reduceMotion ? 0 : 700));
        chat.scrollTop = chat.scrollHeight;
      };
      if (reduceMotion) add(); else kiriTimer.push(setTimeout(add, 350 + i * 1100));
    });
  }

  function initKiri() {
    $$(".scenario-buttons button").forEach((b) => b.addEventListener("click", () => {
      $$(".scenario-buttons button").forEach((x) => x.classList.toggle("on", x === b));
      playScenario(b.dataset.scenario);
    }));
    // play the first flow when the phone scrolls into view
    const phone = $(".phone");
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver((es) => { if (es[0].isIntersecting) { playScenario("task"); io.disconnect(); } }, { threshold: 0.4 });
      io.observe(phone);
    } else playScenario("task");
  }

  /* ---------------- Job pipeline ---------------- */
  const PIPE = [
    { t: "06:30", name: "Start", who: "script",
      what: "A scheduled job starts the morning run on my FrontDesk server, which is on 24/7. A marker file stops a second run the same day.",
      check: "If the AI usage limit is used up, it waits and asks again every 15 minutes for up to 5.5 hours, and records it if it gave up." },
    { t: "", name: "Collect", who: "script",
      what: "Scripts fetch fresh AI-role postings from job boards and apply word filters. Gmail is read for replies to my applications.",
      check: "Gmail read tools are allowed; every Gmail write tool is denied." },
    { t: "", name: "Rescue", who: "model",
      what: "The model reads the jobs the word filters dropped and rescues the good ones a keyword list would have missed.",
      check: "Scripts handle the mechanical part, so the model only does judgement." },
    { t: "", name: "Score", who: "model",
      what: "Each job is scored with a written rubric against my checked facts file, with a 'why' and a 'risk' line.",
      check: "A second, independent AI reader checks the best 5–6 scores." },
    { t: "", name: "Tailor", who: "model",
      what: "For every job on the list: a CV, a cover letter and a note to the hiring person, saved per company and date.",
      check: "Every claim must come from the facts file. A fresh subagent reviews each document before I see it." },
    { t: "~09:00", name: "Digest", who: "both",
      what: "The run builds an Excel tracker and a short spoken-style digest. Kiri reads it to me.",
      check: "The run writes its own status (started, finished, problems), so 'is everything ready?' gets a true answer." },
    { t: "", name: "I apply", who: "me",
      what: "I review the files and apply myself. The decision stays mine.",
      check: "" },
  ];
  const WHO = { script: "Script", model: "AI model", both: "Script + AI", me: "Me" };

  function showPipe(i) {
    $$(".pipe-steps button").forEach((b, j) => b.setAttribute("aria-selected", String(i === j)));
    const s = PIPE[i];
    $("#pipe-detail").innerHTML = `<p class="who ${s.who}">${WHO[s.who]}</p><h3>${s.name}</h3><p>${s.what}</p>${s.check ? `<p class="check"><strong>Check:</strong> ${s.check}</p>` : ""}`;
  }

  function initPipe() {
    $(".pipe-steps").innerHTML = PIPE.map((s, i) => `<li><button type="button" role="tab" class="${s.who}" data-i="${i}">
      <span class="t">${s.t || "&nbsp;"}</span><span class="n">${s.name}</span><span class="w">${WHO[s.who]}</span></button></li>`).join("");
    $$(".pipe-steps button").forEach((b) => b.addEventListener("click", () => showPipe(+b.dataset.i)));
    showPipe(0);
  }

  /* ---------------- Reveal + bars ---------------- */
  // Bars grow when their own section is shown (a zero-width bar is a poor thing to observe).
  const show = (block) => {
    block.classList.add("in");
    $$(".bar", block).forEach((b) => (b.style.width = b.dataset.w + "%"));
  };

  function initReveal() {
    const blocks = $$(".block");
    if (reduceMotion || !("IntersectionObserver" in window)) { blocks.forEach(show); return; }
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return;
      show(e.target);
      io.unobserve(e.target);
    }), { threshold: 0.05 });
    blocks.forEach((b) => io.observe(b));
  }

  document.addEventListener("DOMContentLoaded", () => { initProcurement(); initKiri(); initPipe(); initReveal(); });
})();
