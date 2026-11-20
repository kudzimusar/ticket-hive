//! All-in pricing (master plan views 12, 21).
//!
//! Economics per view 21: fan fee 8% of face (hard-capped at 8%), client fee
//! 3% (promoter-paid), payments margin 0.8% over rail cost. ZA VAT (15%) is
//! applied to the fee lines (fan fee + client fee). The rail cost table
//! prices each [`Rail`]: Paynow 2.5%, Paystack 2.9% + fixed, Stripe 3.9%
//! (intl incl. FX), PayPal 3.9%, Ozow 1.7%.
//!
//! The all-in total is shown **before checkout** — the anti-drip-pricing
//! stance (master plan view 12): the fan never discovers a new fee after
//! tapping pay.
//!
//! Rounding: every line is rounded half-up to the cent (jurisdictional
//! rounding rule pinned per jurisdiction, master plan view 10); the quote
//! total is the exact sum of its rounded lines, and any residual from later
//! split rounding is booked to platform revenue (see `ledger::splits`).

use serde::{Deserialize, Serialize};
use std::fmt;
use thiserror::Error;

use crate::inventory::{Ccy, MinorUnits};

/// Phase 0 markets.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Market {
    /// Zimbabwe: USD list pricing.
    Zw,
    /// South Africa: ZAR list pricing, VAT on fee lines.
    Za,
}

impl Market {
    /// Settlement currency for list pricing.
    pub fn ccy(self) -> Ccy {
        match self {
            Market::Zw => Ccy::Usd,
            Market::Za => Ccy::Zar,
        }
    }

    /// VAT rate on fee lines, basis points (ZA 15%, view 21; ZW none).
    pub fn vat_rate_bps(self) -> u32 {
        match self {
            Market::Zw => 0,
            Market::Za => 1_500,
        }
    }
}

/// Payment rails behind the `PaymentRail` trait (master plan view 11; Rule R2:
/// never a single-PSP dependency). Ozow EFT is delivered through the Paystack
/// integration and priced as its own rail.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Rail {
    /// Zimbabwe mobile money / ZimSwitch / bank transfer.
    Paynow,
    /// ZA primary: cards, Ozow EFT, SnapScan, Apple/Google Pay.
    Paystack,
    /// International / diaspora cards.
    Stripe,
    /// Diaspora alternative wallet.
    PayPal,
    /// ZA EFT rail (fallback per Rule R2).
    Ozow,
}

impl fmt::Display for Rail {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let s = match self {
            Rail::Paynow => "paynow",
            Rail::Paystack => "paystack",
            Rail::Stripe => "stripe",
            Rail::PayPal => "paypal",
            Rail::Ozow => "ozow",
        };
        f.write_str(s)
    }
}

/// Rail cost: percentage in basis points plus a fixed component in the quote
/// currency's minor units (view 21 cost table).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct RailCost {
    /// Percentage cost, basis points of the order value.
    pub pct_bps: u32,
    /// Fixed component, minor units.
    pub fixed: MinorUnits,
}

/// View 21 rail cost table.
pub fn rail_cost(rail: Rail) -> RailCost {
    let (pct_bps, fixed) = match rail {
        Rail::Paynow => (250, MinorUnits(0)),     // 2.5%
        Rail::Paystack => (290, MinorUnits(200)), // 2.9% + fixed
        Rail::Stripe => (390, MinorUnits(0)),     // 3.9% intl incl. FX
        Rail::PayPal => (390, MinorUnits(0)),     // 3.9%
        Rail::Ozow => (170, MinorUnits(0)),       // 1.7%
    };
    RailCost { pct_bps, fixed }
}

/// Fee economics for one event contract (view 21 defaults).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct FeeContract {
    /// Fan-facing service fee, basis points of face (default 800 = 8%).
    pub fan_fee_bps: u32,
    /// Hard cap on the fan fee, basis points of face (default 800 = 8%).
    pub fan_fee_cap_bps: u32,
    /// Promoter-paid client fee, basis points of face (default 300 = 3%).
    pub client_fee_bps: u32,
    /// Platform payments margin over rail cost (default 80 = 0.8%).
    pub payments_margin_bps: u32,
}

impl FeeContract {
    /// View 21 defaults for both Phase 0 markets.
    pub fn for_market(_market: Market) -> Self {
        FeeContract {
            fan_fee_bps: 800,
            fan_fee_cap_bps: 800,
            client_fee_bps: 300,
            payments_margin_bps: 80,
        }
    }
}

