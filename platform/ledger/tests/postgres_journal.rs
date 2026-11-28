use std::{process::Command, sync::Arc};
use tickethive_ledger::{
    account::Currency, Account, EconomicEvent, InMemoryJournal, Journal, JournalError, PgJournal,
    Rail,
};

const MIGRATION: &str = include_str!("../migrate/001_ledger.sql");
const SOURCE: &str = "tickethive_ledger_test";
const RESTORE: &str = "tickethive_ledger_restore_test";

async fn fresh_database(name: &str) -> sqlx::PgPool {
    let pool = sqlx::postgres::PgPoolOptions::new()
        .connect_with(sqlx::postgres::PgConnectOptions::new().database(name))
        .await
        .unwrap();
    let exists: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT FROM information_schema.tables
         WHERE table_schema = 'public' AND table_name IN ('ledger_events','ledger_postings'))",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert!(!exists, "use a fresh disposable PostgreSQL fixture");
    pool
}

fn capture(id: &str, amount: u64, rail: Rail, ccy: Currency) -> EconomicEvent {
    EconomicEvent::PaymentCaptured {
        payment_id: id.into(),
        intent_id: format!("intent-{id}"),
        provider_txn_id: format!("transaction-{id}"),
        rail,
        amount,
        ccy,
        webhook_receipt_hash: "synthetic-receipt".into(),
    }
}

fn refund(id: &str, amount: u64) -> EconomicEvent {
    EconomicEvent::RefundIssued {
        refund_id: id.into(),
        payment_id: "primary".into(),
        amount,
        reason: "fixture".into(),
    }
}

fn adjustment(id: &str, a: &str, b: &str) -> EconomicEvent {
    EconomicEvent::ManualAdjustment {
        adjustment_id: id.into(),
        reason_code: "fixture".into(),
        approver_a: a.into(),
        approver_b: b.into(),
        note: "fixture".into(),
    }
}

fn splits(gross: u64) -> EconomicEvent {
    EconomicEvent::FeesAndSplitsAccrued {
        payment_id: "primary".into(),
        gross,
        fan_fee: 10,
        client_fee: 10,
        payments_margin: 5,
        rail_fee: 3,
        artist_royalty: 20,
        venue_fee: 30,
        wht: 2,
        vat: 5,
    }
}

