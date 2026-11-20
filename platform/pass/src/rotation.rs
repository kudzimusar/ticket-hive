//! Rotating display codes (view 13): short-lived signed codes rotate from a
//! per-holder seed every 30 seconds (30–60s est.); the offline validity
//! window is 10 minutes — a cached pass proves admission for minutes, not
//! months.

use chrono::{DateTime, Duration, Utc};
use hmac::{Hmac, Mac};
use sha2::Sha256;

/// Rotation window: 30s (view 13: "Rotation every 30–60s (est.)").
pub const ROTATION_WINDOW_SECS: i64 = 30;
/// Offline validity window: a cached pass is valid for 10 minutes.
pub const OFFLINE_VALIDITY_SECS: i64 = 600;

type HmacSha256 = Hmac<Sha256>;

const CROCKFORD: &[u8; 32] = b"0123456789ABCDEFGHJKMNPQRSTVWXYZ";

fn window_index(at: DateTime<Utc>) -> i64 {
    at.timestamp() / ROTATION_WINDOW_SECS
}

/// The current display code for a holder: 10 Crockford-base32 chars derived
/// from HMAC-SHA256(seed, window_index).
pub fn display_code(seed: &[u8; 32], at: DateTime<Utc>) -> String {
    let mut mac = HmacSha256::new_from_slice(seed).expect("hmac accepts any key length");
    mac.update(&window_index(at).to_be_bytes());
    let digest = mac.finalize().into_bytes();
    // 8 bytes → 64 bits → base32 → ~13 chars; take first 10
    let mut code = String::new();
    let mut acc: u64 = 0;
    let mut bits = 0u32;
    for byte in digest.iter().take(8) {
        acc = (acc << 8) | *byte as u64;
        bits += 8;
        while bits >= 5 {
            bits -= 5;
            let idx = ((acc >> bits) & 0x1f) as usize;
            code.push(CROCKFORD[idx] as char);
        }
    }
    code.chars().take(10).collect()
}

/// Verify a code with ±`tolerance_windows` slack (scanner side; hardened
/// scanners cache issuer key sets, view 13).
pub fn verify_code(seed: &[u8; 32], code: &str, at: DateTime<Utc>, tolerance_windows: i64) -> bool {
    let normalized: String = code
        .to_uppercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect();
    for delta in -tolerance_windows..=tolerance_windows {
        let at = at + Duration::seconds(delta * ROTATION_WINDOW_SECS);
        if display_code(seed, at) == normalized {
            return true;
        }
    }
    false
}

/// When a cached pass stops proving admission offline.
pub fn offline_expires_at(last_refresh: DateTime<Utc>) -> DateTime<Utc> {
    last_refresh + Duration::seconds(OFFLINE_VALIDITY_SECS)
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    const SEED: [u8; 32] = [7u8; 32];

    fn at(secs: i64) -> DateTime<Utc> {
        Utc.timestamp_opt(1_800_000_000 + secs, 0).unwrap()
    }

    #[test]
    fn deterministic_within_window() {
        assert_eq!(display_code(&SEED, at(0)), display_code(&SEED, at(29)));
    }

    #[test]
    fn rotates_across_boundary() {
        let a = display_code(&SEED, at(0));
        let b = display_code(&SEED, at(30));
        assert_ne!(a, b, "code rotates every 30s");
    }

    #[test]
    fn previous_window_accepted_with_tolerance() {
        let code = display_code(&SEED, at(0));
        assert!(verify_code(&SEED, &code, at(31), 1), "±1 window tolerance");
        assert!(
            !verify_code(&SEED, &code, at(30 * 10), 1),
            "stale beyond tolerance"
        );
    }

    #[test]
    fn offline_validity_is_minutes_not_months() {
        let refresh = at(0);
        let expiry = offline_expires_at(refresh);
        assert_eq!((expiry - refresh).num_seconds(), OFFLINE_VALIDITY_SECS);
        assert!(
            expiry < refresh + Duration::minutes(11),
            "minutes, not months (view 13)"
        );
    }
}
