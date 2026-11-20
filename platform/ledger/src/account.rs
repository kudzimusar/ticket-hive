//! Chart of accounts (master plan view 10).
//!
//! The chart covers the three inventory unit-flow accounts, rail clearing,
//! the client-money escrow, platform revenue, the payable parties, tax
//! accounts, the safeguarded bank, per-currency money accounts and FX pair
//! accounts used to bridge conversions.

use serde::{Deserialize, Serialize};
use std::fmt;
use std::str::FromStr;
use thiserror::Error;

/// Payment rails mirrored from `adapters::RailKind` so the ledger crate stays
/// self-contained at the crate boundary (master plan view 9 packaging).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
pub enum Rail {
    /// Zimbabwe mobile money / ZimSwitch / bank transfer.
    Paynow,
    /// ZA primary PSP.
    Paystack,
    /// International / diaspora cards.
    Stripe,
    /// Diaspora alternative wallet.
    PayPal,
    /// ZA EFT rail (via the Paystack integration).
    Ozow,
}

impl fmt::Display for Rail {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let s = match self {
            Rail::Paynow => "paynow",
            Rail::Paystack => "paystack",
            Rail::Stripe => "stripe",
            Rail::PayPal => "paypal",
            Rail::Ozow => "ozow",
        };
        f.write_str(s)
    }
}

impl FromStr for Rail {
    type Err = AccountParseError;
    fn from_str(s: &str) -> Result<Self, Self::Err> {
        match s {
            "paynow" => Ok(Rail::Paynow),
            "paystack" => Ok(Rail::Paystack),
            "stripe" => Ok(Rail::Stripe),
            "paypal" => Ok(Rail::PayPal),
            "ozow" => Ok(Rail::Ozow),
            other => Err(AccountParseError::UnknownSegment(other.to_string())),
        }
    }
}

/// Currencies of the Phase 0 markets (USD list pricing in Zimbabwe, ZAR in
/// South Africa, ZiG for local ZW settlement legs).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
pub enum Ccy {
    /// United States dollar.
    Usd,
    /// South African rand.
    Zar,
    /// Zimbabwe Gold (ZiG).
    Zig,
}

impl fmt::Display for Ccy {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let s = match self {
            Ccy::Usd => "USD",
            Ccy::Zar => "ZAR",
            Ccy::Zig => "ZIG",
        };
        f.write_str(s)
    }
}

impl FromStr for Ccy {
    type Err = AccountParseError;
    fn from_str(s: &str) -> Result<Self, Self::Err> {
        match s {
            "USD" => Ok(Ccy::Usd),
            "ZAR" => Ok(Ccy::Zar),
            "ZIG" => Ok(Ccy::Zig),
            other => Err(AccountParseError::UnknownSegment(other.to_string())),
        }
    }
}

/// Chart of accounts (view 10).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
pub enum Account {
    /// Unsold stock (unit-flow, measured in tickets).
    InventoryAvailable,
    /// Stock under active holds (unit-flow).
    InventoryHeld,
    /// Stock committed to paid orders (unit-flow).
    InventoryIssued,
    /// What a rail owes us, per rail and currency.
    RailClearing {
        /// Owning rail.
        rail: Rail,
        /// Currency of the position.
        ccy: Ccy,
    },
    /// Client money held in segregated escrow (liability).
    Escrow,
    /// Platform fee revenue (fan fee, payments margin, client fee).
    PlatformRevenue,
    /// Promoter share payable.
    PromoterPayable,
    /// Venue facility share payable.
    VenuePayable,
    /// Artist royalty share payable (net of WHT).
    ArtistPayable,
    /// VAT collected on fee lines, owed to the tax authority.
    VatPayable,
    /// Withholding tax on artist royalties, owed to the tax authority.
    WhtPayable,
    /// Safeguarded (segregated) bank account holding client money.
    SafeguardedBank,
    /// Per-currency money position.
    Money {
        /// Currency of the position.
        ccy: Ccy,
    },
    /// FX pair account bridging a conversion between two currency legs so
    /// every event's postings still sum to zero.
    FxPair {
        /// Currency sold.
        base: Ccy,
        /// Currency bought.
        quote: Ccy,
    },
}

impl fmt::Display for Account {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Account::InventoryAvailable => f.write_str("inventory.available"),
            Account::InventoryHeld => f.write_str("inventory.held"),
            Account::InventoryIssued => f.write_str("inventory.issued"),
            Account::RailClearing { rail, ccy } => write!(f, "rail_clearing.{rail}.{ccy}"),
            Account::Escrow => f.write_str("escrow"),
            Account::PlatformRevenue => f.write_str("platform_revenue"),
            Account::PromoterPayable => f.write_str("promoter_payable"),
            Account::VenuePayable => f.write_str("venue_payable"),
            Account::ArtistPayable => f.write_str("artist_payable"),
            Account::VatPayable => f.write_str("vat_payable"),
            Account::WhtPayable => f.write_str("wht_payable"),
            Account::SafeguardedBank => f.write_str("safeguarded_bank"),
            Account::Money { ccy } => write!(f, "money.{ccy}"),
            Account::FxPair { base, quote } => write!(f, "fx.{base}/{quote}"),
        }
    }
}

