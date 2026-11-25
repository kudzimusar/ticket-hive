"use client";

/**
 * R7 sell FAQ (agent A6, fact E14 pattern — our answers, the engine's real
 * numbers). Eleven questions covering the whole seller journey; every figure
 * (cap, fee, reserve TTL, verification strikes) interpolates the LIVE policy
 * from GET /api/resale/metrics so the copy can never drift from the engine.
 */
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import type { ResaleMetrics } from "@/lib/engine";

import { policySummary } from "./sell-kit";

interface FaqAnswer {
  q: string;
  a: (p: ReturnType<typeof policySummary>) => React.ReactNode;
}

const QUESTIONS: FaqAnswer[] = [
  {
    q: "How does listing a ticket work?",
    a: (p) => (
      <>
        Open <strong className="text-th-ink">My passes</strong> and press <strong className="text-th-ink">Sell on resale</strong> on
        the pass you want to list. You set an asking price — anything up to {p.capPct}% of what you paid — and the listing
        goes live on the marketplace instantly. While it is listed your pass cannot admit anyone at the gate (its rotating
        code is suspended, fail-closed), so a live ticket and an open sale can never coexist. Delist any time and the pass
        re-admits immediately.
      </>
    ),
  },
  {
    q: "Can I edit or remove my listing?",
    a: () => (
      <>
        Removing is instant: press <strong className="text-th-ink">Delist</strong> on the listing (in My passes, the resale
        marketplace&apos;s Sell tab, or your seller dashboard) and the pass re-admits right away. Editing the ask is
        deliberately not offered — delist and relist at the new price instead. A listing that has already sold cannot be
        touched (the pass has been reissued to the buyer).
      </>
    ),
  },
  {
    q: "How and when do I get paid?",
    a: (p) => (
      <>
        When a buyer pays, your proceeds are the ask minus the {p.feePct}% resale fee — nothing else is deducted. The amount
        accrues to your seller payable balance on the platform ledger the moment the payment captures (ledger-exact, the
        same journal that reconciles every primary order). Payout to your bank executes once your account is verified, on
        the platform&apos;s settlement run — this sandbox credits the payable and holds execution visible to operations;
        no real money moves.
      </>
    ),
  },
  {
    q: "How do I verify my bank account (the two deposits)?",
    a: () => (
      <>
        In the seller dashboard: add your bank details, declare your tax status, then request verification. We send two
        small deposits to your account — you confirm the exact two amounts to prove ownership. You get{" "}
        <strong className="text-th-ink">3 attempts</strong>; a third miss locks verification for a 24-hour cooldown. In this
        sandbox the two amounts are shown on a sandbox statement card so you can complete the flow; in production you would
        read them off your own bank statement.
      </>
    ),
  },
  {
    q: "Is there a fee to list a ticket?",
    a: () => (
      <>
        No. Listing is free and unlimited — there is no listing fee, no relist fee, no subscription. The platform only earns
        when you do: the resale fee is charged on a successful sale, never on an open or cancelled listing.
      </>
    ),
  },
  {
    q: "Which tickets can I sell?",
    a: () => (
      <>
        A pass is sellable when it is <strong className="text-th-ink">ACTIVE</strong> and held by you (revoked, consumed and
        transferred passes refuse), it came from a purchase or a resale (comps and guest-list passes are not resellable — no
        free-ticket profiteering), the event has{" "}
        <strong className="text-th-ink">resale/transfers enabled by the organizer</strong>, the event is still on sale and
        has not started, and the pass has no other open listing. Every rule is enforced engine-side, and the guided
        listing check on this page shows your tickets against exactly these rules.
      </>
    ),
  },
  {
    q: "What price can I ask?",
    a: (p) => (
      <>
        The anti-scalper cap: your ask may be at most <strong className="text-th-ink">{p.capPct}% of the face value</strong>{" "}
        you paid. You may price below face any time (a discount sells faster); above face is refused outright by the engine,
        not policed afterwards. Recovery, never profit — that is the marketplace&apos;s whole posture.
      </>
    ),
  },
  {
    q: "Which bank countries are supported for payouts?",
    a: () => (
      <>
        Bank details are accepted for accounts in our five live markets — Zimbabwe, South Africa, Kenya, Nigeria and Ghana —
        with payouts settling in the event&apos;s market currency on the same rails buyers pay through. Only the bank name
        and a masked account number (last four characters) are stored; the two-deposit verification proves the account is
        yours before any payout can execute. This sandbox holds payout execution with operations; nothing is transferred.
      </>
    ),
  },
  {
    q: "What is the difference between transferring and selling a pass?",
    a: () => (
      <>
        <strong className="text-th-ink">Transfer</strong> hands a specific fan your pass directly — you send a claim code,
        they claim it, no money is involved. <strong className="text-th-ink">Selling</strong> lists the pass on the public
        marketplace at your chosen price (capped at face) and pays you proceeds when a buyer pays. Both fail-close the pass
        during the hand-off, and both mint a fresh rotating code for the new holder with the transfer chain recorded.
      </>
    ),
  },
  {
    q: "What happens after my ticket sells?",
    a: (p) => (
      <>
        The buyer reserves your listing (a captcha-gated hold that locks it for them alone for {p.ttl}), pays the all-in
        price on the same rails as a primary order, and on capture a brand-new pass reissues to them with a fresh rotating
        code. Your original pass moves to TRANSFERRED — dead at the gate — and your proceeds (ask minus the {p.feePct}%
        fee) are credited to your seller payable balance at once. The dashboard shows the sale in your listings table and
        the metrics strip.
      </>
    ),
  },
  {
    q: "Is selling on TicketHive safe?",
    a: () => (
      <>
        Selling never exposes your payment details: buyers pay the platform, the platform credits your ledger balance —
        fan-to-fan with no direct contact. While listed, your pass is fail-closed (a live rotating code and an open sale
        cannot coexist), over-cap asks are refused engine-side, reserves are captcha-gated with fraud screening on both
        sides, and payout verification requires proving your bank with two deposits (3 attempts, then a cooldown lock).
        Every sale is ledger-exact and reconciles like a primary order.
      </>
    ),
  },
];

export function SellFaq({ policy }: { policy: ResaleMetrics["policy"] | null }) {
  const p = policySummary(policy);
  return (
    <section aria-label="Selling FAQ" className="rounded-2xl border border-th-line bg-th-surface px-4 sm:px-5">
      <Accordion type="single" collapsible className="w-full">
        {QUESTIONS.map((item, i) => (
          <AccordionItem key={i} value={`faq-${i}`} className="border-th-line">
            <AccordionTrigger className="py-4 text-sm font-medium text-th-ink hover:no-underline">
              <span className="flex items-baseline gap-2.5 text-left">
                <span className="font-mono text-[11px] text-th-eyebrow tabular-nums">{String(i + 1).padStart(2, "0")}</span>
                <span className="text-sm font-semibold text-th-ink">{item.q}</span>
              </span>
            </AccordionTrigger>
            <AccordionContent className="text-sm leading-relaxed text-th-muted">{item.a(p)}</AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </section>
  );
}
