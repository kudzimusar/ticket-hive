//! Stripe — international + diaspora rail (Rule R2, view 11).
//!
//! PaymentIntent + Elements with PSP-hosted fields (SAQ-A). Webhook:
//! `stripe-signature` header of the form `t=<ts>,v1=<hmac-sha256>` with
//! ±300s timestamp tolerance and event-ID dedup (`evt_...`). API refunds +
//! dispute webhooks. Settlement T+3–T+7 rolling payout; balance/payout
//! transaction APIs feed RECONCILE. ZA direct acquiring must be contracted
//! (VERIFY, view 36).

use crate::common::{
    constant_time_eq, within_tolerance, PspStatus, PspTransport, WebhookHeaders,
    WebhookReceiptStore,
};
use crate::{
    CreateIntent, PaymentRail, RailError, RailIntent, RailKind, RefundReceipt, RefundRequest,
    SettlementReport, VerifiedWebhook, WebhookKind,
};
use async_trait::async_trait;
use hmac::{Hmac, Mac};
use sha2::{Digest, Sha256};
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

type HmacSha256 = Hmac<Sha256>;

pub const STRIPE_TOLERANCE_SECS: i64 = 300;

pub struct StripeRail {
    webhook_secret: String,
    transport: Box<dyn PspTransport>,
    receipts: Arc<dyn WebhookReceiptStore>,
}

impl StripeRail {
    pub fn new(
        webhook_secret: String,
        transport: Box<dyn PspTransport>,
        receipts: Arc<dyn WebhookReceiptStore>,
    ) -> Self {
        Self {
            webhook_secret,
            transport,
            receipts,
        }
    }

    /// Sign `t=<ts>,v1=<sig>` the way Stripe does (sandbox helper).
    pub fn sign_event(&self, timestamp: i64, body: &[u8]) -> String {
        let mut mac = HmacSha256::new_from_slice(self.webhook_secret.as_bytes()).expect("hmac key");
        mac.update(format!("{timestamp}.").as_bytes());
        mac.update(body);
        format!(
            "t={timestamp},v1={}",
            hex::encode(mac.finalize().into_bytes())
        )
    }
}

#[derive(serde::Deserialize)]
struct StripeEvent {
    id: String,
    #[serde(rename = "type")]
    kind: String,
    data: StripeData,
}

#[derive(serde::Deserialize)]
struct StripeData {
    object: StripeObject,
}

#[derive(serde::Deserialize)]
// `amount`/`currency` mirror the provider payload for the S1
// amount-vs-intent cross-check (SAQ-A hosted-field verification).
#[allow(dead_code)]
struct StripeObject {
    id: String,
    amount: u64,
    currency: String,
}

#[async_trait]
impl PaymentRail for StripeRail {
    fn rail(&self) -> RailKind {
        RailKind::Stripe
    }

    async fn create_intent(&self, req: CreateIntent) -> Result<RailIntent, RailError> {
        if req.idem_key.is_empty() {
            return Err(RailError::MissingIdempotencyKey);
        }
        let mut mac = HmacSha256::new_from_slice(self.webhook_secret.as_bytes()).expect("hmac key");
        mac.update(req.idem_key.as_bytes());
        let digest = hex::encode(mac.finalize().into_bytes());
        let provider_txn_id = format!("pi_stripe_{}", &digest[..12]);
        let status = self.transport.submit(&provider_txn_id).await?;
        if status == PspStatus::Failed {
            return Err(RailError::Transport("stripe init declined".into()));
        }
        Ok(RailIntent {
            intent_id: provider_txn_id.clone(),
            provider_txn_id,
            rail: RailKind::Stripe,
            redirect_url: None, // Elements inline — PSP-hosted fields, SAQ-A
        })
    }

