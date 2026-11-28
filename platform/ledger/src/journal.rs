//! Append-only journal — in-memory (tests, SQLite projections) and
//! PostgreSQL (the sole financial authority, Rule R3).
//!
//! Events are immutable facts; the journal never updates or deletes. Journal
//! replay preserves each account and rejects invalid or unbalanced postings. Webhook/capture duplicates dedup on
//! `event_key`. Manual adjustments require two distinct approvers (dual
//! control, view 10 CONTROL).

use crate::account::{Account, Rail};
use crate::event::EconomicEvent;
use crate::posting::Posting;
use async_trait::async_trait;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::sync::Arc;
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
    #[error("invalid minor-unit amount or split allocation")]
    InvalidAmount,
    #[error("missing provider transaction or payment intent idempotency key")]
    InvalidPaymentIdentity,
    #[error("postings do not conserve debits and credits")]
    UnbalancedPostings,
    #[error("journal amount exceeds supported range")]
    AmountOverflow,
    #[error("invalid historical ledger data at event {event_seq}: {reason}")]
    InvalidHistory {
        event_seq: i64,
        reason: &'static str,
    },
    #[error("postgres: {0}")]
    Pg(String),
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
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

const MAX_AMOUNT: u64 = i64::MAX as u64;

/// Trusted authorization boundary. Confirm that a principal was authorized
/// and provided verified approval for this exact event and its contents.
pub type ApprovalVerifier = dyn Fn(&EconomicEvent, &str) -> bool + Send + Sync;

fn validate_postings(
    event: &EconomicEvent,
    approval_verifier: Option<&ApprovalVerifier>,
) -> Result<Vec<Posting>, JournalError> {
    use EconomicEvent::*;
    match event {
        ManualAdjustment {
            approver_a,
            approver_b,
            ..
        }
        | PayoutExecuted {
            approver_a,
            approver_b,
            ..
        } if approver_a.trim().is_empty()
            || approver_b.trim().is_empty()
            || approver_a.trim() != approver_a
            || approver_b.trim() != approver_b
            || approver_a == approver_b
            || !approval_verifier
                .is_some_and(|verify| verify(event, approver_a) && verify(event, approver_b)) =>
        {
            return Err(JournalError::DualControlRequired);
        }
        _ => {}
    }

    match event {
        PaymentIntentCreated { amount, .. }
        | PaymentCaptured { amount, .. }
        | RefundIssued { amount, .. }
        | PayoutExecuted { amount, .. }
        | FxConversion { amount, .. }
        | EscrowMovement { amount, .. }
            if !(1..=MAX_AMOUNT).contains(amount) =>
        {
            return Err(JournalError::InvalidAmount);
        }
        FeesAndSplitsAccrued {
            gross,
            fan_fee,
            client_fee,
            payments_margin,
            rail_fee,
            artist_royalty,
            venue_fee,
            wht,
            vat,
            ..
        } => {
            let allocated: u128 = [
                fan_fee,
                client_fee,
                payments_margin,
                rail_fee,
                artist_royalty,
                venue_fee,
                vat,
            ]
            .into_iter()
            .map(|amount| u128::from(*amount))
            .sum();
            if !(1..=MAX_AMOUNT).contains(gross)
                || wht > artist_royalty
                || allocated > u128::from(*gross)
            {
                return Err(JournalError::InvalidAmount);
            }
        }
        _ => {}
    }
    if payment_idempotency(event).is_some_and(|(_, _, id)| id.trim().is_empty()) {
        return Err(JournalError::InvalidPaymentIdentity);
    }
    let postings = event.postings();
    if !postings.is_empty() && !crate::posting::balanced(&postings) {
        return Err(JournalError::UnbalancedPostings);
    }
    Ok(postings)
}

// Legacy primary event keys are kept intact. A provider retry can reach
// the journal with a new local ID, so also check the documented rail key.
fn payment_idempotency(event: &EconomicEvent) -> Option<(&'static str, Rail, &str)> {
    match event {
        EconomicEvent::PaymentCaptured {
            rail,
            provider_txn_id,
            ..
        } => Some(("PaymentCaptured", *rail, provider_txn_id)),
        EconomicEvent::PaymentIntentCreated { rail, idem_key, .. } => {
            Some(("PaymentIntentCreated", *rail, idem_key))
        }
        _ => None,
    }
}

fn check_refund(
    payment_id: &str,
    amount: u64,
    captured: u128,
    refunded: u128,
) -> Result<(), JournalError> {
    if refunded + u128::from(amount) > captured {
        return Err(JournalError::RefundsExceedCaptured(payment_id.to_string()));
    }
    Ok(())
}

fn fold_posting(
    folded: &mut HashMap<Account, Balance>,
    posting: Posting,
) -> Result<(), JournalError> {
    let b = folded.entry(posting.account.clone()).or_insert(Balance {
        account: posting.account,
        dr: 0,
        cr: 0,
    });
    b.dr =
        b.dr.checked_add(posting.dr)
            .ok_or(JournalError::AmountOverflow)?;
    b.cr =
        b.cr.checked_add(posting.cr)
            .ok_or(JournalError::AmountOverflow)?;
    Ok(())
}

