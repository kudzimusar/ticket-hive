"use client";

/**
 * Fan feedback widget (home page v3, 2026-11-22) — the floating feedback
 * button's answer to the Ticketmaster benchmark: first-party, low-data, and
 * REAL — the message persists to the platform's own store (POST
 * /api/feedback → Prisma), no third-party widget script. Rendered by the
 * app shell above every tab; the Track A console reads the same store.
 */

import { useState } from "react";
import { CheckCircle2, Loader2, MessageSquareHeart, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

const TOPICS: { id: string; label: string }[] = [
  { id: "discovery", label: "Finding events" },
  { id: "checkout", label: "Checkout & payment" },
  { id: "passes", label: "My passes" },
  { id: "gate", label: "At the gate" },
  { id: "other", label: "Something else" },
];

export function FeedbackWidget() {
  const [open, setOpen] = useState(false);
  const [topic, setTopic] = useState("discovery");
  const [message, setMessage] = useState("");
  const [contact, setContact] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!message.trim()) {
      setError("Tell us a little more — the message is the part we read.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic, message, contact: contact || undefined }),
      });
      if (!r.ok) {
        const d = (await r.json().catch(() => null)) as { error?: string } | null;
        throw new Error(d?.error ?? `failed (${r.status})`);
      }
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "failed to send");
    } finally {
      setBusy(false);
    }
  };

  const close = (o: boolean) => {
    setOpen(o);
    if (!o) {
      // reset a moment after the close animation so the success state
      // doesn't flash during reopens
      setTimeout(() => {
        setDone(false);
        setMessage("");
        setContact("");
        setError(null);
      }, 250);
    }
  };

  return (
    <>
      <button
        onClick={() => close(true)}
        aria-label="Send feedback"
        title="Send feedback — it lands in our store, not a third party's"
        className="fixed bottom-[calc(1.25rem+env(safe-area-inset-bottom))] right-4 z-30 inline-flex items-center gap-2 rounded-full bg-th-gold-fill/95 px-4 py-2 text-[13px] font-bold text-th-on-gold shadow-lg shadow-black/10 backdrop-blur-sm hover:bg-th-gold-strong transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold"
      >
        <MessageSquareHeart className="h-4 w-4" aria-hidden />
        <span className="hidden sm:inline">Feedback</span>
      </button>

      <Dialog open={open} onOpenChange={close}>
        <DialogContent className="max-w-md bg-th-bg border-th-line">
          {done ? (
            <div className="py-6 text-center">
              <CheckCircle2 className="h-10 w-10 text-th-ok mx-auto mb-3" aria-hidden />
              <DialogTitle className="font-outfit text-lg font-bold text-th-ink">Thank you — it landed.</DialogTitle>
              <DialogDescription className="text-sm text-th-muted mt-2">
                Your note is in our store with a timestamp. We read every one — the console sees them too.
              </DialogDescription>
              <Button
                onClick={() => close(false)}
                className="mt-5 bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-bold"
              >
                Close
              </Button>
            </div>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle className="font-outfit text-lg font-bold text-th-ink flex items-center gap-2">
                  <MessageSquareHeart className="h-5 w-5 text-th-gold" aria-hidden /> Tell us how it felt
                </DialogTitle>
                <DialogDescription className="text-xs text-th-faint">
                  First-party and low-data: no third-party widget, no trackers — your note goes to our own store.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3.5 pt-1">
                <fieldset>
                  <legend className="text-[10px] font-bold uppercase tracking-[0.16em] text-th-faint mb-1.5">
                    What is this about?
                  </legend>
                  <div className="flex flex-wrap gap-1.5">
                    {TOPICS.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setTopic(t.id)}
                        aria-pressed={topic === t.id}
                        className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${
                          topic === t.id
                            ? "border-th-gold-fill bg-th-gold-fill/10 text-th-ink font-semibold"
                            : "border-th-line text-th-soft hover:border-th-gold-fill/50"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </fieldset>

                <div>
                  <label htmlFor="fan-feedback-message" className="text-[10px] font-bold uppercase tracking-[0.16em] text-th-faint">
                    Your note
                  </label>
                  <Textarea
                    id="fan-feedback-message"
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    maxLength={2000}
                    rows={4}
                    placeholder="What worked, what didn't, what you wish existed…"
                    className="mt-1.5 bg-th-deep border-th-line text-th-ink placeholder:text-th-ghost focus-visible:ring-th-gold-fill text-sm"
                  />
                  <p className="mt-1 text-right text-[10px] font-mono text-th-ghost">{message.length}/2000</p>
                </div>

                <div>
                  <label htmlFor="fan-feedback-contact" className="text-[10px] font-bold uppercase tracking-[0.16em] text-th-faint">
                    Contact (optional — only if you want a reply)
                  </label>
                  <Input
                    id="fan-feedback-contact"
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                    maxLength={200}
                    placeholder="WhatsApp number or email"
                    className="mt-1.5 bg-th-deep border-th-line text-th-ink placeholder:text-th-ghost focus-visible:ring-th-gold-fill text-sm"
                  />
                </div>

                {error && <p className="text-xs text-th-danger-soft">{error}</p>}
              </div>

              <DialogFooter className="mt-2">
                <Button
                  onClick={() => void submit()}
                  disabled={busy}
                  className="bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-bold disabled:opacity-60"
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin mr-2" aria-hidden /> : <Send className="h-4 w-4 mr-2" aria-hidden />}
                  {busy ? "Sending…" : "Send it"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
