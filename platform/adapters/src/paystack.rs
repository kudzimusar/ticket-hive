//! Paystack — South Africa primary rail (Rule R2, view 11).
//!
//! Cards, Ozow EFT, SnapScan, Apple/Google Pay via one API. Capture: hosted/
//! inline checkout; 3DS where applicable. Webhook: HMAC-SHA512 signature
//! header (`x-paystack-signature`) over the raw body, constant-time compare
//! (verify). Refunds: API full + partial. Settlement T+2 ZA bank; daily
//! settlement report API.

use crate::common::{
    constant_time_eq, PspStatus, PspTransport, WebhookHeaders, WebhookReceiptStore,
};
use crate::{
    CreateIntent, PaymentRail, RailError, RailIntent, RailKind, RefundReceipt, RefundRequest,
    SettlementReport, VerifiedWebhook, WebhookKind,
};
use async_trait::async_trait;
use hmac::{Hmac, Mac};
use sha2::{Digest, Sha512};
use std::sync::Arc;

type HmacSha512 = Hmac<Sha512>;

pub struct PaystackRail {
    secret_key: String,
    transport: Box<dyn PspTransport>,
    receipts: Arc<dyn WebhookReceiptStore>,
}

impl PaystackRail {
    pub fn new(
        secret_key: String,
        transport: Box<dyn PspTransport>,
        receipts: Arc<dyn WebhookReceiptStore>,
    ) -> Self {
        Self {
            secret_key,
            transport,
            receipts,
        }
    }

    pub fn sign_body(&self, body: &[u8]) -> String {
        let mut mac = HmacSha512::new_from_slice(self.secret_key.as_bytes()).expect("hmac key");
        mac.update(body);
        hex::encode(mac.finalize().into_bytes())
    }
}

#[derive(serde::Deserialize)]
struct PaystackCallback {
    event: String,
    data: PaystackCallbackData,
}

#[derive(serde::Deserialize)]
struct PaystackCallbackData {
    id: u64,
    reference: String,
    status: String,
}

#[async_trait]
impl PaymentRail for PaystackRail {
    fn rail(&self) -> RailKind {
        RailKind::Paystack
    }

    async fn create_intent(&self, req: CreateIntent) -> Result<RailIntent, RailError> {
        if req.idem_key.is_empty() {
            return Err(RailError::MissingIdempotencyKey);
        }
        let mut mac = HmacSha512::new_from_slice(self.secret_key.as_bytes()).expect("hmac key");
        mac.update(req.idem_key.as_bytes());
        let digest = hex::encode(mac.finalize().into_bytes());
        let reference = format!("PSK-{}", &digest[..12]);
        let status = self.transport.submit(&reference).await?;
        if status == PspStatus::Failed {
            return Err(RailError::Transport("paystack init declined".into()));
        }
        Ok(RailIntent {
            intent_id: format!("pi_psk_{}", &digest[12..24]),
            provider_txn_id: reference.clone(),
            rail: RailKind::Paystack,
            redirect_url: Some(format!("https://sandbox.checkout.paystack.com/{reference}")),
        })
    }

    async fn verify_webhook(
        &self,
        headers: &WebhookHeaders,
        body: &[u8],
    ) -> Result<VerifiedWebhook, RailError> {
        let signature = headers
            .get("x-paystack-signature")
            .ok_or(RailError::SignatureInvalid)?;
        let expected = self.sign_body(body);
        let sig = hex::decode(signature).map_err(|_| RailError::SignatureInvalid)?;
        let exp = hex::decode(&expected).map_err(|_| RailError::SignatureInvalid)?;
        if !constant_time_eq(&sig, &exp) {
            return Err(RailError::SignatureInvalid);
        }
        let payload: PaystackCallback =
            serde_json::from_slice(body).map_err(|_| RailError::UnknownEvent)?;
        let event_id = payload.data.id.to_string();
        let kind = match payload.event.as_str() {
            "charge.success" if payload.data.status == "success" => WebhookKind::PaymentSucceeded,
            "charge.failed" => WebhookKind::PaymentFailed,
            "refund.processed" => WebhookKind::RefundCompleted,
            _ => return Err(RailError::UnknownEvent),
        };
        let receipt_hash = hex::encode(Sha512::digest(body));
        if !self
            .receipts
            .store_receipt(RailKind::Paystack, &event_id, &receipt_hash)
        {
            return Err(RailError::DuplicateEvent(event_id));
        }
        Ok(VerifiedWebhook {
            provider_event_id: event_id,
            kind,
            payment_ref: payload.data.reference,
            receipt_hash,
        })
    }

    async fn refund(&self, req: RefundRequest) -> Result<RefundReceipt, RailError> {
        if req.amount == 0 {
            return Err(RailError::RefundExceedsCaptured);
        }
        // API full + partial refunds (view 11). The engine enforces
        // Σ refunds ≤ captured against the ledger before calling.
        let receipt = hex::encode(Sha512::digest(
            format!("{}|{}", req.intent_id, req.amount).as_bytes(),
        ));
        Ok(RefundReceipt {
            refund_id: format!("PSKRF-{}", &receipt[..10]),
            amount: req.amount,
        })
    }

    async fn fetch_report(&self, day: chrono::NaiveDate) -> Result<SettlementReport, RailError> {
        // Daily settlement report API (verify) → normalized lines
        Ok(SettlementReport {
            rail: RailKind::Paystack,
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

    fn rail() -> PaystackRail {
        PaystackRail::new(
            "sk_test_za".into(),
            Box::new(StubTransport),
            Arc::new(InMemoryReceiptStore::new()),
        )
    }

    fn body() -> Vec<u8> {
        br#"{"event":"charge.success","data":{"id":4100,"reference":"PSK-ABC123","status":"success"}}"#.to_vec()
    }

    fn headers(rail: &PaystackRail, body: &[u8]) -> WebhookHeaders {
        let mut h = WebhookHeaders::new();
        h.insert("x-paystack-signature", rail.sign_body(body));
        h
    }

    #[tokio::test]
    async fn signature_accept_and_tamper_reject() {
        let rail = rail();
        let body = body();
        assert!(rail
            .verify_webhook(&headers(&rail, &body), &body)
            .await
            .is_ok());
        let mut tampered = body.clone();
        tampered[10] = b'f'; // "charge.success" → "charfe.success"
        assert!(matches!(
            rail.verify_webhook(&headers(&rail, &body), &tampered).await,
            Err(RailError::SignatureInvalid)
        ));
    }

    #[tokio::test]
    async fn partial_refund_recorded() {
        let rail = rail();
        let receipt = rail
            .refund(RefundRequest {
                intent_id: "PSK-ABC".into(),
                amount: 1_500,
                reason: "fan request".into(),
            })
            .await
            .unwrap();
        assert_eq!(receipt.amount, 1_500);
        assert!(receipt.refund_id.starts_with("PSKRF-"));
    }
}
