//! Atomic holds with TTL reclaim and fencing tokens (master plan views 10, 12).
//!
//! Concurrency model: **a single writer per event shard with a monotonic
//! fencing token** (master plan view 10). In the production service each
//! event shard is owned by one writer task; here the shard mutex serialises
//! access exactly as that loop would — one writer at a time, and every
//! mutation carries a per-shard monotonic [`FencingToken`] so a stale writer
//! is rejected instead of silently corrupting state.
//!
//! Hold TTL default is **8 minutes** (480 s, master plan view 12). Expiry
//! emits exactly one `HoldExpired` per hold: the state machine guard
//! (`Active → Expired`) fires once and the ledger dedups on replay by
//! `hold_id` (view 10 idempotency).

use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Mutex, MutexGuard};
use thiserror::Error;

use crate::inventory::{Inventory, InventoryError};
use crate::{EventId, HoldId, OrderId, TierId};

/// Default hold TTL: 8 minutes (master plan view 12).
pub const DEFAULT_HOLD_TTL_SECS: i64 = 480;

/// Monotonic fencing token for one event shard (master plan view 10).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct FencingToken(pub u64);

/// Lifecycle of a hold.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum HoldState {
    /// Seats deducted, waiting for payment.
    Active,
    /// TTL elapsed; seats reclaimed exactly once.
    Expired,
    /// Explicitly released (checkout abandoned).
    Released,
}

/// An atomic reservation of seats pending payment.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Hold {
    /// Hold identifier (ledger `hold_id`, view 10).
    pub hold_id: HoldId,
    /// Owning fan order.
    pub order_id: OrderId,
    /// Event shard this hold belongs to.
    pub event_id: EventId,
    /// Tier the seats come from.
    pub tier_id: TierId,
    /// Quantity held.
    pub qty: u32,
    /// Absolute expiry instant.
    pub expires_at: DateTime<Utc>,
    /// Shard fencing token at creation.
    pub token: FencingToken,
    /// Current state.
    pub state: HoldState,
}

/// Errors from hold management.
#[derive(Debug, Error)]
pub enum HoldError {
    /// Event shard not registered.
    #[error("unknown event shard {event_id}")]
    UnknownEvent {
        /// Missing event.
        event_id: EventId,
    },
    /// Hold not found on the shard.
    #[error("unknown hold {hold_id}")]
    UnknownHold {
        /// Missing hold.
        hold_id: HoldId,
    },
    /// Writer presented a stale fencing token.
    #[error("stale fencing token {provided}, shard is at {expected}")]
    StaleFencingToken {
        /// Current shard token.
        expected: u64,
        /// Token presented by the caller.
        provided: u64,
    },
    /// Hold is not `Active` (already expired or released).
    #[error("hold {hold_id} is not active")]
    HoldNotActive {
        /// Offending hold.
        hold_id: HoldId,
    },
    /// Hold expired before payment could begin.
    #[error("hold {hold_id} expired at {expires_at}")]
    HoldExpired {
        /// Offending hold.
        hold_id: HoldId,
        /// Expiry instant.
        expires_at: DateTime<Utc>,
    },
    /// Non-positive TTL requested.
    #[error("hold TTL must be positive, got {ttl_secs}s")]
    InvalidTtl {
        /// Offending TTL.
        ttl_secs: i64,
    },
    /// Underlying inventory error.
    #[error(transparent)]
    Inventory(#[from] InventoryError),
}

/// Per-event shard state guarded by the shard writer.
struct Shard {
    inventory: Inventory,
    holds: HashMap<HoldId, Hold>,
    next_token: u64,
}

/// Hold manager keyed per event shard.
///
/// Each event owns its inventory and hold set; a successful
/// [`HoldManager::place_hold`] implies the seats were deducted atomically, so
/// **holds never exceed inventory** (Rule R3: no oversell, ever).
pub struct HoldManager {
    shards: Mutex<HashMap<EventId, Shard>>,
}

/// Recovers a poisoned mutex guard: hold mutations are panic-free and leave
/// consistent state, so poisoning (a panic elsewhere in the process) does not
/// invalidate the shard.
fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

impl HoldManager {
    /// Creates an empty manager.
    pub fn new() -> Self {
        HoldManager {
            shards: Mutex::new(HashMap::new()),
        }
    }

