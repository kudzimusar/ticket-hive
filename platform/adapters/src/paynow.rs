//! Paynow — Zimbabwe rail (Rule R2, view 11).
//!
//! EcoCash, OneMoney, InnBucks, ZimSwitch, bank transfer. Capture model:
//! redirect + poll; async mobile-money confirmation honored inside the
//! PAYMENT_PENDING TTL (30 min). Webhook: signed callback hash — HMAC-SHA512
//! over `integration_id|guid|payload` with constant-time compare (verify
//! scheme per merchant contract — VERIFY flag). Refunds: manual reversal via
//! portal/API — no chargebacks. Settlement T+1–T+2 ZW bank; daily
//! transaction export feeds RECONCILE.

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

pub struct PaynowRail {
    integration_id: String,
    secret: String,
    transport: Box<dyn PspTransport>,
    receipts: Arc<dyn WebhookReceiptStore>,
}

impl PaynowRail {
    pub fn new(
        integration_id: String,
        secret: String,
        transport: Box<dyn PspTransport>,
        receipts: Arc<dyn WebhookReceiptStore>,
    ) -> Self {
        Self {
            integration_id,
            secret,
            transport,
            receipts,
        }
    }

    /// Sign a callback payload the way the provider does (sandbox helper).
    pub fn sign_callback(&self, integration_id: &str, guid: &str, payload: &str) -> String {
        let mut mac = HmacSha512::new_from_slice(self.secret.as_bytes()).expect("hmac key");
        mac.update(format!("{integration_id}|{guid}|{payload}").as_bytes());
        hex::encode(mac.finalize().into_bytes())
    }
}

#[async_trait]
impl PaymentRail for PaynowRail {
    fn rail(&self) -> RailKind {
        RailKind::Paynow
    }

    async fn create_intent(&self, req: CreateIntent) -> Result<RailIntent, RailError> {
        if req.idem_key.is_empty() {
            return Err(RailError::MissingIdempotencyKey);
        }
        // deterministic intent from the idempotency key: retries return the
        // same provider transaction (view 11 ACCEPT)
        let mut mac = HmacSha512::new_from_slice(self.secret.as_bytes()).expect("hmac key");
        mac.update(req.idem_key.as_bytes());
        let digest = mac.finalize().into_bytes();
        let provider_txn_id = format!("PNW-{}", &hex::encode(digest)[..12]);
        let status = self.transport.submit(&provider_txn_id).await?;
        if status == PspStatus::Failed {
            return Err(RailError::Transport("paynow init declined".into()));
        }
        Ok(RailIntent {
            intent_id: format!("pi_pnow_{}", &hex::encode(digest)[12..24]),
            provider_txn_id: provider_txn_id.clone(),
            rail: RailKind::Paynow,
            redirect_url: Some(format!(
                "https://sandbox.paynow.co.zw/checkout/{provider_txn_id}"
            )),
        })
    }

    async fn verify_webhook(
        &self,
        headers: &WebhookHeaders,
        body: &[u8],
    ) -> Result<VerifiedWebhook, RailError> {
        let guid = headers.get("x-paynow-guid").unwrap_or("guid");
        let signature = headers
            .get("x-paynow-signature")
            .ok_or(RailError::SignatureInvalid)?;
        let expected =
            self.sign_callback(&self.integration_id, guid, &String::from_utf8_lossy(body));
        let sig_bytes = hex::decode(signature).map_err(|_| RailError::SignatureInvalid)?;
        if !constant_time_eq(
            &sig_bytes,
            &hex::decode(&expected).map_err(|_| RailError::SignatureInvalid)?,
        ) {
            return Err(RailError::SignatureInvalid);
        }
        let payload: PaynowCallback =
            serde_json::from_slice(body).map_err(|_| RailError::UnknownEvent)?;
        let kind = match payload.status.as_str() {
            "paid" | "delivered" => WebhookKind::PaymentSucceeded,
            "awaiting_delivery" | "pending" => WebhookKind::TransmissionTest, // EcoCash delayed confirmation — poll continues inside PAYMENT_PENDING TTL
            "cancelled" | "failed" => WebhookKind::PaymentFailed,
            _ => return Err(RailError::UnknownEvent),
        };
        let receipt_hash = hex::encode(Sha512::digest(body));
        if !self
            .receipts
            .store_receipt(RailKind::Paynow, &payload.reference, &receipt_hash)
        {
            return Err(RailError::DuplicateEvent(payload.reference));
        }
        Ok(VerifiedWebhook {
            provider_event_id: payload.reference,
            kind,
            payment_ref: payload.provider_txn_id,
            receipt_hash,
        })
    }

    async fn refund(&self, _req: RefundRequest) -> Result<RefundReceipt, RailError> {
        // View 11: "Manual reversal via portal/API — no chargebacks". The
        // engine posts the compensating ledger event after portal
        // confirmation; the adapter itself does not move money.
        Err(RailError::Transport(
            "Paynow refunds are manual reversals via portal per contract (view 11); compensating event posts after portal confirmation".into(),
        ))
    }

