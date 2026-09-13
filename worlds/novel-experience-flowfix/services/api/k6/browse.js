// k6 stress test for GET /browse (NOVA-18 — enriched venue dataset).
// Without AUTH_TOKEN the endpoint returns 401; the check accepts both so CI
// can run without a live Firebase project. Pass a real token to exercise the
// full query path including the new address/opening_hours/description columns.
// 50 VUs × 30 s, p95 < 500 ms, errors < 1%.
//
//   BASE_URL=http://localhost:8080 AUTH_TOKEN=<firebase-id-token> k6 run services/api/k6/browse.js
//
import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  vus: 50,
  duration: "30s",
  thresholds: {
    http_req_duration: ["p(95)<500"],
    http_req_failed: ["rate<0.01"],
  },
};

const BASE  = __ENV.BASE_URL   || "http://localhost:8080";
const TOKEN = __ENV.AUTH_TOKEN || "";

export default function () {
  const headers = TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {};

  // Unfiltered browse (all types)
  const allRes = http.get(`${BASE}/browse`, { headers });
  check(allRes, {
    "browse all: 200 or 401": (r) => r.status === 200 || r.status === 401,
  });

  // Budget-filtered browse
  const budgetRes = http.get(`${BASE}/browse?budgetTier=2`, { headers });
  check(budgetRes, {
    "browse budgetTier=2: 200 or 401": (r) => r.status === 200 || r.status === 401,
  });

  // Themed-only browse
  const themedRes = http.get(`${BASE}/browse?type=themed`, { headers });
  check(themedRes, {
    "browse themed: 200 or 401": (r) => r.status === 200 || r.status === 401,
  });

  // Taxonomy (no auth check on response shape, just that it responds)
  const taxRes = http.get(`${BASE}/browse/taxonomy`, { headers });
  check(taxRes, {
    "taxonomy: 200 or 401": (r) => r.status === 200 || r.status === 401,
  });

  sleep(0.5);
}