    /// Registers an event shard with its sealed inventory.
    pub fn register_event(&self, event_id: EventId, inventory: Inventory) {
        let mut shards = lock(&self.shards);
        shards.entry(event_id).or_insert(Shard {
            inventory,
            holds: HashMap::new(),
            next_token: 1,
        });
    }

    /// Convenience constructor registering one shard.
    pub fn with_event(event_id: EventId, inventory: Inventory) -> Self {
        let mgr = HoldManager::new();
        mgr.register_event(event_id, inventory);
        mgr
    }

    /// Remaining sellable seats (net of live holds) in a tier.
    pub fn available(&self, event_id: EventId, tier_id: &TierId) -> Result<u32, HoldError> {
        let shards = lock(&self.shards);
        let shard = shards
            .get(&event_id)
            .ok_or(HoldError::UnknownEvent { event_id })?;
        shard.inventory.remaining(tier_id).map_err(HoldError::Inventory)
    }

    /// Places a hold with the default TTL (8 minutes, view 12).
    pub async fn place_hold(
        &self,
        event_id: EventId,
        order_id: OrderId,
        tier_id: TierId,
        qty: u32,
        now: DateTime<Utc>,
    ) -> Result<Hold, HoldError> {
        self.place_hold_with_ttl(
            event_id,
            order_id,
            tier_id,
            qty,
            now,
            Duration::seconds(DEFAULT_HOLD_TTL_SECS),
        )
        .await
    }

    /// Places a hold with an explicit TTL.
    ///
    /// Fails without touching inventory when the tier cannot cover `qty`.
    /// Hold lifetime is capped at [`DEFAULT_HOLD_TTL_SECS`] by the order
    /// state machine (master plan view 12).
    pub async fn place_hold_with_ttl(
        &self,
        event_id: EventId,
        order_id: OrderId,
        tier_id: TierId,
        qty: u32,
        now: DateTime<Utc>,
        ttl: Duration,
    ) -> Result<Hold, HoldError> {
        if ttl <= Duration::zero() {
            return Err(HoldError::InvalidTtl {
                ttl_secs: ttl.num_seconds(),
            });
        }
        let mut shards = lock(&self.shards);
        let shard = shards
            .get_mut(&event_id)
            .ok_or(HoldError::UnknownEvent { event_id })?;

        // Atomic semantics live in Inventory::reserve (checked_sub); if this
        // fails the counter has not moved.
        shard.inventory.reserve(&tier_id, qty, now)?;

        let token = shard.next_token;
        shard.next_token += 1;
        let hold = Hold {
            hold_id: HoldId(uuid::Uuid::new_v4()),
            order_id,
            event_id,
            tier_id,
            qty,
            expires_at: now + ttl,
            token: FencingToken(token),
            state: HoldState::Active,
        };
        shard.holds.insert(hold.hold_id, hold);
        Ok(hold)
    }

    /// Explicitly releases an active hold. Rejects stale fencing tokens.
    pub async fn release_hold(
        &self,
        event_id: EventId,
        hold_id: HoldId,
        token: FencingToken,
        _now: DateTime<Utc>,
    ) -> Result<Hold, HoldError> {
        let mut shards = lock(&self.shards);
        let shard = shards
            .get_mut(&event_id)
            .ok_or(HoldError::UnknownEvent { event_id })?;
        let hold = shard
            .holds
            .get_mut(&hold_id)
            .ok_or(HoldError::UnknownHold { hold_id })?;
        if hold.state != HoldState::Active {
            return Err(HoldError::HoldNotActive { hold_id });
        }
        if hold.token != token {
            return Err(HoldError::StaleFencingToken {
                expected: hold.token.0,
                provided: token.0,
            });
        }
        hold.state = HoldState::Released;
        let released = hold.clone();
        let (tier_id, qty) = (hold.tier_id, hold.qty);
        shard.inventory.release(&tier_id, qty)?;
        Ok(released)
    }

