//! The fan-journey order state machine (master plan view 12).
//!
//! One machine, every channel (PWA, WhatsApp/USSD, box office, native apps).
//! Legal transitions:
//!
//! ```text
//! New ──inventory reserved──▶ Held ──PSP intent accepted──▶ PaymentPending
//!                               │                            │
//!                               │ TTL 8 min (sweep)          ├─ signed webhook + commit
//!                               ▼                            ▼   → PaidIssued (terminal)
//!                             Expired ◀── decline w/ dead hold┤
//!                                                          payment window 30 min
//!                               ▲                            │
//!                               └── hold alive on decline ────┘ (back to Held)
//!
//! PaidIssued ──explicit refund policy──▶ Reversed
//! ```
//!
//! TTLs (view 12): **8 minutes for HELD**, **30 minutes for
//! PAYMENT_PENDING**. `PaidIssued` is terminal except for an explicit refund
//! policy transition to `Reversed`. Duplicate webhooks are deduplicated: a
//! second capture of the same payment against `PaidIssued` is a no-op Ack.

use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use thiserror::Error;

use crate::hold::{HoldId, DEFAULT_HOLD_TTL_SECS};
use crate::{EventId, FanId, OrderId};

/// PAYMENT_PENDING window (view 12): async mobile-money confirmations are
/// honoured as long as they land inside this TTL.
pub const PAYMENT_PENDING_TTL_SECS: i64 = 1_800;

/// HELD window (view 12). Re-exported from the hold module for convenience.
pub use DEFAULT_HOLD_TTL_SECS as HELD_TTL_SECS;

/// Order lifecycle states (view 12).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum OrderState {
    /// Opened, nothing reserved yet.
    New,
    /// Inventory held, TTL 8 minutes.
    Held,
    /// PSP intent accepted; awaiting capture inside 30 minutes.
    PaymentPending,
    /// Signed webhook verified and committed; passes issued. Terminal.
    PaidIssued,
    /// Explicitly refunded after issue.
    Reversed,
    /// TTL elapsed or abandoned.
    Expired,
}

/// Events driving the machine. Timestamps are carried by the event so the
/// machine stays a pure function of (state, event).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum OrderEvent {
    /// Inventory reserved for this order (New → Held).
    InventoryReserved {
        /// Hold backing the order.
        hold_id: HoldId,
        /// Absolute hold expiry.
        hold_expires_at: DateTime<Utc>,
        /// When the reservation happened.
        at: DateTime<Utc>,
    },
    /// PSP payment intent accepted while the hold is alive (Held → PaymentPending).
    PaymentIntentAccepted {
        /// Rail intent reference.
        intent_id: String,
        /// When the intent was accepted.
        at: DateTime<Utc>,
    },
    /// Signed webhook verified and captured (PaymentPending → PaidIssued).
    PaymentCaptured {
        /// Provider payment reference.
        payment_id: String,
        /// Immutable webhook receipt hash (view 10).
        receipt_hash: String,
        /// When the capture was recorded.
        at: DateTime<Utc>,
    },
    /// PSP declined the payment (PaymentPending → Held or Expired).
    PaymentDeclined {
        /// When the decline arrived.
        at: DateTime<Utc>,
    },
    /// Hold TTL reclaim fired (Held → Expired).
    HoldSwept {
        /// When the sweep ran.
        at: DateTime<Utc>,
    },
    /// Payment window elapsed (PaymentPending → Expired).
    PaymentWindowExpired {
        /// When the window expired.
        at: DateTime<Utc>,
    },
    /// Refund settled under an explicit policy (PaidIssued → Reversed).
    RefundSettled {
        /// Provider refund reference.
        refund_id: String,
        /// When the refund settled.
        at: DateTime<Utc>,
    },
}

impl OrderEvent {
    /// Stable event name for logs and history notes.
    pub fn name(&self) -> &'static str {
        match self {
            OrderEvent::InventoryReserved { .. } => "inventory_reserved",
            OrderEvent::PaymentIntentAccepted { .. } => "payment_intent_accepted",
            OrderEvent::PaymentCaptured { .. } => "payment_captured",
            OrderEvent::PaymentDeclined { .. } => "payment_declined",
            OrderEvent::HoldSwept { .. } => "hold_swept",
            OrderEvent::PaymentWindowExpired { .. } => "payment_window_expired",
            OrderEvent::RefundSettled { .. } => "refund_settled",
        }
    }

    fn at(&self) -> DateTime<Utc> {
        match self {
            OrderEvent::InventoryReserved { at, .. }
            | OrderEvent::PaymentIntentAccepted { at, .. }
            | OrderEvent::PaymentCaptured { at, .. }
            | OrderEvent::PaymentDeclined { at }
            | OrderEvent::HoldSwept { at }
            | OrderEvent::PaymentWindowExpired { at }
            | OrderEvent::RefundSettled { at, .. } => *at,
        }
    }
}

