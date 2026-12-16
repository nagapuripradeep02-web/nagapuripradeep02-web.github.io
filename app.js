/* Page behaviour. Every sentence shown here is sourced in content/facts.md. No libraries. */
{
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- Kiri: example flows (an illustration) ---------- */
  const FLOWS = [
    [
      { me: "Run the tests in FrontDesk and tell me if anything fails." },
      { kiri: "Sending it to the FrontDesk session." },
      { card: "Claude Code wants to run a command", code: "npm test", acts: ["Allow", "Deny"], pick: "Allow" },
      { kiri: "Started. I'll tell you when the session finishes." },
    ],
    [
      { me: "Draft a LinkedIn post about what I learned testing prompts." },
      { kiri: "Here's a draft. Nothing is posted until you tap." },
      { card: "LinkedIn draft", code: "Your draft appears here, ready to edit.", acts: ["Post", "Edit"] },
    ],
    [
      { kiri: "Good morning. Here's what's new." },
      { card: "This morning", code: "AI news · new email · today's job list", acts: ["Read it to me"], pick: "Read it to me" },
      { me: "Any new emails?" },
      { kiri: "Checking Gmail. A reply goes only after your Allow tap." },
    ],
  ];
  const chat = $("#chat");
  let timers = [];
  let current = 0;

  const bubble = (s) => {
    if (s.card) {
      const acts = s.acts.map((a) => `<span class="${a === s.pick ? "pick" : ""}">${a}</span>`).join("");
      return `<div class="msg card"><b>${s.card}</b><code>${s.code}</code><div class="acts">${acts}</div></div>`;
    }
    return s.me ? `<div class="msg me">${s.me}</div>` : `<div class="msg kiri">${s.kiri}</div>`;
  };

  const play = (i) => {
    timers.forEach(clearTimeout);
    timers = [];
    current = i;
    $$(".flows button").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.f === i)));
    chat.innerHTML = "";
    const steps = FLOWS[i];
    if (still) { chat.innerHTML = steps.map(bubble).join(""); $$(".msg.card", chat).forEach((c) => c.classList.add("tap")); return; }
    steps.forEach((s, k) => timers.push(setTimeout(() => {
      chat.insertAdjacentHTML("beforeend", bubble(s));
      if (s.pick) { const el = chat.lastElementChild; timers.push(setTimeout(() => el.classList.add("tap"), 800)); }
    }, 400 + k * 1200)));
    timers.push(setTimeout(() => { if (!document.hidden) play((i + 1) % FLOWS.length); }, 400 + steps.length * 1200 + 3200));
  };
  $$(".flows button").forEach((b) => b.addEventListener("click", () => play(+b.dataset.f)));
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !still) play(current); });
  play(0);

  /* ---------- Procurement demo ---------- */
  const P = window.Procurement;
  const copy = (x) => JSON.parse(JSON.stringify(x));
  let st;

  const reset = () => {
    const s = P.SAMPLE;
    st = {
      pos: copy(s.pos),
      inv: copy(s.inventory),
      rows: s.pos.map((po) => {
        const gr = s.receipts.find((r) => r.po_id === po.po_id && r.sku === po.sku);
        const iv = s.invoices.find((r) => r.po_id === po.po_id && r.sku === po.sku);
        return { gr: gr ? copy(gr) : null, grQty: gr ? gr.qty_received : null, invQty: iv ? iv.qty_billed : null, invPrice: iv ? iv.unit_price : null };
      }),
    };
  };

  const docs = () => {
    const receipts = [], invoices = [];
    st.pos.forEach((po, i) => {
      const r = st.rows[i];
      if (r.grQty !== null) receipts.push({ ...(r.gr || { receipt_date: po.promised_date, defects: 0 }), po_id: po.po_id, sku: po.sku, qty_received: r.grQty });
      if (r.invQty !== null || r.invPrice !== null) invoices.push({ po_id: po.po_id, sku: po.sku, qty_billed: r.invQty ?? 0, unit_price: r.invPrice ?? 0 });
    });
    return { receipts, invoices };
  };

  const KIND = { "missing GR": "bad", "over-billed qty": "bad", "price mismatch": "bad", "qty short": "warn", "missing invoice": "warn", "open PO": "warn" };
  const LABEL = { "missing GR": "No goods receipt: do not pay", "over-billed qty": "Billed more than received", "price mismatch": "Price differs from order", "qty short": "Less received than ordered", "missing invoice": "Received, not yet billed", "open PO": "Not received or billed" };
  const input = (i, f, v, step, label) =>
    `<td class="ed" data-l="${label}"><input type="number" inputmode="decimal" min="0" step="${step}" id="in-${f}-${i}" data-i="${i}" data-f="${f}" value="${v === null ? "" : step < 1 ? Number(v).toFixed(2) : v}" placeholder="—" aria-label="${label}, ${st.pos[i].po_id}"></td>`;

  const drawMatch = () => {
    $("#t-match-table tbody").innerHTML = st.pos.map((po, i) => {
      const r = st.rows[i];
      return `<tr data-po="${po.po_id}"><td data-l="" class="ord"><b>${po.po_id} · ${po.sku}</b><span class="sub">${po.supplier} · ordered ${po.qty} at €${po.unit_price.toFixed(2)}</span></td><td class="d" data-l="Supplier">${po.supplier}</td>
        <td class="d" data-l="Ordered">${po.qty}</td><td class="d" data-l="€ / unit">${po.unit_price.toFixed(2)}</td>
        ${input(i, "grQty", r.grQty, 1, "Received")}${input(i, "invQty", r.invQty, 1, "Billed")}${input(i, "invPrice", r.invPrice, 0.01, "Billed €")}
        <td data-l="" class="res"></td></tr>`;
    }).join("");
  };

  const update = () => {
    const { receipts, invoices } = docs();
    const exc = P.threeWayMatch(st.pos, receipts, invoices);
    const by = new Map();
    exc.forEach((e) => by.set(e.po_id, [...(by.get(e.po_id) || []), e]));
    $$("#t-match-table tbody tr").forEach((tr) => {
      const list = by.get(tr.dataset.po) || [];
      $(".res", tr).innerHTML = list.length
        ? list.map((e) => `<span class="pill ${KIND[e.issue] || "warn"}">${esc(e.issue)}</span>`).join(" ")
        : `<span class="pill ok">matched</span>`;
    });
    $("#exc-n").textContent = exc.length;
    $("#exc-mini").innerHTML = exc.length
      ? exc.map((e) => `<li class="${KIND[e.issue] || "warn"}"><b>${esc(LABEL[e.issue] || e.issue)}</b><span>${esc(e.po_id)}</span></li>`).join("")
      : `<li class="ok"><b>Every invoice matches</b><span>all can be paid</span></li>`;
    $("#t-kpi-table tbody").innerHTML = P.supplierScorecard(st.pos, receipts).map((s) => `<tr>
      <td data-l="Supplier">${s.supplier}</td><td data-l="On time">${s.on_time_pct.toFixed(1)}%</td>
      <td data-l="Lead time">${s.avg_lead_days.toFixed(1)} days</td><td data-l="Defects">${s.defect_rate_pct.toFixed(2)}%</td></tr>`).join("");
  };

  const drawReorder = () => {
    $("#t-reorder-table tbody").innerHTML = P.reorderPoints(st.inv).map((r, i) => `<tr>
      <td data-l="Item">${r.description}</td>
      <td class="ed" data-l="On hand"><input type="number" min="0" step="1" id="in-hand-${i}" data-inv="${i}" value="${r.on_hand}" aria-label="On hand, ${r.description}"></td>
      <td data-l="Reorder point">${r.reorder_point}</td>
      <td data-l="Order">${r.below ? `<span class="pill warn">order ${r.suggested_order_qty}</span>` : `<span class="pill ok">ok</span>`}</td></tr>`).join("");
  };

  const redraw = () => { drawMatch(); update(); drawReorder(); };
  reset();
  redraw();

  $("#t-match-table").addEventListener("input", (e) => {
    const t = e.target;
    if (!t.dataset.f) return;
    const v = t.value.trim() === "" ? null : Number(t.value);
    st.rows[+t.dataset.i][t.dataset.f] = Number.isFinite(v) ? v : null;
    update();
  });
  $("#t-reorder-table").addEventListener("change", (e) => {
    const t = e.target, v = Number(t.value);
    if (t.dataset.inv && Number.isFinite(v) && v >= 0) st.inv[+t.dataset.inv].on_hand = v;
    drawReorder();
  });
  $("#reset").addEventListener("click", () => { reset(); redraw(); });
  $$(".tabs [role=tab]").forEach((b) => b.addEventListener("click", () => {
    $$(".tabs [role=tab]").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
    $$("#demo .panel").forEach((p) => (p.hidden = p.dataset.panel !== b.dataset.tab));
  }));

  /* ---------- Job pipeline ---------- */
  const PIPE = [
    { t: "06:30", n: "Start", w: "Script", d: "A scheduled job starts the morning run on my server, which runs day and night.", c: "If the AI usage limit is used up, it asks again every 15 minutes for up to 5.5 hours, and says so if it gave up." },
    { t: "", n: "Collect", w: "Script", d: "Fetches fresh AI-role postings from job boards and applies word filters. Reads Gmail for replies to my applications.", c: "Gmail read tools are allowed; every Gmail write tool is denied." },
    { t: "", n: "Rescue", w: "AI model", d: "Reads the jobs the word filters dropped and rescues the good ones a keyword list missed.", c: "" },
    { t: "", n: "Score", w: "AI model", d: "Scores each job with a written rubric against my checked facts file, with a reason and a risk.", c: "A second, independent AI reader checks the best 5–6." },
    { t: "", n: "Tailor", w: "AI model", d: "Writes a CV, a cover letter and a note to the hiring person for every job on the list.", c: "Every claim must come from the facts file. A fresh AI reviewer checks each document." },
    { t: "~09:00", n: "Digest", w: "Script + AI", d: "Builds an Excel tracker and a short digest, which Kiri reads to me.", c: "The run records its own status, so \"is everything ready?\" gets a true answer." },
    { t: "", n: "I apply", w: "Me", d: "I review the files and apply myself. The decision stays mine.", c: "" },
  ];
  $("#pipe").innerHTML = PIPE.map((s) => `<li><time>${s.t}</time><b>${s.n}</b><small class="${s.w === "AI model" ? "model" : ""}">${s.w}</small></li>`).join("");
  $("#pipe-more").innerHTML = PIPE.map((s) => `<div class="step-row"><b>${s.n}</b><div><p>${s.d}</p>${s.c ? `<p>${s.c}</p>` : ""}</div></div>`).join("");
}
