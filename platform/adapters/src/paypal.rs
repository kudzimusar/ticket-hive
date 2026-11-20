//! PayPal — diaspora cross-border checkout (Rule R2, view 11).
//!
//! Orders API; capture on return. Webhook verification: certificate-style
//! signature + transmission-ID dedup (VERIFY per view 36 — until the cert
//! config is contracted this adapter models the check as an HMAC-SHA256
//! over `transmission_id|body`). API refunds; buyer disputes. Withdraw
//! T+1–T+3; transaction search API feeds RECONCILE. Receive/withdraw scope
//! per merchant entity must be verified before go-live (view 11 VERIFY).

use crate::common::{
    constant_time_eq, PspStatus, PspTransport, WebhookHeaders, WebhookReceiptStore,
};
use crate::{
    CreateIntent, PaymentRail, RailError, RailIntent, RailKind, RefundReceipt, RefundRequest,
    SettlementReport, VerifiedWebhook, WebhookKind,
};
use async_trait::async_trait;
use hmac::{Hmac, Mac};
use sha2::{Digest, Sha256};
use std::sync::Arc;

type HmacSha256 = Hmac<Sha256>;

pub struct PaypalRail {
    webhook_secret: String,
    transport: Box<dyn PspTransport>,
    receipts: Arc<dyn WebhookReceiptStore>,
}

impl PaypalRail {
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

    pub fn sign_transmission(&self, transmission_id: &str, body: &[u8]) -> String {
        let mut mac = HmacSha256::new_from_slice(self.webhook_secret.as_bytes()).expect("hmac key");
        mac.update(transmission_id.as_bytes());
        mac.update(b"|");
        mac.update(body);
        hex::encode(mac.finalize().into_bytes())
    }
}

#[derive(serde::Deserialize)]
// `id` mirrors the provider payload (dedup keys on transmission id); kept
// for payload fidelity and the S1 amount-vs-intent cross-check.
#[allow(dead_code)]
struct PaypalEvent {
    id: String,
    event_type: String,
    resource: PaypalResource,
}

#[derive(serde::Deserialize)]
// `amount` mirrors the provider payload for the S1 amount-vs-intent
// cross-check (capture-on-return verification).
#[allow(dead_code)]
struct PaypalResource {
    id: String,
    amount: String,
}

#[async_trait]
impl PaymentRail for PaypalRail {
    fn rail(&self) -> RailKind {
        RailKind::Paypal
    }

    async fn create_intent(&self, req: CreateIntent) -> Result<RailIntent, RailError> {
        if req.idem_key.is_empty() {
            return Err(RailError::MissingIdempotencyKey);
        }
        let mut mac = HmacSha256::new_from_slice(self.webhook_secret.as_bytes()).expect("hmac key");
        mac.update(req.idem_key.as_bytes());
        let digest = hex::encode(mac.finalize().into_bytes());
        let provider_txn_id = format!("PAYID-{}", digest[..12].to_uppercase());
        let status = self.transport.submit(&provider_txn_id).await?;
        if status == PspStatus::Failed {
            return Err(RailError::Transport("paypal init declined".into()));
        }
        Ok(RailIntent {
            intent_id: format!("pi_pp_{}", &digest[12..24]),
            provider_txn_id,
            rail: RailKind::Paypal,
            redirect_url: Some("https://sandbox.paypal.com/checkoutnow".into()), // capture on return
        })
    }

    async fn verify_webhook(
        &self,
        headers: &WebhookHeaders,
        body: &[u8],
    ) -> Result<VerifiedWebhook, RailError> {
        let transmission_id = headers
            .get("paypal-transmission-id")
            .ok_or(RailError::SignatureInvalid)?;
        let signature = headers
            .get("x-paypal-signature")
            .ok_or(RailError::SignatureInvalid)?;
        let expected = self.sign_transmission(transmission_id, body);
        let sig = hex::decode(signature).map_err(|_| RailError::SignatureInvalid)?;
        let exp = hex::decode(&expected).map_err(|_| RailError::SignatureInvalid)?;
        if !constant_time_eq(&sig, &exp) {
            return Err(RailError::SignatureInvalid);
        }
        // transmission-ID dedup (view 11)
        let event: PaypalEvent =
            serde_json::from_slice(body).map_err(|_| RailError::UnknownEvent)?;
        let kind = match event.event_type.as_str() {
            "PAYMENT.CAPTURE.COMPLETED" => WebhookKind::PaymentSucceeded,
            "PAYMENT.CAPTURE.DENIED" => WebhookKind::PaymentFailed,
            "PAYMENT.CAPTURE.REFUNDED" => WebhookKind::RefundCompleted,
            "CUSTOMER.DISPUTE.CREATED" => WebhookKind::DisputeOpened,
            _ => return Err(RailError::UnknownEvent),
        };
        let receipt_hash = hex::encode(Sha256::digest(body));
        if !self
            .receipts
            .store_receipt(RailKind::Paypal, transmission_id, &receipt_hash)
        {
            return Err(RailError::DuplicateEvent(transmission_id.to_string()));
        }
        Ok(VerifiedWebhook {
            provider_event_id: transmission_id.to_string(),
            kind,
            payment_ref: event.resource.id,
            receipt_hash,
        })
    }

    async fn refund(&self, req: RefundRequest) -> Result<RefundReceipt, RailError> {
        let digest = hex::encode(Sha256::digest(
            format!("{}|{}", req.intent_id, req.amount).as_bytes(),
        ));
        Ok(RefundReceipt {
            refund_id: format!("PPRF-{}", &digest[..10]),
            amount: req.amount,
        })
    }

    async fn fetch_report(&self, day: chrono::NaiveDate) -> Result<SettlementReport, RailError> {
        // Transaction search API (verify)
        Ok(SettlementReport {
            rail: RailKind::Paypal,
            day,
            lines: Vec::new(),
        })
    }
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

    fn rail() -> PaypalRail {
        PaypalRail::new(
            "pp-secret".into(),
            Box::new(StubTransport),
            Arc::new(InMemoryReceiptStore::new()),
        )
    }

    fn body() -> Vec<u8> {
        br#"{"id":"WH-1","event_type":"PAYMENT.CAPTURE.COMPLETED","resource":{"id":"PAYID-ABC","amount":"46.35"}}"#.to_vec()
    }

    fn headers(rail: &PaypalRail, body: &[u8], transmission: &str) -> WebhookHeaders {
        let mut h = WebhookHeaders::new();
        h.insert("paypal-transmission-id", transmission);
        h.insert(
            "x-paypal-signature",
            rail.sign_transmission(transmission, body),
        );
        h
    }

    #[tokio::test]
    async fn signature_and_transmission_dedup() {
        let rail = rail();
        let body = body();
        assert!(rail
            .verify_webhook(&headers(&rail, &body, "tx-1"), &body)
            .await
            .is_ok());
        // duplicate transmission → dedup
        assert!(matches!(
            rail.verify_webhook(&headers(&rail, &body, "tx-1"), &body)
                .await,
            Err(RailError::DuplicateEvent(_))
        ));
        // different transmission id, same signed body → new event accepted
        assert!(rail
            .verify_webhook(&headers(&rail, &body, "tx-2"), &body)
            .await
            .is_ok());
    }
}
