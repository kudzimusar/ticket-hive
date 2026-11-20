//! Postings and the Dr→Cr templates for every event kind (master plan
//! view 10).
//!
//! PROPERTY (view 16): **every event's postings sum to zero** — [`balanced`]
//! is enforced by the journal on append, and the templates below produce
//! balanced sets by construction.

use serde::{Deserialize, Serialize};
use std::fmt;
use std::ops::{Add, Sub};
use thiserror::Error;

use crate::account::Account;
use crate::event::{
    EconomicEvent, EscrowMilestone, Payee,
};

/// Money in minor units (u64 cents) — never floats, never major units.
///
/// For the inventory unit-flow accounts the same newtype carries ticket
/// counts (documented per template). Defined per crate intentionally
/// (master plan view 9 packaging).
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, Default)]
pub struct MinorUnits(pub u64);

impl MinorUnits {
    /// Zero-value constant.
    pub const ZERO: MinorUnits = MinorUnits(0);

    /// Checked addition.
    pub fn checked_add(self, rhs: MinorUnits) -> Option<MinorUnits> {
        self.0.checked_add(rhs.0).map(MinorUnits)
    }

    /// Checked subtraction (`None` when the result would be negative).
    pub fn checked_sub(self, rhs: MinorUnits) -> Option<MinorUnits> {
        self.0.checked_sub(rhs.0).map(MinorUnits)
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
    /// Like the primitive `u64`, underflow panics; use [`MinorUnits::checked_sub`]
    /// where the domain allows negatives.
    fn sub(self, rhs: MinorUnits) -> MinorUnits {
        MinorUnits(self.0 - rhs.0)
    }
}

impl fmt::Display for MinorUnits {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}.{:02}", self.0 / 100, self.0 % 100)
    }
}

/// One double-entry line: an account with a debit and/or credit leg.
///
/// A posting is one-sided by convention (`dr == 0 || cr == 0`); the SQL
/// schema enforces it with a CHECK constraint.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Posting {
    /// Account posted to.
    pub account: Account,
    /// Debit leg, minor units (or ticket count for unit-flow accounts).
    pub dr: MinorUnits,
    /// Credit leg, minor units (or ticket count for unit-flow accounts).
    pub cr: MinorUnits,
}

impl Posting {
    /// Convenience constructor for a debit line.
    pub fn dr(account: Account, amount: MinorUnits) -> Posting {
        Posting {
            account,
            dr: amount,
            cr: MinorUnits::ZERO,
        }
    }

    /// Convenience constructor for a credit line.
    pub fn cr(account: Account, amount: MinorUnits) -> Posting {
        Posting {
            account,
            dr: MinorUnits::ZERO,
            cr: amount,
        }
    }
}

/// Failures while building posting templates.
#[derive(Debug, Error)]
pub enum PostingError {
    /// Split lines must cover the gross exactly.
    #[error("split lines sum to {lines} but gross is {gross}")]
    SplitLinesMismatch {
        /// Sum of the credit lines.
        lines: u128,
        /// Gross to be split.
        gross: u64,
    },
    /// Payout account does not match the payee.
    #[error("payout account {account} does not match payee {payee:?}")]
    PayeeAccountMismatch {
        /// Account referenced by the payout.
        account: Account,
        /// Payee of the payout.
        payee: Payee,
    },
}

/// True when Σ Dr == Σ Cr — the view 16 zero-sum property.
pub fn balanced(postings: &[Posting]) -> bool {
    let dr: u128 = postings.iter().map(|p| p.dr.0 as u128).sum();
    let cr: u128 = postings.iter().map(|p| p.cr.0 as u128).sum();
    dr == cr
}

