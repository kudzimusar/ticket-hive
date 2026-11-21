/** S7 browser-demo state setup — rides the real HTTP surface with the two
 * dual-control personas on a REAL seeded event (amapiano-heights-joburg, ZA,
 * so VAT/WHT lines are live on the settlement sheet). */
const BASE = "http://127.0.0.1:3021";
const call = async (method: string, path: string, opts: { body?: unknown; role?: string } = {}) => {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { "content-type": "application/json", authorization: `Bearer ${opts.role ?? "demo-fan"}` },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  let data: any = {};
  try { data = await res.json(); } catch {}
  return { status: res.status, data };
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// 1. resolve the event + tier
const events = (await call("GET", "/api/promoter/events", { role: "demo-promoter" })).data.events as any[];
const ev = events.find((e: any) => e.slug === "amapiano-heights-joburg");
if (!ev) throw new Error("event not found");
const detail = (await call("GET", `/api/events/${ev.slug}`)).data;
const tier = detail.tiers.find((t: any) => t.name === "GA");
console.log("event:", ev.title, "· tier:", tier.name, "saleable", tier.remaining);

// 2. COMP allocation (guarded move)
const alloc = await call("POST", "/api/promoter/allocations", {
  role: "demo-promoter",
  body: { event_id: ev.id, tier_id: tier.id, kind: "COMP", qty: 4, note: "Rooftop guest list" },
});
console.log("allocation:", alloc.status, alloc.data.allocation?.id);

// 3. dual-control comps: request (Kudzai) → authorize (Thandi)
const req = await call("POST", "/api/promoter/comps", {
  role: "demo-promoter",
  body: {
    event_id: ev.id, allocation_id: alloc.data.allocation.id,
    guests: [{ name: "DJ Zinhle (support act)" }, { name: "Press — Thulisile M." }],
    reason: "Support-act + press list for the rooftop set",
  },
});
console.log("request:", req.status, req.data.request?.status);
const self = await call("POST", `/api/promoter/comps/${req.data.request.id}/authorize`, { role: "demo-promoter", body: {} });
console.log("self-authorize probe (must 409):", self.status, self.data.error);
const auth = await call("POST", `/api/promoter/comps/${req.data.request.id}/authorize`, { role: "demo-admin", body: {} });
console.log("authorize:", auth.status, auth.data.request?.status, "· issued", auth.data.issued?.length, "· pool live", auth.data.pool?.live);
const compRights: string[] = (auth.data.issued ?? []).map((i: any) => i.right_id);

// 4. two paid orders (2 tickets each, paystack) — the live journey
const orderIds: string[] = [];
for (let i = 0; i < 2; i++) {
  const cap = (await call("GET", "/api/captcha")).data;
  const m = /^(\d+) \+ (\d+) = \?$/.exec(cap.question);
  const o = await call("POST", "/api/orders", { body: { slug: ev.slug, tier_id: tier.id, qty: 2, device_token: `s7-demo-fan-${i}` } });
  const h = await call("POST", "/api/holds", { body: { order_id: o.data.order.order_id, captcha_id: cap.captcha_id, captcha_answer: String(Number(m![1]) + Number(m![2])) } });
  orderIds.push(o.data.order.order_id);
  console.log("order+hold:", o.status, h.status, o.data.order.order_id);
}
const intents = await Promise.all(orderIds.map(async (o) => {
  const i = await call("POST", "/api/payments/intents", { role: "demo-fan", body: { order_id: o, rail: "paystack" } });
  return i.data.intent.intent_id as string;
}));
const pays = await Promise.all(intents.map((iid) => call("POST", "/api/sandbox/pay", { body: { intent_id: iid, outcome: "approve" } })));
console.log("pays:", pays.map((p) => p.status).join("/"));

// 5. wait for PAID_ISSUED, then QR check-in one comp + one paid at the door
await sleep(600);
const states = await Promise.all(orderIds.map((o) => call("GET", `/api/orders/${o}`)));
const paidRight = states[0].data.order.passes[0].right_id;
const lane = "s7-rooftop-main";
for (const right of [compRights[0], paidRight]) {
  const disp = (await call("GET", `/api/passes/${right}/display`)).data;
  const scan = await call("POST", "/api/gate/scan", { role: "demo-staff", body: { code: disp.code, lane, steward_id: "sipho" } });
  console.log("scan:", right.slice(-6), scan.data.result);
}

// 6. verify the S7 surfaces
const pulse = (await call("GET", `/api/promoter/pulse?event_id=${ev.id}`, { role: "demo-promoter" })).data;
console.log("pulse: sold", pulse.sold_qty, "· revenue", pulse.revenue_minor, "· attendance", pulse.attendance, "· comps", pulse.comps);
const door = (await call("GET", `/api/promoter/door-list?event_id=${ev.id}`, { role: "demo-promoter" })).data;
console.log("door: entries", door.counts.total, "· paid", door.counts.paid, "· comps", door.counts.comps, "· checked_in", door.counts.checked_in, "· tie_out", door.reconciliation.tie_out);
const sheet = (await call("GET", `/api/promoter/settlement?event_id=${ev.id}`, { role: "demo-promoter" })).data;
console.log("settlement: gross", sheet.sheet.gross_captured_minor, "· promoter payable", sheet.sheet.promoter_payable_minor, "· vat", sheet.sheet.vat_minor, "· wht", sheet.sheet.wht_minor, "· equals_ledger_to_cent", sheet.ledger_check.equals_ledger_to_cent, "· identity_diff", sheet.sheet.identity_diff_minor);
console.log("DONE — event_id:", ev.id);