fn sorted_balances(folded: HashMap<Account, Balance>) -> Vec<Balance> {
    let mut balances: Vec<_> = folded.into_values().collect();
    balances.sort_by_key(|b| b.account.to_string());
    balances
}

fn invalid_history(event_seq: i64, reason: &'static str) -> JournalError {
    // Operational audit record. Include the immutable row reference, never raw
    // labels, database connection details or payment payloads.
    eprintln!("ledger_history_rejected event_seq={event_seq} reason={reason}");
    JournalError::InvalidHistory { event_seq, reason }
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
    approval_verifier: Option<Arc<ApprovalVerifier>>,
}

#[derive(Default)]
struct Inner {
    entries: Vec<JournalEntry>,
    keys: HashMap<String, u64>,
    captured: HashMap<String, u64>,
    refunded: HashMap<String, u64>,
    payment_keys: HashSet<(&'static str, Rail, String)>,
}

impl InMemoryJournal {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn with_approval_verifier(verifier: Arc<ApprovalVerifier>) -> Self {
        Self {
            approval_verifier: Some(verifier),
            ..Self::default()
        }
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
        let payment_key =
            payment_idempotency(&event).map(|(kind, rail, id)| (kind, rail, id.to_owned()));
        if payment_key
            .as_ref()
            .is_some_and(|key| inner.payment_keys.contains(key))
        {
            return Err(JournalError::Duplicate(key));
        }
        let postings = validate_postings(&event, self.approval_verifier.as_deref())?;
        let payload_json =
            serde_json::to_string(&event).map_err(|e| JournalError::Pg(e.to_string()))?;
        match &event {
            EconomicEvent::PaymentCaptured {
                payment_id, amount, ..
            } => {
                inner.captured.insert(payment_id.clone(), *amount);
            }
            EconomicEvent::RefundIssued {
                payment_id, amount, ..
            } => {
                let captured = inner.captured.get(payment_id).copied().unwrap_or(0);
                let refunded = inner.refunded.entry(payment_id.clone()).or_default();
                check_refund(payment_id, *amount, captured.into(), (*refunded).into())?;
                *refunded += amount;
            }
            _ => {}
        }
        let seq = inner.entries.len() as u64 + 1;
        let entry = JournalEntry {
            seq,
            event_key: key.clone(),
            kind: kind_of(&event).to_string(),
            payload_json,
            postings,
            created_at: Utc::now(),
        };
        if let Some(payment_key) = payment_key {
            inner.payment_keys.insert(payment_key);
        }
        inner.keys.insert(key, seq);
        inner.entries.push(entry);
        Ok(seq)
    }

    async fn replay(&self) -> Result<Vec<Balance>, JournalError> {
        let inner = self.inner.lock().await;
        let mut folded: HashMap<Account, Balance> = HashMap::new();
        for entry in &inner.entries {
            for posting in &entry.postings {
                fold_posting(&mut folded, posting.clone())?;
            }
        }
        Ok(sorted_balances(folded))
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
    approval_verifier: Option<Arc<ApprovalVerifier>>,
}

impl PgJournal {
    pub fn new(pool: sqlx::PgPool) -> Self {
        Self {
            pool,
            approval_verifier: None,
        }
    }

