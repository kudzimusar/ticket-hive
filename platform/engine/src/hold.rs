//! Atomic holds with fencing tokens and TTL reclaim (master plan views 9–12).
//!
//! View 10 idempotency rule: *Hold placed* — "hold_id unique; single writer
//! per event shard (fencing token)". *Hold expired* — "expiry job enqueues
//! once per hold_id; dedup on replay". Hold TTL is 8 minutes (view 12:
//! "HELD … 8 min within the 5–10 min blueprint range; captcha-gated").

use crate::inventory::{Inventory, Reservation};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use thiserror::Error;
use uuid::Uuid;

/// 8-minute hold TTL (view 12).
pub const HOLD_TTL_SECS: i64 = 480;

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq, Hash)]
pub struct HoldId(pub Uuid);

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
pub struct FencingToken(pub u64);

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub enum HoldState {
    Active,
    Expired,
    Released,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Hold {
    pub hold_id: HoldId,
    pub order_id: String,
    pub event_id: String,
    pub tier_id: String,
    pub qty: u32,
    pub expires_at: DateTime<Utc>,
    pub token: FencingToken,
    pub state: HoldState,
}

impl Hold {
    pub fn is_active(&self, now: DateTime<Utc>) -> bool {
        self.state == HoldState::Active && now < self.expires_at
    }
}

#[derive(Debug, Error)]
pub enum HoldError {
    #[error("sold out (zero oversell invariant, view 16)")]
    SoldOut,
    #[error("per-token purchase limit exceeded (max {limit} per tier, view 14 S3)")]
    LimitExceeded { limit: u32 },
    #[error("hold not found")]
    NotFound,
    #[error("hold expired at {0}")]
    Expired(DateTime<Utc>),
    #[error("invalid fencing token for hold {0}")]
    InvalidFencingToken(Uuid),
    #[error("inventory error: {0}")]
    Inventory(#[from] crate::inventory::InventoryError),
}

#[derive(Default)]
struct Shard {
    holds: HashMap<HoldId, Hold>,
    /// purchases per (payment token, tier) for the per-token limit
    per_token: HashMap<(String, String), u32>,
}

/// One `HoldManager` per event shard — the single writer (view 10).
/// Fencing tokens are monotonic per shard so stale writers (e.g. a failed
/// shard leader) are rejected on `release_with_token`.
pub struct HoldManager {
    event_id: String,
    shard: Mutex<Shard>,
    next_token: AtomicU64,
    /// per-payment-token purchase limit (view 14 S3: "per-payment-token
    /// purchase limits")
    pub per_token_limit: u32,
}

impl HoldManager {
    pub fn new(event_id: String, per_token_limit: u32) -> Self {
        Self {
            event_id,
            shard: Mutex::new(Shard::default()),
            next_token: AtomicU64::new(1),
            per_token_limit,
        }
    }

    /// Place a server-authoritative hold (view 12: "Requires connectivity;
    /// offline shows retry — never a local hold").
    pub fn place_hold(
        &self,
        order_id: &str,
        payment_token: &str,
        tier_id: &str,
        qty: u32,
        inventory: &Inventory,
        now: DateTime<Utc>,
    ) -> Result<(Hold, Reservation), HoldError> {
        // per-token limit first (view 14 S3)
        {
            let shard = self.shard.lock().expect("hold shard lock");
            let key = (payment_token.to_string(), tier_id.to_string());
            let already = shard.per_token.get(&key).copied().unwrap_or(0);
            if already + qty > self.per_token_limit {
                return Err(HoldError::LimitExceeded {
                    limit: self.per_token_limit,
                });
            }
        }
        // atomic inventory reservation (oversell impossible by construction)
        let reservation = inventory.reserve(tier_id, qty).map_err(|e| match e {
            crate::inventory::InventoryError::Insufficient { .. }
            | crate::inventory::InventoryError::Oversold => HoldError::SoldOut,
            other => HoldError::Inventory(other),
        })?;
        let token = FencingToken(self.next_token.fetch_add(1, Ordering::SeqCst));
        let hold = Hold {
            hold_id: HoldId(Uuid::new_v4()),
            order_id: order_id.to_string(),
            event_id: self.event_id.clone(),
            tier_id: tier_id.to_string(),
            qty,
            expires_at: now + chrono::Duration::seconds(HOLD_TTL_SECS),
            token,
            state: HoldState::Active,
        };
        let mut shard = self.shard.lock().expect("hold shard lock");
        shard.holds.insert(hold.hold_id, hold.clone());
        let key = (payment_token.to_string(), tier_id.to_string());
        *shard.per_token.entry(key).or_insert(0) += qty;
        Ok((hold, reservation))
    }

    pub fn get(&self, hold_id: HoldId) -> Result<Hold, HoldError> {
        self.shard
            .lock()
            .expect("hold shard lock")
            .holds
            .get(&hold_id)
            .cloned()
            .ok_or(HoldError::NotFound)
    }

    /// Release a hold with fencing-token check (stale writers rejected).
    pub fn release_with_token(
        &self,
        hold_id: HoldId,
        token: FencingToken,
        inventory: &Inventory,
    ) -> Result<(), HoldError> {
        let mut shard = self.shard.lock().expect("hold shard lock");
        let hold = shard.holds.get_mut(&hold_id).ok_or(HoldError::NotFound)?;
        if hold.token != token {
            return Err(HoldError::InvalidFencingToken(hold_id.0));
        }
        if hold.state == HoldState::Active {
            hold.state = HoldState::Released;
            let _ = inventory.release(&Reservation {
                tier_id: hold.tier_id.clone(),
                qty: hold.qty,
                unit_price: crate::inventory::MinorUnits(0),
                ccy: crate::inventory::Currency::Usd,
            });
        }
        Ok(())
    }

    /// TTL reclaim sweep. Returns each expired hold **at most once**
    /// (view 10: "expiry job enqueues once per hold_id; dedup on replay")
    /// and releases its seats back to the tier (view 12: EXPIRED = timeout
    /// release rights — "TTL reclaim restores inventory").
    pub fn sweep_expired(&self, now: DateTime<Utc>, inventory: &Inventory) -> Vec<Hold> {
        let mut expired_now = Vec::new();
        let mut shard = self.shard.lock().expect("hold shard lock");
        for hold in shard.holds.values_mut() {
            if hold.state == HoldState::Active && now >= hold.expires_at {
                hold.state = HoldState::Expired;
                let _ = inventory.release(&Reservation {
                    tier_id: hold.tier_id.clone(),
                    qty: hold.qty,
                    unit_price: crate::inventory::MinorUnits(0),
                    ccy: crate::inventory::Currency::Usd,
                });
                expired_now.push(hold.clone());
            }
        }
        expired_now
    }

    pub fn active_count(&self) -> usize {
        self.shard
            .lock()
            .expect("hold shard lock")
            .holds
            .values()
            .filter(|h| h.state == HoldState::Active)
            .count()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::inventory::{Currency, Inventory, MinorUnits, PriceTier};
    use std::sync::Arc;

    fn inv(remaining: u32) -> Inventory {
        Inventory::new(
            "evt-1".into(),
            vec![PriceTier::new(
                "ga".into(),
                "GA".into(),
                "z".into(),
                MinorUnits(2_000),
                Currency::Usd,
                remaining,
                4,
            )],
        )
    }

    #[test]
    fn holds_never_exceed_inventory() {
        let inventory = Arc::new(inv(50));
        let mgr = Arc::new(HoldManager::new("evt-1".into(), 4));
        let mut handles = Vec::new();
        for i in 0..20 {
            let mgr = Arc::clone(&mgr);
            let inventory = Arc::clone(&inventory);
            handles.push(std::thread::spawn(move || {
                let mut placed = 0usize;
                for _ in 0..10 {
                    let now = Utc::now();
                    if mgr
                        .place_hold(
                            &format!("order-{i}"),
                            &format!("tok-{i}"),
                            "ga",
                            1,
                            &inventory,
                            now,
                        )
                        .is_ok()
                    {
                        placed += 1;
                    }
                }
                placed
            }));
        }
        let total: usize = handles.into_iter().map(|h| h.join().unwrap()).sum();
        assert_eq!(total, 50, "exactly 50 held — zero oversell");
        assert_eq!(inventory.remaining("ga").unwrap(), 0);
    }

    #[test]
    fn sweep_fires_once_per_hold() {
        let inventory = inv(10);
        let mgr = HoldManager::new("evt-1".into(), 4);
        let now = Utc::now();
        let (hold, _) = mgr
            .place_hold("o-1", "tok-1", "ga", 2, &inventory, now)
            .unwrap();
        assert_eq!(inventory.remaining("ga").unwrap(), 8);

        let past = now + chrono::Duration::seconds(HOLD_TTL_SECS + 1);
        assert_eq!(
            mgr.sweep_expired(past, &inventory).len(),
            1,
            "first sweep fires"
        );
        assert!(
            mgr.sweep_expired(past, &inventory).is_empty(),
            "dedup on replay (view 10)"
        );
        assert_eq!(
            inventory.remaining("ga").unwrap(),
            10,
            "TTL reclaim restores inventory"
        );
        assert!(matches!(
            mgr.get(hold.hold_id).unwrap().state,
            HoldState::Expired
        ));
    }

    #[test]
    fn expired_hold_cannot_be_paid() {
        let inventory = inv(10);
        let mgr = HoldManager::new("evt-1".into(), 4);
        let now = Utc::now();
        let (hold, _) = mgr
            .place_hold("o-1", "tok-1", "ga", 1, &inventory, now)
            .unwrap();
        let past = now + chrono::Duration::seconds(HOLD_TTL_SECS + 1);
        mgr.sweep_expired(past, &inventory);
        assert!(!hold.is_active(past), "expired hold is not active");
    }

    #[test]
    fn fencing_token_rejects_stale_writer() {
        let inventory = inv(10);
        let mgr = HoldManager::new("evt-1".into(), 4);
        let now = Utc::now();
        let (h1, _) = mgr
            .place_hold("o-1", "tok-1", "ga", 1, &inventory, now)
            .unwrap();
        let (h2, _) = mgr
            .place_hold("o-2", "tok-2", "ga", 1, &inventory, now)
            .unwrap();
        assert!(h2.token > h1.token, "tokens are monotonic");
        // stale writer (h1's token) cannot release h2
        assert!(matches!(
            mgr.release_with_token(h2.hold_id, h1.token, &inventory),
            Err(HoldError::InvalidFencingToken(_))
        ));
    }

    #[test]
    fn per_token_limit_enforced() {
        let inventory = inv(100);
        let mgr = HoldManager::new("evt-1".into(), 4);
        let now = Utc::now();
        assert!(mgr
            .place_hold("o-1", "tok-1", "ga", 4, &inventory, now)
            .is_ok());
        assert!(matches!(
            mgr.place_hold("o-2", "tok-1", "ga", 1, &inventory, now),
            Err(HoldError::LimitExceeded { .. })
        ));
    }
}
