"use client";

/** Mono code block with a working copy button (the docs workhorse). */
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

export function CodeBlock({
  code,
  label,
  className = "",
}: {
  code: string;
  label?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const copy = useCallback(async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
      } else {
        // non-secure-context fallback — still a real copy
        const ta = document.createElement("textarea");
        ta.value = code;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard refused (permissions) — the code stays selectable */
    }
  }, [code]);

  return (
    <div className={`overflow-hidden rounded-lg border border-th-line bg-th-sunken ${className}`}>
      <div className="flex items-center justify-between gap-2 border-b border-th-line px-3 py-1.5">
        <span className="truncate font-mono text-[10px] uppercase tracking-[0.14em] text-th-faint">
          {label ?? "shell"}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => void copy()}
          aria-label={copied ? "Copied" : "Copy snippet"}
          className="h-7 gap-1.5 px-2 text-[11px] text-th-muted hover:text-th-ink"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-th-ok" aria-hidden /> copied
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" aria-hidden /> copy
            </>
          )}
        </Button>
      </div>
      <pre className="overflow-x-auto px-3 py-2.5">
        <code className="font-mono text-[11px] leading-relaxed text-th-ink">{code}</code>
      </pre>
    </div>
  );
}
