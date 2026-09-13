// LRU-cache stress test for GET /browse (NOVA-3863).
// Confirms p95 < 100 ms on a warm cache and p95 < 500 ms overall (cold start included).
// Without AUTH_TOKEN the endpoint returns 401; both 200 and 401 are accepted so CI
// can run without a live Firebase project.
//
// Run:
//   BASE_URL=http://localhost:8080 AUTH_TOKEN=<firebase-id-token> k6 run services/api/k6/browse-cached.js
//
import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  scenarios: {
    // Cold start: one VU fires a single request before the main load to establish
    // the first DB fetch and seed the in-process cache.
    cold_start: {
      executor: "per-vu-iterations",
      vus: 1,
      iterations: 3,
      maxDuration: "10s",
      tags: { phase: "cold" },
    },
    // Warm cache: 100 VUs hit the same key set; cache should be populated.
    warm_cache: {
      executor: "constant-vus",
      vus: 100,
      duration: "30s",
      startTime: "5s",
      tags: { phase: "warm" },
    },
  },
  thresholds: {
    // Overall p95 (cold + warm combined)
    http_req_duration: ["p(95)<500"],
    // Warm-only p95 (via scenario tag) — the primary SLO of this test
    "http_req_duration{phase:warm}": ["p(95)<100"],
    http_req_failed: ["rate<0.01"],
  },
};

const BASE  = __ENV.BASE_URL   || "http://localhost:8080";
const TOKEN = __ENV.AUTH_TOKEN || "";

export default function () {
  const headers = TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {};

  const r = http.get(`${BASE}/browse`, { headers });
  check(r, {
    "browse: 200 or 401": (res) => res.status === 200 || res.status === 401,
  });

  // Rotate through key variants so each cache slot gets exercised
  const variant = __VU % 3;
  if (variant === 0) {
    const r2 = http.get(`${BASE}/browse?budgetTier=2`, { headers });
    check(r2, { "browse budgetTier=2: 200 or 401": (res) => res.status === 200 || res.status === 401 });
  } else if (variant === 1) {
    const r3 = http.get(`${BASE}/browse?type=themed`, { headers });
    check(r3, { "browse type=themed: 200 or 401": (res) => res.status === 200 || res.status === 401 });
  }

  sleep(0.1);
}
