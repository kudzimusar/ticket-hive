/**
 * TicketHive — UAT staging pass for the REAL Master Prospect Catalogue v2.
 * Programme: TH-CATALOG-INGEST-UX-01 follow-up (owner UAT lane).
 *
 * WHY THIS EXISTS
 *   The full-uat preview lane boots from the repo's synthetic demonstration
 *   seed (114 storefront events, 4 corporate clients, a fixture-r2 catalogue
 *   stand-in). The owner exported the authoritative workbook ("TicketsHive —
 *   Zimbabwe & Diaspora Master Prospect Catalogue v2") and asked for the UAT
 *   surfaces to run on THAT clientele. This script performs the one-time
 *   (idempotent, re-runnable) transition, honoring the workbook's own use
 *   order: "Master events → organization verification → editions and tiers →
 *   outreach/rights → controlled staging then sandbox demo".
 *
 * WHAT IT DOES (all phases idempotent — safe to re-run on every lane start)
 *   1. IMPORT  — push the real workbook through the admin catalog-import API
 *               (preview → accept → reconcile) when no real run exists yet.
 *   2. PURGE   — remove the synthetic fixture-r2 registry rows (the workbook
 *               data contract names the real export as the drop-in
 *               replacement for that stand-in).
 *   3. RESET   — remove the synthetic legacy storefront (seed events use the
 *               id pattern "evt_<region>_*"; promoter-route events are
 *               "evt_<hex>" and are NEVER touched) plus the legacy demo
 *               corporate clients/orders and their dependents.
 *   4. STAGE   — materialize the 22 ZW/ZA demo candidates from the Engine
 *               staging sheet onto the storefront through the promoter
 *               self-service route — the ONLY sanctioned write path into the
 *               commerce model. Diaspora candidates (GB/AU/AE/CA/US) stay
 *               registry-only per the workbook's market gate ("research only
 *               pending market expansion"; the engine supports ZW ZA KE NG GH).
 *   5. CLIENTS — seed the corporate client registry from the imported
 *               workbook organizations (ZW market; sector → segment mapping),
 *               lifecycle PROSPECT (the workbook records every org as
 *               uncontacted — none is claimed as an active account).
 *
 * HONESTY RULES (from the workbook's Read me + repo contracts)
 *   - Real organizer names are used for discovery ONLY, in the owner's
 *     sandbox; descriptions carry the "illustrative and unaffiliated" label
 *     and the catalogue source. No real posters/artwork are reused (generic
 *     art only). No live publication claim is made.
 *   - Dates: observed dates are staged as observed; date-unconfirmed
 *     candidates get a clearly-labelled PROVISIONAL sandbox date.
 *   - Prices: observed ranges become tiers labelled "source-observed";
 *     everything else is labelled demonstration pricing.
 *   - The real workbook itself is NOT committed to this (public) repository —
 *     it is owner-supplied runtime input (--xlsx), like live credentials.
 *
 * USAGE
 *   bun scripts/uat/stage-prospect-catalogue.ts \
 *     [--xlsx /path/to/catalogue.xlsx] \
 *     [--base http://127.0.0.1:3000] \
 *     [--db /path/to/engine.sqlite]
 */
import { existsSync, readFileSync } from "node:fs";
import { Database } from "bun:sqlite";
import { assertUatStagingTarget } from "./staging-guard";

/* ------------------------------- CLI ------------------------------------ */

const args = process.argv.slice(2);
function arg(name: string, fallback?: string): string | undefined {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
}
const XLSX = arg("xlsx", "/home/z/my-project/upload/TicketsHive — Zimbabwe & Diaspora Master Prospect Catalogue v2 (1).xlsx");
const BASE = (arg("base", "http://127.0.0.1:3000") ?? "").replace(/\/$/, "");
const DB_PATH = arg("db", process.env.TH_DB_PATH ?? "/home/z/my-project/uat-state/full-uat/engine.sqlite")!;

const log = (...m: unknown[]) => console.log(`[stage] ${new Date().toISOString()} ${m.join(" ")}`);
let warnings = 0;
const warn = (...m: unknown[]) => { warnings += 1; console.warn(`[stage:WARN] ${m.join(" ")}`); };

/* ------------------------------ engine API ------------------------------ */

async function api(method: string, path: string, body?: unknown, token = "demo-admin") {
  const res = await fetch(`${BASE}/api/engine${path}`, {
    method,
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text.slice(0, 200) }; }
  return { status: res.status, json };
}

/* ---------------------- staging manifest (Engine staging sheet) ----------
 * Derived from the workbook's own "Demo catalogue" + "Engine staging" sheets
 * (the curated 30 demo candidates), filtered to the engine's supported
 * markets (ZW/ZA). dateKind: "observed" (real catalogue date) or
 * "provisional" (edition date unconfirmed — sandbox placeholder, labelled).
 * Tiers: observed ranges are "source-observed"; DEMO prices are labelled
 * demonstration pricing in the description.                                    */

interface Tier { name: string; zone: string; price_minor: number; remaining: number; note: "OBSERVED" | "DEMO" }
interface ManifestEntry {
  evt: string; title: string; category: string; city: string; venue: string;
  market: "ZW" | "ZA"; starts_at: string; organizer: string; cover: string;
  currency: "USD" | "ZAR"; tiers: Tier[]; dateKind: "observed" | "provisional";
  research: string; source: string; priority: string; admission: string;
}

