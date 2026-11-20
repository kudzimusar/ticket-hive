//! Fan-journey order state machine — one machine, every channel
//! (master plan view 12; blueprint view 32).
//!
//! | State | Entry | Exit | TTL |
//! | --- | --- | --- | --- |
//! | NEW | order intent + correlation ID created | → HELD when inventory reserved | session-scoped, minutes |
//! | HELD | inventory reserved (strict event authority) | → PAYMENT_PENDING on accepted PSP intent | 8 min; captcha-gated |
//! | PAYMENT_PENDING | PSP acknowledged; admission not yet valid | → PAID/ISSUED on signed webhook + commit | 30 min (delayed mobile money) |
//! | PAID/ISSUED | signed webhook + ledger and inventory commit (atomic) | terminal — pass issued | refund → REVERSED via explicit policy |
//! | REVERSED / EXPIRED | refund or timeout release rights | terminal | no duplicate consumption |
//!
//! CONTROL (view 12): cross-channel recovery must not create duplicate payment
//! capture or duplicate inventory consumption — duplicate commits dedupe to
//! exactly one economic event (see `TransitionAck::DuplicateIgnored`).

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use thiserror::Error;
use uuid::Uuid;

pub const PAYMENT_PENDING_TTL_SECS: i64 = 1_800; // 30 min (view 12)

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub enum OrderState {
    New,
    Held,
    PaymentPending,
    PaidIssued,
    Reversed,
    Expired,
}

