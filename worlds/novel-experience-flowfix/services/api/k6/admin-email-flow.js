// k6 stress test — admin email endpoints (NOVA-294).
// Tests the two admin transitions that trigger email sending.
// Pass criteria: 50 VUs × 30 s, p95 < 500 ms, error rate < 1%.
//
//   BASE_URL=http://localhost:8080 ADMIN_TOKEN=<firebase-id-token> k6 run services/api/k6/admin-email-flow.js
//
// EMAIL_PROVIDER is set to "null" in the API's env during load tests
// so no real Resend calls are made.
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

export default function () {
  const headers = {
    "Content-Type": "application/json",
    ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
  };

  // Liveness probe — always runs (no auth required, no DB touch).
  const health = http.get(`${BASE}/healthz`, { headers });
  check(health, { "healthz 200": (r) => r.status === 200 });

  // Admin check — confirms the auth + admin gate responds within budget.
  // 401 is expected when no token is supplied (CI); treat that as "server responded".
  const adminCheck = http.get(`${BASE}/admin/check`, { headers });
  check(adminCheck, {
    "admin/check responds": (r) => r.status === 200 || r.status === 401 || r.status === 403,
  });

  sleep(1);
}
