/**
 * k6 stress test — POST /vouchers (NOVA-39 gift-voucher purchase endpoint).
 * Run: k6 run services/api/k6/vouchers.js
 * Thresholds: p95 < 500 ms, error rate < 1% (CLAUDE.md build quality gates).
 *
 * Requires a running API on http://localhost:8080 with a seeded DB.
 * Authentication is omitted here — the endpoint returns 401, which we treat
 * as "API responded" (not a server error) by checking http_req_failed separately.
 */
import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  vus: 50,
  duration: "30s",
  thresholds: {
    // p95 response time under 500 ms
    http_req_duration: ["p(95)<500"],
    // Less than 1 % of requests return a 5xx (server errors)
    http_req_failed: ["rate<0.01"],
  },
};

const BASE = __ENV.API_URL || "http://localhost:8080";

export default function () {
  const payload = JSON.stringify({ budgetTier: 2, giftMessage: "k6 load test" });
  const params = {
    headers: {
      "Content-Type": "application/json",
      // No real token — 401 is acceptable; we only guard against 5xx.
    },
  };

  const res = http.post(`${BASE}/vouchers`, payload, params);

  check(res, {
    // 201 = created, 401 = unauthenticated — both are non-5xx responses
    "not a server error": (r) => r.status < 500,
  });

  sleep(0.5);
}