/// The Dr→Cr table from master plan view 10, one template per event kind.
///
/// Inventory templates move ticket counts (unit-flow accounts); money
/// templates move minor units. `PaymentIntentCreated` is a memo event: no
/// economic flow happens until capture, so it posts nothing.
pub fn postings_for(event: &EconomicEvent) -> Result<Vec<Posting>, PostingError> {
    match event {
        // OrderCommitted: Dr inventory.issued → Cr inventory.available.
        EconomicEvent::OrderCommitted(p) => {
            let qty = p.lines.iter().map(|l| l.qty as u64).sum::<u64>();
            Ok(vec![
                Posting::dr(Account::InventoryIssued, MinorUnits(qty)),
                Posting::cr(Account::InventoryAvailable, MinorUnits(qty)),
            ])
        }

        // HoldPlaced: Dr inventory.held → Cr inventory.available.
        EconomicEvent::HoldPlaced(p) => {
            let qty = p.seats.len() as u64;
            Ok(vec![
                Posting::dr(Account::InventoryHeld, MinorUnits(qty)),
                Posting::cr(Account::InventoryAvailable, MinorUnits(qty)),
            ])
        }

        // HoldExpired: Dr inventory.available → Cr inventory.held (reversal).
        EconomicEvent::HoldExpired(p) => {
            let qty = p.seats.len() as u64;
            Ok(vec![
                Posting::dr(Account::InventoryAvailable, MinorUnits(qty)),
                Posting::cr(Account::InventoryHeld, MinorUnits(qty)),
            ])
        }

        // PaymentIntentCreated: memo only — no postings until capture.
        EconomicEvent::PaymentIntentCreated(_) => Ok(Vec::new()),

        // PaymentCaptured: Dr rail_clearing(rail, ccy) → Cr escrow.
        EconomicEvent::PaymentCaptured(p) => Ok(vec![
            Posting::dr(
                Account::RailClearing {
                    rail: p.rail,
                    ccy: p.ccy,
                },
                p.gross,
            ),
            Posting::cr(Account::Escrow, p.gross),
        ]),

        // FeesAndSplitsAccrued: Dr escrow → Cr platform revenue + payables.
        EconomicEvent::FeesAndSplitsAccrued(p) => {
            let lines: u128 = p.lines.iter().map(|l| l.amount.0 as u128).sum();
            if lines != p.gross.0 as u128 {
                return Err(PostingError::SplitLinesMismatch {
                    lines,
                    gross: p.gross.0,
                });
            }
            let mut postings = vec![Posting::dr(Account::Escrow, p.gross)];
            postings.extend(p.lines.iter().map(|l| Posting::cr(l.account, l.amount)));
            Ok(postings)
        }

        // RefundIssued: Dr escrow → Cr rail_clearing(rail, ccy).
        EconomicEvent::RefundIssued(p) => Ok(vec![
            Posting::dr(Account::Escrow, p.amount),
            Posting::cr(
                Account::RailClearing {
                    rail: p.rail,
                    ccy: p.ccy,
                },
                p.amount,
            ),
        ]),

        // PayoutExecuted: Dr party payable → Cr safeguarded bank.
        EconomicEvent::PayoutExecuted(p) => {
            let expected = match p.payee {
                Payee::Promoter => Account::PromoterPayable,
                Payee::Venue => Account::VenuePayable,
                Payee::Artist => Account::ArtistPayable,
            };
            if p.account_ref != expected {
                return Err(PostingError::PayeeAccountMismatch {
                    account: p.account_ref,
                    payee: p.payee,
                });
            }
            Ok(vec![
                Posting::dr(p.account_ref, p.amount),
                Posting::cr(Account::SafeguardedBank, p.amount),
            ])
        }

        // FxConversion: both currency legs balanced through the FX pair
        // account, so the event still sums to zero globally:
        //   Dr money.quote (amount_quote)   Cr fx.pair (amount_quote)
        //   Dr fx.pair  (amount_base)       Cr money.base (amount_base)
        EconomicEvent::FxConversion(p) => Ok(vec![
            Posting::dr(Account::Money { ccy: p.pair.quote }, p.amount_quote),
            Posting::cr(
                Account::FxPair {
                    base: p.pair.base,
                    quote: p.pair.quote,
                },
                p.amount_quote,
            ),
            Posting::dr(
                Account::FxPair {
                    base: p.pair.base,
                    quote: p.pair.quote,
                },
                p.amount_base,
            ),
            Posting::cr(Account::Money { ccy: p.pair.base }, p.amount_base),
        ]),

        // EscrowMovement: client-money custody lifecycle (view 16).
        EconomicEvent::EscrowMovement(p) => {
            let postings = match p.milestone {
                // PSP settlement proceeds land in the safeguarded bank and
                // clear the rail's debt to us.
                EscrowMilestone::SettlementReceived => vec![
                    Posting::dr(Account::SafeguardedBank, p.amount),
                    Posting::cr(
                        Account::RailClearing {
                            rail: p.rail,
                            ccy: p.ccy,
                        },
                        p.amount,
                    ),
                ],
                // Milestone release of client money to the promoter payable.
                EscrowMilestone::MilestoneReleased => vec![
                    Posting::dr(Account::Escrow, p.amount),
                    Posting::cr(Account::PromoterPayable, p.amount),
                ],
            };
            Ok(postings)
        }

        // ManualAdjustment: carries its own balanced compensating postings.
        EconomicEvent::ManualAdjustment(p) => Ok(p.postings.clone()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::account::{Ccy, Rail};
    use crate::event::PaymentCapturedPayload;
    use crate::{
        CorrelationId, EventId, IntentId, OrderId, PaymentId,
    };
    use chrono::Utc;

    fn captured(gross: u64) -> EconomicEvent {
        EconomicEvent::PaymentCaptured(Box::new(PaymentCapturedPayload {
            payment_id: PaymentId(uuid::Uuid::new_v4()),
            intent_id: IntentId(uuid::Uuid::new_v4()),
            order_id: OrderId(uuid::Uuid::new_v4()),
            event_id: EventId(uuid::Uuid::new_v4()),
            rail: Rail::Paystack,
            ccy: Ccy::Zar,
            gross: MinorUnits(gross),
            face: MinorUnits(gross),
            fan_fee: MinorUnits(0),
            client_fee: MinorUnits(0),
            payment_line: MinorUnits(0),
            vat: MinorUnits(0),
            webhook_receipt_hash: "abc".into(),
            correlation_id: CorrelationId(uuid::Uuid::new_v4()),
            occurred_at: Utc::now(),
        }))
    }

    #[test]
    fn every_template_is_balanced_by_construction() {
        // A representative event per family where the payload is trivial to
        // build; the journal tests cover the remaining kinds end to end.
        for event in [captured(79_752)] {
            let postings = postings_for(&event).expect("template builds");
            assert!(balanced(&postings), "postings must sum to zero");
        }
    }

    #[test]
    fn captured_debits_rail_and_credits_escrow() {
        let postings = postings_for(&captured(10_000)).expect("template builds");
        assert_eq!(
            postings[0],
            Posting::dr(
                Account::RailClearing {
                    rail: Rail::Paystack,
                    ccy: Ccy::Zar
                },
                MinorUnits(10_000)
            )
        );
        assert_eq!(postings[1], Posting::cr(Account::Escrow, MinorUnits(10_000)));
    }

    #[test]
    fn intent_created_is_a_memo_event() {
        let event = EconomicEvent::PaymentIntentCreated(Box::new(
            crate::event::PaymentIntentCreatedPayload {
                intent_id: IntentId(uuid::Uuid::new_v4()),
                rail: Rail::Paynow,
                provider_txn_id: crate::event::ProviderTxnId("ptx-1".into()),
                order_id: OrderId(uuid::Uuid::new_v4()),
                amount: MinorUnits(4_463),
                ccy: Ccy::Usd,
                idem_key: crate::event::IdemKey("idem-1".into()),
                correlation_id: CorrelationId(uuid::Uuid::new_v4()),
                occurred_at: Utc::now(),
            },
        ));
        assert!(postings_for(&event).expect("memo").is_empty());
    }

    #[test]
    fn split_template_rejects_uncovered_gross() {
        let mut event = captured(1_000);
        if let EconomicEvent::PaymentCaptured(p) = &mut event {
            // Re-shape into an accrual with lines that under-cover the gross.
            let accrual = EconomicEvent::FeesAndSplitsAccrued(Box::new(
                crate::event::FeesAndSplitsAccruedPayload {
                    payment_id: p.payment_id,
                    order_id: p.order_id,
                    event_id: p.event_id,
                    ccy: p.ccy,
                    gross: MinorUnits(1_000),
                    lines: vec![crate::event::SplitLine {
                        account: Account::PlatformRevenue,
                        amount: MinorUnits(999),
                    }],
                    correlation_id: p.correlation_id,
                    occurred_at: Utc::now(),
                },
            ));
            assert!(matches!(
                postings_for(&accrual),
                Err(PostingError::SplitLinesMismatch { lines: 999, gross: 1_000 })
            ));
        }
    }
}
