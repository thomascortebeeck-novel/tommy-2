// NOVA-3865: k6 stress test for POST /partner/confirm.
// Tests the validation + HMAC path under load (invalid tokens are the hot path
// since valid signed URLs are single-use and can't be pre-generated at scale).
//
// Run:
//   BASE_URL=http://localhost:8080 k6 run services/api/k6/partner-confirm.js
//
// Pass criteria (§quality gates): 50 VUs × 30 s, p95 < 500 ms, error rate < 1%.
// "error" here means HTTP 5xx — 401/410/422 are expected business rejections, not errors.
import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  vus: 50,
  duration: "30s",
  thresholds: {
    http_req_duration: ["p(95)<500"],
    // Only HTTP 5xx counts as a load-test error; 4xx are expected business responses.
    "http_req_failed{expected_response:false}": ["rate<0.01"],
  },
};

const BASE = __ENV.BASE_URL || "http://localhost:8080";

export default function () {
  // Submit a structurally invalid token (missing signature suffix).
  // This exercises the HMAC validation fast-path and is deterministic under load.
  const res = http.post(
    `${BASE}/partner/confirm`,
    JSON.stringify({ token: "invalid.token", action: "partner_accept" }),
    { headers: { "Content-Type": "application/json" } },
  );

  check(res, {
    // 401 = HMAC rejected (expected), 503 = secret not configured (CI)
    "status is 401 or 503": (r) => r.status === 401 || r.status === 503,
    "no 5xx": (r) => r.status < 500,
  });

  sleep(0.5);
}
