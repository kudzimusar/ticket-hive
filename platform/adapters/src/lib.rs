//! # Payment adapters — Paynow · Paystack · Stripe · PayPal
//!
//! Master plan view 11 (blueprint view 36, Rule R2). One Rust trait,
//! `PaymentRail`, fronts all four rails. Money flows:
//!
//! **ACCEPT** → provider payment intent with idempotency key; atomic
//! order/hold reference and unique provider transaction ID.
//! **CONFIRM** → verify webhook authenticity and final status; deduplicate
//! callbacks; record immutable receipt.
//! **RECONCILE** → daily three-way: TicketHive Ledger ↔ PSP reports ↔
//! safeguarded bank statement.
//! **ALLOCATE** → split gross, fees, royalties, VAT/WHT with jurisdictional
//! rounding.
//! **PAYOUT** → T+3 standard; T+0 premium only for risk-scored, prefunded
//! merchants on eligible rails.
//!
//! VERIFY (view 11): all payments are webhook-and-reconciliation verified —
//! screenshots, unsolicited transfer messages and cash promises never issue
//! admission rights (view 28).

pub mod common;
pub mod paypal;
pub mod paynow;
pub mod paystack;
pub mod sandbox;
pub mod stripe;

pub use common::{constant_time_eq, PspStatus, PspTransport, WebhookHeaders, WebhookReceiptStore};

use chrono::NaiveDate;
use serde::{Deserialize, Serialize};
use thiserror::Error;

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq, Hash)]
pub enum RailKind {
    Paynow,
    Paystack,
    Stripe,
    Paypal,
}

impl RailKind {
    pub fn as_str(&self) -> &'static str {
        match self {
            RailKind::Paynow => "paynow",
            RailKind::Paystack => "paystack",
            RailKind::Stripe => "stripe",
            RailKind::Paypal => "paypal",
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub enum CaptureModel {
    /// ZW mobile money: redirect + poll (Paynow).
    RedirectPoll,
    /// ZA hosted/inline checkout (Paystack).
    HostedCheckout,
    /// Intl PaymentIntent + Elements (Stripe, SAQ-A).
    PaymentIntent,
    /// Diaspora Orders API, capture on return (PayPal).
    OrdersApi,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CreateIntent {
    pub order_ref: String,
    pub hold_ref: String,
    pub amount: u64,
    pub ccy: String,
    /// Mandatory — one live intent per hold (view 11 ACCEPT).
    pub idem_key: String,
    pub capture_model: CaptureModel,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct RailIntent {
    pub intent_id: String,
    pub provider_txn_id: String,
    pub rail: RailKind,
    pub redirect_url: Option<String>,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub enum WebhookKind {
    PaymentSucceeded,
    PaymentFailed,
    RefundCompleted,
    DisputeOpened,
    TransmissionTest,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct VerifiedWebhook {
    pub provider_event_id: String,
    pub kind: WebhookKind,
    pub payment_ref: String,
    /// Immutable receipt (hash + provider transaction ID); duplicate
    /// callbacks dedupe to exactly one economic event (view 10).
    pub receipt_hash: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct RefundRequest {
    pub intent_id: String,
    pub amount: u64,
    pub reason: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct RefundReceipt {
    pub refund_id: String,
    pub amount: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ReportLine {
    pub provider_txn_id: String,
    pub gross: u64,
    pub fees: u64,
    pub net: u64,
    pub ccy: String,
}

/// Normalized daily settlement/transaction report feeding the three-way
/// reconciliation job (view 11 RECONCILE).
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SettlementReport {
    pub rail: RailKind,
    pub day: NaiveDate,
    pub lines: Vec<ReportLine>,
}

#[derive(Debug, Error)]
pub enum RailError {
    #[error("idempotency key mandatory (view 11 ACCEPT)")]
    MissingIdempotencyKey,
    #[error("one live intent per hold: {hold_ref}")]
    DuplicateLiveIntent { hold_ref: String },
    #[error("webhook signature invalid")]
    SignatureInvalid,
    #[error("webhook timestamp outside tolerance window")]
    TimestampOutsideTolerance,
    #[error("unknown event")]
    UnknownEvent,
    #[error("duplicate provider event {0} (dedup — exactly one receipt)")]
    DuplicateEvent(String),
    #[error("refund exceeds captured amount (Σ refunds ≤ captured, view 16)")]
    RefundExceedsCaptured,
    #[error("transport: {0}")]
    Transport(String),
}

/// The unified Rust adapter trait (view 11, blueprint view 36).
#[async_trait::async_trait]
pub trait PaymentRail: Send + Sync {
    fn rail(&self) -> RailKind;
    /// Idempotency key mandatory; atomic order/hold reference in, unique
    /// provider transaction ID out; one live intent per hold.
    async fn create_intent(&self, req: CreateIntent) -> Result<RailIntent, RailError>;
    /// Authenticity check + dedup by provider event ID; stores immutable
    /// receipt hash.
    async fn verify_webhook(
        &self,
        headers: &WebhookHeaders,
        body: &[u8],
    ) -> Result<VerifiedWebhook, RailError>;
    /// Full or partial; posts a compensating ledger event; Σ refunds ≤
    /// captured amount.
    async fn refund(&self, req: RefundRequest) -> Result<RefundReceipt, RailError>;
    /// Normalized daily settlement/transaction report.
    async fn fetch_report(&self, day: NaiveDate) -> Result<SettlementReport, RailError>;
}