/// The hold backing an order.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HoldSlot {
    /// Hold identifier.
    pub hold_id: HoldId,
    /// Absolute expiry of the hold.
    pub expires_at: DateTime<Utc>,
}

/// A verified capture recorded on the order.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CapturedPayment {
    /// Provider payment reference.
    pub payment_id: String,
    /// Immutable webhook receipt hash.
    pub receipt_hash: String,
}

/// One applied transition, kept in the order history (audit trail).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TransitionNote {
    /// State before the transition.
    pub from: OrderState,
    /// State after the transition.
    pub to: OrderState,
    /// Event that caused it.
    pub cause: &'static str,
    /// When it was applied.
    pub at: DateTime<Utc>,
}

/// A fan order with its machine state.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Order {
    /// Order identifier.
    pub order_id: OrderId,
    /// Ticketed event.
    pub event_id: EventId,
    /// Purchasing fan.
    pub fan_id: FanId,
    /// Current state.
    pub state: OrderState,
    /// Backing hold, if any.
    pub hold: Option<HoldSlot>,
    /// Accepted PSP intent, if any.
    pub intent_id: Option<String>,
    /// Capture record once paid.
    pub payment: Option<CapturedPayment>,
    /// Deadline of the HELD window.
    pub held_deadline: Option<DateTime<Utc>>,
    /// Deadline of the PAYMENT_PENDING window.
    pub payment_deadline: Option<DateTime<Utc>>,
    /// Applied transitions, oldest first.
    pub history: Vec<TransitionNote>,
}

/// Illegal or malformed machine inputs.
#[derive(Debug, Error)]
pub enum TransitionError {
    /// The transition is not legal from this state.
    #[error("illegal transition from {from:?} on {event}")]
    IllegalTransition {
        /// Current state.
        from: OrderState,
        /// Rejected event name.
        event: &'static str,
    },
    /// The hold backing the order is already dead.
    #[error("hold expired at {deadline}")]
    HoldExpired {
        /// Hold deadline that was missed.
        deadline: DateTime<Utc>,
    },
    /// Hold lifetime exceeds the 8-minute cap (view 12).
    #[error("hold TTL {requested_secs}s exceeds cap {max_secs}s")]
    HoldTtlExceeded {
        /// Maximum hold TTL.
        max_secs: i64,
        /// Requested TTL.
        requested_secs: i64,
    },
    /// Sweep ran before the hold deadline.
    #[error("hold still active until {deadline}")]
    HoldStillActive {
        /// Hold deadline.
        deadline: DateTime<Utc>,
    },
    /// Payment window expiry claimed before the deadline.
    #[error("payment window still open until {deadline}")]
    PaymentWindowStillOpen {
        /// Payment deadline.
        deadline: DateTime<Utc>,
    },
    /// A different payment id arrived for an already-captured order.
    #[error("duplicate payment for order: captured {existing}, incoming {incoming}")]
    DuplicatePayment {
        /// Payment already captured.
        existing: String,
        /// Conflicting incoming payment.
        incoming: String,
    },
}

/// The fan-journey state machine: a pure validator, one instance per service.
pub struct OrderMachine;

impl OrderMachine {
    /// Opens a new order in state `New`.
    pub fn open(order_id: OrderId, event_id: EventId, fan_id: FanId) -> Order {
        Order {
            order_id,
            event_id,
            fan_id,
            state: OrderState::New,
            hold: None,
            intent_id: None,
            payment: None,
            held_deadline: None,
            payment_deadline: None,
            history: Vec::new(),
        }
    }