/// Malformed account name.
#[derive(Debug, Error)]
#[error("cannot parse account segment {0}")]
pub struct AccountParseError(String);

impl FromStr for Account {
    type Err = AccountParseError;
    fn from_str(s: &str) -> Result<Self, Self::Err> {
        let err = |seg: &str| AccountParseError(seg.to_string());
        let (head, rest) = s.split_once('.').ok_or_else(|| err(s))?;
        match head {
            "inventory" => match rest {
                "available" => Ok(Account::InventoryAvailable),
                "held" => Ok(Account::InventoryHeld),
                "issued" => Ok(Account::InventoryIssued),
                other => Err(err(other)),
            },
            "rail_clearing" => {
                let (rail, ccy) = rest.split_once('.').ok_or_else(|| err(rest))?;
                Ok(Account::RailClearing {
                    rail: Rail::from_str(rail)?,
                    ccy: Ccy::from_str(ccy)?,
                })
            }
            "escrow" => Ok(Account::Escrow),
            "platform_revenue" => Ok(Account::PlatformRevenue),
            "promoter_payable" => Ok(Account::PromoterPayable),
            "venue_payable" => Ok(Account::VenuePayable),
            "artist_payable" => Ok(Account::ArtistPayable),
            "vat_payable" => Ok(Account::VatPayable),
            "wht_payable" => Ok(Account::WhtPayable),
            "safeguarded_bank" => Ok(Account::SafeguardedBank),
            "money" => Ok(Account::Money {
                ccy: Ccy::from_str(rest)?,
            }),
            "fx" => {
                let (base, quote) = rest.split_once('/').ok_or_else(|| err(rest))?;
                Ok(Account::FxPair {
                    base: Ccy::from_str(base)?,
                    quote: Ccy::from_str(quote)?,
                })
            }
            other => Err(err(other)),
        }
    }
}

/// Balance-sheet classification used by the replay invariant (view 16: no
/// negative balances on monetary accounts).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum AccountClass {
    /// Debit-natural: net (ΣDr − ΣCr) must never go negative.
    Asset,
    /// Credit-natural: net (ΣCr − ΣDr) must never go negative.
    Liability,
    /// Unit-flow ticket accounts: measured in tickets, not money. Opening
    /// stock is provisioned at event creation (the TrailBase operational
    /// store, Rule R3) and the view 16 negative-balance invariant is asserted
    /// on monetary accounts.
    UnitFlow,
    /// FX pair accounts bridge conversion legs in both currencies; their net
    /// sign varies with the position and is exempt from the check.
    FxPosition,
}

impl Account {
    /// Balance-sheet class of the account.
    pub fn class(self) -> AccountClass {
        match self {
            Account::InventoryAvailable | Account::InventoryHeld | Account::InventoryIssued => {
                AccountClass::UnitFlow
            }
            Account::RailClearing { .. }
            | Account::SafeguardedBank
            | Account::Money { .. } => AccountClass::Asset,
            Account::FxPair { .. } => AccountClass::FxPosition,
            Account::Escrow
            | Account::PlatformRevenue
            | Account::PromoterPayable
            | Account::VenuePayable
            | Account::ArtistPayable
            | Account::VatPayable
            | Account::WhtPayable => AccountClass::Liability,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn display_and_parse_roundtrip() {
        for account in [
            Account::InventoryAvailable,
            Account::InventoryHeld,
            Account::InventoryIssued,
            Account::RailClearing {
                rail: Rail::Paystack,
                ccy: Ccy::Zar,
            },
            Account::Escrow,
            Account::PlatformRevenue,
            Account::PromoterPayable,
            Account::VenuePayable,
            Account::ArtistPayable,
            Account::VatPayable,
            Account::WhtPayable,
            Account::SafeguardedBank,
            Account::Money { ccy: Ccy::Usd },
            Account::FxPair {
                base: Ccy::Usd,
                quote: Ccy::Zar,
            },
        ] {
            let text = account.to_string();
            let parsed = Account::from_str(&text).expect("roundtrip parses");
            assert_eq!(parsed, account, "roundtrip failed for {text}");
        }
    }

    #[test]
    fn malformed_accounts_are_rejected() {
        assert!(Account::from_str("inventory.sold").is_err());
        assert!(Account::from_str("rail_clearing.paynow").is_err());
        assert!(Account::from_str("nope").is_err());
    }

    #[test]
    fn classes_match_the_chart() {
        assert_eq!(Account::Escrow.class(), AccountClass::Liability);
        assert_eq!(
            Account::RailClearing {
                rail: Rail::Ozow,
                ccy: Ccy::Zar
            }
            .class(),
            AccountClass::Asset
        );
        assert_eq!(Account::InventoryIssued.class(), AccountClass::UnitFlow);
        assert_eq!(
            Account::FxPair {
                base: Ccy::Usd,
                quote: Ccy::Zar
            }
            .class(),
            AccountClass::FxPosition
        );
    }
}
