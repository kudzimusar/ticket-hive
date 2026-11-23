/**
 * All-in pricing — mirrors platform/engine/src/pricing.rs exactly
 * (master plan views 12, 21). Itemized before checkout; anti-drip.
 *
 * P2-S3/S4/S5 (2026-11-24): the five-market map — KE (M-Pesa Daraja, KES,
 * 16% VAT on fee lines) · NG (Flutterwave + Paystack NG, NGN, 7.5%) ·
 * GH (MTN MoMo, GHS, 12%). Rail cost bps are the sandbox tariff posture
 * (documented public list rates, rounded); production rates ride the G3
 * PSP countersignatures. VAT basis per market is the ZA pattern (fee lines
 * only); the G1 counsel program (floor rows 72/73) confirms fee-basis per
 * market before production go-live.
 */

export const FAN_FEE_BPS = 800; // 8% cap (view 21)
export const CLIENT_FEE_BPS = 300; // promoter-paid 3%
export const PAYMENTS_MARGIN_BPS = 80; // 0.8% on the fan payment line
export const ZA_VAT_BPS = 1500; // 15% on fee lines (ZA) — kept for ledger.ts imports
export const WHT_BPS = 1000; // 10% withholding on artist royalty (S5: pinned rule, splits to the cent)

/** VAT on fee lines, per market (the ZA pattern generalized). ZW carries no
 * VAT line in the sandbox posture. */
export const VAT_BPS: Record<Market, number> = {
  ZW: 0,
  ZA: 1500,
  KE: 1600,
  NG: 750,
  GH: 1200,
};

export type Market = "ZW" | "ZA" | "KE" | "NG" | "GH";
export type RailId = "paynow" | "paystack" | "stripe" | "paypal" | "ozow" | "mpesa" | "flutterwave" | "paystack_ng" | "momo" | "invoice";

export const CCY: Record<Market, string> = {
  ZW: "USD",
  ZA: "ZAR",
  KE: "KES",
  NG: "NGN",
  GH: "GHS",
};

export interface RailConfig {
  id: RailId;
  label: string;
  method: string;
  cost_bps: number;
  fixed_minor: number;
  markets: Market[];
  /** Sandbox confirmation behavior (view 11 capture models). */
  capture: "redirect_poll" | "hosted_checkout" | "payment_intent" | "orders_api";
}

export const RAILS: Record<RailId, RailConfig> = {
  paynow: {
    id: "paynow", label: "Paynow — EcoCash / OneMoney / InnBucks / ZimSwitch", method: "Mobile money",
    cost_bps: 250, fixed_minor: 0, markets: ["ZW"], capture: "redirect_poll",
  },
  paystack: {
    id: "paystack", label: "Paystack — Card / Ozow EFT / SnapScan / Apple & Google Pay", method: "Cards & EFT",
    cost_bps: 290, fixed_minor: 150, markets: ["ZA"], capture: "hosted_checkout",
  },
  ozow: {
    id: "ozow", label: "Ozow — Instant EFT (via Paystack)", method: "Instant EFT",
    cost_bps: 170, fixed_minor: 0, markets: ["ZA"], capture: "hosted_checkout",
  },
  stripe: {
    id: "stripe", label: "Stripe — International card (diaspora)", method: "Card",
    cost_bps: 390, fixed_minor: 0, markets: ["ZW", "ZA", "KE", "NG", "GH"], capture: "payment_intent",
  },
  paypal: {
    id: "paypal", label: "PayPal — Diaspora wallet", method: "Wallet",
    cost_bps: 390, fixed_minor: 0, markets: ["ZW", "ZA", "KE", "NG", "GH"], capture: "orders_api",
  },
  // ---- P2-S3/S4/S5 market rails (sandbox adapters, the R2 pattern) ----
  mpesa: {
    id: "mpesa", label: "M-Pesa — Daraja STK Push (Safaricom)", method: "Mobile money",
    cost_bps: 185, fixed_minor: 0, markets: ["KE"], capture: "redirect_poll",
  },
  flutterwave: {
    id: "flutterwave", label: "Flutterwave — Card / Bank transfer / USSD", method: "Cards & transfer",
    cost_bps: 140, fixed_minor: 100, markets: ["NG"], capture: "hosted_checkout",
  },
  paystack_ng: {
    id: "paystack_ng", label: "Paystack NG — Card / Bank / USSD", method: "Cards & transfer",
    cost_bps: 150, fixed_minor: 100, markets: ["NG"], capture: "hosted_checkout",
  },
  momo: {
    id: "momo", label: "MTN MoMo — Mobile money (Ghana)", method: "Mobile money",
    cost_bps: 195, fixed_minor: 0, markets: ["GH"], capture: "redirect_poll",
  },
  // Amendment 02 (2026-11-23, founder sign-off pending): the corporate
  // INVOICE rail — block bookings on NET terms settled by EFT/bank
  // transfer. Deliberately marketless (never listed to fans — railsForMarket
  // filters by markets:[]) and zero-cost (an EFT carries no processing fee:
  // the invoice is face + service fee + payments margin + VAT, the same
  // itemized anti-drip discipline applied to invoicing). The settle is a
  // written bank-reference attestation that fires the SAME verified-capture
  // path as every channel (rails.ts applyCapture).
  invoice: {
    id: "invoice", label: "Invoice — corporate NET terms (EFT / bank transfer)", method: "Invoice",
    cost_bps: 0, fixed_minor: 0, markets: [], capture: "payment_intent",
  },
};