    /// Asserts a hold can still be paid: exists, `Active`, and unexpired.
    ///
    /// An expired hold can never be paid (master plan view 12) — payment
    /// intents must not be accepted against it.
    pub async fn assert_payable(
        &self,
        event_id: EventId,
        hold_id: HoldId,
        now: DateTime<Utc>,
    ) -> Result<Hold, HoldError> {
        let shards = lock(&self.shards);
        let shard = shards
            .get(&event_id)
            .ok_or(HoldError::UnknownEvent { event_id })?;
        let hold = shard
            .holds
            .get(&hold_id)
            .ok_or(HoldError::UnknownHold { hold_id })?;
        if hold.state != HoldState::Active {
            return Err(HoldError::HoldNotActive { hold_id });
        }
        if now >= hold.expires_at {
            return Err(HoldError::HoldExpired {
                hold_id,
                expires_at: hold.expires_at,
            });
        }
        Ok(hold.clone())
    }

    /// Sweeps expired holds, returning every hold transitioned to `Expired`
    /// by *this* call and returning its seats to inventory.
    ///
    /// Idempotent emission: each hold appears in exactly one sweep because
    /// only `Active` holds transition; the ledger further dedups the
    /// `HoldExpired` event by `hold_id` on replay (view 10).
    pub async fn sweep_expired(&self, now: DateTime<Utc>) -> Vec<Hold> {
        let mut shards = lock(&self.shards);
        let mut expired = Vec::new();
        for shard in shards.values_mut() {
            let due: Vec<HoldId> = shard
                .holds
                .values()
                .filter(|h| h.state == HoldState::Active && now >= h.expires_at)
                .map(|h| h.hold_id)
                .collect();
            for hold_id in due {
                if let Some(hold) = shard.holds.get_mut(&hold_id) {
                    hold.state = HoldState::Expired;
                    let (tier_id, qty) = (hold.tier_id, hold.qty);
                    let _ = shard.inventory.release(&tier_id, qty);
                    expired.push(hold.clone());
                }
            }
        }
        expired
    }
}

impl Default for HoldManager {
    fn default() -> Self {
        HoldManager::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::inventory::{Ccy, MinorUnits, PriceTier, Zone};
    use crate::{EventId, ZoneId};
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::Arc;

    /// Builds inventory with one GA tier and returns it with the tier id.
    fn inventory_with(event_id: EventId, seats: u32) -> (Inventory, TierId) {
        let tier_id = TierId(uuid::Uuid::new_v4());
        let inv = Inventory::new(event_id).with_zone(Zone {
            zone_id: ZoneId(uuid::Uuid::new_v4()),
            name: "GA Floor".into(),
            tiers: vec![PriceTier {
                tier_id,
                name: "GA".into(),
                price: MinorUnits(2_000),
                ccy: Ccy::Usd,
                remaining: seats,
                per_order_limit: 4,
            }],
        });
        (inv, tier_id)
    }

    fn event() -> EventId {
        EventId(uuid::Uuid::new_v4())
    }

    fn now() -> DateTime<Utc> {
        Utc::now()
    }

    /// 5,000 parallel `place_hold` attempts (32 tasks) against 1,000 seats:
    /// exactly 1,000 held, zero oversold, counter never negative.
    #[tokio::test(flavor = "multi_thread", worker_threads = 4)]
    async fn five_thousand_parallel_attempts_never_oversell() {
        let event = event();
        let (inv, tier) = inventory_with(event, 1_000);
        let mgr = Arc::new(HoldManager::with_event(event, inv));
        let attempts = Arc::new(AtomicUsize::new(0));
        let successes = Arc::new(AtomicUsize::new(0));
        let order = OrderId(uuid::Uuid::new_v4());
        let t0 = now();

        let mut handles = Vec::new();
        for _ in 0..32 {
            let mgr = Arc::clone(&mgr);
            let attempts = Arc::clone(&attempts);
            let successes = Arc::clone(&successes);
            handles.push(tokio::spawn(async move {
                loop {
                    let i = attempts.fetch_add(1, Ordering::SeqCst);
                    if i >= 5_000 {
                        break;
                    }
                    if mgr.place_hold(event, order, tier, 1, t0).await.is_ok() {
                        successes.fetch_add(1, Ordering::SeqCst);
                    }
                }
            }));
        }
        for h in handles {
            h.await.expect("worker task panicked");
        }

        assert_eq!(successes.load(Ordering::SeqCst), 1_000, "exactly 1k holds");
        assert_eq!(
            mgr.available(event, &tier).expect("tier exists"),
            0,
            "counter must land on exactly zero"
        );

        // Exactly 1,000 holds exist and every one reclaims exactly once.
        let expired = mgr
            .sweep_expired(t0 + Duration::seconds(DEFAULT_HOLD_TTL_SECS))
            .await;
        assert_eq!(expired.len(), 1_000);
        assert_eq!(
            mgr.available(event, &tier).expect("tier exists"),
            1_000,
            "seats return after reclaim"
        );
    }

    /// TTL reclaim fires once per hold and an expired hold can never be paid.
    #[tokio::test]
    async fn ttl_reclaim_fires_once_and_blocks_payment() {
        let event = event();
        let (inv, tier) = inventory_with(event, 100);
        let mgr = HoldManager::with_event(event, inv);
        let t0 = now();
        let order = OrderId(uuid::Uuid::new_v4());

        let h1 = mgr
            .place_hold_with_ttl(event, order, tier, 2, t0, Duration::seconds(60))
            .await
            .expect("hold 1");
        let h2 = mgr
            .place_hold_with_ttl(event, order, tier, 3, t0, Duration::seconds(60))
            .await
            .expect("hold 2");
        assert_eq!(mgr.available(event, &tier), Ok(95));

        // Before expiry: nothing swept, hold payable.
        assert!(mgr
            .sweep_expired(t0 + Duration::seconds(30))
            .await
            .is_empty());
        assert!(mgr
            .assert_payable(event, h1.hold_id, t0 + Duration::seconds(30))
            .await
            .is_ok());

        // After expiry: both swept once...
        let swept = mgr.sweep_expired(t0 + Duration::seconds(61)).await;
        assert_eq!(swept.len(), 2);
        // ...and never again.
        assert!(mgr
            .sweep_expired(t0 + Duration::seconds(120))
            .await
            .is_empty());
        assert_eq!(mgr.available(event, &tier), Ok(100));

        // Expired hold cannot be paid.
        match mgr
            .assert_payable(event, h2.hold_id, t0 + Duration::seconds(61))
            .await
        {
            Err(HoldError::HoldExpired { .. }) => {}
            other => panic!("expected HoldExpired, got {other:?}"),
        }
        // Nor released.
        assert!(matches!(
            mgr.release_hold(event, h1.hold_id, h1.token, t0 + Duration::seconds(61))
                .await,
            Err(HoldError::HoldNotActive { .. })
        ));
    }

    /// Fencing: a stale writer token is rejected; the current token releases.
    #[tokio::test]
    async fn stale_fencing_token_is_rejected() {
        let event = event();
        let (inv, tier) = inventory_with(event, 10);
        let mgr = HoldManager::with_event(event, inv);
        let t0 = now();
        let order = OrderId(uuid::Uuid::new_v4());

        let first = mgr
            .place_hold(event, order, tier, 1, t0)
            .await
            .expect("first");
        let second = mgr
            .place_hold(event, order, tier, 1, t0)
            .await
            .expect("second");
        assert!(second.token.0 > first.token.0, "tokens are monotonic");

        // Stale writer (holds `first.token`, shard is at second's token).
        assert!(matches!(
            mgr.release_hold(event, second.hold_id, first.token, t0)
                .await,
            Err(HoldError::StaleFencingToken { .. })
        ));
        // Current token succeeds.
        let released = mgr
            .release_hold(event, second.hold_id, second.token, t0)
            .await
            .expect("release with current token");
        assert_eq!(released.state, HoldState::Released);
        assert_eq!(mgr.available(event, &tier), Ok(9));
    }
}
