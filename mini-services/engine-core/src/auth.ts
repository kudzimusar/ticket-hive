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

/** LR05 (S01, 2026-11-26): the seeded static demo tokens (the demo cast —
 * demo-fan/-promoter/-staff/-admin/-drill/-loi-*) are DEV-ONLY credentials.
 * They resolve ONLY when the environment explicitly opts in
 * (ENGINE_DEMO_TOKENS=1) AND never under NODE_ENV=production — a production
 * or publicly exposed boot can never authenticate the demo cast, whatever
 * the DB contains. Rigs that need the demo personas set the opt-in env
 * (the sandbox rig and the privileged test batteries do exactly that). */
const DEMO_TOKENS_ENABLED =
  process.env.ENGINE_DEMO_TOKENS === "1" && process.env.NODE_ENV !== "production";

export function authenticate(req: Request): AuthUser | null {
  const header = req.headers.get("authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  if (!token) return null;
  // R4 precedence (facts E13/E17/E18): the seeded static user tokens (the
  // demo cast — back-of-house + docs) resolve FIRST and unchanged (LR05:
  // dev rigs only — see DEMO_TOKENS_ENABLED above); every other bearer is a
  // fan session token, resolved by its sha256 hash with expiry + revocation
  // enforced here — so EVERY existing engine endpoint (orders, passes,
  // resale, transfer…) accepts a session token unchanged.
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
};

export function checkRole(user: AuthUser, routeKey: string): { ok: boolean; required?: Role } {
  const required = REQUIRED_ROLE[routeKey];
  if (!required) return { ok: true };
  return { ok: RANK[user.role] >= RANK[required], required };
}
