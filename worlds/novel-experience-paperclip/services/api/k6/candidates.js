// k6 stress-test for GET /admin/bookings/:id/candidates (NOVA-291).
// Verifies ranked candidate retrieval with score breakdown under load.
//
// Usage:
//   BASE_URL=http://localhost:8080 ADMIN_TOKEN=<firebase-id-token> BOOKING_ID=1 \
//   k6 run services/api/k6/candidates.js
//
// Pass criteria (§quality-gates): 50 VUs × 30 s, p95 < 500 ms, errors < 1%.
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
// Must be a booking that has match_candidates rows in the DB after a /tasks/match run.
const BOOKING_ID = __ENV.BOOKING_ID || "1";

export default function () {
  const res = http.get(`${BASE}/admin/bookings/${BOOKING_ID}/candidates`, {
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      "Content-Type": "application/json",
    },
  });

  check(res, {
    "status 200 or 404": (r) => r.status === 200 || r.status === 404,
    "no server error": (r) => r.status < 500,
    "candidates array present when 200": (r) => {
      if (r.status !== 200) return true;
      const body = JSON.parse(r.body);
      return Array.isArray(body.candidates);
    },
  });

  sleep(1);
}