/// The payments line of a quote: rail cost plus platform payments margin.
///
/// The payments line is priced on the order value *excluding itself*
/// (`face + fan_fee`) — no circular compounding; the platform absorbs the
/// marginal rail cost on the payments line.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct PaymentLine {
    /// Rail fee passed through (percentage + fixed).
    pub rail_fee: MinorUnits,
    /// Platform payments margin (0.8% default).
    pub payments_margin: MinorUnits,
    /// `rail_fee + payments_margin`.
    pub total: MinorUnits,
}

/// An all-in price quote itemised to the cent. `total` is the exact sum of
/// `face + fan_fee + payment_line.total + vat`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PriceQuote {
    /// Market the quote was built for.
    pub market: Market,
    /// Rail priced.
    pub rail: Rail,
    /// Currency (from the market).
    pub ccy: Ccy,
    /// Quantity quoted.
    pub qty: u32,
    /// Face value: unit price × qty.
    pub face: MinorUnits,
    /// Fan service fee (capped).
    pub fan_fee: MinorUnits,
    /// Promoter-paid client fee (informational for the fan quote; drives ZA
    /// VAT and the ledger split).
    pub client_fee: MinorUnits,
    /// Payments line (rail fee + margin).
    pub payment_line: PaymentLine,
    /// VAT on fee lines (ZA only, zero in ZW).
    pub vat: MinorUnits,
    /// All-in total shown before checkout (view 12).
    pub total: MinorUnits,
}

impl PriceQuote {
    /// Serialises the quote for the gateway / order snapshot.
    pub fn to_json(&self) -> Result<String, serde_json::Error> {
        serde_json::to_string(self)
    }
}

/// Pricing failures (arithmetic guards on pathological inputs).
#[derive(Debug, Error)]
pub enum PricingError {
    /// Quantity must be at least one.
    #[error("quantity must be at least one")]
    ZeroQuantity,
    /// A money line would overflow u64 minor units.
    #[error("arithmetic overflow building quote")]
    Overflow,
}

/// Rounds `amount * bps / 10_000` half-up to the cent (jurisdictional rule,
/// master plan view 10). Saturates rather than panics; overflow requires
/// amounts beyond any real ticket price.
fn round_bps(amount: u64, bps: u32) -> u64 {
    let product = (amount as u128) * (bps as u128);
    let rounded = (product + 5_000) / 10_000;
    u64::try_from(rounded).unwrap_or(u64::MAX)
}

fn checked_sum(parts: &[MinorUnits]) -> Result<MinorUnits, PricingError> {
    let mut acc: u128 = 0;
    for p in parts {
        acc += p.0 as u128;
    }
    Ok(MinorUnits(
        u64::try_from(acc).map_err(|_| PricingError::Overflow)?,
    ))
}

/// Quotes with the view 21 default fee contract for `market`.
pub fn quote(
    market: Market,
    rail: Rail,
    tier_price: MinorUnits,
    qty: u32,
) -> Result<PriceQuote, PricingError> {
    quote_with(&FeeContract::for_market(market), market, rail, tier_price, qty)
}

