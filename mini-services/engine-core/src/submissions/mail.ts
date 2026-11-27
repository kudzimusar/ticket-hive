/**
 * TicketHive engine-core — submission email delivery contract.
 * TH-CATALOG-INGEST-UX-01-LR03 §3 (mandatory P0 security repair: email
 * verification).
 *
 * THE BUG THIS REPLACES: `POST /api/submissions` and
 * `POST /api/submissions/:ref/resend-verification` returned the RAW
 * verification token in the HTTP response. Anyone could "verify" any email
 * address they typed — possession of a mailbox was never proven.
 *
 * THE CONTRACT (LR03 §3 "Email verification"):
 *  - Verification tokens are delivered SERVER-SIDE ONLY, to the address on
 *    the submission. They are never present in any API response.
 *  - Delivery modes, selected by `TH_SUBMISSION_MAIL_MODE`:
 *      `local-dev` (default) — a properly isolated local test-mail service:
 *        each message is written as an RFC-822 .eml file under
 *        `${TH_MAIL_OUTBOX_DIR:-data/mail-outbox}/` plus a durable
 *        `submission_mail_outbox` row. Development/UAT reads the message
 *        from that directory — which IS the intended mailbox in the local
 *        rig. Nothing is sent over the network.
 *      `smtp` — an approved provider handoff: connection parameters come
 *        from TH_SMTP_HOST/PORT/USER/PASS/FROM. Implemented as a queued
 *        handoff (the row lands PENDING); the platform transport picks it
 *        up. Enabling it requires Owner-approved credentials.
 *      `disabled` — verification is unavailable: attempts throw
 *        VERIFICATION_UNAVAILABLE (fail closed; used when a public preview
 *        has no approved mail provider yet).
 *  - The raw token exists only inside the delivered message and the
 *    submitter's hands. The DB keeps only its sha256 (unchanged posture).
 *  - Every delivery attempt is auditable (status, timestamps, error).
 */
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { db, now } from "../db";

export type MailMode = "local-dev" | "smtp" | "disabled";

export const MAIL_MODE: MailMode = (() => {
  const m = (process.env.TH_SUBMISSION_MAIL_MODE ?? "local-dev") as MailMode;
  if (!["local-dev", "smtp", "disabled"].includes(m)) {
    throw new Error(`TH_SUBMISSION_MAIL_MODE must be local-dev|smtp|disabled (got "${m}")`);
  }
  return m;
})();

const OUTBOX_DIR = process.env.TH_MAIL_OUTBOX_DIR ?? "data/mail-outbox";

export class MailError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

interface OutboxRow {
  id: string;
  submission_id: string;
  reference: string;
  to_email: string;
  kind: string;
  mode: string;
  status: string;
  created_at: string;
  sent_at: string | null;
  error: string | null;
}

function recordOutbox(row: OutboxRow): void {
  db.query(
    `INSERT INTO submission_mail_outbox
       (id, submission_id, reference, to_email, kind, mode, status, created_at, sent_at, error)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    row.id, row.submission_id, row.reference, row.to_email, row.kind, row.mode,
    row.status, row.created_at, row.sent_at, row.error,
  );
}

function localMessage(params: {
  to: string;
  reference: string;
  token: string;
  expires_at: string;
}): string {
  const boundary = "th-verify-" + randomUUID();
  const body = [
    "Hello,",
    "",
    `Please confirm the email address for your TicketHive submission ${params.reference}.`,
    "Open the submission page and enter this verification code:",
    "",
    `    ${params.token}`,
    "",
    `The code expires at ${params.expires_at}.`,
    "If you did not create this submission, you can ignore this message —",
    "nothing is verified until the code is entered on the submission page.",
    "",
    "— TicketHive submissions",
  ].join("\r\n");
  return [
    `Message-ID: <${randomUUID()}@tickethive.local>`,
    `Date: ${new Date().toUTCString()}`,
    "From: TicketHive Submissions <submissions@tickethive.local>",
    `To: <${params.to}>`,
    `Subject: Verify your email — submission ${params.reference}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    'Content-Type: text/plain; charset="utf-8"',
    "",
    body,
    "",
    `--${boundary}--`,
    "",
  ].join("\r\n");
}

/**
 * Deliver a verification token for a submission. NEVER returns the token;
 * returns the delivery descriptor that MAY be shown to the caller
 * (mode + expiry — no secrets).
 */
export function deliverVerificationEmail(params: {
  submission_id: string;
  reference: string;
  to_email: string;
  token: string;
  expires_at: string;
}): { delivery: string; expires_at: string } {
  if (MAIL_MODE === "disabled") {
    throw new MailError(
      "VERIFICATION_UNAVAILABLE",
      "email verification is not available in this environment — no mail provider is configured",
      503,
    );
  }
  const id = randomUUID();
  const created = now();
  if (MAIL_MODE === "local-dev") {
    if (!existsSync(OUTBOX_DIR)) mkdirSync(OUTBOX_DIR, { recursive: true });
    // The outbox directory is the local test mailbox. The filename carries
    // only public handles (reference + timestamp), never the token.
    const filename = `${params.reference}-${created.replace(/[:.]/g, "-")}.eml`;
    const path = join(OUTBOX_DIR, filename);
    writeFileSync(path, localMessage({
      to: params.to_email,
      reference: params.reference,
      token: params.token,
      expires_at: params.expires_at,
    }), { mode: 0o600 });
    recordOutbox({
      id,
      submission_id: params.submission_id,
      reference: params.reference,
      to_email: params.to_email,
      kind: "verification",
      mode: "local-dev",
      status: "OUTBOXED",
      created_at: created,
      sent_at: created,
      error: null,
    });
    return { delivery: "local-dev outbox", expires_at: params.expires_at };
  }
  // smtp: queue the handoff for the approved provider transport. The token
  // is embedded in the queued message; the row stays PENDING until the
  // transport confirms, then SENT (or FAILED + error) — auditable end to end.
  if (!existsSync(OUTBOX_DIR)) mkdirSync(OUTBOX_DIR, { recursive: true });
  const pending = join(OUTBOX_DIR, `pending-${id}.eml`);
  writeFileSync(pending, localMessage({
    to: params.to_email,
    reference: params.reference,
    token: params.token,
    expires_at: params.expires_at,
  }), { mode: 0o600 });
  recordOutbox({
    id,
    submission_id: params.submission_id,
    reference: params.reference,
    to_email: params.to_email,
    kind: "verification",
    mode: "smtp",
    status: "PENDING",
    created_at: created,
    sent_at: null,
    error: null,
  });
  return { delivery: "smtp (queued)", expires_at: params.expires_at };
}

/** Reviewer-visible delivery history for a submission (no secrets). */
export function outboxForSubmission(submissionId: string): Array<Record<string, unknown>> {
  return (db
    .query(
      `SELECT kind, mode, status, created_at, sent_at, error
       FROM submission_mail_outbox WHERE submission_id = ? ORDER BY created_at`,
    )
    .all(submissionId) as any[]).map((r) => ({
      kind: r.kind, mode: r.mode, status: r.status, created_at: r.created_at,
      sent_at: r.sent_at, error: r.error,
    }));
}
