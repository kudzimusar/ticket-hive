/**
 * All-in pricing — mirrors platform/engine/src/pricing.rs exactly
 * (master plan views 12, 21). Itemized before checkout; anti-drip.
 */

export const FAN_FEE_BPS = 800; // 8% cap (view 21)
export const CLIENT_FEE_BPS = 300; // promoter-paid 3%
export const PAYMENTS_MARGIN_BPS = 80; // 0.8% on the fan payment line
export const ZA_VAT_BPS = 1500; // 15% on fee lines (ZA)
export const WHT_BPS = 1000; // 10% withholding on artist royalty (S5: pinned rule, splits to the cent)

export type Market = "ZW" | "ZA";
export type RailId = "paynow" | "paystack" | "stripe" | "paypal" | "ozow";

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
    cost_bps: 390, fixed_minor: 0, markets: ["ZW", "ZA"], capture: "payment_intent",
  },
  paypal: {
    id: "paypal", label: "PayPal — Diaspora wallet", method: "Wallet",
    cost_bps: 390, fixed_minor: 0, markets: ["ZW", "ZA"], capture: "orders_api",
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
}

export function quote(market: Market, railId: RailId, unitPriceMinor: number, qty: number): PriceQuote {
  const rail = RAILS[railId];
  const face = unitPriceMinor * qty;
  const fan_fee = bps(face, FAN_FEE_BPS);
  const subtotal = face + fan_fee;
  const payment_line =
    bps(subtotal, rail.cost_bps) + rail.fixed_minor + bps(subtotal, PAYMENTS_MARGIN_BPS);
  const vat = market === "ZA" ? bps(fan_fee, ZA_VAT_BPS) : 0;
  const client_fee = bps(face, CLIENT_FEE_BPS);
  const payments_margin = bps(subtotal, PAYMENTS_MARGIN_BPS);

  const lines: QuoteLine[] = [
    { label: "face", amount: face },
    { label: "fan_fee", amount: fan_fee },
    { label: "payment_line", amount: payment_line },
  ];
  if (vat > 0) lines.push({ label: "vat", amount: vat });
  const total = lines.reduce((acc, l) => acc + l.amount, 0);
  return { market, ccy: market === "ZW" ? "USD" : "ZAR", qty, lines, total, face, fan_fee, payment_line, vat, client_fee, payments_margin };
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
  const symbol = ccy === "ZAR" ? "R" : "$";
  return `${symbol}${(minor / 100).toFixed(2)}`;
}
