# Load test — on-sale burst (master plan view 16)

Target: **10k concurrent fans** (planning target at lighthouse scale).
Burst absorbed at the CDN edge; bounded admission to origin; **zero
oversell** asserted continuously.

## k6 scenario sketch

```js
import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  scenarios: {
    burst: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '30s', target: 10000 },
        { duration: '10m', target: 10000 },
        { duration: '30s', target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.001'],
    http_req_duration: ['p(95)<1500'], // checkout p95 < 1.5s (view 16)
  },
};

export default function () {
  // queue page (CDN-served) → admitted fans hold → pay
  const queue = http.get('https://staging.tickethive.africa/queue');
  check(queue, { 'queue served': (r) => r.status === 200 });
  const hold = http.post('https://staging.tickethive.africa/api/holds', JSON.stringify({
    event_id: 'evt-loadtest', tier_id: 'ga', qty: 1,
  }), { headers: { 'Content-Type': 'application/json' } });
  check(hold, { 'no oversell path': (r) => [200, 409, 429].includes(r.status) });
  sleep(1);
}
```

## Invariant probe (run alongside k6)

Every 5s hit the engine's invariant endpoint and assert:

- `holds ≤ inventory` per tier — a single violation pages on-call and
  **blocks release** (S8: edge-absorbed burst with zero oversell is the
  release gate, view 14 DECISION)
- origin p95 stable under burst (bounded admission working)
- journal monotonicity: seq strictly increasing, no gaps
