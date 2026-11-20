//! All-in pricing — itemized **before** checkout (master plan views 12, 21).
//!
//! View 12: "All-in price displayed before checkout; itemized fee breakdown
//! in the ledger for every ticket." Drip pricing is an anti-pattern we reject.
//!
//! Fee contract (view 21 — ZW + ZA unit economics, USD planning currency):
//! - fan service fee: **8% cap** of face (ZW $1.34/tkt, ZA $1.12/tkt at AOV)
//! - client fee: 3% (promoter-paid, deducted in ledger splits — not a fan line)
//! - payments margin: 0.8% (fan-paid payment line rides rail cost + margin,
//!   view 21: "Diaspora FX cost rides the itemized fan payment line")
//! - ZA VAT 15% applies to the fee lines (fan fee) at point of sale
//! - rail costs: Paynow ~2.5% · Paystack ~2.9% + fixed · Stripe ~3.9% intl
//!   incl FX · PayPal ~3.9% · Ozow ~1.7% (all est. verify, view 11/21)

use crate::inventory::{Currency, MinorUnits};
use serde::{Deserialize, Serialize};

/// Fan fee cap: 800 basis points = 8% (view 21).
pub const FAN_FEE_BPS: u64 = 800;
/// Client (promoter) fee: 300 bps = 3% (view 21).
pub const CLIENT_FEE_BPS: u64 = 300;
/// Payments margin on the fan payment line: 80 bps = 0.8% (view 21).
pub const PAYMENTS_MARGIN_BPS: u64 = 80;
/// ZA VAT on fee lines: 1500 bps = 15% (view 21).
pub const ZA_VAT_BPS: u64 = 1_500;

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub enum Market {
    Zw,
    Za,
}

impl Market {
    pub fn ccy(&self) -> Currency {
        match self {
            Market::Zw => Currency::Usd,
            Market::Za => Currency::Zar,
        }
    }
    pub fn vat_on_fan_fee_bps(&self) -> u64 {
        match self {
            Market::Zw => 0,
            Market::Za => ZA_VAT_BPS,
        }
    }
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq, Hash)]
pub enum Rail {
    Paynow,
    Paystack,
    Stripe,
    Paypal,
    Ozow,
}