impl OrderState {
    pub fn terminal(&self) -> bool {
        matches!(
            self,
            OrderState::PaidIssued | OrderState::Reversed | OrderState::Expired
        )
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub enum OrderEvent {
    /// Inventory reserved (NEW → HELD).
    InventoryReserved,
    /// PSP intent accepted (HELD → PAYMENT_PENDING).
    PspIntentAccepted,
    /// Signed webhook verified + ledger/inventory committed atomically
    /// (PAYMENT_PENDING → PAID/ISSUED).
    SignedWebhookCommit,
    /// PSP declined / timed out — returns to HELD if the hold is still
    /// alive, else EXPIRED (view 12 failure path).
    Declined { hold_alive: bool },
    /// Hold TTL expiry reclaims inventory (HELD → EXPIRED).
    HoldExpired,
    /// Payment TTL expiry (PAYMENT_PENDING → EXPIRED).
    TtlExpired,
    /// Explicit refund policy (PAID/ISSUED → REVERSED).
    RefundPolicy,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Order {
    pub order_id: String,
    pub correlation_id: String,
    pub state: OrderState,
    pub hold_id: Option<Uuid>,
    /// HELD-state expiry (8 min from hold placement).
    pub hold_expires_at: Option<DateTime<Utc>>,
    /// PAYMENT_PENDING expiry (30 min from intent acceptance).
    pub payment_expires_at: Option<DateTime<Utc>>,
}

impl Order {
    pub fn new() -> Self {
        Self {
            order_id: format!("ord_{}", Uuid::new_v4().simple()),
            correlation_id: format!("corr_{}", Uuid::new_v4().simple()),
            state: OrderState::New,
            hold_id: None,
            hold_expires_at: None,
            payment_expires_at: None,
        }
    }
}

impl Default for Order {
    fn default() -> Self {
        Self::new()
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub enum TransitionAck {
    Applied,
    /// Duplicate webhook/capture on a terminal order — deduped, exactly one
    /// economic event ever lands (view 12 CONTROL; view 16 CHAOS).
    DuplicateIgnored,
}

#[derive(Debug, Error, PartialEq, Eq)]
pub enum TransitionError {
    #[error("illegal transition {from:?} on {event:?}")]
    Illegal {
        from: OrderState,
        event: &'static str,
    },
    #[error("ttl expired at {0}")]
    TtlExpired(DateTime<Utc>),
}

pub struct OrderMachine;

impl OrderMachine {
    /// Apply one event. Every channel (web/PWA, box office, WhatsApp/USSD,
    /// native) drives this same machine — no channel-local state.
    pub fn transition(
        &self,
        order: &mut Order,
        event: OrderEvent,
        now: DateTime<Utc>,
    ) -> Result<TransitionAck, TransitionError> {
        use OrderEvent as E;
        use OrderState as S;
        match (&event, order.state) {
            (E::InventoryReserved, S::New) => {
                order.state = S::Held;
                order.hold_expires_at = Some(now + chrono::Duration::seconds(480));
                Ok(TransitionAck::Applied)
            }
            (E::PspIntentAccepted, S::Held) => {
                // hold must still be alive to attach a live intent
                if let Some(expiry) = order.hold_expires_at {
                    if now >= expiry {
                        return Err(TransitionError::TtlExpired(expiry));
                    }
                }
                order.state = S::PaymentPending;
                order.payment_expires_at =
                    Some(now + chrono::Duration::seconds(PAYMENT_PENDING_TTL_SECS));
                Ok(TransitionAck::Applied)
            }
            (E::SignedWebhookCommit, S::PaymentPending) => {
                if let Some(expiry) = order.payment_expires_at {
                    if now >= expiry {
                        return Err(TransitionError::TtlExpired(expiry));
                    }
                }
                order.state = S::PaidIssued;
                Ok(TransitionAck::Applied)
            }
            // duplicate commit on the terminal state — the recovery suite
            // replays every failure path against this invariant (view 12)
            (E::SignedWebhookCommit, S::PaidIssued) => Ok(TransitionAck::DuplicateIgnored),
            (E::Declined { hold_alive }, S::PaymentPending) => {
                order.state = if *hold_alive { S::Held } else { S::Expired };
                Ok(TransitionAck::Applied)
            }
            (E::HoldExpired, S::Held) | (E::TtlExpired, S::Held) => {
                order.state = S::Expired;
                Ok(TransitionAck::Applied)
            }
            (E::TtlExpired, S::PaymentPending) => {
                order.state = S::Expired;
                Ok(TransitionAck::Applied)
            }
            (E::RefundPolicy, S::PaidIssued) => {
                order.state = S::Reversed;
                Ok(TransitionAck::Applied)
            }
            (other_event, from) => Err(TransitionError::Illegal {
                from,
                event: event_name(other_event),
            }),
        }
    }
}

fn event_name(event: &OrderEvent) -> &'static str {
    match event {
        OrderEvent::InventoryReserved => "InventoryReserved",
        OrderEvent::PspIntentAccepted => "PspIntentAccepted",
        OrderEvent::SignedWebhookCommit => "SignedWebhookCommit",
        OrderEvent::Declined { .. } => "Declined",
        OrderEvent::HoldExpired => "HoldExpired",
        OrderEvent::TtlExpired => "TtlExpired",
        OrderEvent::RefundPolicy => "RefundPolicy",
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Duration;

    #[test]
    fn happy_path() {
        let mut order = Order::new();
        let now = Utc::now();
        let m = OrderMachine;
        assert_eq!(
            m.transition(&mut order, OrderEvent::InventoryReserved, now),
            Ok(TransitionAck::Applied)
        );
        assert_eq!(order.state, OrderState::Held);
        assert_eq!(
            m.transition(&mut order, OrderEvent::PspIntentAccepted, now),
            Ok(TransitionAck::Applied)
        );
        assert_eq!(order.state, OrderState::PaymentPending);
        assert_eq!(
            m.transition(&mut order, OrderEvent::SignedWebhookCommit, now),
            Ok(TransitionAck::Applied)
        );
        assert_eq!(order.state, OrderState::PaidIssued);
        assert!(order.state.terminal());
    }

    #[test]
    fn decline_while_hold_alive_returns_to_held() {
        let mut order = Order::new();
        let now = Utc::now();
        let m = OrderMachine;
        m.transition(&mut order, OrderEvent::InventoryReserved, now)
            .unwrap();
        m.transition(&mut order, OrderEvent::PspIntentAccepted, now)
            .unwrap();
        m.transition(&mut order, OrderEvent::Declined { hold_alive: true }, now)
            .unwrap();
        assert_eq!(order.state, OrderState::Held);
    }

    #[test]
    fn decline_after_hold_expiry_expires() {
        let mut order = Order::new();
        let now = Utc::now();
        let m = OrderMachine;
        m.transition(&mut order, OrderEvent::InventoryReserved, now)
            .unwrap();
        m.transition(&mut order, OrderEvent::PspIntentAccepted, now)
            .unwrap();
        m.transition(&mut order, OrderEvent::Declined { hold_alive: false }, now)
            .unwrap();
        assert_eq!(
            order.state,
            OrderState::Expired,
            "view 12: decline/timeout → HELD if alive, else EXPIRED"
        );
    }

    #[test]
    fn duplicate_webhook_deduped_on_terminal() {
        let mut order = Order::new();
        let now = Utc::now();
        let m = OrderMachine;
        m.transition(&mut order, OrderEvent::InventoryReserved, now)
            .unwrap();
        m.transition(&mut order, OrderEvent::PspIntentAccepted, now)
            .unwrap();
        m.transition(&mut order, OrderEvent::SignedWebhookCommit, now)
            .unwrap();
        assert_eq!(
            m.transition(&mut order, OrderEvent::SignedWebhookCommit, now),
            Ok(TransitionAck::DuplicateIgnored),
            "replayed callback yields exactly one ledger entry (view 14 S4)"
        );
    }

    #[test]
    fn expired_hold_cannot_accept_intent() {
        let mut order = Order::new();
        let now = Utc::now();
        let m = OrderMachine;
        m.transition(&mut order, OrderEvent::InventoryReserved, now)
            .unwrap();
        let past = now + Duration::seconds(481);
        assert!(matches!(
            m.transition(&mut order, OrderEvent::PspIntentAccepted, past),
            Err(TransitionError::TtlExpired(_))
        ));
    }

    #[test]
    fn refund_reverses_only_from_paid_issued() {
        let mut order = Order::new();
        let now = Utc::now();
        let m = OrderMachine;
        // refund from HELD is illegal
        m.transition(&mut order, OrderEvent::InventoryReserved, now)
            .unwrap();
        assert!(matches!(
            m.transition(&mut order, OrderEvent::RefundPolicy, now),
            Err(TransitionError::Illegal { .. })
        ));
        m.transition(&mut order, OrderEvent::PspIntentAccepted, now)
            .unwrap();
        m.transition(&mut order, OrderEvent::SignedWebhookCommit, now)
            .unwrap();
        m.transition(&mut order, OrderEvent::RefundPolicy, now)
            .unwrap();
        assert_eq!(order.state, OrderState::Reversed);
    }
}
