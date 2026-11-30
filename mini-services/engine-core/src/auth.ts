/**
 * RBAC — master plan view 14 S1: "auth + RBAC roles fan / promoter / staff /
 * admin; RBAC matrix test: fan 403 on promoter routes, staff 403 on admin".
 */
import { createHash } from "node:crypto";
import { db, now } from "./db";

export type Role = "fan" | "promoter" | "staff" | "admin";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}

/** sha256 hex of a raw bearer token — sessions store ONLY this (a leaked DB
 * row is not a leaked session; the raw token exists solely in the fan's
 * localStorage + request header). */
export function sessionTokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/* LR03 §3 (administrative access): environment-specific authentication
 * boundary. `TH_ENV=public` marks a publicly reachable deployment — the
 * seeded demo cast (static bearer tokens like demo-admin / demo-staff,
 * published in docs and back-of-house demos) is then REFUSED outright:
 * only real session tokens (password-login, hashed, expiring) can reach
 * staff/admin surfaces. The dev/sandbox rig keeps the demo cast so the
 * drill batteries and demos keep working, and the boundary is a single
 * auditable switch — never a per-route afterthought. */
export const TH_ENV: "dev" | "public" = (() => {
  const v = (process.env.TH_ENV ?? "dev") as "dev" | "public";
  if (v !== "dev" && v !== "public") {
    throw new Error(`TH_ENV must be "dev" or "public" (got "${v}")`);
  }
  return v;
})();

/** LR05 (S01) + LR03 §3, unified by TH-SOURCE-CONVERGENCE-01: the seeded
 * static demo tokens (the demo cast — demo-fan/-promoter/-staff/-admin/
 * -drill/-loi-*) are DEV-ONLY credentials. They resolve ONLY when the
 * environment explicitly opts in (ENGINE_DEMO_TOKENS=1) AND never under
 * NODE_ENV=production AND never on TH_ENV=public — a production or publicly
 * exposed boot can never authenticate the demo cast, whatever the DB
 * contains. Rigs that need the demo personas set the opt-in env (the
 * sandbox rig and the privileged test batteries do exactly that). */
export const DEMO_TOKENS_ENABLED =
  process.env.ENGINE_DEMO_TOKENS === "1" &&
  process.env.NODE_ENV !== "production" &&
  TH_ENV !== "public";
