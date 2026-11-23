/**
 * Claim-code entry normalization + extraction — the V6 web-first lane
 * (Step 3 of 4, filed 2026-11-24).
 *
 * Governing: the V6/P2-S6 decision memo (PWA-first + TWA chosen, 2026-11-24)
 * · floor row 32 (claim codes — the low-data bridge) · row 30 (wallet passes,
 * web-first path). Claim codes reach fans through three real delivery shapes:
 *
 *   1. conversational — 8 chars from an SMS-readable alphabet (no 0/1/O/I),
 *      delivered in the WhatsApp pass template or the USSD end screen;
 *   2. corporate — `THVCORP` + 8 hex, delivered to the client coordinator
 *      (amendment 02's claim bridge);
 *   3. a claim link — `/?claim=<code>` (this app's own fan landing, and the
 *      shape corporate invoices already expose as `claim_url`).
 *
 * Fans do not type clean codes. They long-press the whole WhatsApp message,
 * paste a link a friend forwarded, split the code with a dash, or type it in
 * lowercase on a feature-phone keyboard. The engine normalizes on redeem
 * (`A-Z0-9` only, case-insensitive, `lastDigits` phone match) — this module
 * gives the ENTRY layer the same tolerance: normalize what is typed, and
 * extract the code from whatever longer text gets pasted.
 */

/** Longest code shape today is THVCORP + 8 hex = 15; headroom for variants. */
export const CLAIM_CODE_MAX = 20;

/** Conversational alphabet (mirrors CLAIM_ALPHABET in engine-core/channels.ts) —
 * 0/1/O/I are excluded so codes stay readable over SMS. Kept for reference
 * checks only; extraction never filters by alphabet (corporate codes carry 0s). */
export const CLAIM_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

/** Normalize a typed/pasted code: uppercase, keep A-Z0-9 only, cap length. */
export function normalizeClaimCode(raw: string): string {
  return (raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, CLAIM_CODE_MAX);
}

/** Normalize a phone entry: keep an optional leading "+" and the digits.
 * The engine compares the last 9 digits (gateway formats differ), so spacing
 * and dashes never mattered — but a clean field reads better and pastes
 * "+263 77 100 0001" without the spaces. */
export function normalizeClaimPhone(raw: string): string {
  const text = raw ?? "";
  const plus = text.trimStart().startsWith("+");
  const digits = text.replace(/\D/g, "").slice(0, 19);
  return (plus ? "+" : "") + digits;
}

/** Where an extracted code came from — the entry hint tells the fan what
 * happened to their paste ("found the code in the pasted message"). */
export type ClaimCodeSource = "link" | "labeled" | "corporate" | "direct";

export interface ClaimCodeExtraction {
  code: string | null;
  source: ClaimCodeSource | null;
}

/**
 * Extract a claim code from arbitrary pasted text. Rules, in order:
 *
 *  1. **link** — a pasted claim link: `…/?claim=CODE`
 *  2. **labeled** — the delivery phrasing: the word "code" followed by the
 *     code ("Claim code: 7K3M9QXR", across the colon/newline WhatsApp uses)
 *  3. **corporate** — the THVCORP shape anywhere in the text
 *  4. **direct** — the text IS the code once non-alphanumerics are stripped
 *     (4–20 chars): "7k3m-9qxr" → "7K3M9QXR"
 *
 * Returns `{ code: null }` when nothing code-shaped is found — the caller
 * shows a "paste just the code" hint rather than guessing.
 */
export function extractClaimCode(raw: string): ClaimCodeExtraction {
  const text = raw ?? "";
  if (!text.trim()) return { code: null, source: null };

  const link = /[?&]claim=([A-Za-z0-9]{4,20})/.exec(text);
  if (link) return { code: normalizeClaimCode(link[1]), source: "link" };

  const labeled = /\bcode\b[^A-Za-z0-9]{0,4}([A-Za-z0-9]{4,20})/i.exec(text);
  if (labeled) return { code: normalizeClaimCode(labeled[1]), source: "labeled" };

  const corporate = /(THVCORP[A-Za-z0-9]{4,12})/i.exec(text);
  if (corporate) return { code: normalizeClaimCode(corporate[1]), source: "corporate" };

  const direct = normalizeClaimCode(text);
  if (direct.length >= 4 && direct.length <= CLAIM_CODE_MAX) {
    return { code: direct, source: "direct" };
  }
  return { code: null, source: null };
}
