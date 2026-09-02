/**
 * k6 stress test — GET /admin/conversations (NOVA-298)
 * 50 VUs × 30 s · p95 < 500 ms · error rate < 1 %
 *
 * Usage:
 *   k6 run --env API_URL=http://localhost:8080 \
 *          --env ADMIN_TOKEN=<firebase-id-token> \
 *          services/api/k6/conversations.js
 */
import http from "k6/http";
import { check, sleep } from "k6";
import { Rate } from "k6/metrics";

const errorRate = new Rate("errors");

export const options = {
  vus: 50,
  duration: "30s",
  thresholds: {
    http_req_duration: ["p(95)<500"],
    errors: ["rate<0.01"],
  },
};

const BASE_URL = __ENV.API_URL ?? "http://localhost:8080";
const AUTH_TOKEN = __ENV.ADMIN_TOKEN ?? "test-token";

const HEADERS = {
  Authorization: `Bearer ${AUTH_TOKEN}`,
  "Content-Type": "application/json",
};

export default function () {
  // List all conversations
  const list = http.get(`${BASE_URL}/admin/conversations`, { headers: HEADERS });
  const listOk = check(list, {
    "conversations list 200": (r) => r.status === 200,
    "conversations key present": (r) => {
      try {
        return Array.isArray(r.json("conversations"));
      } catch {
        return false;
      }
    },
  });
  errorRate.add(!listOk);

  sleep(0.5);
}
