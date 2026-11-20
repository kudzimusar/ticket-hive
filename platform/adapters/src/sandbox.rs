//! Sandbox orchestrator — the Phase 0 demo scenario matrix (view 14 S4/S5
//! acceptance): approve, decline, delayed EcoCash-style confirmation,
//! duplicate webhook replay, PSP timeout. The engine-core reference service
//! implements the same matrix for the live demos.

use crate::common::{
    InMemoryReceiptStore, PspStatus, PspTransport, WebhookHeaders, WebhookReceiptStore,
};
use crate::{
    paynow::PaynowRail, paypal::PaypalRail, paystack::PaystackRail, stripe::StripeRail,
    PaymentRail, RailError, RailKind,
};
use async_trait::async_trait;
use std::collections::HashMap;
use std::sync::{Arc, Mutex};

/// Configurable sandbox transport — drives PSP-side outcomes.
pub struct SandboxTransport {
    pub delay_ms: u64,
    pub outcome: SandboxOutcome,
    /// provider txn id → pending confirmation due-at (delayed model)
    pending_confs: Mutex<HashMap<String, std::time::Instant>>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SandboxOutcome {
    Approve,
    Decline,
    /// Paynow-style delayed mobile-money confirmation.
    DelayedApprove,
    Timeout,
}

impl SandboxTransport {
    pub fn new(outcome: SandboxOutcome, delay_ms: u64) -> Self {
        Self {
            delay_ms,
            outcome,
            pending_confs: Mutex::new(HashMap::new()),
        }
    }
}

#[async_trait]
impl PspTransport for SandboxTransport {
    async fn submit(&self, _intent_id: &str) -> Result<PspStatus, RailError> {
        match self.outcome {
            SandboxOutcome::Approve => Ok(PspStatus::Succeeded),
            SandboxOutcome::Decline => Ok(PspStatus::Failed),
            SandboxOutcome::DelayedApprove => Ok(PspStatus::Pending),
            SandboxOutcome::Timeout => Err(RailError::Transport("psp timeout".into())),
        }
    }
    async fn poll(&self, provider_txn_id: &str) -> Result<PspStatus, RailError> {
        if self.outcome != SandboxOutcome::DelayedApprove {
            return Ok(PspStatus::Succeeded);
        }
        let mut pending = self.pending_confs.lock().expect("pending");
        let due = pending
            .entry(provider_txn_id.to_string())
            .or_insert_with(|| {
                std::time::Instant::now() + std::time::Duration::from_millis(self.delay_ms)
            });
        if std::time::Instant::now() >= *due {
            Ok(PspStatus::Succeeded) // delayed mobile-money confirmation honored inside PAYMENT_PENDING TTL
        } else {
            Ok(PspStatus::Pending)
        }
    }
}

/// Registry of the four rails with sandbox transports wired in.
pub struct RailRegistry {
    pub paynow: PaynowRail,
    pub paystack: PaystackRail,
    pub stripe: StripeRail,
    pub paypal: PaypalRail,
    pub receipts: Arc<InMemoryReceiptStore>,
}

impl RailRegistry {
    pub fn sandbox() -> Self {
        let receipts = Arc::new(InMemoryReceiptStore::new());
        Self {
            paynow: PaynowRail::new(
                "int-sandbox".into(),
                "paynow-sandbox-secret".into(),
                Box::new(SandboxTransport::new(SandboxOutcome::DelayedApprove, 6_000)),
                Arc::clone(&receipts) as Arc<dyn WebhookReceiptStore>,
            ),
            paystack: PaystackRail::new(
                "sk_test_sandbox".into(),
                Box::new(SandboxTransport::new(SandboxOutcome::Approve, 0)),
                Arc::clone(&receipts) as Arc<dyn WebhookReceiptStore>,
            ),
            stripe: StripeRail::new(
                "whsec_sandbox".into(),
                Box::new(SandboxTransport::new(SandboxOutcome::Approve, 0)),
                Arc::clone(&receipts) as Arc<dyn WebhookReceiptStore>,
            ),
            paypal: PaypalRail::new(
                "pp-sandbox-secret".into(),
                Box::new(SandboxTransport::new(SandboxOutcome::Approve, 0)),
                Arc::clone(&receipts) as Arc<dyn WebhookReceiptStore>,
            ),
            receipts,
        }
    }

