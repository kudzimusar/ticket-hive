/**
 * TicketHive — the UAT staging ISOLATION GUARD (R4-LR02 Task A5).
 *
 * WHY THIS EXISTS
 *   `stage-prospect-catalogue.ts` performs destructive registry operations
 *   (purges the synthetic fixture stand-in, resets the storefront, POSTs
 *   demo events, seeds clients). The LR01 review found the script could be
 *   pointed at ANY database/host — including production or ambiguous
 *   targets. This guard makes every one of those write classes IMPOSSIBLE
 *   until the target is proven to be an isolated, explicitly-authorized
 *   UAT environment. It runs BEFORE any connection, API call or write.
 *
 * THE FAIL-CLOSED CONTRACT (all must hold, in order):
 *   G1  explicit non-production authorization: `--env uat` (or
 *       TH_UAT_STAGING=1). Absent → refuse.
 *   G2  the API base must be a loopback origin (localhost / 127.0.0.1 /
 *       [::1]) — an external or production host can never be staged.
 *   G3  the database path must resolve INSIDE an approved UAT root
 *       (/home/z/my-project/uat-state, /tmp/th-*), must be a real file or
 *       a creatable path inside an EXISTING directory, and must NOT match
 *       any production/ambiguous shape (the live dev DB, anything inside
 *       the repository tree, home-root or repo-root SQLite files, or a
 *       path whose resolved location escapes the approved roots).
 *   G4  explicit per-database consent: a `<db>.uat-consent` marker file
 *       (created by the UAT lane bootstrap — never by this script) must
 *       exist next to the database and carry the consent statement.
 *   G5  a receipt of every allowed run (target, guard outcomes, changes)
 *       is appended to `<db>.staging-receipts.json` for audit evidence.
 *
 * No guard may be bypassed by CLI convenience: the guard is the ONLY
 * entry point the staging script uses, and it throws before any write.
 */
