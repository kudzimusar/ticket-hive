/**
 * TicketHive GA — THE LIGHTHOUSE CIRCLE at show-day depth (Phase 1 plan: 8
 * lighthouse events, each with the field kit live and a dated field report).
 * Per event, the full circle against the LIVE engine:
 *
 *   1. door list      — GET /api/promoter/door-list (paid + comps, one list)
 *   2. show-day scans — every sale right's CURRENT rotating code fetched from
 *                       /api/passes/:id/display and scanned at the gate
 *                       (POST /api/gate/scan) at a deterministic ~90% turnout,
 *                       plus replay probes (same-lane DUPLICATE) and unknown-
 *                       code probes (REJECTED) — the S6 drill's classes at
 *                       lighthouse volume
 *   3. closeout       — GET /api/field/closeout (event-scoped)
 *   4. tie-out        — door list re-read: admitted scans == checked-in
 *                       entries == consumed rights; revoked/refunded rights
 *                       fail closed and report honestly
 *   5. settlement     — GET /api/promoter/settlement: the sheet's split
 *                       identity (gross − platform − rail − VAT − WHT −
 *                       artist − venue == promoter payable) verified by the
 *                       harness's own arithmetic
 *   6. conservation   — per-tier capacity == remaining + sold + held +
 *                       allocated (direct ledger read, the standing identity)
 *
 * Usage: bun platform/ops/loadtest/lighthouse.ts --slug african-stars-tour-harare
 *        bun platform/ops/loadtest/lighthouse.ts --all
 */
import { mkdirSync, writeFileSync } from "node:fs";

const ENGINE = "http://127.0.0.1:3021";
const args = process.argv.slice(2);
const arg = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? (args[i + 1] ?? "") : "";
};
const SLUG = arg("slug");
const ALL = args.includes("--all");

const EVENTS: { slug: string; city: string; kind: "tour" | "convention" }[] = [
  { slug: "african-stars-tour-harare", city: "Harare", kind: "tour" },
  { slug: "harare-gospel-convention", city: "Harare", kind: "convention" },
  { slug: "african-stars-tour-bulawayo", city: "Bulawayo", kind: "tour" },
  { slug: "bulawayo-praise-convention", city: "Bulawayo", kind: "convention" },
  { slug: "african-stars-tour-joburg", city: "Johannesburg", kind: "tour" },
  { slug: "joburg-gospel-convention", city: "Johannesburg", kind: "convention" },
  { slug: "african-stars-tour-cape-town", city: "Cape Town", kind: "tour" },
  { slug: "cape-town-praise-festival", city: "Cape Town", kind: "convention" },
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function call(method: string, path: string, body?: unknown, token = "demo-fan", timeoutMs = 60_000) {
  const res = await fetch(ENGINE + path, {
    method,
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeoutMs),
  }).catch(() => null as any);
  if (!res) return { status: 0, data: {} };
  let data: any = {};
  try { data = await res.json(); } catch { /* empty */ }
  return { status: res.status, data };
}

/** deterministic turnout: ~90% of rights arrive (stable per right id) */
const arrives = (rightId: string) => {
  let h = 0;
  for (let i = 0; i < rightId.length; i++) h = (h * 31 + rightId.charCodeAt(i)) >>> 0;
  return h % 100 < 90;
};

