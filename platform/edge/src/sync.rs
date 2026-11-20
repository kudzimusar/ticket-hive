//! Scanner/POS sync contracts (view 13): offline-first append-only scan log,
//! causal upload on reconnect, duplicate-conflict classification, exception
//! manager review.

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub enum ScanResult {
    Admitted,
    Duplicate,
    Rejected,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ScanRecord {
    pub right_id: String,
    /// Gate lane (zone/device partitioning, view 13 VERIFY).
    pub lane: String,
    pub steward_id: String,
    pub scanned_at: DateTime<Utc>,
    pub result: ScanResult,
}

/// Sync classification when the venue node reconnects (causal upload).
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub enum SyncOutcome {
    Accepted,
    /// Same right + same lane already uploaded — benign duplicate.
    Duplicate,
    /// Same right, different lane within the overlap window —
    /// partitioned-zone adjudication required (exception manager review).
    Conflict {
        reason: String,
    },
}

/// Offline-first queue: local append-only scan log with dedup keys,
/// drained on reconnect.
#[derive(Default)]
pub struct SyncQueue {
    pending: Vec<ScanRecord>,
    /// dedup key = right_id + lane
    uploaded_keys: HashSet<String>,
    /// right_id → last uploaded lane + time (conflict detection)
    uploaded_rights: HashMap<String, (String, DateTime<Utc>)>,
}

/// Window in which the same right scanned on two lanes is a conflict.
pub const CONFLICT_WINDOW_SECS: i64 = 120;

impl SyncQueue {
    pub fn new() -> Self {
        Self::default()
    }

    /// Enqueue a scan locally (offline). Same right + lane twice is the
    /// device's own duplicate — kept as one pending record.
    pub fn enqueue(&mut self, record: ScanRecord) {
        let key = format!("{}|{}", record.right_id, record.lane);
        if self
            .pending
            .iter()
            .any(|r| format!("{}|{}", r.right_id, r.lane) == key)
        {
            return;
        }
        self.pending.push(record);
    }

    /// Drain the queue on reconnect, classifying each record.
    pub fn drain(&mut self) -> Vec<SyncOutcome> {
        let records = std::mem::take(&mut self.pending);
        let mut outcomes = Vec::with_capacity(records.len());
        for record in records {
            outcomes.push(self.classify(&record));
            let key = format!("{}|{}", record.right_id, record.lane);
            self.uploaded_keys.insert(key);
            self.uploaded_rights.insert(
                record.right_id.clone(),
                (record.lane.clone(), record.scanned_at),
            );
        }
        outcomes
    }

    /// Classify one record against what the server has already seen
    /// (or what this queue uploaded earlier in the same drain).
    pub fn classify(&self, record: &ScanRecord) -> SyncOutcome {
        let key = format!("{}|{}", record.right_id, record.lane);
        if self.uploaded_keys.contains(&key) {
            return SyncOutcome::Duplicate;
        }
        if let Some((lane, at)) = self.uploaded_rights.get(&record.right_id) {
            if lane != &record.lane
                && (record.scanned_at - *at).num_seconds().abs() <= CONFLICT_WINDOW_SECS
            {
                return SyncOutcome::Conflict {
                    reason: format!(
                        "right {} scanned on lanes {lane} and {} within {CONFLICT_WINDOW_SECS}s — partitioned-zone adjudication (view 13)",
                        record.right_id, record.lane
                    ),
                };
            }
        }
        SyncOutcome::Accepted
    }

    pub fn pending_len(&self) -> usize {
        self.pending.len()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Duration;

    fn record(right: &str, lane: &str, secs: i64) -> ScanRecord {
        ScanRecord {
            right_id: right.into(),
            lane: lane.into(),
            steward_id: "steward-1".into(),
            scanned_at: Utc::now() + Duration::seconds(secs),
            result: ScanResult::Admitted,
        }
    }

    #[test]
    fn duplicate_scan_classified_duplicate() {
        let mut queue = SyncQueue::new();
        queue.enqueue(record("aright_1", "lane-a", 0));
        queue.enqueue(record("aright_1", "lane-a", 5)); // same right + lane
        assert_eq!(queue.pending_len(), 1, "device-local dedup");
        let outcomes = queue.drain();
        assert_eq!(outcomes.len(), 1);
        // replay after sync → Duplicate
        let replay = record("aright_1", "lane-a", 10);
        assert_eq!(queue.classify(&replay), SyncOutcome::Duplicate);
    }

    #[test]
    fn concurrent_lanes_conflict() {
        let mut queue = SyncQueue::new();
        queue.enqueue(record("aright_1", "lane-a", 0));
        queue.enqueue(record("aright_1", "lane-b", 30)); // different lane, same window
        let outcomes = queue.drain();
        assert_eq!(outcomes.len(), 2);
        assert_eq!(outcomes[0], SyncOutcome::Accepted);
        assert!(
            matches!(outcomes[1], SyncOutcome::Conflict { .. }),
            "partitioned zones conflict"
        );
    }

    #[test]
    fn distant_lanes_accepted() {
        let mut queue = SyncQueue::new();
        queue.enqueue(record("aright_1", "lane-a", 0));
        queue.enqueue(record("aright_1", "lane-b", 600)); // far apart — exit/re-entry policy
        let outcomes = queue.drain();
        assert_eq!(outcomes[0], SyncOutcome::Accepted);
        assert_eq!(outcomes[1], SyncOutcome::Accepted);
    }
}