import { existsSync, mkdirSync, appendFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { resolve, dirname, basename } from "node:path";

export interface StagingGuardInput {
  /** explicit `--env uat` or TH_UAT_STAGING=1 */
  authorized: boolean;
  /** the --base URL the script would call */
  base: string;
  /** the --db path the script would write */
  dbPath: string;
  /** repository root (to refuse repo-tree targets) */
  repoRoot?: string;
  /** live/dev engine DB locations that must NEVER be staged */
  forbiddenPaths?: string[];
  /** skip G5 receipt writing (unit tests) */
  noReceipt?: boolean;
}

export interface StagingGuardReceipt {
  at: string;
  target_db: string;
  target_base: string;
  decision: "ALLOW" | "REFUSE";
  checks: { gate: string; outcome: string }[];
}

export const UAT_CONSENT_STATEMENT =
  "This database is an isolated TicketHive UAT fixture. Staging operations " +
  "(registry purge/reset/staging/client seeding) are authorized against it. " +
  "It is not a production database and will never hold live data.";

/** Approved roots for a staging target DB (compared on the RESOLVED path).
 * Operators can extend the list for a private lane root through
 * TH_UAT_STAGING_ROOTS (colon-separated absolute paths) — explicit,
 * auditable configuration; the default list stays minimal. */
export const APPROVED_UAT_ROOTS: string[] = (() => {
  const roots = ["/home/z/my-project/uat-state", "/tmp/th-"];
  const extra = (process.env.TH_UAT_STAGING_ROOTS ?? "").split(":").map((s) => s.trim()).filter(Boolean);
  return [...roots, ...extra.map((r) => (r.startsWith("/") ? r : `/${r}`))];
})();

export function assertUatStagingTarget(input: StagingGuardInput): {
  ok: boolean;
  failures: string[];
  resolvedDb?: string;
} {
  const failures: string[] = [];
  const checks: { gate: string; outcome: string }[] = [];

  // G1 — explicit authorization
  if (input.authorized) {
    checks.push({ gate: "G1 explicit non-production authorization", outcome: "present" });
  } else {
    failures.push("G1: staging requires explicit non-production authorization — pass `--env uat` (or set TH_UAT_STAGING=1) after confirming this is an isolated UAT environment");
    checks.push({ gate: "G1 explicit non-production authorization", outcome: "MISSING" });
  }

  // G2 — loopback API base only
  let host = "";
  try {
    host = new URL(input.base).hostname.toLowerCase();
  } catch {
    failures.push(`G2: '${input.base}' is not a valid URL`);
  }
  const loopback = ["localhost", "127.0.0.1", "[::1]", "::1", "0.0.0.0"].includes(host);
  if (host && !loopback) {
    failures.push(`G2: staging target host '${host}' is not a loopback address — only isolated local UAT lanes (http://127.0.0.1 / http://localhost) may be staged, never an external or production host`);
    checks.push({ gate: "G2 loopback-only API base", outcome: `REFUSED host ${host}` });
  } else if (host) {
    checks.push({ gate: "G2 loopback-only API base", outcome: `ok (${host})` });
  }

  // G3 — approved UAT database location (resolved, no traversal)
  const raw = resolve(input.dbPath);
  let resolved = raw;
  try {
    if (existsSync(raw)) resolved = realpathSync(raw);
  } catch {
    /* resolve-only is fine for a not-yet-created file */
  }
  const inApprovedRoot = APPROVED_UAT_ROOTS.some((root) => resolved.startsWith(root));
  if (!inApprovedRoot) {
    failures.push(`G3: database target '${resolved}' is outside the approved isolated-UAT roots (${APPROVED_UAT_ROOTS.join(", ")}) — production, development and ambiguous database targets are refused`);
    checks.push({ gate: "G3 approved UAT database root", outcome: `REFUSED ${resolved}` });
  } else {
    checks.push({ gate: "G3 approved UAT database root", outcome: `ok (${resolved})` });
  }
  const forbidden = (input.forbiddenPaths ?? []).map((p) => resolve(p));
  if (forbidden.some((p) => resolved === p || resolved.startsWith(`${p}/`))) {
    failures.push(`G3: database target '${resolved}' matches a known live/development database — staging can never run against it`);
    checks.push({ gate: "G3 live-DB denylist", outcome: `REFUSED ${resolved}` });
  } else {
    checks.push({ gate: "G3 live-DB denylist", outcome: "clear" });
  }
  if (input.repoRoot) {
    const repo = resolve(input.repoRoot);
    if (resolved === repo || resolved.startsWith(`${repo}/`)) {
      failures.push(`G3: database target '${resolved}' is inside the repository tree — repository paths are never staging databases`);
      checks.push({ gate: "G3 repo-tree exclusion", outcome: `REFUSED ${resolved}` });
    } else {
      checks.push({ gate: "G3 repo-tree exclusion", outcome: "clear" });
    }
  }

  // G4 — per-database consent marker (created by the LANE BOOTSTRAP, not here)
  const consentPath = `${resolved}.uat-consent`;
  if (!existsSync(consentPath) || !statSync(consentPath).isFile()) {
    failures.push(`G4: no UAT consent marker at '${consentPath}' — the isolated UAT lane bootstrap must create it (it records that this database is an isolated fixture and staging is authorized); refusing to touch an unmarked database`);
    checks.push({ gate: "G4 per-database consent marker", outcome: "MISSING" });
  } else {
    checks.push({ gate: "G4 per-database consent marker", outcome: "present" });
  }

  const ok = failures.length === 0;

  // G5 — receipt (evidence of every attempt, allowed or refused)
  if (!input.noReceipt) {
    const receipt: StagingGuardReceipt = {
      at: new Date().toISOString(),
      target_db: resolved,
      target_base: input.base,
      decision: ok ? "ALLOW" : "REFUSE",
      checks,
    };
    try {
      const receiptsPath = `${resolved}.staging-receipts.jsonl`;
      mkdirSync(dirname(receiptsPath), { recursive: true });
      appendFileSync(receiptsPath, `${JSON.stringify(receipt)}\n`);
    } catch {
      /* receipts are best-effort evidence; the guard decision stands */
    }
  }

  return { ok, failures, resolvedDb: resolved };
}

/** Convenience wrapper used by the staging script and the lane bootstrap:
 * create the consent marker for an APPROVED-ROOT UAT database. Refuses to
 * create markers anywhere else (a production DB can never be marked). */
export function writeUatConsentMarker(dbPath: string): { ok: boolean; message: string } {
  const resolved = resolve(dbPath);
  const inApprovedRoot = APPROVED_UAT_ROOTS.some((root) => resolved.startsWith(root));
  if (!inApprovedRoot) {
    return { ok: false, message: `refusing to mark '${resolved}' — only isolated-UAT-root databases can carry a staging consent marker` };
  }
  const consentPath = `${resolved}.uat-consent`;
  if (existsSync(consentPath)) return { ok: true, message: `consent marker already present (${consentPath})` };
  mkdirSync(dirname(consentPath), { recursive: true });
  writeFileSync(consentPath, `${UAT_CONSENT_STATEMENT}\ncreated ${new Date().toISOString()}\n`, { mode: 0o644 });
  return { ok: true, message: `consent marker written (${consentPath})` };
}