/** Half-up basis-point math in minor units (pinned rounding rule, view 10). */
export const bps = (minor: number, basisPoints: number): number =>
  Math.floor((minor * basisPoints + 5000) / 10000);

export interface QuoteLine {
  label: string;
  label_zh?: string;
  amount: number;
}

export interface PriceQuote {
  market: Market;
  ccy: string;
  qty: number;
  lines: QuoteLine[];
  total: number;
  face: number;
  fan_fee: number;
  payment_line: number;
  vat: number;
  client_fee: number;
  payments_margin: number;
  /** P2-S7 (floor row 54): present when a validated promo code discounted
   * this quote. `face` above is the DISCOUNTED face (the split basis);
 * list_face_minor carries what the tickets cost before the code. */
  promo?: {
    code: string;
    kind: "PERCENT" | "FIXED_MINOR";
    value: number;
    funded_by: "PROMOTER" | "PLATFORM";
    discount_minor: number;
    list_face_minor: number;
  };
}

/** The discount descriptor pricing needs (promo.ts computes + validates
 * it; pricing stays a pure function with no DB access). value: bps for
 * PERCENT (2000 = 20%), market minor units for FIXED_MINOR. */
export interface PromoBasis {
  code: string;
  kind: "PERCENT" | "FIXED_MINOR";
  value: number;
  funded_by: "PROMOTER" | "PLATFORM";
}

/** The discount a basis yields on a list face — half-up bps math for
 * PERCENT, clamped to face for FIXED_MINOR (a code buys cheaper tickets,
 * never a negative balance); shared by quotes, previews and the group
 * slicer so the rounding rule is pinned in ONE place. */
export function promoDiscount(listFace: number, basis: PromoBasis): number {
  if (listFace <= 0) return 0;
  const raw = basis.kind === "PERCENT" ? bps(listFace, basis.value) : Math.min(Math.floor(basis.value), listFace);
  return Math.max(0, Math.min(raw, listFace));
}

/** P2-S7: promo-aware — a code discounts the FACE (never the fees: a promo
 * code buys cheaper tickets, not cheaper rails); fees, payment line and
 * VAT all recompute on the discounted face, so the downstream split math
 * (client fee, artist share, promoter split, VAT basis) stays EXACT by
 * construction. The itemization carries the discount as its own negative
 * line — the fan sees list face, the code and the saving before checkout
 * (view 12 anti-drip). Absent a promo, behavior is IDENTICAL to the
 * pre-v2.2 quote (every existing caller unchanged). */
export function quote(market: Market, railId: RailId, unitPriceMinor: number, qty: number, promo?: PromoBasis): PriceQuote {
  const rail = RAILS[railId];
  const listFace = unitPriceMinor * qty;
  const discount = promo ? promoDiscount(listFace, promo) : 0;
  const face = listFace - discount;
  const fan_fee = bps(face, FAN_FEE_BPS);
  const subtotal = face + fan_fee;
  const payment_line =
    bps(subtotal, rail.cost_bps) + rail.fixed_minor + bps(subtotal, PAYMENTS_MARGIN_BPS);
  const vat = bps(fan_fee, VAT_BPS[market]);
  const client_fee = bps(face, CLIENT_FEE_BPS);
  const payments_margin = bps(subtotal, PAYMENTS_MARGIN_BPS);

  const lines: QuoteLine[] = [
    { label: "face", amount: listFace },
  ];
  if (discount > 0 && promo) lines.push({ label: "promo_discount", amount: -discount });
  lines.push({ label: "fan_fee", amount: fan_fee });
  lines.push({ label: "payment_line", amount: payment_line });
  if (vat > 0) lines.push({ label: "vat", amount: vat });
  const total = lines.reduce((acc, l) => acc + l.amount, 0);
  const q: PriceQuote = { market, ccy: CCY[market], qty, lines, total, face, fan_fee, payment_line, vat, client_fee, payments_margin };
  if (promo && discount > 0) {
    q.promo = { code: promo.code, kind: promo.kind, value: promo.value, funded_by: promo.funded_by, discount_minor: discount, list_face_minor: listFace };
  }
  return q;
}

export function railsForMarket(market: Market): RailConfig[] {
  return Object.values(RAILS).filter((r) => r.markets.includes(market));
}

/** Cheapest-rail "from" price for discovery cards. */
export function fromPriceMinor(market: Market, unitPriceMinor: number): { total: number; rail: RailId } {
  const candidates = railsForMarket(market);
  let best: { total: number; rail: RailId } = { total: Infinity, rail: candidates[0].id };
  for (const rail of candidates) {
    const total = quote(market, rail.id, unitPriceMinor, 1).total;
    if (total < best.total) best = { total, rail: rail.id };
  }
  return best;
}

export function formatMinor(minor: number, ccy: string): string {
  const symbol = ccy === "ZAR" ? "R" : ccy === "KES" ? "KSh " : ccy === "NGN" ? "₦" : ccy === "GHS" ? "GH₵" : "$";
  return `${symbol}${(minor / 100).toFixed(2)}`;
}