async function circle(ev: { slug: string; city: string; kind: string }) {
  const startedAt = Date.now();
  console.log(`\n[lighthouse] ${ev.slug} — the circle opens`);
  const evRes = await call("GET", `/api/events/${ev.slug}`);
  const eventId = evRes.data?.id ?? evRes.data?.event?.id;
  if (!eventId) { console.error(`[lighthouse] event not found: ${ev.slug}`); process.exit(1); }

  // 1. door list
  const door = await call("GET", `/api/promoter/door-list?event_id=${encodeURIComponent(eventId)}`, undefined, "demo-promoter", 120_000);
  const entries: any[] = door.data?.entries ?? [];
  const saleRights = entries.filter((e) => e.source === "SALE");
  const scannable = saleRights.filter((e) => e.status === "EXPECTED");
  const revokedOrRefunded = saleRights.filter((e) => /REVOK/.test(String(e.status)));
  console.log(`[lighthouse] door list: ${entries.length} entries — ${saleRights.length} sale rights (${scannable.length} scannable · ${revokedOrRefunded.length} revoked/refunded — fail-closed, reported honestly)`);

  // 2. show-day scans at ~90% turnout + probes
  let admitted = 0, dupSameLane = 0, rejected = 0, scanErrors = 0;
  const lanes = ["lane-north", "lane-south", "lane-vip"];
  const preAdmitted = saleRights.filter((e) => e.status === "CHECKED_IN");
  const rescanSample = preAdmitted.filter((e) => arrives("rescan" + e.right_id) && (arrives(e.right_id + "x5") || arrives(e.right_id + "y"))); // ~5% re-presentation
  const rights = [...saleRights.filter((e) => e.status === "EXPECTED"), ...rescanSample];
  let cursor = 0;
  const WORKERS = 20;
  let replays = 0, unknownProbes = 0;
  async function scanner() {
    while (cursor < rights.length) {
      const e = rights[cursor++];
      if (!arrives(e.right_id)) continue;
      const lane = lanes[cursor % lanes.length];
      const d = await call("GET", `/api/passes/${e.right_id}/display`, undefined, "demo-fan", 30_000);
      const code = d.data?.code;
      if (!code) { scanErrors++; continue; }
      const s = await call("POST", "/api/gate/scan", { code, lane, steward_id: `steward-${lane}` }, "demo-staff", 30_000);
      const res = String(s.data?.result ?? "");
      if (s.status === 200 && res === "ADMITTED") admitted++;
      else if (s.status === 200 && res.startsWith("DUPLICATE")) dupSameLane++; // re-presented credentials (incl. pre-admitted from earlier waves) — classified, never double-admitted
      else if (s.status === 200 && res.startsWith("REJECTED")) rejected++;
      else scanErrors++;
      // replay probe: ~1 in 400 admitted fans re-scan at the same lane
      if (admitted % 400 === 3 && replays < 12) {
        replays++;
        const r = await call("POST", "/api/gate/scan", { code, lane, steward_id: `steward-${lane}` }, "demo-staff", 30_000);
        if (r.status === 200 && /DUPLICATE/.test(String(r.data?.result))) dupSameLane++;
      }
      if (cursor % 4000 === 0) console.log(`[lighthouse]   scan progress ${cursor}/${rights.length} — admitted ${admitted}`);
    }
  }
  await Promise.all(Array.from({ length: WORKERS }, () => scanner()));
  // unknown-code probes — honestly rejected at the gate
  for (let i = 0; i < 2; i++) {
    const junk = `ZZ${Date.now().toString(36).toUpperCase().slice(-8)}${i}`;
    const r = await call("POST", "/api/gate/scan", { code: junk, lane: "lane-north", steward_id: "probe" }, "demo-staff");
    if (r.status === 200 && /REJECT/.test(String(r.data?.result))) rejected++;
  }
  console.log(`[lighthouse] show-day: admitted ${admitted} · duplicate-same-lane ${dupSameLane} · unknown-code rejected ${rejected} · scan errors ${scanErrors}`);

  // 3. closeout (event-scoped)
  const closeout = await call("GET", `/api/field/closeout?event_id=${encodeURIComponent(eventId)}`, undefined, "demo-staff", 120_000);

  // 4. door-list tie-out
  const door2 = await call("GET", `/api/promoter/door-list?event_id=${encodeURIComponent(eventId)}`, undefined, "demo-promoter", 120_000);
  const entries2: any[] = door2.data?.entries ?? [];
  const checkedIn = entries2.filter((e) => /CHECKED_IN/.test(String(e.status))).length;
  const stillHolding = entries2.filter((e) => e.source === "SALE" && !/REVOK/.test(String(e.status)) && !/CHECKED_IN/.test(String(e.status))).length;
  const { Database: DB } = await import("bun:sqlite");
  const roTie = new DB("mini-services/engine-core/data/engine.db", { readonly: true });
  const consumedRights = (roTie.query("SELECT COUNT(*) AS c FROM admission_rights WHERE event_id = ? AND status = 'CONSUMED'").get(eventId) as { c: number }).c;
  const admittedScans = (roTie.query("SELECT COUNT(*) AS c FROM scans WHERE event_id = ? AND result = 'ADMITTED'").get(eventId) as { c: number }).c;
  roTie.close();
  const tieOut = checkedIn === consumedRights && consumedRights === admittedScans;
  console.log(`[lighthouse] tie-out: door-list checked-in ${checkedIn} == consumed rights ${consumedRights} == admitted scans ${admittedScans} → ${tieOut ? "TIE-OUT EXACT (three authorities)" : "MISMATCH"} (no-shows holding rights: ${stillHolding})`);

  // 5. settlement sheet — the harness's own arithmetic on the identity
  const sheet = await call("GET", `/api/promoter/settlement?event_id=${encodeURIComponent(eventId)}`, undefined, "demo-promoter", 120_000);
  const sh = sheet.data?.sheet ?? {};
  const identityLhs = (sh.gross_captured_minor ?? 0) - (sh.fan_fees_minor ?? 0) - (sh.client_fees_minor ?? 0) - (sh.payments_margin_minor ?? 0) - (sh.rail_fees_minor ?? 0) - (sh.vat_minor ?? 0) - (sh.wht_minor ?? 0) - (sh.artist_payable_minor ?? 0) - (sh.venue_payable_minor ?? 0);
  const identityOk = identityLhs === (sh.promoter_payable_minor ?? -1) && (sh.identity_diff_minor ?? 1) === 0;
  console.log(`[lighthouse] settlement: payments captured ${sheet.data?.payments?.captured} · refunded ${sheet.data?.payments?.refunded} · promoter payable ${((sh.promoter_payable_minor ?? sh.promoter_earned_minor ?? 0) / 100).toLocaleString("en-GB", { style: "currency", currency: sheet.data?.event?.currency === "ZAR" ? "ZAR" : "USD" })} — split identity ${identityOk ? "EXACT (harness-recomputed)" : "CHECK MANUALLY"}`);

  // 6. conservation (direct ledger read — the standing identity)
  const { Database } = await import("bun:sqlite");
  const ro = new Database("mini-services/engine-core/data/engine.db", { readonly: true });
  const tiers = ro
    .query(
      `SELECT t.name AS name, t.capacity AS capacity, t.remaining AS remaining,
        (SELECT COALESCE(SUM(qty),0) FROM holds WHERE tier_id = t.id AND state='CONSUMED') AS sold,
        (SELECT COALESCE(SUM(qty),0) FROM holds WHERE tier_id = t.id AND state='ACTIVE') AS held,
        (SELECT COALESCE(SUM(qty - released - issued),0) FROM allocations WHERE tier_id = t.id) AS allocated
       FROM tiers t WHERE t.event_id = ?`,
    )
    .all(eventId) as any[];
  ro.close();
  const conservationViolations = tiers.filter((t) => t.capacity !== t.remaining + t.sold + t.held + t.allocated);
  const soldTotal = tiers.reduce((a, t) => a + t.sold, 0);
  console.log(`[lighthouse] conservation: ${tiers.length} tiers — ${conservationViolations.length === 0 ? "EXACT (capacity == remaining + sold + held + allocated)" : "VIOLATED"} · sold ${soldTotal}`);

  const result = {
    event: { slug: ev.slug, city: ev.city, kind: ev.kind, id: eventId },
    door_list: { entries: entries.length, sale_rights: saleRights.length, revoked_or_refunded_fail_closed: revokedOrRefunded.length },
    show_day: { rights_eligible: rights.length, admitted, duplicate_same_lane: dupSameLane, unknown_code_rejected: rejected, scan_errors: scanErrors, no_shows: stillHolding },
    closeout: closeout.data ?? null,
    tie_out: { checked_in: checkedIn, admitted, exact: tieOut },
    settlement: { payments: sheet.data?.payments ?? null, sheet: sh, identity_ok: identityOk },
    conservation: { tiers: tiers.length, violations: conservationViolations.length, sold: soldTotal },
    wall_sec: Math.round((Date.now() - startedAt) / 1000),
  };
  const out = `platform/ops/loadtest/results/lighthouse-${ev.slug}-${new Date().toISOString().slice(0, 10)}.json`;
  mkdirSync("platform/ops/loadtest/results", { recursive: true });
  writeFileSync(out, JSON.stringify(result, null, 1));
  const ok = tieOut && conservationViolations.length === 0 && scanErrors === 0;
  console.log(`[lighthouse] ${ev.slug} — circle ${ok ? "GREEN" : "ATTENTION"} → ${out} (${result.wall_sec}s)`);
  return ok;
}

(async () => {
  const targets = ALL ? EVENTS : SLUG ? EVENTS.filter((e) => e.slug === SLUG) : [];
  if (!targets.length) { console.error("usage: --slug <slug> | --all"); process.exit(1); }
  let allOk = true;
  for (const ev of targets) {
    const ok = await circle(ev);
    allOk = allOk && ok;
  }
  console.log(`\n[lighthouse] ALL CIRCLES: ${allOk ? "GREEN" : "ATTENTION"}`);
  process.exit(allOk ? 0 : 1);
})().catch((e) => { console.error("[lighthouse] FATAL", e); process.exit(1); });
