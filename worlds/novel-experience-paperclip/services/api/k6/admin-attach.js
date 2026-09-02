// k6 stress-test for POST /admin/bookings/:id/slots/:slotId/attach (NOVA-292).
// Verifies manual entity attachment under load; expects 409 (wrong_state) or 200.
//
// Usage (requires a seeded DB and an approved or awaiting_approval booking):
//   BASE_URL=http://localhost:8080 ADMIN_TOKEN=<firebase-id-token> \
//   BOOKING_ID=1 SLOT_ID=1 ENTITY_ID=1 \
//   k6 run services/api/k6/admin-attach.js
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
const BOOKING_ID = __ENV.BOOKING_ID || "1";
const SLOT_ID = __ENV.SLOT_ID || "1";
const ENTITY_ID = parseInt(__ENV.ENTITY_ID || "1", 10);

export default function () {
  const res = http.post(
    `${BASE}/admin/bookings/${BOOKING_ID}/slots/${SLOT_ID}/attach`,
    JSON.stringify({ entityId: ENTITY_ID }),
    {
      headers: {
        Authorization: `Bearer ${TOKEN}`,
        "Content-Type": "application/json",
      },
    }
  );

  check(res, {
    "no server error": (r) => r.status < 500,
    "ok or expected error": (r) => [200, 409, 404].includes(r.status),
    "response has ok field when 200": (r) => {
      if (r.status !== 200) return true;
      const body = JSON.parse(r.body);
      return body.ok === true;
    },
  });

  sleep(1);
}
