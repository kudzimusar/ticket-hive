//! Inventory: zones, price tiers and atomic allocation (master plan view 9).
//!
//! Allocation is implemented with `AtomicU32::fetch_sub` loops so that
//! **oversell is impossible by construction** — concurrent reservations can
//! never hand out more inventory than exists, on any interleaving (view 16:
//! "holds ≤ inventory at all times").

use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicU32, Ordering};
use thiserror::Error;

/// Money in minor units (cents). All engine math is integer math.
#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
pub struct MinorUnits(pub u64);

impl MinorUnits {
    pub fn checked_add(self, rhs: Self) -> Option<Self> {
        self.0.checked_add(rhs.0).map(Self)
    }
    pub fn checked_sub(self, rhs: Self) -> Option<Self> {
        self.0.checked_sub(rhs.0).map(Self)
    }
    /// Multiply by a ticket quantity (checked).
    pub fn mul_qty(self, qty: u64) -> Option<Self> {
        self.0.checked_mul(qty).map(Self)
    }
    /// Apply basis points (bps) with half-up rounding — the pinned
    /// jurisdictional rounding rule (view 10: "rounding rule pinned per
    /// jurisdiction"). Example: 800 bps = 8%.
    pub fn apply_bps(self, bps: u64) -> Option<Self> {
        // (x * bps + 5000) / 10000 with overflow-safe ordering
        let scaled = self.0.checked_mul(bps)?;
        let rounded = scaled.checked_add(5_000)?;
        Some(Self(rounded / 10_000))
    }
}

impl std::fmt::Display for MinorUnits {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}.{:02}", self.0 / 100, self.0 % 100)
    }
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub enum Currency {
    Usd,
    Zar,
    Zig,
}

impl Currency {
    pub fn code(&self) -> &'static str {
        match self {
            Currency::Usd => "USD",
            Currency::Zar => "ZAR",
            Currency::Zig => "ZiG",
        }
    }
}

/// A venue zone (view 12: "event object, zones, price tiers").
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct Zone {
    pub zone_id: String,
    pub name: String,
}

/// A price tier inside a zone. `remaining` is the operating projection of the
/// TrailBase inventory node; the ledger's inventory accounts are the authority.
#[derive(Debug, Serialize, Deserialize)]
pub struct PriceTier {
    pub tier_id: String,
    pub name: String,
    pub zone_id: String,
    pub price: MinorUnits,
    pub ccy: Currency,
    remaining: AtomicU32,
    /// Per-payment-token purchase limit (view 14 S3).
    pub per_order_limit: u32,
}

impl PriceTier {
    /// Build a tier with its starting remaining count — loads the TrailBase
    /// inventory projection into the engine. `remaining` stays private so all
    /// mutations flow through the atomic `reserve`/`release` paths.
    pub fn new(
        tier_id: String,
        name: String,
        zone_id: String,
        price: MinorUnits,
        ccy: Currency,
        remaining: u32,
        per_order_limit: u32,
    ) -> Self {
        Self {
            tier_id,
            name,
            zone_id,
            price,
            ccy,
            remaining: AtomicU32::new(remaining),
            per_order_limit,
        }
    }

    fn remaining(&self) -> u32 {
        self.remaining.load(Ordering::SeqCst)
    }
}

#[derive(Debug, Error)]
pub enum InventoryError {
    #[error("unknown tier {0}")]
    UnknownTier(String),
    #[error("insufficient inventory: requested {requested}, remaining {remaining}")]
    Insufficient { requested: u32, remaining: u32 },
    #[error("oversell attempt rejected (holds ≤ inventory is invariant, view 16)")]
    Oversold,
}

/// A successful reservation of `qty` seats in one tier.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Reservation {
    pub tier_id: String,
    pub qty: u32,
    pub unit_price: MinorUnits,
    pub ccy: Currency,
}

/// Event inventory: set of tiers with atomic remaining counts.
#[derive(Debug, Serialize, Deserialize)]
pub struct Inventory {
    pub event_id: String,
    pub tiers: Vec<PriceTier>,
}

impl Inventory {
    pub fn new(event_id: String, tiers: Vec<PriceTier>) -> Self {
        Self { event_id, tiers }
    }

