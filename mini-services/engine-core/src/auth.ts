/**
 * RBAC — master plan view 14 S1: "auth + RBAC roles fan / promoter / staff /
 * admin; RBAC matrix test: fan 403 on promoter routes, staff 403 on admin".
 */
import { db } from "./db";

export type Role = "fan" | "promoter" | "staff" | "admin";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export function authenticate(req: Request): AuthUser | null {
  const header = req.headers.get("authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  if (!token) return null;
  const row = db
    .query("SELECT id, email, name, role FROM users WHERE token = ?")
    .get(token) as (AuthUser & { role: Role }) | null;
  return row ?? null;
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
};

export function checkRole(user: AuthUser, routeKey: string): { ok: boolean; required?: Role } {
  const required = REQUIRED_ROLE[routeKey];
  if (!required) return { ok: true };
  return { ok: RANK[user.role] >= RANK[required], required };
}