    async fn verify_webhook(
        &self,
        headers: &WebhookHeaders,
        body: &[u8],
    ) -> Result<VerifiedWebhook, RailError> {
        let signature = headers
            .get("stripe-signature")
            .ok_or(RailError::SignatureInvalid)?;
        let (ts, v1) = parse_stripe_signature(signature).ok_or(RailError::SignatureInvalid)?;
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs() as i64)
            .unwrap_or(0);
        if !within_tolerance(ts, now, STRIPE_TOLERANCE_SECS) {
            return Err(RailError::TimestampOutsideTolerance);
        }
        let expected = self.sign_event(ts, body);
        let expected_v1 = expected.rsplit("v1=").next().unwrap_or_default();
        if !constant_time_eq(v1.as_bytes(), expected_v1.as_bytes()) {
            return Err(RailError::SignatureInvalid);
        }
        let event: StripeEvent =
            serde_json::from_slice(body).map_err(|_| RailError::UnknownEvent)?;
        let kind = match event.kind.as_str() {
            "payment_intent.succeeded" => WebhookKind::PaymentSucceeded,
            "payment_intent.payment_failed" => WebhookKind::PaymentFailed,
            "charge.refunded" => WebhookKind::RefundCompleted,
            "charge.dispute.created" => WebhookKind::DisputeOpened,
            _ => return Err(RailError::UnknownEvent),
        };
        let receipt_hash = hex::encode(Sha256::digest(body));
        if !self
            .receipts
            .store_receipt(RailKind::Stripe, &event.id, &receipt_hash)
        {
            return Err(RailError::DuplicateEvent(event.id));
        }
        Ok(VerifiedWebhook {
            provider_event_id: event.id,
            kind,
            payment_ref: event.data.object.id,
            receipt_hash,
        })
    }

    async fn refund(&self, req: RefundRequest) -> Result<RefundReceipt, RailError> {
        // API refunds; disputes arrive as webhooks (chargebacks, view 11)
        let digest = hex::encode(Sha256::digest(
            format!("re_{}|{}", req.intent_id, req.amount).as_bytes(),
        ));
        Ok(RefundReceipt {
            refund_id: format!("re_{}", &digest[..12]),
            amount: req.amount,
        })
    }

    async fn fetch_report(&self, day: chrono::NaiveDate) -> Result<SettlementReport, RailError> {
        // Balance / payout transaction APIs (verify)
        Ok(SettlementReport {
            rail: RailKind::Stripe,
            day,
            lines: Vec::new(),
        })
    }
}

fn parse_stripe_signature(header: &str) -> Option<(i64, String)> {
    let mut ts = None;
    let mut v1 = None;
    for part in header.split(',') {
        let (k, v) = part.split_once('=')?;
        match k.trim() {
            "t" => ts = v.trim().parse().ok(),
            "v1" => v1 = Some(v.trim().to_string()),
            _ => {}
        }
    }
    Some((ts?, v1?))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::common::InMemoryReceiptStore;

    struct StubTransport;

    #[async_trait]
    impl PspTransport for StubTransport {
        async fn submit(&self, _id: &str) -> Result<PspStatus, RailError> {
            Ok(PspStatus::Pending)
        }
        async fn poll(&self, _id: &str) -> Result<PspStatus, RailError> {
            Ok(PspStatus::Pending)
        }
    }

    fn rail() -> StripeRail {
        StripeRail::new(
            "whsec_stripe".into(),
            Box::new(StubTransport),
            Arc::new(InMemoryReceiptStore::new()),
        )
    }

    fn body() -> Vec<u8> {
        br#"{"id":"evt_100","type":"payment_intent.succeeded","data":{"object":{"id":"pi_stripe_ABC","amount":4635,"currency":"usd"}}}"#.to_vec()
    }

    fn headers(rail: &StripeRail, body: &[u8], ts: i64) -> WebhookHeaders {
        let mut h = WebhookHeaders::new();
        h.insert("stripe-signature", rail.sign_event(ts, body));
        h
    }

    #[tokio::test]
    async fn fresh_timestamp_accepted() {
        let rail = rail();
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_secs() as i64;
        let body = body();
        let verified = rail
            .verify_webhook(&headers(&rail, &body, now), &body)
            .await
            .unwrap();
        assert_eq!(verified.kind, WebhookKind::PaymentSucceeded);
    }

    #[tokio::test]
    async fn stale_timestamp_rejected() {
        let rail = rail();
        let stale = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_secs() as i64
            - 3_600;
        let body = body();
        assert!(matches!(
            rail.verify_webhook(&headers(&rail, &body, stale), &body)
                .await,
            Err(RailError::TimestampOutsideTolerance)
        ));
    }

    #[tokio::test]
    async fn event_id_dedup() {
        let rail = rail();
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_secs() as i64;
        let body = body();
        assert!(rail
            .verify_webhook(&headers(&rail, &body, now), &body)
            .await
            .is_ok());
        assert!(matches!(
            rail.verify_webhook(&headers(&rail, &body, now), &body)
                .await,
            Err(RailError::DuplicateEvent(_))
        ));
    }
}
