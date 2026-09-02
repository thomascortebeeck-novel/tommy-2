// k6 stress test — NOVA-656: POST /bookings/:id/cancel and /reschedule.
// Without AUTH_TOKEN the test verifies each endpoint returns 401 (routes registered,
// auth middleware in place). With a real token + BOOKING_ID it tests the full flow.
//
// 50 VUs × 30 s, p95 < 500 ms, error rate < 1%.
//
//   BASE_URL=http://localhost:8080 k6 run services/api/k6/booking-cancel.js
//   AUTH_TOKEN=<firebase-id-token> BOOKING_ID=<id> BASE_URL=http://localhost:8080 \
//     k6 run services/api/k6/booking-cancel.js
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
const TOKEN = __ENV.AUTH_TOKEN || "";
const BOOKING_ID = __ENV.BOOKING_ID || "1";

const HEADERS = {
  "Content-Type": "application/json",
  ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
};

export default function () {
  // Without a real token both endpoints should return 401 (not 404/500),
  // confirming they are registered and auth-guarded.
  const expectStatus = TOKEN ? [200, 404, 409] : [401];

  const cancelRes = http.post(
    `${BASE}/bookings/${BOOKING_ID}/cancel`,
    "{}",
    { headers: HEADERS }
  );
  check(cancelRes, {
    "POST /bookings/:id/cancel — expected status": (r) =>
      expectStatus.includes(r.status),
  });

  const rescheduleRes = http.post(
    `${BASE}/bookings/${BOOKING_ID}/reschedule`,
    "{}",
    { headers: HEADERS }
  );
  check(rescheduleRes, {
    "POST /bookings/:id/reschedule — expected status": (r) =>
      expectStatus.includes(r.status),
  });

  sleep(1);
}
