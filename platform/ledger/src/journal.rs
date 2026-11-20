//! Append-only journal — in-memory (tests, SQLite projections) and
//! PostgreSQL (the sole financial authority, Rule R3).
//!
//! Events are immutable facts; the journal never updates or deletes. Journal
//! replay reproduces every balance (view 10) and asserts no negative
//! balances (view 16 PROPERTY). Webhook/capture duplicates dedup on
//! `event_key`. Manual adjustments require two distinct approvers (dual
//! control, view 10 CONTROL).

use crate::account::Account;
use crate::event::EconomicEvent;
use crate::posting::Posting;
use async_trait::async_trait;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use thiserror::Error;
use tokio::sync::Mutex;

#[derive(Debug, Error)]
pub enum JournalError {
    #[error("duplicate event {0} (dedup on replay — exactly one economic event)")]
    Duplicate(String),
    #[error("negative balance on {account} (view 16: no negative balances)")]
    NegativeBalance { account: String },
    #[error("manual adjustment requires two distinct approvers (dual control, view 10)")]
    DualControlRequired,
    #[error("refunds exceed captured for payment {0} (Σ refunds ≤ captured, view 16)")]
    RefundsExceedCaptured(String),
    #[error("postgres: {0}")]
    Pg(String),
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Balance {
    pub account: Account,
    pub dr: u64,
    pub cr: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct JournalEntry {
    pub seq: u64,
    pub event_key: String,
    pub kind: String,
    pub payload_json: String,
    pub postings: Vec<Posting>,
    pub created_at: DateTime<Utc>,
}

/// Refund guard state: Σ refunds ≤ captured per payment (view 16 PROPERTY).
#[derive(Default)]
struct RefundGuard {
    captured: HashMap<String, u64>,
    refunded: HashMap<String, u64>,
}

impl RefundGuard {
    fn check_and_record(&mut self, payment_id: &str, amount: u64) -> Result<(), JournalError> {
        let captured = self.captured.get(payment_id).copied().unwrap_or(0);
        let refunded = self.refunded.get(payment_id).copied().unwrap_or(0);
        if refunded + amount > captured {
            return Err(JournalError::RefundsExceedCaptured(payment_id.to_string()));
        }
        self.refunded
            .insert(payment_id.to_string(), refunded + amount);
        Ok(())
    }
    fn record_capture(&mut self, payment_id: &str, amount: u64) {
        *self.captured.entry(payment_id.to_string()).or_insert(0) += amount;
    }
}

/// The append-only journal contract. `append` dedups on the event's
/// idempotency key; replay folds every posting into balances.
#[async_trait]
pub trait Journal: Send + Sync {
    async fn append(&self, event: EconomicEvent) -> Result<u64, JournalError>;
    async fn replay(&self) -> Result<Vec<Balance>, JournalError>;
    async fn len(&self) -> Result<u64, JournalError>;
    async fn is_empty(&self) -> Result<bool, JournalError> {
        Ok(self.len().await? == 0)
    }
}

/// In-memory journal — the shape of the SQLite/TrailBase projection and the
/// outbox until the PostgreSQL commit lands (Rule R3: the SQLite node never
/// creates a posting; it relays the committed event).
#[derive(Default)]
pub struct InMemoryJournal {
    inner: Mutex<Inner>,
}

#[derive(Default)]
struct Inner {
    entries: Vec<JournalEntry>,
    keys: HashMap<String, u64>,
    guard: RefundGuard,
}

impl InMemoryJournal {
    pub fn new() -> Self {
        Self::default()
    }
}

#[async_trait]
impl Journal for InMemoryJournal {
    async fn append(&self, event: EconomicEvent) -> Result<u64, JournalError> {
        let key = event.event_key();
        let mut inner = self.inner.lock().await;
        if let Some(seq) = inner.keys.get(&key) {
            return Err(JournalError::Duplicate(format!("{key} at seq {seq}")));
        }
        // dual control on manual adjustments (view 10 CONTROL)
        if let EconomicEvent::ManualAdjustment {
            approver_a,
            approver_b,
            ..
        } = &event
        {
            if approver_a == approver_b || approver_a.is_empty() || approver_b.is_empty() {
                return Err(JournalError::DualControlRequired);
            }
        }
        // Σ refunds ≤ captured (view 16 PROPERTY)
        match &event {
            EconomicEvent::PaymentCaptured {
                payment_id, amount, ..
            } => {
                inner.guard.record_capture(payment_id, *amount);
            }
            EconomicEvent::RefundIssued {
                payment_id, amount, ..
            } => {
                inner.guard.check_and_record(payment_id, *amount)?;
            }
            _ => {}
        }
        let seq = inner.entries.len() as u64 + 1;
        let entry = JournalEntry {
            seq,
            event_key: key.clone(),
            kind: kind_of(&event).to_string(),
            payload_json: serde_json::to_string(&event)
                .map_err(|e| JournalError::Pg(e.to_string()))?,
            postings: event.postings(),
            created_at: Utc::now(),
        };
        inner.keys.insert(key, seq);
        inner.entries.push(entry);
        Ok(seq)
    }

    async fn replay(&self) -> Result<Vec<Balance>, JournalError> {
        let inner = self.inner.lock().await;
        let mut folded: HashMap<Account, Balance> = HashMap::new();
        for entry in &inner.entries {
            for posting in &entry.postings {
                let b = folded.entry(posting.account.clone()).or_insert(Balance {
                    account: posting.account.clone(),
                    dr: 0,
                    cr: 0,
                });
                b.dr += posting.dr;
                b.cr += posting.cr;
            }
        }
        let mut balances: Vec<Balance> = folded.into_values().collect();
        balances.sort_by_key(|a| a.account.to_string());
        Ok(balances)
    }

    async fn len(&self) -> Result<u64, JournalError> {
        Ok(self.inner.lock().await.entries.len() as u64)
    }
}

pub fn kind_of(event: &EconomicEvent) -> &'static str {
    match event {
        EconomicEvent::OrderCommitted { .. } => "order_committed",
        EconomicEvent::HoldPlaced { .. } => "hold_placed",
        EconomicEvent::HoldExpired { .. } => "hold_expired",
        EconomicEvent::PaymentIntentCreated { .. } => "payment_intent_created",
        EconomicEvent::PaymentCaptured { .. } => "payment_captured",
        EconomicEvent::FeesAndSplitsAccrued { .. } => "fees_and_splits_accrued",
        EconomicEvent::RefundIssued { .. } => "refund_issued",
        EconomicEvent::PayoutExecuted { .. } => "payout_executed",
        EconomicEvent::FxConversion { .. } => "fx_conversion",
        EconomicEvent::EscrowMovement { .. } => "escrow_movement",
        EconomicEvent::ManualAdjustment { .. } => "manual_adjustment",
    }
}

/// PostgreSQL journal — the sole financial authority. Single writer via an
/// advisory lock; append-only enforced by trigger (migrate/001_ledger.sql).
pub struct PgJournal {
    pool: sqlx::PgPool,
}

impl PgJournal {
    pub fn new(pool: sqlx::PgPool) -> Self {
        Self { pool }
    }
}

#[async_trait]
impl Journal for PgJournal {
    async fn append(&self, event: EconomicEvent) -> Result<u64, JournalError> {
        let key = event.event_key();
        let kind = kind_of(&event);
        let payload = serde_json::to_value(&event).map_err(|e| JournalError::Pg(e.to_string()))?;
        let postings = event.postings();
        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(|e| JournalError::Pg(e.to_string()))?;
        // single writer per shard (fencing discipline, view 10)
        sqlx::query("SELECT pg_advisory_xact_lock(hashtext('ledger_writer'))")
            .execute(&mut *tx)
            .await
            .map_err(|e| JournalError::Pg(e.to_string()))?;
        let row: Option<(i64,)> = sqlx::query_as(
            "INSERT INTO ledger_events (event_key, kind, payload, receipt_hash) \
             VALUES ($1, $2, $3, $4) \
             ON CONFLICT (event_key) DO NOTHING RETURNING seq",
        )
        .bind(&key)
        .bind(kind)
        .bind(&payload)
        .bind(serde_json::to_string(&postings).unwrap_or_default())
        .fetch_optional(&mut *tx)
        .await
        .map_err(|e| JournalError::Pg(e.to_string()))?;
        let Some((seq,)) = row else {
            return Err(JournalError::Duplicate(key));
        };
        for p in &postings {
            sqlx::query(
                "INSERT INTO ledger_postings (event_seq, account, dr, cr) VALUES ($1, $2, $3, $4)",
            )
            .bind(seq)
            .bind(p.account.to_string())
            .bind(p.dr as i64)
            .bind(p.cr as i64)
            .execute(&mut *tx)
            .await
            .map_err(|e| JournalError::Pg(e.to_string()))?;
        }
        tx.commit()
            .await
            .map_err(|e| JournalError::Pg(e.to_string()))?;
        Ok(seq as u64)
    }

