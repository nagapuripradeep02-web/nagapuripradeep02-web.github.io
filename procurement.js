/* Procurement checks: a line-by-line JavaScript port of
   github.com/nagapuripradeep02-web/procurement-automation-toolkit (src/*.py).
   Sample data copied from its data/*.csv (synthetic). Checked against its
   output/report.md by check-procurement.mjs. Works in the browser and in Node. */
(function (root) {
  "use strict";

  const PRICE_TOLERANCE = 0.01; // euros, same as three_way_match.py

  const SAMPLE = {
    pos: [
      ["PO-1001", "Bosch", "BP-22", 500, 12.5, "2026-05-02", "2026-05-12"],
      ["PO-1002", "Continental", "OF-10", 300, 4.2, "2026-05-03", "2026-05-15"],
      ["PO-1003", "ZF", "SEN-88", 120, 28.0, "2026-05-04", "2026-05-18"],
      ["PO-1004", "Mahle", "AF-30", 400, 6.75, "2026-05-05", "2026-05-14"],
      ["PO-1005", "Valeo", "SP-14", 1000, 2.1, "2026-05-06", "2026-05-16"],
      ["PO-1006", "Bosch", "WB-07", 200, 15.4, "2026-05-07", "2026-05-17"],
      ["PO-1007", "Continental", "ALT-55", 80, 95.0, "2026-05-08", "2026-05-20"],
      ["PO-1008", "ZF", "CK-71", 60, 140.0, "2026-05-09", "2026-05-22"],
      ["PO-1009", "Mahle", "RH-19", 350, 3.8, "2026-05-10", "2026-05-19"],
      ["PO-1010", "Valeo", "BD-40", 220, 22.3, "2026-05-11", "2026-05-21"],
      ["PO-1011", "Bosch", "TB-33", 150, 18.9, "2026-05-12", "2026-05-24"],
      ["PO-1012", "Continental", "FP-60", 90, 54.0, "2026-05-13", "2026-05-25"],
    ].map(([po_id, supplier, sku, qty, unit_price, order_date, promised_date]) =>
      ({ po_id, supplier, sku, qty, unit_price, order_date, promised_date })),
    receipts: [
      ["PO-1001", "BP-22", 500, "2026-05-11", 0],
      ["PO-1002", "OF-10", 300, "2026-05-14", 3],
      ["PO-1003", "SEN-88", 120, "2026-05-18", 0],
      ["PO-1004", "AF-30", 380, "2026-05-13", 0],
      ["PO-1005", "SP-14", 1000, "2026-05-16", 15],
      ["PO-1006", "WB-07", 200, "2026-05-16", 1],
      ["PO-1007", "ALT-55", 80, "2026-05-23", 0],
      ["PO-1008", "CK-71", 60, "2026-05-21", 2],
      ["PO-1009", "RH-19", 350, "2026-05-19", 0],
      ["PO-1010", "BD-40", 220, "2026-05-20", 4],
      ["PO-1012", "FP-60", 90, "2026-05-24", 0],
    ].map(([po_id, sku, qty_received, receipt_date, defects]) =>
      ({ po_id, sku, qty_received, receipt_date, defects })),
    invoices: [
      ["PO-1001", "BP-22", 500, 13.2],
      ["PO-1002", "OF-10", 300, 4.2],
      ["PO-1003", "SEN-88", 120, 28.0],
      ["PO-1004", "AF-30", 380, 6.75],
      ["PO-1005", "SP-14", 1020, 2.1],
      ["PO-1006", "WB-07", 200, 15.4],
      ["PO-1007", "ALT-55", 80, 95.0],
      ["PO-1008", "CK-71", 60, 140.0],
      ["PO-1010", "BD-40", 220, 22.3],
      ["PO-1011", "TB-33", 150, 18.9],
      ["PO-1012", "FP-60", 90, 54.0],
    ].map(([po_id, sku, qty_billed, unit_price]) => ({ po_id, sku, qty_billed, unit_price })),
    inventory: [
      ["BP-22", "Brake pad set", 40, 6, 10, 15],
      ["OF-10", "Oil filter", 220, 8, 12, 20],
      ["SEN-88", "O2 sensor", 25, 2, 18, 8],
      ["AF-30", "Air filter", 300, 10, 14, 30],
      ["SP-14", "Spark plug", 1200, 40, 16, 100],
      ["WB-07", "Wheel bearing", 50, 3, 17, 10],
      ["ALT-55", "Alternator", 18, 1, 20, 5],
      ["CK-71", "Clutch kit", 30, 1, 22, 6],
      ["RH-19", "Radiator hose", 400, 9, 19, 40],
      ["BD-40", "Brake disc", 90, 4, 21, 20],
      ["TB-33", "Timing belt", 150, 3, 24, 15],
      ["FP-60", "Fuel pump", 60, 2, 25, 10],
    ].map(([sku, description, on_hand, avg_daily_demand, lead_time_days, safety_stock]) =>
      ({ sku, description, on_hand, avg_daily_demand, lead_time_days, safety_stock })),
  };

  const key = (r) => r.po_id + "|" + r.sku;

  /* three_way_match.py: run_three_way_match */
  function threeWayMatch(pos, receipts, invoices, tol = PRICE_TOLERANCE) {
    const grBy = new Map(receipts.map((r) => [key(r), r]));
    const invBy = new Map(invoices.map((i) => [key(i), i]));
    const out = [];
    const add = (po, issue, detail) => out.push({ po_id: po.po_id, sku: po.sku, issue, detail });

    for (const po of pos) {
      const gr = grBy.get(key(po));
      const inv = invBy.get(key(po));
      if (!gr && inv) { add(po, "missing GR", "invoiced but no goods receipt - do not pay"); continue; }
      if (!inv && gr) { add(po, "missing invoice", "received but not yet billed"); continue; }
      if (!gr && !inv) { add(po, "open PO", "neither received nor invoiced"); continue; }
      if (gr.qty_received < po.qty) add(po, "qty short", `ordered ${po.qty}, received ${gr.qty_received}`);
      if (inv.qty_billed > gr.qty_received) add(po, "over-billed qty", `received ${gr.qty_received}, billed ${inv.qty_billed}`);
      if (Math.abs(inv.unit_price - po.unit_price) > tol + 1e-9) {
        add(po, "price mismatch", `PO € ${po.unit_price.toFixed(2)} vs INV € ${inv.unit_price.toFixed(2)}`);
      }
    }
    return out;
  }

  const round = (x, d) => Math.round(x * 10 ** d) / 10 ** d;
  const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

  /* supplier_kpi.py: build_supplier_scorecard */
  function supplierScorecard(pos, receipts) {
    const poBy = new Map(pos.map((p) => [key(p), p]));
    const groups = new Map();
    for (const r of receipts) {
      const p = poBy.get(key(r));
      if (!p) continue; // inner join
      const g = groups.get(p.supplier) || { supplier: p.supplier, lines: 0, onTime: 0, lead: 0, defects: 0, received: 0 };
      g.lines += 1;
      if (Date.parse(r.receipt_date) <= Date.parse(p.promised_date)) g.onTime += 1;
      g.lead += days(p.order_date, r.receipt_date);
      g.defects += r.defects;
      g.received += r.qty_received;
      groups.set(p.supplier, g);
    }
    return [...groups.values()]
      .sort((a, b) => a.supplier.localeCompare(b.supplier)) // pandas groupby order
      .map((g) => ({
        supplier: g.supplier,
        lines: g.lines,
        on_time_pct: round((100 * g.onTime) / g.lines, 1),
        avg_lead_days: round(g.lead / g.lines, 1),
        defect_rate_pct: g.received ? round((100 * g.defects) / g.received, 2) : 0,
      }))
      .sort((a, b) => b.on_time_pct - a.on_time_pct); // stable sort keeps name order on ties
  }

  /* reorder.py: analyse_reorders (also returns healthy rows for display) */
  function reorderPoints(inventory) {
    return inventory.map((i) => {
      const rop = i.avg_daily_demand * i.lead_time_days + i.safety_stock;
      const below = i.on_hand < rop;
      return { ...i, reorder_point: rop, below, suggested_order_qty: below ? Math.ceil(rop - i.on_hand) : 0 };
    });
  }

  const api = { SAMPLE, PRICE_TOLERANCE, threeWayMatch, supplierScorecard, reorderPoints };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Procurement = api;
})(typeof window !== "undefined" ? window : globalThis);
