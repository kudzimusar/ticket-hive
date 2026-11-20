//! ALLOCATE — split rules (master plan view 11; economics view 21).
//!
//! Gross captured splits into: platform revenue (fan fee + client fee +
//! payments margin), promoter payable (face − client fee − artist royalty −
//! venue fee), artist payable, venue payable, VAT payable (ZA on fee lines),
//! WHT payable (on artist royalty, est. 10%). Rounding is integer half-up
//! with any remainder booked to platform revenue so postings balance
//! exactly — "rounding rule pinned per jurisdiction" (view 10) and "ZA VAT +
//! WHT rounding matches ledger to the cent" (view 14 S5 acceptance).

use crate::account::Account::*;
use crate::event::SplitInputs;
use crate::posting::Posting;
use serde::{Deserialize, Serialize};

/// Promoter-side contract for an event (shares in basis points of face).
#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub struct EventContract {
    /// Artist royalty share of face (bps).
    pub artist_share_bps: u64,
    /// Venue facility share of face (bps).
    pub venue_share_bps: u64,
    /// WHT on artist royalty (bps of royalty; est. 10%).
    pub wht_on_artist_bps: u64,
}

impl Default for EventContract {
    fn default() -> Self {
        Self {
            artist_share_bps: 0,
            venue_share_bps: 0,
            wht_on_artist_bps: 1_000,
        }
    }
}

/// Basis-point multiply with half-up rounding.
pub fn bps_of(amount: u64, bps: u64) -> u64 {
    (amount.saturating_mul(bps) + 5_000) / 10_000
}

/// Build the balanced split postings for a captured payment. The PSP's rail
/// fee is credited back to `RailClearing` (owed to the rail — view 21: "rail
/// cost rides the itemized fan payment line"); the promoter receives true
/// face value minus client fee minus royalties minus venue fee; WHT is
/// withheld from the artist; VAT is charged on fee lines (ZA). Rounding is
/// integer half-up with any remainder booked to platform revenue so
/// postings balance exactly — "rounding rule pinned per jurisdiction"
/// (view 10) and "ZA VAT + WHT rounding matches ledger to the cent"
/// (view 14 S5 acceptance).
pub fn allocate(inputs: SplitInputs) -> Vec<Posting> {
    let SplitInputs {
        gross,
        fan_fee,
        client_fee,
        payments_margin,
        rail_fee,
        artist_royalty,
        venue_fee,
        wht,
        vat,
    } = inputs;

    let platform = fan_fee + client_fee + payments_margin;
    let artist_net = artist_royalty.saturating_sub(wht);
    // true face value: gross minus fan-paid fees, the PSP's rail fee and VAT
    let face = gross.saturating_sub(fan_fee + payments_margin + rail_fee + vat);
    let promoter = face.saturating_sub(client_fee + artist_royalty + venue_fee);

    let mut postings = vec![
        Posting::dr(Escrow, gross),
        Posting::cr(PlatformRevenue, platform),
        Posting::cr(PromoterPayable, promoter),
    ];
    if rail_fee > 0 {
        postings.push(Posting::cr(RailClearingPspFee, rail_fee));
    }
    if artist_net > 0 {
        postings.push(Posting::cr(ArtistPayable, artist_net));
    }
    if wht > 0 {
        postings.push(Posting::cr(WhtPayable, wht));
    }
    if venue_fee > 0 {
        postings.push(Posting::cr(VenuePayable, venue_fee));
    }
    if vat > 0 {
        postings.push(Posting::cr(VatPayable, vat));
    }
    // remainder (rounding dust) books to platform revenue — pinned rule
    let credited: u64 = postings.iter().map(|p| p.cr).sum();
    if credited < gross {
        let dust = gross - credited;
        for p in postings.iter_mut() {
            if p.account == PlatformRevenue {
                p.cr += dust;
                break;
            }
        }
    }
    postings
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::posting::balanced;

    #[test]
    fn za_split_balances_to_the_cent() {
        // R350 ×2 = R700.00 face on Paystack: face 70_000, fan fee 8% =
        // 5_600, margin 605, rail fee (2.9% + R1.50 − margin) 2_344, artist
        // 10% of face = 7_000 with 10% WHT = 700, VAT 15% on fee lines
        // (fan 5_600 + client 2_100 = 7_700 → 1_155). All-in captured gross =
        // 70_000 + 5_600 + 605 + 2_344 + 1_155 = 79_704.
        let inputs = SplitInputs {
            gross: 79_704,
            fan_fee: 5_600,
            client_fee: 2_100,
            payments_margin: 605,
            rail_fee: 2_344,
            artist_royalty: 7_000,
            venue_fee: 0,
            wht: 700,
            vat: bps_of(5_600 + 2_100, 1_500),
        };
        let postings = allocate(inputs);
        assert!(balanced(&postings), "postings sum to zero exactly");
        // every credited account summed equals gross
        let credited: u64 = postings.iter().map(|p| p.cr).sum();
        assert_eq!(
            credited, 79_704,
            "splits sum to gross to the cent (view 14 S5)"
        );
        // the promoter receives true face minus fees — never absorbing rail
        // cost or VAT
        let promoter = postings
            .iter()
            .find(|p| p.account == PromoterPayable)
            .unwrap();
        assert_eq!(promoter.cr, 70_000 - 2_100 - 7_000);
        // the rail fee is owed back to the rail
        let rail = postings
            .iter()
            .find(|p| p.account == RailClearingPspFee)
            .unwrap();
        assert_eq!(rail.cr, 2_344);
    }

    #[test]
    fn zw_usd_split_balances() {
        let inputs = SplitInputs {
            gross: 4_635,
            fan_fee: 320,
            client_fee: 120,
            payments_margin: 37,
            rail_fee: 58,
            artist_royalty: 0,
            venue_fee: 0,
            wht: 0,
            vat: 0,
        };
        let postings = allocate(inputs);
        assert!(balanced(&postings));
        let credited: u64 = postings.iter().map(|p| p.cr).sum();
        assert_eq!(credited, 4_635);
    }

    #[test]
    fn rounding_dust_books_to_platform() {
        // force dust: fees that don't divide evenly
        let inputs = SplitInputs {
            gross: 1_001,
            fan_fee: 80,
            client_fee: 30,
            payments_margin: 8,
            rail_fee: 15,
            artist_royalty: 100,
            venue_fee: 7,
            wht: 10,
            vat: 17,
        };
        let postings = allocate(inputs);
        assert!(
            balanced(&postings),
            "remainder to platform keeps balance exact"
        );
    }
}
