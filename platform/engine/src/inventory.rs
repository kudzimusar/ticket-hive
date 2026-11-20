//! Inventory model: zones, price tiers and oversell-proof reservations
//! (master plan view 9).
//!
//! A reservation uses `checked_sub` semantics: the tier counter only moves
//! when the *entire* requested quantity is available, so an
//! [`InventoryError::Oversold`] outcome is impossible to produce after a
//! successful reserve — overselling is impossible by construction. Inventory
//! counts are operating projections (Rule R3); the PostgreSQL ledger remains
//! the sole financial authority.

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::fmt;
use std::ops::{Add, Sub};
use thiserror::Error;

use crate::{EventId, ReservationId, TierId, ZoneId};

/// Money in minor units (u64 cents) — never floats, never major units.
///
/// Defined per crate intentionally (master plan view 9 packaging): the
/// engine, ledger, adapters and pass crates each own their boundary type.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, Default)]
pub struct MinorUnits(pub u64);

impl MinorUnits {
    /// Zero-value constant for ergonomic arithmetic.
    pub const ZERO: MinorUnits = MinorUnits(0);

    /// Checked addition (overflow-safe).
    pub fn checked_add(self, rhs: MinorUnits) -> Option<MinorUnits> {
        self.0.checked_add(rhs.0).map(MinorUnits)
    }

    /// Checked subtraction (`None` when the result would be negative).
    pub fn checked_sub(self, rhs: MinorUnits) -> Option<MinorUnits> {
        self.0.checked_sub(rhs.0).map(MinorUnits)
    }

    /// Saturating multiply by a per-order quantity.
    ///
    /// Quantities are additionally bounded by [`PriceTier::per_order_limit`]
    /// at reservation time, so reaching the u64 ceiling requires a face value
    /// above ~430 million currency units per ticket — unreachable for real
    /// inventory. The untrusted entry point ([`Inventory::reserve`]) uses
    /// checked math and returns [`InventoryError::ArithmeticOverflow`].
    pub fn saturating_mul_u32(self, qty: u32) -> MinorUnits {
        let product = (self.0 as u128) * (qty as u128);
        MinorUnits(u64::try_from(product).unwrap_or(u64::MAX))
    }
}

impl Add for MinorUnits {
    type Output = MinorUnits;
    fn add(self, rhs: MinorUnits) -> MinorUnits {
        MinorUnits(self.0 + rhs.0)
    }
}

impl Sub for MinorUnits {
    type Output = MinorUnits;
    /// Like the primitive `u64`, underflow panics; callers that can go
    /// negative must use [`MinorUnits::checked_sub`].
    fn sub(self, rhs: MinorUnits) -> MinorUnits {
        MinorUnits(self.0 - rhs.0)
    }
}

impl fmt::Display for MinorUnits {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}.{:02}", self.0 / 100, self.0 % 100)
    }
}

/// ISO-4217 subset for Phase 0 markets: Zimbabwe prices in USD, South Africa
/// in ZAR (master plan view 21).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Ccy {
    /// United States dollar (ZW list currency).
    Usd,
    /// South African rand.
    Zar,
}

impl fmt::Display for Ccy {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Ccy::Usd => write!(f, "USD"),
            Ccy::Zar => write!(f, "ZAR"),
        }
    }
}

/// A physical or logical zone inside a venue.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Zone {
    /// Zone identifier.
    pub zone_id: ZoneId,
    /// Human-readable zone name (e.g. "Golden Circle", "GA Floor").
    pub name: String,
    /// Price tiers offered in this zone.
    pub tiers: Vec<PriceTier>,
}

/// A priced inventory tier with its own remaining counter and per-order limit
/// (per-token purchase limits are enforced by the waiting room; per-order
/// limits here — master plan view 14, S3 scope).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PriceTier {
    /// Tier identifier.
    pub tier_id: TierId,
    /// Tier display name (e.g. "GA Early Bird").
    pub name: String,
    /// Face value per ticket in minor units.
    pub price: MinorUnits,
    /// Currency of `price`.
    pub ccy: Ccy,
    /// Seats still sellable in this tier.
    pub remaining: u32,
    /// Maximum quantity a single order may take from this tier.
    pub per_order_limit: u32,
}