const MANIFEST: ManifestEntry[] = [
  { evt: "EVT-0001", title: "Unplugged Zimbabwe", category: "music", city: "Harare", venue: "First Capital Bank Sports Club", market: "ZW", starts_at: "2026-12-20T18:00:00+02:00", organizer: "Unplugged Zimbabwe", cover: "/events/art-afrobeats.png", currency: "USD", dateKind: "observed", research: "Recurring live-music series; reported GA-to-VIP range.", source: "https://teapawt.net/UnpluggedZim", priority: "P1", admission: "Paid", tiers: [{ name: "GA", zone: "General Admission", price_minor: 1500, remaining: 600, note: "OBSERVED" }, { name: "VIP", zone: "VIP", price_minor: 7000, remaining: 150, note: "OBSERVED" }] },
  { evt: "EVT-0002", title: "Mega Doek & Slay", category: "festival", city: "Harare", venue: "Glamis Arena", market: "ZW", starts_at: "2026-12-13T14:00:00+02:00", organizer: "Event Hulks / Doek & Slay", cover: "/events/art-festival.png", currency: "USD", dateKind: "observed", research: "Recurring lifestyle event; promoter attribution per report.", source: "https://thedjeuce.co.zw/events/mega-doek-and-slay/", priority: "P1", admission: "Paid", tiers: [{ name: "GA", zone: "General Admission", price_minor: 2000, remaining: 600, note: "DEMO" }] },
  { evt: "EVT-0003", title: "Kadoma Music Festival", category: "music", city: "Kadoma", venue: "Odyssey Entertainment Park", market: "ZW", starts_at: "2026-10-10T18:00:00+02:00", organizer: "Odyssey Entertainment", cover: "/events/art-afrobeats.png", currency: "USD", dateKind: "observed", research: "Fifth edition; director Tichaona Mharadze per ZBC report.", source: "https://www.zbcnews.co.zw/zbc-partners-odyssey-to-broadcast-kadoma-music-festival/", priority: "P1", admission: "Unknown", tiers: [{ name: "GA", zone: "General Admission", price_minor: 2000, remaining: 600, note: "DEMO" }] },
  { evt: "EVT-0004", title: "Shoko Festival", category: "festival", city: "Harare / Chitungwiza", venue: "Multi-programme venues (TBC)", market: "ZW", starts_at: "2027-02-19T14:00:00+02:00", organizer: "Magamba Network", cover: "/events/art-festival.png", currency: "USD", dateKind: "provisional", research: "Multi-program cultural festival.", source: "https://shokofestival.co.zw/", priority: "P1", admission: "Mixed", tiers: [{ name: "GA", zone: "General Admission", price_minor: 2000, remaining: 600, note: "DEMO" }] },
  { evt: "EVT-0010", title: "Zimbabwe Agricultural Show", category: "festival", city: "Harare", venue: "Exhibition Park", market: "ZW", starts_at: "2026-08-24T09:00:00+02:00", organizer: "Zimbabwe Agricultural Society", cover: "/events/art-family.png", currency: "USD", dateKind: "observed", research: "600+ exhibitors; 44 sessions; next dates not announced.", source: "https://www.zas.co.zw/the-show", priority: "P1", admission: "Unknown", tiers: [{ name: "GA", zone: "General Admission", price_minor: 2000, remaining: 600, note: "DEMO" }] },
  { evt: "EVT-0011", title: "Zimbabwe International Trade Fair", category: "festival", city: "Bulawayo", venue: "ZITF Grounds", market: "ZW", starts_at: "2027-04-27T09:00:00+02:00", organizer: "Zimbabwe International Trade Fair Company", cover: "/events/art-festival.png", currency: "USD", dateKind: "provisional", research: "Annual international trade fair.", source: "https://zitf.co.zw/", priority: "P1", admission: "Unknown", tiers: [{ name: "GA", zone: "General Admission", price_minor: 2000, remaining: 600, note: "DEMO" }] },
  { evt: "EVT-0012", title: "Mine Entra", category: "festival", city: "Bulawayo", venue: "ZITF Grounds", market: "ZW", starts_at: "2027-07-21T09:00:00+02:00", organizer: "Zimbabwe International Trade Fair Company", cover: "/events/art-festival.png", currency: "USD", dateKind: "provisional", research: "Recurring mining-industry trade exhibition.", source: "https://zitf.co.zw/", priority: "P1", admission: "Unknown", tiers: [{ name: "GA", zone: "General Admission", price_minor: 2000, remaining: 600, note: "DEMO" }] },
  { evt: "EVT-0014", title: "Jacaranda Music Festival", category: "music", city: "Harare", venue: "Thornpark Polo Club", market: "ZW", starts_at: "2026-10-02T14:00:00+02:00", organizer: "Organizer to be confirmed", cover: "/events/art-afrobeats.png", currency: "USD", dateKind: "observed", research: "Organizer unverified in catalogue research.", source: "https://thedjeuce.co.zw/events/category/music/", priority: "P1", admission: "Unknown", tiers: [{ name: "GA", zone: "General Admission", price_minor: 2000, remaining: 600, note: "DEMO" }] },
  { evt: "EVT-0015", title: "Zimbabwe Jazz Festival", category: "music", city: "Harare", venue: "Alliance Française de Harare", market: "ZW", starts_at: "2026-10-17T19:00:00+02:00", organizer: "Organizer to be confirmed", cover: "/events/art-jazz.png", currency: "USD", dateKind: "observed", research: "Recurring jazz festival.", source: "https://thedjeuce.co.zw/events/category/music/", priority: "P1", admission: "Unknown", tiers: [{ name: "GA", zone: "General Admission", price_minor: 2000, remaining: 600, note: "DEMO" }] },
  { evt: "EVT-0030", title: "Victoria Falls Carnival", category: "music", city: "Victoria Falls", venue: "Victoria Falls (venue TBC)", market: "ZW", starts_at: "2026-12-31T16:00:00+02:00", organizer: "Organizer to be confirmed", cover: "/events/art-festival.png", currency: "USD", dateKind: "observed", research: "Listed grand return; verify operator and schedule.", source: "https://thedjeuce.co.zw/events/category/music/", priority: "P1", admission: "Unknown", tiers: [{ name: "GA", zone: "General Admission", price_minor: 2000, remaining: 800, note: "DEMO" }] },
  { evt: "EVT-0088", title: "Zimbabwe International Film Festival", category: "festival", city: "Harare", venue: "Various venues", market: "ZW", starts_at: "2026-11-25T18:00:00+02:00", organizer: "Organizer to be confirmed", cover: "/events/art-theatre.png", currency: "USD", dateKind: "observed", research: "Multi-venue film festival.", source: "https://www.eventconnexion.co.zw/", priority: "P1", admission: "Unknown", tiers: [{ name: "GA", zone: "General Admission", price_minor: 2000, remaining: 600, note: "DEMO" }] },
  { evt: "EVT-0103", title: "Warriors home internationals", category: "sports", city: "Harare", venue: "National stadium (TBC)", market: "ZW", starts_at: "2027-03-27T15:00:00+02:00", organizer: "Zimbabwe Football Association", cover: "/events/art-sports.png", currency: "USD", dateKind: "provisional", research: "Approach federation for integration; fixtures unconfirmed.", source: "https://tickets.zifa.co.zw/", priority: "P1", admission: "Paid", tiers: [{ name: "GA", zone: "General Admission", price_minor: 2000, remaining: 1500, note: "DEMO" }] },
  { evt: "EVT-0104", title: "Castle Lager Premier Soccer League", category: "sports", city: "Harare", venue: "League venues (TBC)", market: "ZW", starts_at: "2027-01-16T15:00:00+02:00", organizer: "Premier Soccer League", cover: "/events/art-sports.png", currency: "USD", dateKind: "provisional", research: "Rights-holder and venue approvals pending; season fixtures unconfirmed.", source: "https://tickets.zifa.co.zw/", priority: "P1", admission: "Paid", tiers: [{ name: "GA", zone: "General Admission", price_minor: 2000, remaining: 1500, note: "DEMO" }] },
  { evt: "EVT-0106", title: "Chibuku Super Cup final", category: "sports", city: "Harare", venue: "Final venue (TBC)", market: "ZW", starts_at: "2026-11-28T15:00:00+02:00", organizer: "Premier Soccer League", cover: "/events/art-sports.png", currency: "USD", dateKind: "observed", research: "PSL-announced gate charges USD 10–50.", source: "https://psl.axiom.co.zw/articles/psl-announce-gate-charges-chibuku-super-cup-final", priority: "P1", admission: "Paid", tiers: [{ name: "GA", zone: "General Admission", price_minor: 1000, remaining: 1500, note: "OBSERVED" }, { name: "VIP", zone: "VIP", price_minor: 5000, remaining: 300, note: "OBSERVED" }] },
  { evt: "EVT-0110", title: "Zimbabwe v Bangladesh home series", category: "sports", city: "Harare / Bulawayo", venue: "Harare Sports Club / Queens Sports Club", market: "ZW", starts_at: "2026-06-28T10:00:00+02:00", organizer: "Zimbabwe Cricket", cover: "/events/art-sports.png", currency: "USD", dateKind: "observed", research: "Historical bilateral series.", source: "https://www.icc-cricket.com/news/zimbabwe-confirm-all-format-bangladesh-series-at-home", priority: "P1", admission: "Unknown", tiers: [{ name: "GA", zone: "General Admission", price_minor: 2000, remaining: 1500, note: "DEMO" }] },
  { evt: "EVT-0120", title: "Great Zimbabwe Marathon", category: "sports", city: "Masvingo", venue: "Great Zimbabwe Monument route", market: "ZW", starts_at: "2026-10-18T06:30:00+02:00", organizer: "Great Zimbabwe Marathon", cover: "/events/art-sports.png", currency: "USD", dateKind: "observed", research: "Observed USD 20 entry; 4 distances.", source: "https://www.greatzimbabwemarathon.co.zw/race-info/general-info/", priority: "P1", admission: "Paid", tiers: [{ name: "GA", zone: "General Admission", price_minor: 2000, remaining: 800, note: "OBSERVED" }] },
  { evt: "EVT-0121", title: "Victoria Falls Marathon", category: "sports", city: "Victoria Falls", venue: "Race route (TBC)", market: "ZW", starts_at: "2027-06-27T06:30:00+02:00", organizer: "Victoria Falls Marathon race organizers", cover: "/events/art-sports.png", currency: "USD", dateKind: "provisional", research: "USD EcoCash and ZAR card entry observed; edition date unconfirmed.", source: "https://vicfalls.topevents.co.za/", priority: "P1", admission: "Paid", tiers: [{ name: "GA", zone: "General Admission", price_minor: 2000, remaining: 800, note: "DEMO" }] },
  { evt: "EVT-0136", title: "Intwasa Arts Festival", category: "festival", city: "Bulawayo", venue: "Venues (TBC)", market: "ZW", starts_at: "2027-02-26T14:00:00+02:00", organizer: "Intwasa", cover: "/events/art-theatre.png", currency: "USD", dateKind: "provisional", research: "Recurring arts festival in Bulawayo.", source: "https://intwasa.org/", priority: "P1", admission: "Unknown", tiers: [{ name: "GA", zone: "General Admission", price_minor: 2000, remaining: 600, note: "DEMO" }] },
  { evt: "EVT-0148", title: "South Africa Zimbabwe Business Expo", category: "festival", city: "Johannesburg", venue: "Venue (TBC)", market: "ZA", starts_at: "2027-03-11T09:00:00+02:00", organizer: "ZIDO", cover: "/events/art-festival.png", currency: "ZAR", dateKind: "provisional", research: "Diaspora business expo; edition date unconfirmed.", source: "https://www.zimbabweandiaspora.org/events", priority: "P1", admission: "Unknown", tiers: [{ name: "GA", zone: "General Admission", price_minor: 25000, remaining: 600, note: "DEMO" }] },
  { evt: "EVT-0151", title: "Zimbabwe Diaspora Homecoming Celebration & Business Summit", category: "festival", city: "Harare", venue: "Golden Conifer Conference Centre", market: "ZW", starts_at: "2026-12-18T09:00:00+02:00", organizer: "ZIDO", cover: "/events/art-festival.png", currency: "USD", dateKind: "observed", research: "Fourth edition.", source: "https://www.zimbabweandiaspora.org/home-coming", priority: "P1", admission: "Paid", tiers: [{ name: "GA", zone: "General Admission", price_minor: 2000, remaining: 600, note: "DEMO" }] },
  { evt: "EVT-0152", title: "ZIM TIK Festival", category: "music", city: "Cape Town", venue: "Venue (TBC)", market: "ZA", starts_at: "2026-10-17T16:00:00+02:00", organizer: "Organizer to be confirmed", cover: "/events/art-amapiano.png", currency: "ZAR", dateKind: "observed", research: "Three reported tiers ZAR 100–400.", source: "https://www.quicket.co.za/events/403048-zim-tik-festival/", priority: "P1", admission: "Paid", tiers: [{ name: "GA", zone: "General Admission", price_minor: 10000, remaining: 600, note: "OBSERVED" }, { name: "VIP", zone: "VIP", price_minor: 40000, remaining: 150, note: "OBSERVED" }] },
  { evt: "EVT-0165", title: "Sanganai/Hlanganani World Tourism Expo", category: "festival", city: "Masvingo", venue: "Gymkhana Events and Conference Centre", market: "ZW", starts_at: "2026-09-09T09:00:00+02:00", organizer: "Zimbabwe Tourism Authority", cover: "/events/art-festival.png", currency: "USD", dateKind: "observed", research: "Registration-based admission.", source: "https://zimbabwetourism.net/sanganai-hlanganani/", priority: "P1", admission: "Registration", tiers: [{ name: "GA", zone: "General Admission", price_minor: 2000, remaining: 600, note: "DEMO" }] },
];

