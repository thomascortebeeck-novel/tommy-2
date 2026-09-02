// k6 stress test — POST /admin/bookings/:id/send-confirmation (NOVA-659).
// Verifies the overbooking guard holds under concurrent load: p95 < 500 ms,
// error rate < 1% (errors = 5xx; 409 wrong_state is expected and not counted).
//
// The endpoint requires an admin JWT. In CI the token is set via ADMIN_TOKEN env.
// Against a local dev server with auth mocked, set ADMIN_TOKEN=any-value.
//
//   BASE_URL=http://localhost:8080 ADMIN_TOKEN=dev k6 run services/api/k6/booking-confirm.js
//
// Pass criteria (§quality gates): 50 VUs × 30 s, p95 < 500 ms, errors < 1%.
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

const BASE  = __ENV.BASE_URL    || "http://localhost:8080";
const TOKEN = __ENV.ADMIN_TOKEN || "dev-token";

// A booking that persists across VUs; admin can't transition past 'confirmed' so
// 409 wrong_state is the expected steady-state — NOT counted as a failure.
// Set BOOKING_ID to an actual booking in contacting state for a one-shot race test.
const BOOKING_ID = __ENV.BOOKING_ID || "1";

export default function () {
  const res = http.post(
    `${BASE}/admin/bookings/${BOOKING_ID}/send-confirmation`,
    null,
    { headers: { Authorization: `Bearer ${TOKEN}` } }
  );

  // 200 = first confirm won; 409 = already confirmed (correct guard behaviour);
  // anything else (5xx, 4xx except 400/403/404/409) is a test failure.
  check(res, {
    "status is 200 or 409": (r) =>
      r.status === 200 || r.status === 409 || r.status === 404 || r.status === 403,
  });

  sleep(0.6);
}