impl Rail {
    /// Rail cost in basis points of the paid subtotal (view 21 cost stack;
    /// est. values — VERIFY flags per view 11).
    pub fn cost_bps(&self) -> u64 {
        match self {
            Rail::Paynow => 250,   // ~2.5% ZW local (est.)
            Rail::Paystack => 290, // ~2.9% ZA cards (est. verify)
            Rail::Stripe => 390,   // ~3.9% intl incl FX (est.)
            Rail::Paypal => 390,   // ~3.9% (est.)
            Rail::Ozow => 170,     // ~1.7% ZA EFT (est.)
        }
    }
    /// Fixed component in minor units of the sale currency (Paystack est.).
    pub fn fixed_minor(&self) -> u64 {
        match self {
            Rail::Paystack => 150, // R1.50 fixed (est.)
            _ => 0,
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct QuoteLine {
    pub label: String,
    pub amount: MinorUnits,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PriceQuote {
    pub market: Market,
    pub ccy: Currency,
    pub qty: u64,
    pub lines: Vec<QuoteLine>,
    pub total: MinorUnits,
}

impl PriceQuote {
    fn line(&self, label: &str) -> MinorUnits {
        self.lines
            .iter()
            .find(|l| l.label == label)
            .map(|l| l.amount)
            .unwrap_or(MinorUnits(0))
    }
    pub fn face(&self) -> MinorUnits {
        self.line("face")
    }
    pub fn fan_fee(&self) -> MinorUnits {
        self.line("fan_fee")
    }
    pub fn payment_line(&self) -> MinorUnits {
        self.line("payment_line")
    }
    pub fn vat(&self) -> MinorUnits {
        self.line("vat")
    }
}

/// Itemized all-in quote. Payment line = rail cost + payments margin applied
/// to (face + fan fee) — the fan-paid payment line (view 21).
pub fn quote(market: Market, rail: Rail, unit_price: MinorUnits, qty: u64) -> PriceQuote {
    let face = unit_price.mul_qty(qty).expect("qty overflow");
    // fan fee capped at 8% (view 21: "fan fee (≤8% cap)") — half-up rounded
    // but clamped at the exact cap in minor units so a rounding boundary can
    // never push the fee above 8% of face.
    let exact_cap = face.0.checked_mul(FAN_FEE_BPS).expect("cap overflow");
    let fan_fee = face
        .apply_bps(FAN_FEE_BPS)
        .expect("fee overflow")
        .min(MinorUnits(exact_cap / 10_000));
    let subtotal = face.checked_add(fan_fee).expect("subtotal overflow");
    let rail_pct = subtotal.apply_bps(rail.cost_bps()).expect("rail overflow");
    let fixed = rail.fixed_minor();
    let margin = subtotal
        .apply_bps(PAYMENTS_MARGIN_BPS)
        .expect("margin overflow");
    let payment_line = rail_pct
        .checked_add(MinorUnits(fixed))
        .and_then(|v| v.checked_add(margin))
        .expect("payment line overflow");
    let vat = fan_fee
        .apply_bps(market.vat_on_fan_fee_bps())
        .expect("vat overflow");

    let mut lines = vec![
        QuoteLine {
            label: "face".into(),
            amount: face,
        },
        QuoteLine {
            label: "fan_fee".into(),
            amount: fan_fee,
        },
        QuoteLine {
            label: "payment_line".into(),
            amount: payment_line,
        },
    ];
    if vat.0 > 0 {
        lines.push(QuoteLine {
            label: "vat".into(),
            amount: vat,
        });
    }
    let total = lines.iter().fold(MinorUnits(0), |acc, l| {
        acc.checked_add(l.amount).expect("total overflow")
    });
    PriceQuote {
        market,
        ccy: market.ccy(),
        qty,
        lines,
        total,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn zw_usd_example_itemizes_exactly() {
        // $20.00 GA × 2 on Paynow (view 21 ZW economics)
        let q = quote(Market::Zw, Rail::Paynow, MinorUnits(2_000), 2);
        assert_eq!(q.face().0, 4_000);
        assert_eq!(q.fan_fee().0, 320, "8% fan fee = $3.20");
        // payment line: 2.5% rail + 0.8% margin on $43.20
        let subtotal = 4_320u64;
        let expected = (subtotal * 250 + 5_000) / 10_000 + (subtotal * 80 + 5_000) / 10_000;
        assert_eq!(q.payment_line().0, expected);
        assert_eq!(q.vat().0, 0, "ZW has no fan-line VAT in the planning case");
        assert_eq!(
            q.total.0,
            4_000 + 320 + expected,
            "lines sum exactly to total"
        );
    }

    #[test]
    fn za_zar_example_with_vat() {
        // R350.00 × 2 on Paystack (view 21 ZA economics)
        let q = quote(Market::Za, Rail::Paystack, MinorUnits(35_000), 2);
        assert_eq!(q.face().0, 70_000);
        assert_eq!(q.fan_fee().0, 5_600, "8% = R56.00");
        // VAT 15% on the fan fee (fee lines)
        assert_eq!(q.vat().0, 840, "15% VAT on fee = R8.40");
        let subtotal = 75_600u64;
        let expected = (subtotal * 290 + 5_000) / 10_000 + 150 + (subtotal * 80 + 5_000) / 10_000;
        assert_eq!(q.payment_line().0, expected);
        let sum: u64 = q.lines.iter().map(|l| l.amount.0).sum();
        assert_eq!(sum, q.total.0, "itemization sums exactly");
    }

    #[test]
    fn fan_fee_never_exceeds_cap() {
        for &price in &[MinorUnits(100), MinorUnits(1_680), MinorUnits(250_000)] {
            let q = quote(Market::Zw, Rail::Paynow, price, 4);
            assert!(
                q.fan_fee().0 * 10_000 <= q.face().0 * FAN_FEE_BPS,
                "fee ≤ 8% cap"
            );
        }
    }

    #[test]
    fn ozow_cheaper_than_cards() {
        let unit = MinorUnits(35_000);
        let ozow = quote(Market::Za, Rail::Ozow, unit, 2);
        let psk = quote(Market::Za, Rail::Paystack, unit, 2);
        assert!(
            ozow.payment_line().0 < psk.payment_line().0,
            "Ozow ~1.7% undercuts cards"
        );
    }
}