/** Mirrors the promoter route's slug derivation exactly. */
function deriveSlug(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "event";
}

function descriptionFor(m: ManifestEntry): string {
  const dateNote = m.dateKind === "observed"
    ? "Date observed in catalogue research."
    : "Edition date unconfirmed in the catalogue — the shown date is a provisional sandbox placeholder (TBC).";
  const observed = m.tiers.filter((t) => t.note === "OBSERVED");
  const priceNote = observed.length
    ? `Pricing source-observed in catalogue research (${m.currency} ${observed.map((t) => t.price_minor / 100).join("–")} tiers) — not a live offer.`
    : "Demonstration pricing for sandbox testing — not the organizer's pricing.";
  return [
    `${m.research} ${m.admission === "Registration" ? "Registration-based entry." : ""}`.trim(),
    `Sandbox staging from the TicketHive Master Prospect Catalogue v2 (${m.evt}, ${m.priority}) — illustrative and unaffiliated; no organizer authorization implied.`,
    dateNote,
    priceNote,
    `Source: ${m.source}`,
  ].filter(Boolean).join(" ");
}

/* ------------------------------ main ------------------------------------ */

async function main() {
  /* R4-LR02 Task A5 — THE ISOLATION GUARD (fail-closed, before ANY write):
   * explicit UAT authorization, loopback-only base, approved-root DB,
   * live-DB + repo-tree denylists, per-database consent marker, and a
   * receipt of every attempt. See scripts/uat/staging-guard.ts. */
  const guard = assertUatStagingTarget({
    authorized: (args.includes("--env") && args[args.indexOf("--env") + 1] === "uat") || process.env.TH_UAT_STAGING === "1",
    base: BASE,
    dbPath: DB_PATH,
    repoRoot: new URL("../../", import.meta.url).pathname.replace(/\/$/, ""),
    forbiddenPaths: [
      "/home/z/my-project/db/custom.db",
      "/home/z/my-project/repo/db/engine.sqlite",
    ],
  });
  if (!guard.ok) {
    console.error(`[stage] FATAL — UAT isolation guard REFUSED this target:`);
    for (const f of guard.failures) console.error(`[stage]   · ${f}`);
    console.error(`[stage] The staging script wrote NOTHING. Point it at an isolated UAT lane (approved roots, consent marker) and pass --env uat.`);
    process.exit(1);
  }
  log(`isolation guard PASSED for ${guard.resolvedDb} (authorized UAT target)`);

  log(`base=${BASE} db=${DB_PATH}`);
  const health = await api("GET", "/health");
  if (health.status !== 200) { console.error(`[stage] FATAL: engine not healthy at ${BASE} (HTTP ${health.status})`); process.exit(1); }

  const db = new Database(DB_PATH);
  db.exec("PRAGMA busy_timeout = 10000");

  /* ---- phase 1: import the real workbook (skip when already imported) -- */
  const runsResp = await api("GET", "/catalog/imports");
  const runs: any[] = runsResp.json?.runs ?? [];
  const realRun = runs.find((r) =>
    r.source_system === "gdrive:master-catalogue-v2" ||
    (r.filename === "master-catalogue-v2.xlsx" && ["ACCEPTED", "RECONCILED"].includes(r.status)));
  if (realRun) {
    log(`phase 1: real catalogue run already present (${realRun.id}, ${realRun.source_system}, ${realRun.status}) — skipping import`);
  } else if (XLSX && existsSync(XLSX)) {
    log(`phase 1: importing real workbook ${XLSX}`);
    const contentBase64 = readFileSync(XLSX).toString("base64");
    const prev = await api("POST", "/catalog/imports/preview", { format: "xlsx", filename: "master-catalogue-v2.xlsx", contentBase64 });
    const run = prev.json?.run ?? prev.json;
    if (prev.status >= 400 || !run?.id) { warn(`preview failed: HTTP ${prev.status} ${JSON.stringify(prev.json).slice(0, 300)}`); }
    else {
      const acc = await api("POST", `/catalog/imports/${run.id}/accept`, { reviewer: "uat-staging" });
      const rec = await api("POST", `/catalog/imports/${run.id}/reconcile`);
      log(`phase 1: import ${run.id} accepted=${acc.status} reconciled=${rec.status}`);
      if (acc.status >= 400 || rec.status >= 400) warn("accept/reconcile returned non-2xx — check the imports console");
    }
  } else {
    warn(`real workbook not found at ${XLSX} and no real import run exists — registry phases limited`);
  }

  const hasRealRegistry = !!realRun || !!(await api("GET", "/catalog/imports")).json?.runs?.some((r: any) =>
    r.filename === "master-catalogue-v2.xlsx" && ["ACCEPTED", "RECONCILED"].includes(r.status));

  /* ---- phase 2: purge the synthetic fixture-r2 registry stand-in ------- */
  if (hasRealRegistry) {
    const fixtureRuns = (db.query("SELECT id FROM catalog_import_runs WHERE source_system = 'fixture-r2'").all() as any[]).map((r) => r.id);
    if (!fixtureRuns.length) {
      log("phase 2: no fixture-r2 rows — clean");
    } else {
      const inList = fixtureRuns.map(() => "?").join(",");
      db.transaction(() => {
        db.run(`DELETE FROM crm_contacts WHERE source_run IN (${inList})`, fixtureRuns);
        db.run(`DELETE FROM crm_outreach WHERE source_run IN (${inList})`, fixtureRuns);
        db.run(`DELETE FROM staged_pricing WHERE source_run IN (${inList})`, fixtureRuns);
        db.run("DELETE FROM publication_audit WHERE subject_type = 'event_editions_staged' AND subject_id IN (SELECT id FROM event_editions_staged WHERE source_system = 'fixture-r2')");
        db.run("DELETE FROM event_editions_staged WHERE source_system = 'fixture-r2'");
        db.run("DELETE FROM event_series WHERE source_system = 'fixture-r2'");
        db.run("DELETE FROM venues_catalog WHERE source_system = 'fixture-r2'");
        db.run("DELETE FROM crm_organizations WHERE source_system = 'fixture-r2'");
        db.run("DELETE FROM catalog_sources WHERE source_system = 'fixture-r2'");
        db.run("DELETE FROM external_refs WHERE source_system = 'fixture-r2'");
        db.run(`DELETE FROM catalog_import_rows WHERE run_id IN (${inList})`, fixtureRuns);
        db.run("DELETE FROM catalog_import_runs WHERE source_system = 'fixture-r2'");
      })();
      log(`phase 2: purged synthetic fixture-r2 registry (runs: ${fixtureRuns.join(", ")})`);
    }
    // NOTE: the engine re-imports the fixture at boot when no fixture-r2 run
    // is ACCEPTED, and db.ts re-seeds the 40 LOI anchors unconditionally —
    // both are engine infrastructure. This pass runs after every lane boot,
    // so the owner-visible state is always the post-staging (clean) one.
  } else {
    log("phase 2: SKIPPED (no real registry — would leave the catalogue empty)");
  }

  /* ---- phase 3: reset the synthetic legacy storefront + demo clients ----
   * 3a — synthetic seed events: the seed uses ids like "evt_hre_*" (region
   * segment); every event made through the promoter route is "evt_<8-hex>"
   * and is NEVER touched, and the engine's five KE/NG/GH market anchors
   * (re-created idempotently at every boot, publication NULL = fail-closed
   * invisible) are left alone as engine infrastructure.
   * 3b — the engine's ensureCorporateDemoData() re-creates its four legacy
   * demo corporate clients whenever the clients table is empty at boot, so
   * they are removed BY NAME (the same names the engine hardcodes) together
   * with their CORPORATE-kind orders, holds, claim codes and notes. Once the
   * workbook organizations are seeded (phase 5) the boot guard itself skips. */
  const HEX8 = "evt_[0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]";
  const syntheticIds = (db.query(
    `SELECT id FROM events WHERE publication_status IS NOT NULL AND id LIKE 'evt%' AND id NOT GLOB '${HEX8}'`
  ).all() as any[]).map((r) => r.id);
  if (syntheticIds.length) {
    const inList = syntheticIds.map(() => "?").join(",");
    db.transaction(() => {
      // orders + corporate invoicing on the synthetic catalogue
      const doomedOrders = (db.query(`SELECT id FROM orders WHERE event_id IN (${inList})`, syntheticIds).all() as any[]).map((r) => r.id);
      if (doomedOrders.length) {
        const oList = doomedOrders.map(() => "?").join(",");
        db.run(`DELETE FROM pass_claims WHERE order_id IN (${oList})`, doomedOrders);
        db.run(`DELETE FROM holds WHERE order_id IN (${oList})`, doomedOrders);
        db.run(`DELETE FROM corporate_orders WHERE order_id IN (${oList})`, doomedOrders);
        db.run(`DELETE FROM gift_card_txn WHERE order_id IN (${oList})`, doomedOrders);
        db.run(`DELETE FROM orders WHERE id IN (${oList})`, doomedOrders);
      }
      // event-bound synthetic artifacts
      db.run(`DELETE FROM favorites WHERE event_id IN (${inList})`, syntheticIds);
      db.run(`DELETE FROM seats WHERE event_id IN (${inList})`, syntheticIds);
      db.run(`DELETE FROM tiers WHERE event_id IN (${inList})`, syntheticIds);
      db.run(`DELETE FROM zones WHERE event_id IN (${inList})`, syntheticIds);
      db.run(`DELETE FROM promo_codes WHERE event_id IN (${inList})`, syntheticIds);
      db.run(`DELETE FROM vip_packages WHERE event_id IN (${inList})`, syntheticIds);
      const doomedCards = (db.query(`SELECT id FROM gift_cards WHERE event_id IN (${inList})`, syntheticIds).all() as any[]).map((r) => r.id);
      if (doomedCards.length) {
        const cList = doomedCards.map(() => "?").join(",");
        db.run(`DELETE FROM gift_card_txn WHERE card_id IN (${cList})`, doomedCards);
        db.run(`DELETE FROM gift_cards WHERE id IN (${cList})`, doomedCards);
      }
      db.run(`DELETE FROM event_owners WHERE event_id IN (${inList})`, syntheticIds);
      db.run(`DELETE FROM events WHERE id IN (${inList})`, syntheticIds);
    })();
    log(`phase 3a: removed ${syntheticIds.length} synthetic seed events (+ dependents)`);
  } else {
    log("phase 3a: no synthetic seed events — storefront already staged");
  }

  const LEGACY_DEMO_CLIENTS = [
    "Kudzi Logistics Group", "Eagle Academy Harare",
    "Grace Cathedral Ministries", "Cape Tech Summit (Pty) Ltd",
  ];
  const legacyIds = (db.query(
    `SELECT id FROM clients WHERE name IN (${LEGACY_DEMO_CLIENTS.map(() => "?").join(",")})`
  ).all(LEGACY_DEMO_CLIENTS) as any[]).map((r) => r.id);
  if (legacyIds.length) {
    const cList = legacyIds.map(() => "?").join(",");
    db.transaction(() => {
      const doomedCorp = (db.query(`SELECT order_id FROM corporate_orders WHERE client_id IN (${cList})`, legacyIds).all() as any[]).map((r) => r.order_id);
      if (doomedCorp.length) {
        const oList = doomedCorp.map(() => "?").join(",");
        db.run(`DELETE FROM pass_claims WHERE order_id IN (${oList})`, doomedCorp);
        db.run(`DELETE FROM holds WHERE order_id IN (${oList})`, doomedCorp);
        db.run(`DELETE FROM gift_card_txn WHERE order_id IN (${oList})`, doomedCorp);
        db.run(`DELETE FROM corporate_orders WHERE order_id IN (${oList})`, doomedCorp);
        db.run(`DELETE FROM orders WHERE id IN (${oList})`, doomedCorp);
      }
      db.run(`DELETE FROM client_notes WHERE client_id IN (${cList})`, legacyIds);
      db.run(`DELETE FROM clients WHERE id IN (${cList})`, legacyIds);
    })();
    log(`phase 3b: removed ${legacyIds.length} legacy demo corporate clients (+ their orders/holds/notes)`);
  } else {
    log("phase 3b: no legacy demo clients present");
  }

  /* ---- phase 4: stage the 22 ZW/ZA demo candidates on the storefront --- */
  let created = 0, kept = 0;
  for (const m of MANIFEST) {
    const slug = deriveSlug(m.title);
    const existing = db.query("SELECT id, publication_status FROM events WHERE slug = ? OR title = ?").get(slug, m.title) as any;
    if (existing) {
      // converge an already-staged event to the manifest (category, venue,
      // date, organizer, art, description, currency) — self-healing against
      // earlier partial passes — and keep it published.
      // R4-LR01 correction 8 (R3 carryover): this staging pass NEVER
      // republishes. An event that is not PUBLISHED was unpublished for a
      // reason (a review decision, a draft, a withdrawal) — force-flipping
      // the axis from a UAT script would bypass the publication gate.
      if (existing.publication_status !== "PUBLISHED") {
        log(`phase 4: SKIP ${slug} — exists but publication_status='${existing.publication_status}'; this script never republishes (use the review surface)`);
        kept += 1;
        continue;
      }
      db.run(
        "UPDATE events SET category = ?, city = ?, venue = ?, starts_at = ?, organizer = ?, cover = ?, description = ?, currency = ? WHERE id = ?",
        [m.category, m.city, m.venue, m.starts_at, m.organizer, m.cover, descriptionFor(m), m.currency, existing.id],
      );
      kept += 1;
      continue;
    }
    const zones = m.tiers.some((t) => t.zone === "VIP") ? ["General Admission", "VIP"] : ["General Admission"];
    const res = await api("POST", "/promoter/events", {
      title: m.title,
      category: m.category,
      market: m.market,
      city: m.city,
      venue: m.venue,
      starts_at: m.starts_at,
      organizer: m.organizer,
      cover: m.cover,
      description: descriptionFor(m),
      currency: m.currency,
      venue_map_kind: "ga",
      zones: zones.map((name) => ({ name })),
      tiers: m.tiers.map((t) => ({ name: t.name, zone: t.zone, price_minor: t.price_minor, remaining: t.remaining, per_order_limit: 6 })),
    }, "demo-promoter");
    if (res.status >= 400) {
      warn(`staging ${m.evt} "${m.title}" failed: HTTP ${res.status} ${JSON.stringify(res.json).slice(0, 200)}`);
    } else {
      created += 1;
      log(`phase 4: staged ${m.evt} "${m.title}" -> ${res.json?.created?.slug ?? slug} (${m.category}, ${m.starts_at.slice(0, 10)})`);
    }
  }
  log(`phase 4: storefront staging complete (created ${created}, already-present ${kept})`);

  /* ---- phase 4b (R3): discovery axis + media registry on staged events --
   * TH-DISCOVERY-RELEVANCE-MAP-01: the promoter API predates the R3 columns,
   * so the staging pass converges them directly (same self-healing pattern
   * as the phase-4 UPDATE above):
   *  - series_external_id: stable EVT-* link (finished archive ↔ editions);
   *  - admission_kind from the manifest's researched admission model;
   *  - timezone_iana by market (ZW → Africa/Harare, ZA → Africa/Johannesburg);
   *  - ends_at ONLY where the registry edition carries a verified end date
   *    (joined by series external id + start date) — never invented;
   *  - geo_precision APPROX_CITY (city-level marker, no fabricated pin);
   *  - completion_verified = 1 for OBSERVED past editions (the workbook's
   *    date_status 'Past date listed' is the completion evidence);
   *  - announced_at = the staging instant (honest first-publication time).
   * The media registry (§8.4) then records the fail-closed presentation:
   * TEXT_ONLY for every real event (no third-party permission exists), plus
   * OFFICIAL_UNCLEARED markers where official websites were identified. */
  {
    // registry editions with verified end dates, keyed by series EVT-id
    const endsBySeries = new Map<string, string>();
    for (const r of db.query(
      `SELECT external_id, normalized_json FROM catalog_import_rows
        WHERE source_tab = 'Editions' AND entity_type = 'EDITION'
          AND disposition IN ('ACCEPTED','LINKED')`
    ).all() as any[]) {
      try {
        const nj = JSON.parse(r.normalized_json);
        const start = nj.date_local, end = nj.end_date_local, ev = nj.event_id;
        if (ev && start && end) endsBySeries.set(`${ev}|${start}`, end);
      } catch { /* skip malformed */ }
    }
    // official websites per series (for OFFICIAL_UNCLEARED markers)
    const siteBySeries = new Map<string, string>();
    for (const r of db.query(
      `SELECT external_id, raw_json FROM catalog_import_rows
        WHERE source_tab = 'Master events' AND disposition IN ('ACCEPTED','LINKED')`
    ).all() as any[]) {
      try {
        const raw = JSON.parse(r.raw_json);
        const site = (raw.event_website ?? "").trim();
        if (site) siteBySeries.set(r.external_id, site);
      } catch { /* skip malformed */ }
    }
    const admissionMap: Record<string, string> = {
      "Paid": "PAID", "Mixed": "MIXED", "Unknown": "UNKNOWN",
      "Free": "FREE_ENTRY", "Registration": "FREE_REGISTRATION", "Donation": "DONATION",
    };
    let converged = 0, mediaText = 0, mediaUncleared = 0;
    for (const m of MANIFEST) {
      const row = db.query("SELECT id, starts_at, slug FROM events WHERE series_external_id = ? OR title = ?").get(m.evt, m.title) as any;
      if (!row) continue;
      const tz = m.market === "ZA" ? "Africa/Johannesburg" : "Africa/Harare";
      const endDate = endsBySeries.get(`${m.evt}|${m.starts_at.slice(0, 10)}`) ?? null;
      const isPast = m.starts_at < new Date().toISOString();
      const completion = isPast && m.dateKind === "observed" ? 1 : null;
      db.run(
        `UPDATE events SET series_external_id = ?, admission_kind = ?, timezone_iana = ?,
            date_precision = 'FULL', geo_precision = 'APPROX_CITY',
            ends_at = COALESCE(?, NULL), completion_verified = COALESCE(?, completion_verified),
            announced_at = COALESCE(announced_at, ?)
          WHERE id = ?`,
        [m.evt, admissionMap[m.admission] ?? "UNKNOWN", tz,
         endDate ? `${endDate}T23:59:59${m.market === "ZA" ? "+02:00" : "+02:00"}` : null,
         completion, new Date().toISOString(), row.id],
      );
      converged += 1;
      // media registry: idempotent per (event, asset_type) — restage replaces
      db.run("DELETE FROM event_media_assets WHERE event_id = ?", [row.id]);
      db.run(
        `INSERT INTO event_media_assets
           (asset_id, event_id, edition_id, series_external_id, organizer_id, talent_id, asset_type,
            official_source_url, rights_holder, permission_reference, rights_status, approved_use,
            approved_markets, expires_at, file_path, content_sha256, last_verified_at, alt_text, review_status)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [`med_${row.id}_text`, row.id, null, m.evt, null, null, "POSTER",
         null, null, null, "TEXT_ONLY", "PUBLIC_EVENT_CARD,FINISHED_ARCHIVE",
         m.market, null, null, null, new Date().toISOString(),
         `${m.title} — typographic event identity card (no approved artwork)`, "APPROVED"],
      );
      mediaText += 1;
      const site = siteBySeries.get(m.evt);
      if (site) {
        db.run(
          `INSERT INTO event_media_assets
             (asset_id, event_id, edition_id, series_external_id, organizer_id, talent_id, asset_type,
              official_source_url, rights_holder, permission_reference, rights_status, approved_use,
              approved_markets, expires_at, file_path, content_sha256, last_verified_at, alt_text, review_status)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          [`med_${row.id}_uncleared`, row.id, null, m.evt, null, null, "POSTER",
           site, m.organizer, `official website identified ${new Date().toISOString().slice(0, 10)}; permission not requested`, "OFFICIAL_UNCLEARED", null,
           null, null, null, null, new Date().toISOString(),
           `${m.title} — official poster identified at source; rights pending`, "PENDING"],
        );
        mediaUncleared += 1;
      }
    }
    log(`phase 4b: R3 discovery axis converged on ${converged} events (registry end dates applied: ${[...endsBySeries.keys()].length ? "joined" : "none"}); media registry: ${mediaText} TEXT_ONLY + ${mediaUncleared} OFFICIAL_UNCLEARED`);
  }

  /* ---- phase 5: seed the corporate client registry from the workbook ---- */
  if (hasRealRegistry) {
    const orgsResp = await api("GET", "/catalog/organizations");
    const orgs: any[] = (orgsResp.json?.organizations ?? []).filter((o) => ["ZW", "ZA", "KE", "NG", "GH"].includes(o.country));
    const existingNames = new Set((db.query("SELECT name FROM clients").all() as any[]).map((r) => r.name));
    const toSeed = orgs.filter((o) => o.name && !existingNames.has(o.name));
    if (!orgs.length) {
      warn("phase 5: no supported-market organizations found in the registry");
    } else if (!toSeed.length) {
      log(`phase 5: client registry already seeded (${existingNames.size} clients)`);
    } else {
      // public contact evidence from the imported Contacts sheet
      const contactByEmail = new Map<string, any>();
      for (const c of db.query(
        `SELECT c.name, c.role, c.value, o.external_id
           FROM crm_contacts c JOIN crm_organizations o ON c.org_id = o.id
          WHERE o.source_system != 'fixture-r2' AND c.channel = 'email'`).all() as any[]) {
        if (!contactByEmail.has(c.external_id)) contactByEmail.set(c.external_id, c);
      }
      const segmentFor = (sector: string): string => {
        const s = (sector ?? "").toLowerCase();
        if (s.includes("church") || s.includes("gospel") || s.includes("faith")) return "FAITH";
        if (s.includes("education") || s.includes("school")) return "SCHOOL";
        if (s.includes("charity") || s.includes("community") || s.includes("ngo")) return "NGO";
        return "CORPORATE";
      };
      let seeded = 0;
      for (const o of toSeed) {
        const contact = contactByEmail.get(o.external_id);
        const body = {
          name: o.name,
          contact_name: contact?.name && !/enquiries/i.test(contact.name) ? contact.name : "Contact verification pending",
          contact_email: contact?.value ?? `unverified+${String(o.external_id).toLowerCase()}@staging.invalid`,
          contact_phone: "unverified",
          market: o.country === "ZA" ? "ZA" : "ZW",
          segment: segmentFor(o.sector),
          account_manager: "",
        };
        const res = await api("POST", "/clients", body);
        if (res.status >= 400) { warn(`client ${o.external_id} "${o.name}" failed: HTTP ${res.status} ${JSON.stringify(res.json).slice(0, 160)}`); continue; }
        const clientId = res.json?.client?.id;
        if (clientId) {
          const st = await api("POST", "/clients/status", { client_id: clientId, status: "PROSPECT" });
          if (st.status >= 400) warn(`status flip for ${o.name} failed: HTTP ${st.status}`);
        }
        seeded += 1;
      }
      log(`phase 5: seeded ${seeded} corporate client PROSPECT rows from the workbook organizations (${orgs.length - toSeed.length} already present)`);
    }
  } else {
    log("phase 5: SKIPPED (no real registry to drive client seeding)");
  }

  /* ---- phase 6: report --------------------------------------------------*/
  const byCategory: Record<string, number> = {};
  for (const r of db.query("SELECT category, COUNT(*) n FROM events WHERE publication_status = 'PUBLISHED' GROUP BY category").all() as any[]) byCategory[r.category] = r.n;
  const report = {
    published_events: (db.query("SELECT COUNT(*) n FROM events WHERE publication_status = 'PUBLISHED'").get() as any).n,
    events_by_category: byCategory,
    clients_total: (db.query("SELECT COUNT(*) n FROM clients").get() as any).n,
    clients_prospect: (db.query("SELECT COUNT(*) n FROM clients WHERE status = 'PROSPECT'").get() as any).n,
    registry_orgs: (db.query("SELECT COUNT(*) n FROM crm_organizations").get() as any).n,
    registry_series: (db.query("SELECT COUNT(*) n FROM event_series").get() as any).n,
    registry_editions: (db.query("SELECT COUNT(*) n FROM event_editions_staged").get() as any).n,
    registry_venues: (db.query("SELECT COUNT(*) n FROM venues_catalog").get() as any).n,
    fixture_rows_left: (db.query("SELECT COUNT(*) n FROM external_refs WHERE source_system = 'fixture-r2'").get() as any).n,
    warnings,
  };
  log(`phase 6: report ${JSON.stringify(report, null, 2)}`);
  db.close();
}

main().catch((e) => { console.error(`[stage] FATAL: ${e?.stack ?? e}`); process.exit(1); });