/// Result of a successful reservation (seats deducted from the tier).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Reservation {
    /// Unique reservation identifier.
    pub reservation_id: ReservationId,
    /// Tier the seats came from.
    pub tier_id: TierId,
    /// Quantity reserved.
    pub qty: u32,
    /// Face value per seat.
    pub unit_price: MinorUnits,
    /// Currency of the line.
    pub ccy: Ccy,
    /// `unit_price * qty` in minor units.
    pub total: MinorUnits,
    /// When the reservation was made.
    pub reserved_at: DateTime<Utc>,
}

/// Errors raised by inventory operations.
#[derive(Debug, Error)]
pub enum InventoryError {
    /// The tier does not exist on this event.
    #[error("unknown tier {tier_id}")]
    UnknownTier {
        /// Missing tier.
        tier_id: TierId,
    },
    /// Quantity must be at least one.
    #[error("invalid quantity {qty}")]
    InvalidQuantity {
        /// Offending quantity.
        qty: u32,
    },
    /// Quantity exceeds the tier's per-order limit.
    #[error("quantity {requested} exceeds per-order limit {limit} for tier {tier_id}")]
    ExceedsOrderLimit {
        /// Tier being reserved.
        tier_id: TierId,
        /// Per-order limit.
        limit: u32,
        /// Requested quantity.
        requested: u32,
    },
    /// Not enough seats left; overselling is impossible by construction.
    #[error("oversold guard: tier {tier_id} has {remaining} left, {requested} requested")]
    Oversold {
        /// Tier being reserved.
        tier_id: TierId,
        /// Seats remaining before this attempt.
        remaining: u32,
        /// Seats requested.
        requested: u32,
    },
    /// A money computation would overflow u64 minor units.
    #[error("arithmetic overflow computing reservation total")]
    ArithmeticOverflow,
}

/// Sellable inventory for one event, organised as zones of price tiers.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Inventory {
    /// Owning event.
    pub event_id: EventId,
    /// Zones in this event.
    pub zones: Vec<Zone>,
}

impl Inventory {
    /// Creates an empty inventory for `event_id`.
    pub fn new(event_id: EventId) -> Self {
        Inventory {
            event_id,
            zones: Vec::new(),
        }
    }

    /// Builder-style zone append.
    pub fn with_zone(mut self, zone: Zone) -> Self {
        self.zones.push(zone);
        self
    }

    /// Remaining seats in a tier.
    pub fn remaining(&self, tier_id: &TierId) -> Result<u32, InventoryError> {
        self.tier(tier_id).map(|t| t.remaining)
    }

    /// Atomically reserves `qty` seats from `tier_id`.
    ///
    /// The counter only moves when the whole quantity is available, so a
    /// successful call and an [`InventoryError::Oversold`] outcome are
    /// mutually exclusive — the oversold error can never follow a success for
    /// the same seats.
    pub fn reserve(
        &mut self,
        tier_id: &TierId,
        qty: u32,
        reserved_at: DateTime<Utc>,
    ) -> Result<Reservation, InventoryError> {
        if qty == 0 {
            return Err(InventoryError::InvalidQuantity { qty });
        }
        let tier = self.tier_mut(tier_id)?;
        if qty > tier.per_order_limit {
            return Err(InventoryError::ExceedsOrderLimit {
                tier_id: *tier_id,
                limit: tier.per_order_limit,
                requested: qty,
            });
        }
        let remaining = tier
            .remaining
            .checked_sub(qty)
            .ok_or(InventoryError::Oversold {
                tier_id: *tier_id,
                remaining: tier.remaining,
                requested: qty,
            })?;
        tier.remaining = remaining;

        let total = u64::try_from((tier.price.0 as u128) * (qty as u128))
            .map_err(|_| InventoryError::ArithmeticOverflow)?;
        Ok(Reservation {
            reservation_id: ReservationId(uuid::Uuid::new_v4()),
            tier_id: *tier_id,
            qty,
            unit_price: tier.price,
            ccy: tier.ccy,
            total: MinorUnits(total),
            reserved_at,
        })
    }