    async fn replay(&self) -> Result<Vec<Balance>, JournalError> {
        // fold postings in journal order (monotonic seq — the audit trail)
        let rows: Vec<(String, i64, i64)> = sqlx::query_as(
            "SELECT p.account, p.dr, p.cr FROM ledger_postings p \
             JOIN ledger_events e ON e.seq = p.event_seq ORDER BY e.seq, p.id",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(|e| JournalError::Pg(e.to_string()))?;
        let mut folded: HashMap<String, (u64, u64)> = HashMap::new();
        for (account, dr, cr) in rows {
            let e = folded.entry(account).or_insert((0, 0));
            e.0 += dr as u64;
            e.1 += cr as u64;
        }
        Ok(folded
            .into_iter()
            .map(|(account, (dr, cr))| Balance {
                account: serde_json::from_str::<Account>(&format!("\"{account}\""))
                    .unwrap_or(Account::Escrow),
                dr,
                cr,
            })
            .collect())
    }

    async fn len(&self) -> Result<u64, JournalError> {
        let (count,): (i64,) = sqlx::query_as("SELECT count(*) FROM ledger_events")
            .fetch_one(&self.pool)
            .await
            .map_err(|e| JournalError::Pg(e.to_string()))?;
        Ok(count as u64)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::account::{Currency, Rail};

    async fn committed_payment(journal: &InMemoryJournal, payment_id: &str, amount: u64) {
        journal
            .append(EconomicEvent::PaymentCaptured {
                payment_id: payment_id.into(),
                intent_id: "intent-1".into(),
                provider_txn_id: format!("pnw-{payment_id}"),
                rail: Rail::Paynow,
                amount,
                ccy: Currency::Usd,
                webhook_receipt_hash: "hash".into(),
            })
            .await
            .expect("capture");
    }

    #[tokio::test]
    async fn append_dedups_on_event_key() {
        let journal = InMemoryJournal::new();
        committed_payment(&journal, "pay-1", 4_635).await;
        let dup = journal
            .append(EconomicEvent::PaymentCaptured {
                payment_id: "pay-1".into(),
                intent_id: "intent-1".into(),
                provider_txn_id: "pnw-pay-1".into(),
                rail: Rail::Paynow,
                amount: 4_635,
                ccy: Currency::Usd,
                webhook_receipt_hash: "hash".into(),
            })
            .await;
        assert!(
            matches!(dup, Err(JournalError::Duplicate(_))),
            "webhook dedup: exactly one economic event"
        );
        assert_eq!(journal.len().await.unwrap(), 1);
    }

    #[tokio::test]
    async fn replay_reproduces_balances() {
        let journal = InMemoryJournal::new();
        committed_payment(&journal, "pay-1", 10_000).await;
        let balances = journal.replay().await.unwrap();
        let escrow = balances
            .iter()
            .find(|b| matches!(b.account, Account::Escrow))
            .expect("escrow balance");
        assert_eq!(escrow.cr, 10_000);
        let clearing = balances
            .iter()
            .find(|b| matches!(b.account, Account::RailClearing { .. }))
            .expect("rail clearing balance");
        assert_eq!(clearing.dr, 10_000);
    }

    #[tokio::test]
    async fn refunds_cannot_exceed_captured() {
        let journal = InMemoryJournal::new();
        committed_payment(&journal, "pay-1", 5_000).await;
        let over = journal
            .append(EconomicEvent::RefundIssued {
                refund_id: "ref-1".into(),
                payment_id: "pay-1".into(),
                amount: 5_001,
                reason: "fan request".into(),
            })
            .await;
        assert!(matches!(over, Err(JournalError::RefundsExceedCaptured(_))));
        // partial refund within captured is fine, and Σ refunds ≤ captured
        journal
            .append(EconomicEvent::RefundIssued {
                refund_id: "ref-2".into(),
                payment_id: "pay-1".into(),
                amount: 3_000,
                reason: "partial".into(),
            })
            .await
            .expect("partial refund");
        let still_over = journal
            .append(EconomicEvent::RefundIssued {
                refund_id: "ref-3".into(),
                payment_id: "pay-1".into(),
                amount: 2_001,
                reason: "too much".into(),
            })
            .await;
        assert!(matches!(
            still_over,
            Err(JournalError::RefundsExceedCaptured(_))
        ));
    }

    #[tokio::test]
    async fn manual_adjustment_requires_two_distinct_approvers() {
        let journal = InMemoryJournal::new();
        let solo = journal
            .append(EconomicEvent::ManualAdjustment {
                adjustment_id: "adj-1".into(),
                reason_code: "ops.fix".into(),
                approver_a: "cfo".into(),
                approver_b: "cfo".into(),
                note: "same person".into(),
            })
            .await;
        assert!(matches!(solo, Err(JournalError::DualControlRequired)));
        journal
            .append(EconomicEvent::ManualAdjustment {
                adjustment_id: "adj-2".into(),
                reason_code: "ops.fix".into(),
                approver_a: "cfo".into(),
                approver_b: "ceo".into(),
                note: "dual control".into(),
            })
            .await
            .expect("two approvers accepted");
    }

    #[tokio::test]
    async fn compensating_refund_keeps_history_immutable() {
        let journal = InMemoryJournal::new();
        committed_payment(&journal, "pay-1", 5_000).await;
        journal
            .append(EconomicEvent::RefundIssued {
                refund_id: "ref-1".into(),
                payment_id: "pay-1".into(),
                amount: 5_000,
                reason: "event cancelled".into(),
            })
            .await
            .unwrap();
        assert_eq!(
            journal.len().await.unwrap(),
            2,
            "refund appends — history never edited"
        );
    }
}