    pub fn with_approval_verifier(pool: sqlx::PgPool, verifier: Arc<ApprovalVerifier>) -> Self {
        Self {
            pool,
            approval_verifier: Some(verifier),
        }
    }
}

#[async_trait]
impl Journal for PgJournal {
    async fn append(&self, event: EconomicEvent) -> Result<u64, JournalError> {
        let key = event.event_key();
        let kind = kind_of(&event);
        let payload = serde_json::to_value(&event).map_err(|e| JournalError::Pg(e.to_string()))?;
        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(|e| JournalError::Pg(e.to_string()))?;
        // Each query after the lock must see the preceding writer's commit.
        let pg_error = |e: sqlx::Error| JournalError::Pg(e.to_string());
        sqlx::query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED")
            .execute(&mut *tx)
            .await
            .map_err(pg_error)?;
        // single writer per shard (fencing discipline, view 10)
        sqlx::query("SELECT pg_advisory_xact_lock(hashtext('ledger_writer'))")
            .execute(&mut *tx)
            .await
            .map_err(|e| JournalError::Pg(e.to_string()))?;
        if sqlx::query_scalar::<_, bool>(
            "SELECT EXISTS (SELECT FROM ledger_events WHERE event_key = $1)",
        )
        .bind(&key)
        .fetch_one(&mut *tx)
        .await
        .map_err(pg_error)?
        {
            return Err(JournalError::Duplicate(key));
        }
        if let Some((variant, rail, id)) = payment_idempotency(&event) {
            let identity_field = if variant == "PaymentCaptured" {
                "provider_txn_id"
            } else {
                "idem_key"
            };
            let serde_rail =
                serde_json::to_value(rail).map_err(|e| JournalError::Pg(e.to_string()))?;
            let duplicate = sqlx::query_scalar::<_, bool>(
                "SELECT EXISTS (SELECT FROM ledger_events WHERE kind = $1 AND
                 payload->($2::text)->'rail' = $3 AND payload->($2::text)->>($4::text) = $5)",
            )
            .bind(kind)
            .bind(variant)
            .bind(serde_rail)
            .bind(identity_field)
            .bind(id)
            .fetch_one(&mut *tx)
            .await
            .map_err(pg_error)?;
            if duplicate {
                return Err(JournalError::Duplicate(key));
            }
        }
        let postings = validate_postings(&event, self.approval_verifier.as_deref())?;
        if let EconomicEvent::RefundIssued {
            payment_id, amount, ..
        } = &event
        {
            let history: Vec<(i64, String, serde_json::Value)> = sqlx::query_as(
                "SELECT seq, kind, payload FROM ledger_events WHERE event_key = $1
                 OR (kind = 'refund_issued' AND payload->'RefundIssued'->>'payment_id' = $2)",
            )
            .bind(format!("payment_captured:{payment_id}"))
            .bind(payment_id)
            .fetch_all(&mut *tx)
            .await
            .map_err(pg_error)?;
            let (mut captured, mut refunded) = (0, 0);
            for (seq, kind, payload) in history {
                let historical = serde_json::from_value::<EconomicEvent>(payload)
                    .map_err(|_| invalid_history(seq, "invalid_payment_payload"))?;
                match historical {
                    EconomicEvent::PaymentCaptured {
                        payment_id: id,
                        amount,
                        ..
                    } if kind == "payment_captured"
                        && &id == payment_id
                        && (1..=MAX_AMOUNT).contains(&amount) =>
                    {
                        captured += u128::from(amount)
                    }
                    EconomicEvent::RefundIssued {
                        payment_id: id,
                        amount,
                        ..
                    } if kind == "refund_issued"
                        && &id == payment_id
                        && (1..=MAX_AMOUNT).contains(&amount) =>
                    {
                        refunded += u128::from(amount)
                    }
                    _ => return Err(invalid_history(seq, "invalid_payment_history")),
                }
            }
            check_refund(payment_id, *amount, captured, refunded)?;
        }
        let receipt_hash = match &event {
            EconomicEvent::PaymentCaptured {
                webhook_receipt_hash,
                ..
            } => Some(webhook_receipt_hash.as_str()),
            _ => None,
        };
        let row: Option<(i64,)> = sqlx::query_as(
            "INSERT INTO ledger_events (event_key, kind, payload, receipt_hash) \
             VALUES ($1, $2, $3, $4) \
             ON CONFLICT (event_key) DO NOTHING RETURNING seq",
        )
        .bind(&key)
        .bind(kind)
        .bind(&payload)
        .bind(receipt_hash)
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
            .bind(i64::try_from(p.dr).map_err(|_| JournalError::InvalidAmount)?)
            .bind(i64::try_from(p.cr).map_err(|_| JournalError::InvalidAmount)?)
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
        let rows: Vec<(i64, String, i64, i64)> = sqlx::query_as(
            "SELECT event_seq, account, dr, cr FROM ledger_postings ORDER BY event_seq, id",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(|e| JournalError::Pg(e.to_string()))?;
        let mut folded = HashMap::new();
        // The rows are read in a single statement snapshot. Check conservation
        // per event before returning any account balances to the caller.
        for chunk in rows.chunk_by(|a, b| a.0 == b.0) {
            let seq = chunk[0].0;
            let (mut debit, mut credit) = (0u128, 0u128);
            for (_, label, dr, cr) in chunk {
                let account = Account::from_ledger_label(label)
                    .ok_or_else(|| invalid_history(seq, "unknown_account_label"))?;
                let dr = u64::try_from(*dr).map_err(|_| invalid_history(seq, "negative_debit"))?;
                let cr = u64::try_from(*cr).map_err(|_| invalid_history(seq, "negative_credit"))?;
                if dr > 0 && cr > 0 {
                    return Err(invalid_history(seq, "two_sided_posting"));
                }
                debit += u128::from(dr);
                credit += u128::from(cr);
                fold_posting(&mut folded, Posting { account, dr, cr })
                    .map_err(|_| invalid_history(seq, "account_total_overflow"))?;
            }
            if debit != credit || debit == 0 {
                return Err(invalid_history(seq, "unbalanced_postings"));
            }
        }
        Ok(sorted_balances(folded))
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
        let journal = InMemoryJournal::with_approval_verifier(Arc::new(|event, approver| {
            event.event_key() == "manual_adj:adj-2" && matches!(approver, "cfo" | "ceo")
        }));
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