export function authenticate(req: Request): AuthUser | null {
  const header = req.headers.get("authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  if (!token) return null;
  // R4 precedence (facts E13/E17/E18): the seeded static user tokens (the
  // demo cast — back-of-house + docs) resolve FIRST and unchanged — but
  // ONLY on the dev rig, behind BOTH accepted gates (LR05's explicit
  // ENGINE_DEMO_TOKENS opt-in + LR03's TH_ENV boundary — see
  // DEMO_TOKENS_ENABLED above). On any public/production boot the
  // static-token arm is inert: published demo credentials cannot protect
  // real submissions.
  if (DEMO_TOKENS_ENABLED) {
    const row = db
      .query("SELECT id, email, name, role FROM users WHERE token = ?")
      .get(token) as (AuthUser & { role: Role }) | null;
    if (row) return row;
  }
  const session = db
    .query(
      `SELECT u.id, u.email, u.name, u.role
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?`,
    )
    .get(sessionTokenHash(token), now()) as (AuthUser & { role: Role }) | null;
  return session ?? null;
}

const RANK: Record<Role, number> = { fan: 0, promoter: 1, staff: 2, admin: 3 };

/** Route guards. staff outranks promoter for gate ops; admin is top. */
export const REQUIRED_ROLE: Record<string, Role> = {
  "POST /api/promoter/events": "promoter",
  "GET /api/promoter/events": "promoter",
  "GET /api/promoter/allocations": "promoter",
  "POST /api/promoter/allocations": "promoter",
  "POST /api/gate/scan": "staff",
  "GET /api/gate/scans": "staff",
  "GET /api/gate/revocations": "staff",
  "POST /api/field/bootstrap": "staff",
  "POST /api/field/sync": "staff",
  "GET /api/field/closeout": "staff",
  "GET /api/field/exceptions": "staff",
  "POST /api/field/exceptions": "staff",
  "POST /api/pos": "staff",
  "GET /api/pos": "staff",
  "GET /api/ops/stats": "admin",
  "GET /api/ops/reconciliation": "admin",
  "GET /api/ops/drills": "admin",
  "POST /api/ops/drills/run": "admin",
  "GET /api/ledger/journal": "admin",
  "GET /api/ledger/replay": "admin",
  "POST /api/admin/reseed": "admin",
  "POST /api/admin/refund": "admin",
  "POST /api/admin/loadtest-event": "admin",
  "GET /api/admin/loadtest-event": "admin",
  "GET /api/admin/pay-metrics": "admin",
  "GET /api/admin/pass-metrics": "admin",
  "GET /api/admin/promoter-metrics": "admin",
  "GET /api/admin/recon": "admin",
  "POST /api/admin/recon/run": "admin",
  "POST /api/admin/recon-plant": "admin",
  "GET /api/admin/payouts": "admin",
  "POST /api/admin/payouts": "admin",
  "GET /api/admin/payout-metrics": "admin",
  "GET /api/admin/fraud-metrics": "admin",
  "GET /api/admin/fraud-queue": "admin",
  "POST /api/admin/fraud-review": "admin",
  "GET /api/admin/exit-criteria": "admin",
  "POST /api/admin/nps": "promoter",
  "POST /api/ops/monitor/probe": "admin",
  "GET /api/ops/oncall": "staff",
  "GET /api/admin/lois": "admin",
  "GET /api/admin/verify-gates": "admin",
  "POST /api/admin/verify-gates": "admin",
  // P2-S1: conversational-channel ops reads (transcripts/metrics are staff
  // surface; the webhooks, gateway turn and claim are authed by signature /
  // gateway key / fan token respectively — see channels.ts)
  "GET /api/channels/session": "staff",
  "GET /api/channels/metrics": "staff",
  // Amendments 01 + 02 (2026-11-23, founder sign-off pending —
  // platform/ops/blueprint-amendments/): partner API program management +
  // corporate client administration. Public BY DESIGN (no entry):
  // POST /api/partners/webhooks/sink (a partner receiver), POST /api/mcp
  // (auth inside: partner key OR bearer) and GET /api/partners/status (the
  // public status page — the TM API status page row of view 12).
  "GET /api/partners/keys": "staff",
  "POST /api/partners/keys": "staff",
  "POST /api/partners/keys/revoke": "staff",
  "GET /api/partners/webhooks/subscriptions": "staff",
  "POST /api/partners/webhooks/subscriptions": "staff",
  "GET /api/partners/webhooks/deliveries": "staff",
  "POST /api/partners/webhooks/test": "staff",
  "GET /api/partners/webhooks/verify": "staff",
  "GET /api/clients": "staff",
  "POST /api/clients": "admin",
  "GET /api/clients/orders": "staff",
  "POST /api/clients/orders": "admin",
  "POST /api/clients/orders/settle": "admin", // the written bank-reference attestation
  "POST /api/clients/orders/cancel": "admin",
  "GET /api/clients/metrics": "staff",
  // v2.4 corporate AR depth: the relationship record + account lifecycle
  "GET /api/clients/notes": "staff",
  "POST /api/clients/notes": "staff",
  "POST /api/clients/status": "admin",
  // Step 2 of 4 (2026-11-23): the runway surface — the phase/next-steps
  // registry + the founder decision log. Readable by every operator (the
  // whole point is that "what phase are we" is never a question); recording
  // a decision is the admin console persona acting on the founder's word.
  "GET /api/runway": "staff",
  "POST /api/runway/decisions": "admin",
  // Step 4 of 4 (2026-11-24): the W4 artifact machinery — generation FILES
  // dated evidence into the repo (admin, like every evidence-writing action);
  // the latest run + its filed pack are staff-readable (followup is reading).
  "POST /api/runway/artifacts/run": "admin",
  "GET /api/runway/artifacts/latest": "staff",
  // TH-CATALOG-INGEST-UX-01-LR01-R2 (task 2-a, Agent C): the catalogue
  // workstream's routes — fail-closed by default (see the DEFAULT-DENY note
  // in checkRole) with these explicit grants. Reads are staff (the
  // back-of-house intelligence surfaces: research, CRM, staged editions,
  // evidence — never public); EXECUTE-class import actions (preview creates
  // a run row, accept/reconcile move research rows into linked domain state)
  // are admin; outreach logging is staff. Param routes use the REGISTERED
  // pattern form (":id") — checkRole matches concrete request paths against
  // those patterns (fetch() builds guardKeys from concrete paths).
  "GET /api/catalog/overview": "staff",
  "GET /api/catalog/organizations": "staff",
  "GET /api/catalog/organizations/:id": "staff",
  "GET /api/catalog/series": "staff",
  "GET /api/catalog/series/:id": "staff",
  "GET /api/catalog/editions": "staff",
  "GET /api/catalog/venues": "staff",
  "GET /api/catalog/venues/:id": "staff",
  "GET /api/catalog/imports": "staff",
  "GET /api/catalog/imports/:id": "staff",
  "GET /api/catalog/imports/:id/rows": "staff",
  "GET /api/catalog/ocr": "staff",
  "GET /api/catalog/sources": "staff",
  "GET /api/catalog/research-queue": "staff",
  "GET /api/catalog/outreach": "staff",
  "GET /api/catalog/rights": "staff",
  "GET /api/catalog/demo/candidates": "staff",
  "GET /api/catalog/demo/candidates/:id": "staff",
  // R3 (TH-DISCOVERY-RELEVANCE-MAP-01): the media registry + expanded-
  // catalogue research reads. Staff floor (default-deny admin otherwise).
  "GET /api/catalog/media-assets": "staff",
  "GET /api/catalog/talent": "staff",
  "GET /api/catalog/talent/:id": "staff",
  "GET /api/catalog/show-dates": "staff",
  "GET /api/catalog/appearances": "staff",
  "GET /api/catalog/genre-expansion": "staff",
  "GET /api/catalog/approach-demos": "staff",
  "GET /api/catalog/risk-log": "staff",
  "GET /api/catalog/audience-evidence": "staff",
  "GET /api/catalog/prospect-pipeline": "staff",
  "POST /api/catalog/imports/preview": "admin",
  "POST /api/catalog/imports/:id/accept": "admin",
  "POST /api/catalog/imports/:id/reconcile": "admin",
  "POST /api/catalog/outreach": "staff",
  // TH-WORKSHEET-EVENTS-01-R4: the event-draft workflow — reads and
  // conversions are staff (the BOH review surface); row-level decisions are
  // staff; the publish action is admin (the release-control gate, same
  // posture as APPROVED_FOR_PUBLICATION submission transitions, re-enforced
  // inside the handler).
  "GET /api/catalog/event-drafts": "staff",
  "GET /api/catalog/event-drafts/:id": "staff",
  "POST /api/catalog/event-drafts/from-submission": "staff",
  "POST /api/catalog/event-drafts/from-editions": "staff",
  "POST /api/catalog/event-drafts/:id/decision": "staff",
  "POST /api/catalog/event-drafts/:id/publish": "admin",
  // R4-LR02 (Task A1): the controlled draft-correction pathway — staff
  // floor for the BOH review surface (ownership does not apply to staff);
  // organizers reach the same engine function through the scoped
  // /api/organizer/* routes below.
  "POST /api/catalog/event-drafts/:id/corrections": "staff",
  "POST /api/catalog/event-drafts/:id/submit-for-review": "staff",
  // TH-EVENT-IMPORT-UX-01 (R4-LR02): the organizer Event Import &
  // Correction Center — promoter floor (staff/admin also pass); ownership
  // (event_owners row or submitting email) is enforced INSIDE every
  // handler, and responses are minimized (organizer-center.ts).
  "GET /api/organizer/event-drafts": "promoter",
  "GET /api/organizer/event-drafts/:id": "promoter",
  "POST /api/organizer/event-drafts/:id/corrections": "promoter",
  "POST /api/organizer/event-drafts/:id/submit-for-review": "promoter",
  "GET /api/organizer/import-history": "promoter",
  "POST /api/organizer/imports/compare": "promoter",
  // R4-LR01 correction 6: the independent authorization-evidence ledger.
  // Reads are staff; RECORDING a decision (the evidence approval and
  // release later verify) is admin-only and separately attributed.
  "GET /api/catalog/event-authorizations": "staff",
  "POST /api/catalog/event-authorizations": "admin",
  // TH-CATALOG-INGEST-UX-01: the public-submissions REVIEW surface. Reads
  // (queue, detail, audit, attachment download) are staff; transitions are
  // staff with the release-control targets (VERIFIED, APPROVED_FOR_PUBLICATION)
  // re-enforced admin-only inside the handler; identity linkage is admin.
  // The /api/submissions/* PUBLIC routes carry no entry BY DESIGN (same
  // default-allow as every fan endpoint) — their security lives in the
  // handlers: rate windows, hashed manage tokens, expiring verification.
  "GET /api/catalog/submissions": "staff",
  "GET /api/catalog/submissions/audit": "staff",
  "GET /api/catalog/submissions/:id": "staff",
  "POST /api/catalog/submissions/:id/transition": "staff",
  "POST /api/catalog/submissions/:id/link": "admin",
  "GET /api/catalog/submissions/:id/attachments/:att": "staff",
};

/** Param-route matchers precomputed from REQUIRED_ROLE: route() registers
 * patterns with ":name" segments (e.g. "GET /api/catalog/imports/:id/rows")
 * while fetch() builds guardKeys from CONCRETE request paths — these bridge
 * the two, so a registered param route guards by its pattern rather than
 * passing open. No pre-existing REQUIRED_ROLE key contains ":", so this
 * changes nothing for the existing matrix; it exists for the catalog family
 * (and any future param route added the same way). */
const PARAM_ROUTE_ROLES: { re: RegExp; role: Role }[] = Object.entries(REQUIRED_ROLE)
  .filter(([key]) => key.includes("/:"))
  .map(([key, role]) => {
    const [method, path] = key.split(" ");
    const pattern = path
      .split("/")
      .map((seg) => (seg.startsWith(":") ? "[^/]+" : seg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
      .join("/");
    return { re: new RegExp(`^${method} ${pattern}$`), role };
  });

export function checkRole(user: AuthUser, routeKey: string): { ok: boolean; required?: Role } {
  const required =
    REQUIRED_ROLE[routeKey] ?? PARAM_ROUTE_ROLES.find((p) => p.re.test(routeKey))?.role;
  if (!required) {
    // DEFAULT-DENY (task 2-a, fail-closed — the directive §6-C gap): any
    // /api/admin/* or /api/catalog/* route NOT registered in REQUIRED_ROLE
    // requires admin instead of passing open. Unmapped routes there are
    // exactly the unreviewed privileged surface the prior default-allow
    // exposed (e.g. /api/admin/promo-metrics and /api/admin/group-metrics
    // answered anonymously before this). Every OTHER unknown route keeps the
    // existing public default-allow (fan endpoints, /api/events, /api/captcha,
    // wallet device registrations, partner webhooks, /api/mcp …).
    const path = routeKey.slice(routeKey.indexOf(" ") + 1);
    if (path.startsWith("/api/admin/") || path.startsWith("/api/catalog/")) {
      // "requires admin" in the matrix's own semantics: admins pass, every
      // lesser role (and anonymous, whom fetch() casts to fan) is 403'd.
      // (A literal ok:false here would lock admins out of unmapped admin
      // routes — e.g. /api/admin/promo-metrics — breaking the admin console.)
      return { ok: RANK[user.role] >= RANK.admin, required: "admin" };
    }
    return { ok: true };
  }
  return { ok: RANK[user.role] >= RANK[required], required };
}