/// Quotes with an explicit fee contract (used for contracted caps).
pub fn quote_with(
    contract: &FeeContract,
    market: Market,
    rail: Rail,
    tier_price: MinorUnits,
    qty: u32,
) -> Result<PriceQuote, PricingError> {
    if qty == 0 {
        return Err(PricingError::ZeroQuantity);
    }
    let face = MinorUnits(tier_price.saturating_mul_u32(qty).0);

    // Fan fee: rate vs hard cap, min in exact-rational space, then round.
    let fee_at_rate = round_bps(face.0, contract.fan_fee_bps);
    let fee_at_cap = round_bps(face.0, contract.fan_fee_cap_bps);
    let fan_fee = MinorUnits(fee_at_rate.min(fee_at_cap));

    let client_fee = MinorUnits(round_bps(face.0, contract.client_fee_bps));

    let order_value = checked_sum(&[face, fan_fee])?;
    let cost = rail_cost(rail);
    let rail_fee = MinorUnits(
        round_bps(order_value.0, cost.pct_bps)
            .checked_add(cost.fixed.0)
            .ok_or(PricingError::Overflow)?,
    );
    let payments_margin = MinorUnits(round_bps(order_value.0, contract.payments_margin_bps));
    let payment_line = PaymentLine {
        rail_fee,
        payments_margin,
        total: checked_sum(&[rail_fee, payments_margin])?,
    };

    let vat = MinorUnits(round_bps(
        checked_sum(&[fan_fee, client_fee])?.0,
        market.vat_rate_bps(),
    ));

    let total = checked_sum(&[face, fan_fee, payment_line.total, vat])?;

    Ok(PriceQuote {
        market,
        rail,
        ccy: market.ccy(),
        qty,
        face,
        fan_fee,
        client_fee,
        payment_line,
        vat,
        total,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// ZW USD example (view 21 economics): $20 GA × 2 on Paynow.
    ///
    /// face 40.00 · fan fee 3.20 (8%) · client fee 1.20 (3%, promoter-paid)
    /// · order value 43.20 · rail 2.5% = 1.08 · margin 0.8% = 0.35
    /// · payments line 1.43 · no VAT · total **$44.63**.
    #[test]
    fn zw_usd_example_twenty_dollar_ga_times_two() {
        let q = quote(Market::Zw, Rail::Paynow, MinorUnits(2_000), 2).expect("quote builds");
        assert_eq!(q.ccy, Ccy::Usd);
        assert_eq!(q.face, MinorUnits(4_000));
        assert_eq!(q.fan_fee, MinorUnits(320));
        assert_eq!(q.client_fee, MinorUnits(120));
        assert_eq!(q.payment_line.rail_fee, MinorUnits(108));
        assert_eq!(q.payment_line.payments_margin, MinorUnits(35));
        assert_eq!(q.payment_line.total, MinorUnits(143));
        assert_eq!(q.vat, MinorUnits(0), "ZW charges no VAT on fee lines");
        assert_eq!(q.total, MinorUnits(4_463));
    }

    /// ZA ZAR example: R350 × 2 on Paystack with VAT on fee lines.
    ///
    /// face 700.00 · fan fee 56.00 · client fee 21.00 · order value 756.00
    /// · rail 2.9% = 21.92 + 2.00 fixed = 23.92 · margin 0.8% = 6.05
    /// · payments line 29.97 · VAT 15% × (56.00 + 21.00) = 11.55
    /// · total **R795.52**.
    #[test]
    fn za_zar_example_with_vat() {
        let q = quote(Market::Za, Rail::Paystack, MinorUnits(35_000), 2).expect("quote builds");
        assert_eq!(q.ccy, Ccy::Zar);
        assert_eq!(q.face, MinorUnits(70_000));
        assert_eq!(q.fan_fee, MinorUnits(5_600));
        assert_eq!(q.client_fee, MinorUnits(2_100));
        assert_eq!(q.payment_line.rail_fee, MinorUnits(2_392));
        assert_eq!(q.payment_line.payments_margin, MinorUnits(605));
        assert_eq!(q.payment_line.total, MinorUnits(2_997));
        assert_eq!(q.vat, MinorUnits(1_155), "15% of (fan fee + client fee)");
        assert_eq!(q.total, MinorUnits(79_752));
    }

    /// The fan fee cap is never exceeded — even under a tighter contract and
    /// cent-rounding stress.
    #[test]
    fn fan_fee_cap_is_never_exceeded() {
        // A contract with a 5% cap binds below the 8% rate.
        let capped = FeeContract {
            fan_fee_bps: 800,
            fan_fee_cap_bps: 500,
            client_fee_bps: 300,
            payments_margin_bps: 80,
        };
        let q = quote_with(&capped, Market::Za, Rail::Ozow, MinorUnits(35_000), 2)
            .expect("quote builds");
        assert_eq!(q.fan_fee, MinorUnits(3_500), "cap of 5% binds, not 8%");

        // Default contract: fee never exceeds the 8% cap by more than the
        // half-cent rounding slack (round half-up can add at most 0.5c).
        for price in [1u64, 3, 7, 33, 99, 999, 12_345, 999_999, 35_000] {
            let q = quote(Market::Zw, Rail::Paynow, MinorUnits(price), 3).expect("quote builds");
            assert!(
                (q.fan_fee.0 as u128) * 10_000 <= (q.face.0 as u128) * 800 + 5_000,
                "fee cap violated at price {price}: {} vs face {}",
                q.fan_fee.0,
                q.face.0
            );
        }
    }

    /// Itemisation sums exactly to the total, on every rail in both markets.
    #[test]
    fn itemization_sums_exactly_to_total() {
        for market in [Market::Zw, Market::Za] {
            for rail in [Rail::Paynow, Rail::Paystack, Rail::Stripe, Rail::PayPal, Rail::Ozow] {
                let q = quote(market, rail, MinorUnits(3_333), 3).expect("quote builds");
                let sum = MinorUnits(
                    q.face
                        .checked_add(q.fan_fee)
                        .and_then(|v| v.checked_add(q.payment_line.total))
                        .and_then(|v| v.checked_add(q.vat))
                        .expect("test arithmetic")
                        .0,
                );
                assert_eq!(sum, q.total, "itemization must sum to total ({market:?}/{rail})");
            }
        }
    }

    /// Zero quantity is rejected.
    #[test]
    fn zero_quantity_is_rejected() {
        assert!(matches!(
            quote(Market::Za, Rail::Ozow, MinorUnits(1_000), 0),
            Err(PricingError::ZeroQuantity)
        ));
    }
}