    /// Applies `event`, returning the advanced order or an error. Rejected
    /// events never mutate the order.
    pub fn transition(order: Order, event: OrderEvent) -> Result<Order, TransitionError> {
        let mut order = order;
        let at = event.at();
        let from = order.state;

        let to = match (&order.state, &event) {
            // New → Held on inventory reserved (hold TTL capped at 8 min).
            (OrderState::New, OrderEvent::InventoryReserved { hold_id, hold_expires_at, .. }) => {
                if hold_expires_at <= &at {
                    return Err(TransitionError::HoldExpired {
                        deadline: *hold_expires_at,
                    });
                }
                let requested = (*hold_expires_at - at).num_seconds();
                if requested > DEFAULT_HOLD_TTL_SECS {
                    return Err(TransitionError::HoldTtlExceeded {
                        max_secs: DEFAULT_HOLD_TTL_SECS,
                        requested_secs: requested,
                    });
                }
                order.hold = Some(HoldSlot {
                    hold_id: *hold_id,
                    expires_at: *hold_expires_at,
                });
                order.held_deadline = Some(*hold_expires_at);
                OrderState::Held
            }

            // Held → PaymentPending on accepted PSP intent, hold still alive.
            (OrderState::Held, OrderEvent::PaymentIntentAccepted { intent_id, at }) => {
                let deadline = order.held_deadline.ok_or(TransitionError::IllegalTransition {
                    from,
                    event: event.name(),
                })?;
                if at >= &deadline {
                    return Err(TransitionError::HoldExpired { deadline });
                }
                order.intent_id = Some(intent_id.clone());
                order.payment_deadline = Some(*at + Duration::seconds(PAYMENT_PENDING_TTL_SECS));
                OrderState::PaymentPending
            }

            // PaymentPending → PaidIssued on signed webhook + commit.
            (OrderState::PaymentPending, OrderEvent::PaymentCaptured { payment_id, receipt_hash, .. }) => {
                order.payment = Some(CapturedPayment {
                    payment_id: payment_id.clone(),
                    receipt_hash: receipt_hash.clone(),
                });
                OrderState::PaidIssued
            }

            // Duplicate webhook dedup: second capture on PaidIssued with the
            // same payment id is a no-op Ack; a different id is an error.
            (OrderState::PaidIssued, OrderEvent::PaymentCaptured { payment_id, .. }) => {
                match &order.payment {
                    Some(existing) if existing.payment_id == *payment_id => {
                        return Ok(order); // no-op Ack
                    }
                    Some(existing) => {
                        return Err(TransitionError::DuplicatePayment {
                            existing: existing.payment_id.clone(),
                            incoming: payment_id.clone(),
                        })
                    }
                    None => {
                        return Err(TransitionError::IllegalTransition {
                            from,
                            event: event.name(),
                        })
                    }
                }
            }

            // PaymentPending → Held if the hold is alive on decline, else Expired.
            (OrderState::PaymentPending, OrderEvent::PaymentDeclined { .. }) => {
                let hold_alive = order
                    .held_deadline
                    .map(|deadline| at < deadline)
                    .unwrap_or(false);
                if hold_alive {
                    order.intent_id = None;
                    order.payment_deadline = None;
                    OrderState::Held
                } else {
                    OrderState::Expired
                }
            }

            // Held → Expired on TTL reclaim (only at/after the deadline).
            (OrderState::Held, OrderEvent::HoldSwept { .. }) => {
                let deadline = order.held_deadline.ok_or(TransitionError::IllegalTransition {
                    from,
                    event: event.name(),
                })?;
                if at < deadline {
                    return Err(TransitionError::HoldStillActive { deadline });
                }
                order.hold = None;
                OrderState::Expired
            }

            // PaymentPending → Expired when the 30-minute window elapses.
            (OrderState::PaymentPending, OrderEvent::PaymentWindowExpired { .. }) => {
                let deadline = order
                    .payment_deadline
                    .ok_or(TransitionError::IllegalTransition {
                        from,
                        event: event.name(),
                    })?;
                if at < deadline {
                    return Err(TransitionError::PaymentWindowStillOpen { deadline });
                }
                OrderState::Expired
            }

            // PaidIssued → Reversed via explicit refund policy.
            (OrderState::PaidIssued, OrderEvent::RefundSettled { .. }) => OrderState::Reversed,

            // Everything else is illegal (including events on terminal states).
            _ => {
                return Err(TransitionError::IllegalTransition {
                    from,
                    event: event.name(),
                })
            }
        };

        order.history.push(TransitionNote {
            from,
            to,
            cause: event.name(),
            at,
        });
        order.state = to;
        Ok(order)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{EventId, FanId, HoldId, OrderId};

    fn at(secs: i64) -> DateTime<Utc> {
        Utc.timestamp_opt(1_760_000_000 + secs, 0).unwrap()
    }

    fn order() -> Order {
        OrderMachine::open(
            OrderId(uuid::Uuid::new_v4()),
            EventId(uuid::Uuid::new_v4()),
            FanId(uuid::Uuid::new_v4()),
        )
    }

    fn held_order() -> Order {
        let o = order();
        OrderMachine::transition(
            o,
            OrderEvent::InventoryReserved {
                hold_id: HoldId(uuid::Uuid::new_v4()),
                hold_expires_at: at(480),
                at: at(0),
            },
        )
        .expect("reserve")
    }

    fn pending_order() -> Order {
        let o = held_order();
        OrderMachine::transition(
            o,
            OrderEvent::PaymentIntentAccepted {
                intent_id: "pi_test_1".into(),
                at: at(60),
            },
        )
        .expect("intent accepted")
    }

    fn paid_order() -> Order {
        let o = pending_order();
        OrderMachine::transition(
            o,
            OrderEvent::PaymentCaptured {
                payment_id: "pay_1".into(),
                receipt_hash: "a1b2c3".into(),
                at: at(120),
            },
        )
        .expect("captured")
    }

    #[test]
    fn happy_path_new_to_paid_issued() {
        let o = paid_order();
        assert_eq!(o.state, OrderState::PaidIssued);
        assert_eq!(o.payment.as_ref().map(|p| p.payment_id.as_str()), Some("pay_1"));
        assert_eq!(o.history.len(), 3);
        // 30-minute payment window anchored at intent acceptance.
        assert_eq!(
            o.payment_deadline.map(|d| d.timestamp()),
            Some(at(60).timestamp() + PAYMENT_PENDING_TTL_SECS)
        );
    }

    #[test]
    fn duplicate_capture_is_a_noop_ack() {
        let o = paid_order();
        let history_len = o.history.len();
        let payment = o.payment.clone().expect("captured");

        // Same payment id: no-op Ack — state and history unchanged.
        let replay = OrderMachine::transition(
            o,
            OrderEvent::PaymentCaptured {
                payment_id: payment.payment_id.clone(),
                receipt_hash: "different_receipt_is_ignored".into(),
                at: at(121),
            },
        )
        .expect("duplicate capture acks");
        assert_eq!(replay.state, OrderState::PaidIssued);
        assert_eq!(replay.history.len(), history_len, "no new history entry");

        // A different payment id on the same order is rejected.
        assert!(matches!(
            OrderMachine::transition(
                replay,
                OrderEvent::PaymentCaptured {
                    payment_id: "pay_2".into(),
                    receipt_hash: "d4e5f6".into(),
                    at: at(122),
                },
            ),
            Err(TransitionError::DuplicatePayment { .. })
        ));
    }

    #[test]
    fn decline_with_live_hold_returns_to_held() {
        let o = pending_order();
        let back = OrderMachine::transition(o, OrderEvent::PaymentDeclined { at: at(90) })
            .expect("decline with live hold");
        assert_eq!(back.state, OrderState::Held);
        assert!(back.intent_id.is_none(), "intent cleared on decline");
        assert!(back.payment_deadline.is_none());

        // The fan can retry: a new intent is accepted while the hold lives.
        let retry = OrderMachine::transition(
            back,
            OrderEvent::PaymentIntentAccepted {
                intent_id: "pi_test_2".into(),
                at: at(100),
            },
        )
        .expect("retry intent");
        assert_eq!(retry.state, OrderState::PaymentPending);
    }

    #[test]
    fn decline_with_dead_hold_expires() {
        let o = pending_order();
        // Hold deadline was at 480s; decline arrives after it.
        let dead = OrderMachine::transition(o, OrderEvent::PaymentDeclined { at: at(500) })
            .expect("decline after hold death");
        assert_eq!(dead.state, OrderState::Expired);
    }

    #[test]
    fn expired_hold_cannot_begin_payment() {
        let o = held_order();
        // Hold deadline at 480s; intent arrives after it.
        assert!(matches!(
            OrderMachine::transition(
                o,
                OrderEvent::PaymentIntentAccepted {
                    intent_id: "pi_late".into(),
                    at: at(481),
                },
            ),
            Err(TransitionError::HoldExpired { .. })
        ));
    }

    #[test]
    fn hold_ttl_capped_at_eight_minutes() {
        let o = order();
        assert!(matches!(
            OrderMachine::transition(
                o,
                OrderEvent::InventoryReserved {
                    hold_id: HoldId(uuid::Uuid::new_v4()),
                    hold_expires_at: at(481),
                    at: at(0),
                },
            ),
            Err(TransitionError::HoldTtlExceeded { requested_secs: 481, .. })
        ));
    }

    #[test]
    fn sweep_rejects_premature_and_expires_after_deadline() {
        let o = held_order();
        assert!(matches!(
            OrderMachine::transition(o.clone(), OrderEvent::HoldSwept { at: at(479) }),
            Err(TransitionError::HoldStillActive { .. })
        ));
        let expired = OrderMachine::transition(o, OrderEvent::HoldSwept { at: at(480) })
            .expect("sweep at deadline");
        assert_eq!(expired.state, OrderState::Expired);
        assert!(expired.hold.is_none());
    }

    #[test]
    fn payment_window_expiry_enforced_at_deadline() {
        let o = pending_order(); // window ends at 60 + 1800 = 1860s
        assert!(matches!(
            OrderMachine::transition(o.clone(), OrderEvent::PaymentWindowExpired { at: at(1_859) }),
            Err(TransitionError::PaymentWindowStillOpen { .. })
        ));
        let expired = OrderMachine::transition(o, OrderEvent::PaymentWindowExpired { at: at(1_860) })
            .expect("window expiry at deadline");
        assert_eq!(expired.state, OrderState::Expired);
    }

    #[test]
    fn capture_without_intent_is_illegal() {
        let o = held_order();
        assert!(matches!(
            OrderMachine::transition(
                o,
                OrderEvent::PaymentCaptured {
                    payment_id: "pay_skip".into(),
                    receipt_hash: "r".into(),
                    at: at(100),
                },
            ),
            Err(TransitionError::IllegalTransition { .. })
        ));
    }

    #[test]
    fn new_order_rejects_everything_but_reservation() {
        for event in [
            OrderEvent::PaymentIntentAccepted {
                intent_id: "pi".into(),
                at: at(1),
            },
            OrderEvent::PaymentCaptured {
                payment_id: "pay".into(),
                receipt_hash: "r".into(),
                at: at(1),
            },
            OrderEvent::PaymentDeclined { at: at(1) },
            OrderEvent::HoldSwept { at: at(1) },
            OrderEvent::PaymentWindowExpired { at: at(1) },
            OrderEvent::RefundSettled {
                refund_id: "rf".into(),
                at: at(1),
            },
        ] {
            assert!(matches!(
                OrderMachine::transition(order(), event.clone()),
                Err(TransitionError::IllegalTransition { .. })
            ));
        }
    }

    #[test]
    fn refund_is_explicit_policy_and_reversed_is_terminal() {
        let o = paid_order();
        let reversed = OrderMachine::transition(
            o.clone(),
            OrderEvent::RefundSettled {
                refund_id: "rf_1".into(),
                at: at(600),
            },
        )
        .expect("refund policy");
        assert_eq!(reversed.state, OrderState::Reversed);

        // Refunds cannot start from Held.
        assert!(matches!(
            OrderMachine::transition(
                held_order(),
                OrderEvent::RefundSettled {
                    refund_id: "rf_2".into(),
                    at: at(10),
                },
            ),
            Err(TransitionError::IllegalTransition { .. })
        ));

        // Reversed is terminal.
        assert!(matches!(
            OrderMachine::transition(
                reversed,
                OrderEvent::PaymentCaptured {
                    payment_id: "pay_1".into(),
                    receipt_hash: "a1b2c3".into(),
                    at: at(700),
                },
            ),
            Err(TransitionError::IllegalTransition { .. })
        ));
    }

    #[test]
    fn expired_orders_reject_further_events() {
        let o = held_order();
        let expired = OrderMachine::transition(o, OrderEvent::HoldSwept { at: at(480) })
            .expect("expire");
        assert!(matches!(
            OrderMachine::transition(
                expired,
                OrderEvent::PaymentIntentAccepted {
                    intent_id: "pi".into(),
                    at: at(500),
                },
            ),
            Err(TransitionError::IllegalTransition { .. })
        ));
    }
}