    /// Returns seats to a tier (hold release or expiry reclaim).
    pub fn release(&mut self, tier_id: &TierId, qty: u32) -> Result<(), InventoryError> {
        let tier = self.tier_mut(tier_id)?;
        tier.remaining = tier
            .remaining
            .checked_add(qty)
            .ok_or(InventoryError::ArithmeticOverflow)?;
        Ok(())
    }

    fn tier(&self, tier_id: &TierId) -> Result<&PriceTier, InventoryError> {
        self.zones
            .iter()
            .flat_map(|z| z.tiers.iter())
            .find(|t| t.tier_id == *tier_id)
            .ok_or(InventoryError::UnknownTier { tier_id: *tier_id })
    }

    fn tier_mut(&mut self, tier_id: &TierId) -> Result<&mut PriceTier, InventoryError> {
        self.zones
            .iter_mut()
            .flat_map(|z| z.tiers.iter_mut())
            .find(|t| t.tier_id == *tier_id)
            .ok_or(InventoryError::UnknownTier { tier_id: *tier_id })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::EventId;

    fn tier(remaining: u32, per_order_limit: u32) -> PriceTier {
        PriceTier {
            tier_id: TierId(uuid::Uuid::new_v4()),
            name: "GA".into(),
            price: MinorUnits(2_000),
            ccy: Ccy::Usd,
            remaining,
            per_order_limit,
        }
    }

    fn inventory(t: PriceTier) -> Inventory {
        Inventory::new(EventId(uuid::Uuid::new_v4())).with_zone(Zone {
            zone_id: ZoneId(uuid::Uuid::new_v4()),
            name: "Floor".into(),
            tiers: vec![t],
        })
    }

    #[test]
    fn reserve_moves_counter_and_releases_back() {
        let t = tier(10, 4);
        let tier_id = t.tier_id;
        let mut inv = inventory(t);
        let now = Utc::now();

        let r = inv.reserve(&tier_id, 4, now).expect("reserve succeeds");
        assert_eq!(r.qty, 4);
        assert_eq!(r.total, MinorUnits(8_000));
        assert_eq!(inv.remaining(&tier_id), Ok(6));

        inv.release(&tier_id, 4).expect("release succeeds");
        assert_eq!(inv.remaining(&tier_id), Ok(10));
    }

    #[test]
    fn oversold_is_impossible_by_construction() {
        let t = tier(3, 4);
        let tier_id = t.tier_id;
        let mut inv = inventory(t);
        let now = Utc::now();

        let first = inv.reserve(&tier_id, 3, now);
        assert!(first.is_ok());
        // Counter already moved to zero — the second attempt must fail.
        let second = inv.reserve(&tier_id, 1, now);
        match second {
            Err(InventoryError::Oversold { remaining, .. }) => assert_eq!(remaining, 0),
            other => panic!("expected Oversold, got {other:?}"),
        }
    }

    #[test]
    fn per_order_limit_is_enforced() {
        let t = tier(100, 4);
        let tier_id = t.tier_id;
        let mut inv = inventory(t);
        match inv.reserve(&tier_id, 5, Utc::now()) {
            Err(InventoryError::ExceedsOrderLimit { limit, requested }) => {
                assert_eq!((limit, requested), (4, 5));
            }
            other => panic!("expected ExceedsOrderLimit, got {other:?}"),
        }
        assert_eq!(inv.remaining(&tier_id), Ok(100), "counter must not move on rejection");
    }

    #[test]
    fn unknown_tier_rejected() {
        let mut inv = inventory(tier(10, 4));
        let missing = TierId(uuid::Uuid::new_v4());
        assert!(matches!(
            inv.reserve(&missing, 1, Utc::now()),
            Err(InventoryError::UnknownTier { .. })
        ));
    }
}
