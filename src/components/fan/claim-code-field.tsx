"use client";

/**
 * ClaimCodeField — the paste-tolerant claim-code entry (V6 web-first lane,
 * Step 3 of 4). One controlled input shared by the fan claim landing and the
 * Channels console claim widget:
 *
 *  - typing is normalized live (uppercase, A-Z0-9 only);
 *  - pasting the WHOLE WhatsApp/SMS message, a forwarded claim link or a
 *    corporate THVCORP delivery extracts the code (src/lib/claim-code.ts)
 *    and snaps the field to it, with an aria-live hint saying what happened;
 *  - a paste with no code-shaped token in it is refused honestly ("paste
 *    just the code") instead of filling the field with message garbage.
 */

import { useId, useState, type RefObject } from "react";
import { Check, SearchX } from "lucide-react";

import { Input } from "@/components/ui/input";
import { extractClaimCode, normalizeClaimCode } from "@/lib/claim-code";

/** Pastes longer than this are treated as "a message was pasted", not a code. */
const DIRECT_PASTE_LIMIT = 32;

const FOUND_TEXT: Record<string, string> = {
  link: "Claim link recognized — code taken from it.",
  labeled: "Code found in the pasted message — check it's right.",
  corporate: "Corporate delivery code recognized.",
};

export function ClaimCodeField({
  value,
  onChange,
  inputRef,
  id,
  autoFocus,
  placeholder = "claim code",
  className,
}: {
  value: string;
  onChange: (code: string) => void;
  /** Forwarded ref so callers can focus the field (e.g. claimFromSession). */
  inputRef?: RefObject<HTMLInputElement | null>;
  id?: string;
  autoFocus?: boolean;
  placeholder?: string;
  className?: string;
}) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const [found, setFound] = useState<{ source: string | null; code: string | null }>({ source: null, code: null });

  const handle = (raw: string) => {
    if (raw.length <= DIRECT_PASTE_LIMIT) {
      // typing, or a short paste ("7k3m-9qxr") — normalize in place
      setFound({ source: null, code: null });
      onChange(normalizeClaimCode(raw));
      return;
    }
    // a longer text landed in the field — the fan pasted the message/link
    const ex = extractClaimCode(raw);
    if (ex.code) {
      setFound({ source: ex.source, code: ex.code });
      onChange(ex.code);
    } else {
      setFound({ source: "none", code: null });
      onChange("");
    }
  };

  return (
    <div className="min-w-0 flex-1">
      <Input
        ref={inputRef}
        id={inputId}
        autoFocus={autoFocus}
        aria-label="Claim code"
        value={value}
        onChange={(e) => handle(e.target.value)}
        placeholder={placeholder}
        autoCapitalize="characters"
        autoCorrect="off"
        spellCheck={false}
        className={`bg-th-bg border-th-line text-th-ink font-mono tracking-[0.25em] h-12 w-full ${className ?? ""}`}
      />
      <p
        aria-live="polite"
        className={`mt-1.5 min-h-[1rem] text-[11px] leading-snug ${
          found.source && found.source !== "none" ? "text-th-ok-soft" : found.source === "none" ? "text-th-warn-soft" : "text-th-faint"
        }`}
      >
        {found.source && found.source !== "none" ? (
          <span className="inline-flex items-start gap-1">
            <Check className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
            {FOUND_TEXT[found.source] ?? "Code found in the pasted text — check it's right."}
          </span>
        ) : found.source === "none" ? (
          <span className="inline-flex items-start gap-1">
            <SearchX className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
            No code found in that paste — paste just the claim code.
          </span>
        ) : (
          "Paste the whole message if that's easier — the code is found for you."
        )}
      </p>
    </div>
  );
}
