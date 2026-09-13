// k6 stress test for GET /browse LRU cache (NOVA-3863).
// Two-scenario design: cold fills the cache, warm measures p95 on a hot cache.
//
//   BASE_URL=http://localhost:8080 AUTH_TOKEN=<firebase-id-token> k6 run services/api/k6/browse-cache.js
//
// Without AUTH_TOKEN: 401s are accepted so CI runs without a live Firebase project.
// Thresholds:
//   cold scenario  — p95 < 500 ms  (DB round-trip expected)
//   warm scenario  — p95 < 100 ms  (cache hit, no DB)
//   overall error rate < 1%
import http from "k6/http";
import { check } from "k6";

export const options = {
  scenarios: {
    // 5 s × 5 VUs: prime the LRU cache with all common key combos before main load.
    cold_cache: {
      executor: "constant-vus",
      vus: 5,
      duration: "5s",
      gracefulStop: "1s",
      tags: { scenario: "cold" },
    },
    // 30 s × 100 VUs starting after warmup: all requests should hit the warm cache.
    warm_cache: {
      executor: "constant-vus",
      vus: 100,
      duration: "30s",
      startTime: "6s",
      gracefulStop: "2s",
      tags: { scenario: "warm" },
    },
  },
  thresholds: {
    // Cold: covers DB round-trips during cache population.
    "http_req_duration{scenario:cold}": ["p(95)<500"],
    // Warm: in-process LRU hit — should be well under 100 ms.
    "http_req_duration{scenario:warm}": ["p(95)<100"],
    http_req_failed: ["rate<0.01"],
  },
};

const BASE  = __ENV.BASE_URL   || "http://localhost:8080";
const TOKEN = __ENV.AUTH_TOKEN || "";

const BROWSE_URLS = [
  `${BASE}/browse`,
  `${BASE}/browse?locale=nl`,
  `${BASE}/browse?locale=en`,
  `${BASE}/browse?budgetTier=2`,
  `${BASE}/browse?budgetTier=2&locale=nl`,
  `${BASE}/browse?type=single`,
  `${BASE}/browse?type=multi`,
  `${BASE}/browse?type=themed`,
  `${BASE}/browse?cursor=0&limit=50`,
  `${BASE}/browse?cursor=50&limit=50`,
];

export default function () {
  const headers = TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {};
  // Round-robin across URL variants so all cache keys get populated.
  const url = BROWSE_URLS[(__ITER % BROWSE_URLS.length)];
  const res = http.get(url, { headers });
  check(res, {
    "browse: 200 or 401": (r) => r.status === 200 || r.status === 401,
  });
}