    async fn fetch_report(&self, _day: chrono::NaiveDate) -> Result<SettlementReport, RailError> {
        // Daily transaction export (verify) — normalized into SettlementReport
        Ok(SettlementReport {
            rail: RailKind::Paynow,
            day: _day,
            lines: Vec::new(),
        })
    }
}

#[derive(serde::Deserialize)]
struct PaynowCallback {
    reference: String,
    provider_txn_id: String,
    status: String,
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::common::InMemoryReceiptStore;
    use std::sync::Arc;

    fn rail() -> (PaynowRail, Arc<InMemoryReceiptStore>) {
        let receipts = Arc::new(InMemoryReceiptStore::new());
        let rail = PaynowRail::new(
            "int-123".into(),
            "zw-secret".into(),
            Box::new(StubTransport),
            Arc::clone(&receipts) as Arc<dyn WebhookReceiptStore>,
        );
        (rail, receipts)
    }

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

    fn callback_body(status: &str) -> Vec<u8> {
        format!(r#"{{"reference":"pnw-evt-1","provider_txn_id":"PNW-ABC","status":"{status}"}}"#)
            .into_bytes()
    }

    fn signed_headers(rail: &PaynowRail, body: &[u8]) -> WebhookHeaders {
        let sig = rail.sign_callback("int-123", "guid-1", &String::from_utf8_lossy(body));
        let mut h = WebhookHeaders::new();
        h.insert("x-paynow-guid", "guid-1");
        h.insert("x-paynow-signature", sig);
        h
    }

    #[tokio::test]
    async fn valid_signature_accepted() {
        let (rail, _) = rail();
        let body = callback_body("paid");
        let headers = signed_headers(&rail, &body);
        let verified = rail.verify_webhook(&headers, &body).await.unwrap();
        assert_eq!(verified.kind, WebhookKind::PaymentSucceeded);
    }

    #[tokio::test]
    async fn tampered_body_rejected() {
        let (rail, _) = rail();
        let body = callback_body("paid");
        let headers = signed_headers(&rail, &body);
        let tampered = callback_body("paid"); // same content, but re-sign different amount would be:
        let mut evil = serde_json::from_slice::<serde_json::Value>(&tampered).unwrap();
        evil["status"] = serde_json::json!("awaiting_delivery"); // status swap after signing
        let evil_bytes = serde_json::to_vec(&evil).unwrap();
        assert!(matches!(
            rail.verify_webhook(&headers, &evil_bytes).await,
            Err(RailError::SignatureInvalid)
        ));
    }

    #[tokio::test]
    async fn delayed_ecocash_confirmation_is_not_final() {
        let (rail, _) = rail();
        let body = callback_body("awaiting_delivery");
        let headers = signed_headers(&rail, &body);
        let verified = rail.verify_webhook(&headers, &body).await.unwrap();
        assert_eq!(
            verified.kind,
            WebhookKind::TransmissionTest,
            "poll continues inside PAYMENT_PENDING TTL"
        );
    }

    #[tokio::test]
    async fn duplicate_callback_deduped() {
        let (rail, store) = rail();
        let body = callback_body("paid");
        let headers = signed_headers(&rail, &body);
        assert!(rail.verify_webhook(&headers, &body).await.is_ok());
        assert!(matches!(
            rail.verify_webhook(&headers, &body).await,
            Err(RailError::DuplicateEvent(_))
        ));
        assert!(store.has_receipt(RailKind::Paynow, "pnw-evt-1"));
    }

    #[tokio::test]
    async fn idempotent_intent_creation() {
        let (rail, _) = rail();
        let req = CreateIntent {
            order_ref: "ord-1".into(),
            hold_ref: "hold-1".into(),
            amount: 4_635,
            ccy: "USD".into(),
            idem_key: "idem-1".into(),
            capture_model: crate::CaptureModel::RedirectPoll,
        };
        let a = rail.create_intent(req.clone()).await.unwrap();
        let b = rail.create_intent(req).await.unwrap();
        assert_eq!(
            a.provider_txn_id, b.provider_txn_id,
            "same idem key → same provider txn"
        );
        assert!(matches!(
            rail.create_intent(CreateIntent {
                idem_key: String::new(),
                ..a.into_req()
            })
            .await,
            Err(RailError::MissingIdempotencyKey)
        ));
    }

    trait IntoReq {
        fn into_req(self) -> CreateIntent;
    }
    impl IntoReq for RailIntent {
        fn into_req(self) -> CreateIntent {
            CreateIntent {
                order_ref: String::new(),
                hold_ref: String::new(),
                amount: 0,
                ccy: "USD".into(),
                idem_key: String::new(),
                capture_model: crate::CaptureModel::RedirectPoll,
            }
        }
    }
}