    pub fn rail(&self, kind: RailKind) -> &dyn PaymentRail {
        match kind {
            RailKind::Paynow => &self.paynow,
            RailKind::Paystack => &self.paystack,
            RailKind::Stripe => &self.stripe,
            RailKind::Paypal => &self.paypal,
        }
    }
}

/// Build a SIGNED sandbox webhook the caller feeds to `verify_webhook` —
/// exercising the real signature paths. `provider_event_id` is a plain
/// string; the Paystack variant requires a numeric provider event id and
/// will parse it as u64.
pub fn simulate_webhook(
    registry: &RailRegistry,
    rail: RailKind,
    provider_txn_id: &str,
    provider_event_id: &str,
) -> (WebhookHeaders, Vec<u8>) {
    match rail {
        RailKind::Paynow => {
            let body = format!(
                r#"{{"reference":"{provider_event_id}","provider_txn_id":"{provider_txn_id}","status":"paid"}}"#
            )
            .into_bytes();
            let sig = registry.paynow.sign_callback(
                "int-sandbox",
                "guid-sandbox",
                &String::from_utf8_lossy(&body),
            );
            let mut h = WebhookHeaders::new();
            h.insert("x-paynow-guid", "guid-sandbox");
            h.insert("x-paynow-signature", sig);
            (h, body)
        }
        RailKind::Paystack => {
            let numeric_id: u64 = provider_event_id.parse().unwrap_or(4100);
            let body = format!(
                r#"{{"event":"charge.success","data":{{"id":{numeric_id},"reference":"{provider_txn_id}","status":"success"}}}}"#
            )
            .into_bytes();
            let mut h = WebhookHeaders::new();
            h.insert("x-paystack-signature", registry.paystack.sign_body(&body));
            (h, body)
        }
        RailKind::Stripe => {
            let body = format!(
                r#"{{"id":"{provider_event_id}","type":"payment_intent.succeeded","data":{{"object":{{"id":"{provider_txn_id}","amount":4635,"currency":"usd"}}}}}}"#
            )
            .into_bytes();
            let now = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_secs() as i64)
                .unwrap_or(0);
            let mut h = WebhookHeaders::new();
            h.insert("stripe-signature", registry.stripe.sign_event(now, &body));
            (h, body)
        }
        RailKind::Paypal => {
            let body = format!(
                r#"{{"id":"WH-1","event_type":"PAYMENT.CAPTURE.COMPLETED","resource":{{"id":"{provider_txn_id}","amount":"46.35"}}}}"#
            )
            .into_bytes();
            let mut h = WebhookHeaders::new();
            h.insert("paypal-transmission-id", provider_event_id);
            h.insert(
                "x-paypal-signature",
                registry.paypal.sign_transmission(provider_event_id, &body),
            );
            (h, body)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{CaptureModel, CreateIntent, WebhookKind};

    fn intent(rail: RailKind, idem: &str) -> CreateIntent {
        CreateIntent {
            order_ref: "ord-1".into(),
            hold_ref: "hold-1".into(),
            amount: 4_635,
            ccy: "USD".into(),
            idem_key: idem.into(),
            capture_model: match rail {
                RailKind::Paynow => CaptureModel::RedirectPoll,
                RailKind::Paystack => CaptureModel::HostedCheckout,
                RailKind::Stripe => CaptureModel::PaymentIntent,
                RailKind::Paypal => CaptureModel::OrdersApi,
            },
        }
    }

    #[tokio::test]
    async fn sandbox_round_trip_per_rail() {
        let registry = RailRegistry::sandbox();
        for (rail, event_id) in [
            (RailKind::Paynow, "pnw-evt-1"),
            (RailKind::Paystack, "4100"), // numeric provider event id
            (RailKind::Stripe, "evt_100"),
            (RailKind::Paypal, "tx-1"),
        ] {
            let intent = registry
                .rail(rail)
                .create_intent(intent(rail, "idem-1"))
                .await
                .expect("intent");
            let (headers, body) =
                simulate_webhook(&registry, rail, &intent.provider_txn_id, event_id);
            let verified = registry
                .rail(rail)
                .verify_webhook(&headers, &body)
                .await
                .expect("verify");
            assert_eq!(
                verified.kind,
                WebhookKind::PaymentSucceeded,
                "{rail:?} round-trip"
            );
            // duplicate replay → dedup (exactly one receipt)
            assert!(matches!(
                registry.rail(rail).verify_webhook(&headers, &body).await,
                Err(RailError::DuplicateEvent(_))
            ));
        }
    }

    #[tokio::test]
    async fn idempotent_retry_returns_same_intent() {
        let registry = RailRegistry::sandbox();
        let a = registry
            .stripe
            .create_intent(intent(RailKind::Stripe, "idem-9"))
            .await
            .unwrap();
        let b = registry
            .stripe
            .create_intent(intent(RailKind::Stripe, "idem-9"))
            .await
            .unwrap();
        assert_eq!(a.provider_txn_id, b.provider_txn_id);
    }
}