    pub fn tier(&self, tier_id: &str) -> Result<&PriceTier, InventoryError> {
        self.tiers
            .iter()
            .find(|t| t.tier_id == tier_id)
            .ok_or_else(|| InventoryError::UnknownTier(tier_id.to_string()))
    }

    pub fn remaining(&self, tier_id: &str) -> Result<u32, InventoryError> {
        Ok(self.tier(tier_id)?.remaining())
    }

    /// Atomically reserve `qty` from a tier. Oversell is impossible by
    /// construction: `fetch_sub` on the floor of zero restores the count.
    pub fn reserve(&self, tier_id: &str, qty: u32) -> Result<Reservation, InventoryError> {
        let tier = self.tier(tier_id)?;
        if qty == 0 || qty > tier.per_order_limit {
            return Err(InventoryError::Insufficient {
                requested: qty,
                remaining: tier.remaining(),
            });
        }
        let mut remaining = tier.remaining();
        loop {
            if remaining < qty {
                return Err(InventoryError::Insufficient {
                    requested: qty,
                    remaining,
                });
            }
            match tier.remaining.compare_exchange(
                remaining,
                remaining - qty,
                Ordering::SeqCst,
                Ordering::SeqCst,
            ) {
                Ok(_) => {
                    return Ok(Reservation {
                        tier_id: tier.tier_id.clone(),
                        qty,
                        unit_price: tier.price,
                        ccy: tier.ccy,
                    })
                }
                Err(actual) => remaining = actual,
            }
        }
    }

    /// Release a reservation back to the tier (hold reclaim path).
    pub fn release(&self, reservation: &Reservation) -> Result<(), InventoryError> {
        let tier = self.tier(&reservation.tier_id)?;
        tier.remaining.fetch_add(reservation.qty, Ordering::SeqCst);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tier(id: &str, remaining: u32) -> PriceTier {
        PriceTier {
            tier_id: id.into(),
            name: format!("Tier {id}"),
            zone_id: "z-ga".into(),
            price: MinorUnits(2_000),
            ccy: Currency::Usd,
            remaining: AtomicU32::new(remaining),
            per_order_limit: 4,
        }
    }

    #[test]
    fn concurrent_reservations_never_oversell() {
        // S3 acceptance (view 14): 5k parallel hold attempts on 1k seats →
        // exactly 1k held, zero oversell. Modelled here with reserve-only.
        let inv = std::sync::Arc::new(Inventory::new("evt-1".into(), vec![tier("ga", 1_000)]));
        let counter = std::sync::Arc::new(std::sync::atomic::AtomicU32::new(0));
        let mut handles = Vec::new();
        for _ in 0..64 {
            let inv = std::sync::Arc::clone(&inv);
            let counter = std::sync::Arc::clone(&counter);
            handles.push(std::thread::spawn(move || {
                for _ in 0..78 {
                    // 64 × 78 ≈ 4992 attempts > 1000 seats
                    if inv.reserve("ga", 1).is_ok() {
                        counter.fetch_add(1, Ordering::SeqCst);
                    }
                }
            }));
        }
        for h in handles {
            h.join().expect("thread");
        }
        assert_eq!(counter.load(Ordering::SeqCst), 1_000, "exactly 1000 held");
        assert_eq!(inv.remaining("ga").unwrap(), 0, "zero oversell");
    }

    #[test]
    fn release_restores_inventory() {
        let inv = Inventory::new("evt-1".into(), vec![tier("ga", 5)]);
        let r = inv.reserve("ga", 4).unwrap();
        assert!(inv.reserve("ga", 2).is_err());
        inv.release(&r).unwrap();
        assert_eq!(inv.remaining("ga").unwrap(), 5);
    }

    #[test]
    fn per_order_limit_enforced() {
        let inv = Inventory::new("evt-1".into(), vec![tier("ga", 100)]);
        assert!(inv.reserve("ga", 5).is_err(), "per-order limit is 4");
        assert!(inv.reserve("ga", 4).is_ok());
    }

    #[test]
    fn bps_rounding_half_up() {
        // $1.34 fan fee on $16.80 AOV ≈ 8% (view 21)
        let fee = MinorUnits(1_680).apply_bps(800).unwrap();
        assert_eq!(fee.0, 134);
        // half-up: 1000 bps (10%) on 15 → 1.5c → 2c
        assert_eq!(MinorUnits(15).apply_bps(1_000).unwrap().0, 2);
    }
}
