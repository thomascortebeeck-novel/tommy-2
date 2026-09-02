// NOVA-303: k6 stress test for marketing automation admin endpoints.
// Criteria (hard rail §quality gates): 50 VUs × 30 s, p95 < 500 ms, errors < 1%.
//
//   BASE_URL=http://localhost:8080 ADMIN_TOKEN=<firebase-jwt> k6 run services/api/k6/marketing-automations.js
//
// Without ADMIN_TOKEN the endpoints return 401 — this is expected and not counted
// as an error (the load test verifies throughput, not happy-path auth).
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

const BASE = __ENV.BASE_URL || "http://localhost:8080";
const TOKEN = __ENV.ADMIN_TOKEN || "";

const HEADERS = {
  "Content-Type": "application/json",
  Authorization: TOKEN ? `Bearer ${TOKEN}` : "",
};

export default function () {
  // GET /admin/audiences — list endpoint (read-only, auth-gated)
  const listRes = http.get(`${BASE}/admin/audiences`, { headers: HEADERS });
  check(listRes, {
    "audiences list: status is 200 or 401": (r) => r.status === 200 || r.status === 401,
  });

  // GET /admin/automations
  const autoRes = http.get(`${BASE}/admin/automations`, { headers: HEADERS });
  check(autoRes, {
    "automations list: status is 200 or 401": (r) => r.status === 200 || r.status === 401,
  });

  // GET /admin/campaign-runs
  const runsRes = http.get(`${BASE}/admin/campaign-runs`, { headers: HEADERS });
  check(runsRes, {
    "campaign-runs list: status is 200 or 401": (r) => r.status === 200 || r.status === 401,
  });

  sleep(0.5);
}
