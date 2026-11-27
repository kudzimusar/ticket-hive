/**
 * TicketHive engine-core — public stakeholder submissions schema.
 * TH-CATALOG-INGEST-UX-01 (LR01-R3 wave: public submission experience).
 *
 * The bounded submission intake: what organizers, promoters, venues,
 * partner programs and the public submit for review — kept ADJACENT to both
 * the commerce model AND the catalog research registry. This module never
 * writes events, tiers, orders, catalog_* tables or any commerce surface:
 * an approved submission becomes an AUTHORIZATION record plus a linkage to
 * an existing catalog identity, never a public event row (directive §7.2 —
 * unapproved records must not enter public search, ordering, payment or
 * issuance; approval here only APPROVES FOR PUBLICATION, the actual
 * commerce event creation remains a separate owner-side action).
 *
 * Security posture baked into the schema:
 *  - submitter identity is a VERIFIED EMAIL (sha256-hashed verification
 *    token with expiry) plus a hashed manage token — raw tokens exist only
 *    in the submitter's hands, never in the DB;
 *  - the submitter IP is stored ONLY as a sha256 hash (rate limiting +
 *    abuse forensics without PII retention);
 *  - attachments are metadata here; bytes live under
 *    data/submission-attachments/<random>.bin with content sniffing, a
 *    2 MiB cap, an extension/MIME allowlist and recorded sha256 — never
 *    executed, never user-named, never web-served except to authenticated
 *    reviewers through the API;
 *  - every state change appends an immutable submission_events audit row.
 *
 * Migration discipline (catalog/schema.ts conventions): presence-guarded
 * CREATE TABLE IF NOT EXISTS + PRAGMA column guards; additive only; safe on
 * the live engine DB and a fresh one, on every `bun --hot` reload.
 */
import { db } from "../db";

interface SubmissionTableDef {
  name: string;
  columns: [string, string][];
  tableConstraints?: string[];
}

const TABLES: SubmissionTableDef[] = [
  {
    name: "public_submissions",
    columns: [
      ["id", "TEXT PRIMARY KEY"],
      ["reference", "TEXT"], // public handle, e.g. THS-2611-K4X9QZ
      ["path", "TEXT"], // organizer_event | promoter_tour | venue_season | partner_program | public_recommendation
      ["status", "TEXT"], // lifecycle (store.ts STATE_MACHINE)
      ["payload_json", "TEXT"], // the path-specific form payload (validated server-side)
      ["content_hash", "TEXT"], // sha256(canonical payload) — dedup key
      ["submitter_name", "TEXT"],
      ["submitter_email", "TEXT"], // lowercased; verification is a gate to SUBMITTED
      ["submitter_org", "TEXT"],
      ["email_verified_at", "TEXT"],
      ["verify_token_hash", "TEXT"], // sha256 of the one-time verification token
      ["verify_expires_at", "TEXT"],
      ["manage_token_hash", "TEXT"], // sha256 of the submitter's bearer
      ["submitter_ip_hash", "TEXT"], // sha256(ip) — rate limiting + forensics, never raw IP
      ["user_agent", "TEXT"], // truncated to 200 chars
      ["validation_json", "TEXT"], // last machine-validation result (reasons, warnings)
      ["spreadsheet_json", "TEXT"], // parsed bulk upload (rows + row-level errors) when the path uses one
      ["reviewed_by", "TEXT"],
      ["reviewed_at", "TEXT"],
      ["decision_notes", "TEXT"],
      ["linked_org_id", "TEXT"], // reviewer decision: existing crm_organizations id
      ["linked_series_id", "TEXT"], // reviewer decision: existing catalog series id
      ["created_at", "TEXT"],
      ["updated_at", "TEXT"],
      ["submitted_at", "TEXT"],
      ["withdrawn_at", "TEXT"],
    ],
    tableConstraints: ["UNIQUE (reference)"],
  },
  {
    name: "submission_events",
    columns: [
      ["id", "TEXT PRIMARY KEY"],
      ["submission_id", "TEXT REFERENCES public_submissions(id)"],
      ["from_status", "TEXT"],
      ["to_status", "TEXT"],
      ["actor", "TEXT"], // 'submitter' | '<email> (role)' | 'system:validation'
      ["note", "TEXT"],
      ["created_at", "TEXT"],
    ],
  },
  {
    name: "submission_attachments",
    columns: [
      ["id", "TEXT PRIMARY KEY"],
      ["submission_id", "TEXT REFERENCES public_submissions(id)"],
      ["kind", "TEXT"], // logo | poster | supporting_document
      ["filename", "TEXT"], // sanitized display name (basename only)
      ["content_type", "TEXT"], // sniffed, from the allowlist
      ["size_bytes", "INTEGER"],
      ["sha256", "TEXT"],
      ["stored_path", "TEXT"], // relative to data/submission-attachments/
      ["created_at", "TEXT"],
    ],
  },
  {
    name: "submission_rate_windows",
    columns: [
      ["key", "TEXT PRIMARY KEY"], // '<kind>:<principal-hash>'
      ["count", "INTEGER"],
      ["window_start", "TEXT"], // ISO-8601 UTC
    ],
  },
  {
    // LR03 §3 email-verification delivery contract: every server-side
    // delivery attempt is auditable here. Raw tokens live ONLY inside the
    // delivered message (outbox file / provider handoff) — never in this
    // table, never in an API response.
    name: "submission_mail_outbox",
    columns: [
      ["id", "TEXT PRIMARY KEY"],
      ["submission_id", "TEXT REFERENCES public_submissions(id)"],
      ["reference", "TEXT"],
      ["to_email", "TEXT"],
      ["kind", "TEXT"], // verification
      ["mode", "TEXT"], // local-dev | smtp
      ["status", "TEXT"], // OUTBOXED | PENDING | SENT | FAILED
      ["created_at", "TEXT"],
      ["sent_at", "TEXT"],
      ["error", "TEXT"],
    ],
  },
];

/** Idempotent forward migration — identical posture to catalog/schema.ts. */
export function ensureSubmissionSchema(): void {
  const tableCols = (table: string) =>
    db.query(`PRAGMA table_info(${table})`).all() as { name: string }[];
  for (const t of TABLES) {
    const ddl =
      `CREATE TABLE IF NOT EXISTS ${t.name} (` +
      t.columns.map(([col, frag]) => `${col} ${frag}`).join(", ") +
      (t.tableConstraints?.length ? ", " + t.tableConstraints.join(", ") : "") +
      `)`;
    db.exec(ddl);
    const present = new Set(tableCols(t.name).map((c) => c.name));
    for (const [col, frag] of t.columns.slice(1)) {
      if (!present.has(col)) db.exec(`ALTER TABLE ${t.name} ADD COLUMN ${col} ${frag}`);
    }
  }
  db.exec("CREATE INDEX IF NOT EXISTS idx_submissions_status ON public_submissions(status)");
  db.exec("CREATE INDEX IF NOT EXISTS idx_submissions_path ON public_submissions(path)");
  db.exec("CREATE INDEX IF NOT EXISTS idx_submissions_email ON public_submissions(submitter_email)");
  db.exec("CREATE INDEX IF NOT EXISTS idx_submission_events_sid ON submission_events(submission_id, created_at)");
}