#[tokio::test]
#[ignore = "requires fresh synthetic PostgreSQL databases and pg_dump/pg_restore"]
async fn real_postgres_journal_contract_and_restore() {
    let pool = fresh_database(SOURCE).await;
    let restored_pool = fresh_database(RESTORE).await;
    sqlx::raw_sql(MIGRATION).execute(&pool).await.unwrap();

    let verify = |event: &EconomicEvent, approver: &str| {
        matches!(event, EconomicEvent::ManualAdjustment { adjustment_id, note, .. }
            if adjustment_id == "approved" && note == "fixture")
            && matches!(approver, "finance" | "control")
    };
    let pg = PgJournal::with_approval_verifier(pool.clone(), Arc::new(verify));
    let memory = InMemoryJournal::with_approval_verifier(Arc::new(verify));
    let primary = capture("primary", 500, Rail::Paynow, Currency::Usd);
    for journal in [&pg as &dyn Journal, &memory] {
        journal.append(primary.clone()).await.unwrap();
        assert!(matches!(
            journal.append(primary.clone()).await,
            Err(JournalError::Duplicate(_))
        ));
        let mut retry = primary.clone();
        if let EconomicEvent::PaymentCaptured { payment_id, .. } = &mut retry {
            *payment_id = "new-local-id".into();
        }
        assert!(matches!(
            journal.append(retry).await,
            Err(JournalError::Duplicate(_))
        ));
        assert!(matches!(
            journal.append(refund("early", 501)).await,
            Err(JournalError::RefundsExceedCaptured(_))
        ));
        let mut altered = adjustment("approved", "finance", "control");
        if let EconomicEvent::ManualAdjustment { note, .. } = &mut altered {
            *note = "changed after approval".into();
        }
        for event in [
            adjustment("approved", "finance", "finance"),
            adjustment("approved", "finance", "someone"),
            adjustment("approved", "finance", " "),
            adjustment("unapproved-event", "finance", "control"),
            altered,
        ] {
            assert!(matches!(
                journal.append(event).await,
                Err(JournalError::DualControlRequired)
            ));
        }
        for event in [
            capture("overflow", u64::MAX, Rail::Stripe, Currency::Usd),
            capture("zero", 0, Rail::Stripe, Currency::Usd),
            splits(8),
        ] {
            assert!(matches!(
                journal.append(event).await,
                Err(JournalError::InvalidAmount)
            ));
        }
        journal
            .append(adjustment("approved", "finance", "control"))
            .await
            .unwrap();
        journal.append(splits(500)).await.unwrap();
    }
    assert!(matches!(
        PgJournal::new(pool.clone())
            .append(adjustment("unset", "finance", "control"))
            .await,
        Err(JournalError::DualControlRequired)
    ));
    let receipt: String = sqlx::query_scalar(
        "SELECT receipt_hash FROM ledger_events WHERE event_key = 'payment_captured:primary'",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(receipt, "synthetic-receipt");

    let (first, second) = tokio::join!(
        pg.append(refund("parallel-a", 300)),
        pg.append(refund("parallel-b", 300))
    );
    let accepted = match (first, second) {
        (Ok(_), Err(JournalError::RefundsExceedCaptured(_))) => "parallel-a",
        (Err(JournalError::RefundsExceedCaptured(_)), Ok(_)) => "parallel-b",
        other => panic!("exactly one concurrent refund must commit: {other:?}"),
    };
    memory.append(refund(accepted, 300)).await.unwrap();
    assert_eq!(pg.replay().await.unwrap(), memory.replay().await.unwrap());

    // Inject a fixture-only posting write failure, then verify neither the
    // event nor its first posting persisted.
    sqlx::query(
        "ALTER TABLE ledger_postings ADD CONSTRAINT fixture_reject_credit CHECK (cr <> 17)",
    )
    .execute(&pool)
    .await
    .unwrap();
    let count = pg.len().await.unwrap();
    assert!(matches!(
        pg.append(capture("atomic", 17, Rail::Stripe, Currency::Usd))
            .await,
        Err(JournalError::Pg(_))
    ));
    assert_eq!(pg.len().await.unwrap(), count);
    assert_eq!(pg.replay().await.unwrap(), memory.replay().await.unwrap());
    sqlx::query("ALTER TABLE ledger_postings DROP CONSTRAINT fixture_reject_credit")
        .execute(&pool)
        .await
        .unwrap();
    pg.append(capture("atomic", 17, Rail::Stripe, Currency::Usd))
        .await
        .unwrap();

    // These exact labels came from the previous journal's Display encoding.
    let mut accounts = vec![
        Account::InventoryAvailable,
        Account::InventoryHeld,
        Account::InventoryIssued,
        Account::RailClearingPspFee,
        Account::Escrow,
        Account::PlatformRevenue,
        Account::PromoterPayable,
        Account::VenuePayable,
        Account::ArtistPayable,
        Account::VatPayable,
        Account::WhtPayable,
        Account::SafeguardedBank,
    ];
    for ccy in [Currency::Usd, Currency::Zar, Currency::Zig] {
        accounts.push(Account::Money { ccy: ccy.clone() });
        for rail in [
            Rail::Paynow,
            Rail::Paystack,
            Rail::Stripe,
            Rail::Paypal,
            Rail::Ozow,
        ] {
            accounts.push(Account::RailClearing {
                rail,
                ccy: ccy.clone(),
            });
        }
    }
    let legacy_seq: i64 = sqlx::query_scalar(
        "INSERT INTO ledger_events (event_key, kind, payload) VALUES ('legacy-fixture','fixture','{}') RETURNING seq")
        .fetch_one(&pool).await.unwrap();
    for account in &accounts {
        sqlx::query("INSERT INTO ledger_postings (event_seq, account, dr, cr) VALUES ($1,$2,1,0),($1,$2,0,1)")
            .bind(legacy_seq).bind(account.to_string()).execute(&pool).await.unwrap();
    }
    let expected = pg.replay().await.unwrap();
    assert_eq!(expected.len(), accounts.len());
    assert!(accounts
        .iter()
        .all(|account| expected.iter().any(|balance| &balance.account == account)));
    assert_eq!(
        expected.iter().map(|b| b.dr).sum::<u64>(),
        expected.iter().map(|b| b.cr).sum::<u64>()
    );
    assert_eq!(pg.replay().await.unwrap(), expected);

    let archive = Command::new("pg_dump")
        .args(["--no-password", "--format=custom", SOURCE])
        .output()
        .unwrap();
    assert!(archive.status.success(), "pg_dump failed");
    let mut restore = Command::new("pg_restore")
        .args(["--no-password", "--exit-on-error", "--dbname", RESTORE])
        .stdin(std::process::Stdio::piped())
        .spawn()
        .unwrap();
    use std::io::Write as _;
    restore
        .stdin
        .take()
        .unwrap()
        .write_all(&archive.stdout)
        .unwrap();
    assert!(restore.wait().unwrap().success());
    let restored = PgJournal::new(restored_pool.clone());
    assert_eq!(restored.replay().await.unwrap(), expected);
    assert!(matches!(
        restored.append(primary).await,
        Err(JournalError::Duplicate(_))
    ));
    assert!(matches!(
        restored.append(refund("after-restore", 201)).await,
        Err(JournalError::RefundsExceedCaptured(_))
    ));
    restored.append(refund("at-limit", 200)).await.unwrap();
    assert!(sqlx::query(
        "UPDATE ledger_postings SET dr = 0 WHERE id = (SELECT min(id) FROM ledger_postings)"
    )
    .execute(&restored_pool)
    .await
    .is_err());

    // Each malformed history is isolated from the others.
    for (label, dr, cr, reason) in [
        ("unrecognized", 1i64, 0i64, "unknown_account_label"),
        ("Escrow.ClientMoney", -1, 0, "negative_debit"),
        ("Escrow.ClientMoney", 1, 0, "unbalanced_postings"),
    ] {
        let corrupt = fresh_database(match reason {
            "unknown_account_label" => "tickethive_ledger_bad_label_test",
            "negative_debit" => "tickethive_ledger_bad_amount_test",
            _ => "tickethive_ledger_unbalanced_test",
        })
        .await;
        sqlx::raw_sql(MIGRATION).execute(&corrupt).await.unwrap();
        sqlx::query("INSERT INTO ledger_events (seq,event_key,kind,payload) VALUES (1,'bad','fixture','{}')")
            .execute(&corrupt).await.unwrap();
        sqlx::query("INSERT INTO ledger_postings (event_seq,account,dr,cr) VALUES (1,$1,$2,$3)")
            .bind(label)
            .bind(dr)
            .bind(cr)
            .execute(&corrupt)
            .await
            .unwrap();
        assert!(matches!(PgJournal::new(corrupt).replay().await,
            Err(JournalError::InvalidHistory { event_seq: 1, reason: actual }) if actual == reason));
    }
}

#[tokio::test]
#[ignore = "requires the restored synthetic database after PostgreSQL restarts"]
async fn postgres_restart_preserves_replay_and_idempotency() {
    let pool = sqlx::postgres::PgPoolOptions::new()
        .connect_with(sqlx::postgres::PgConnectOptions::new().database(RESTORE))
        .await
        .unwrap();
    let pg = PgJournal::new(pool);
    let balances = pg.replay().await.unwrap();
    assert_eq!(balances.len(), 30);
    assert_eq!(
        balances.iter().map(|b| b.dr).sum::<u64>(),
        balances.iter().map(|b| b.cr).sum::<u64>()
    );
    assert!(balances.iter().any(|b| b.account
        == Account::RailClearing {
            rail: Rail::Paynow,
            ccy: Currency::Usd
        }
        && b.dr == 501));
    assert!(matches!(
        pg.append(capture("primary", 500, Rail::Paynow, Currency::Usd))
            .await,
        Err(JournalError::Duplicate(_))
    ));
    assert!(matches!(
        pg.append(refund("restart-extra", 1)).await,
        Err(JournalError::RefundsExceedCaptured(_))
    ));
}
