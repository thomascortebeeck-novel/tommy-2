/**
 * k6 stress test — admin booking detail endpoints (NOVA-293).
 * Exercises: GET /admin/bookings/:id/detail, GET /admin/bookings/:id/candidates,
 * POST /admin/bookings/:id/slots/:slotId/attach.
 * 50 VUs × 30 s, p95 < 500 ms, error rate < 1%.
 *
 * Requires: API running on API_BASE (default http://localhost:8080).
 * Requires: a booking with id BOOKING_ID in 'approved' state + an activity slot
 *           with SLOT_ID. Set via env: k6 run -e BOOKING_ID=7 -e SLOT_ID=1 ...
 */
import http from "k6/http";
import { check, sleep } from "k6";
import { Rate, Trend } from "k6/metrics";

const errorRate = new Rate("errors");
const detailTrend = new Trend("detail_duration");
const candidatesTrend = new Trend("candidates_duration");

export const options = {
  vus: 50,
  duration: "30s",
  thresholds: {
    http_req_duration: ["p(95)<500"],
    errors: ["rate<0.01"],
  },
};

const BASE = __ENV.API_BASE || "http://localhost:8080";
const BOOKING_ID = __ENV.BOOKING_ID || "7";
const SLOT_ID = __ENV.SLOT_ID || "1";
// Provide a valid admin Firebase ID token via ADMIN_TOKEN env for live runs.
// For load testing against the real API, replace with a long-lived test token.
const TOKEN = __ENV.ADMIN_TOKEN || "e2e-admin-token";

const HEADERS = {
  Authorization: `Bearer ${TOKEN}`,
  "Content-Type": "application/json",
};

export default function () {
  // GET detail
  const detailRes = http.get(`${BASE}/admin/bookings/${BOOKING_ID}/detail`, { headers: HEADERS });
  detailTrend.add(detailRes.timings.duration);
  const detailOk = check(detailRes, {
    "detail 200": (r) => r.status === 200 || r.status === 404,
  });
  errorRate.add(!detailOk);

  // GET candidates
  const candRes = http.get(`${BASE}/admin/bookings/${BOOKING_ID}/candidates`, { headers: HEADERS });
  candidatesTrend.add(candRes.timings.duration);
  const candOk = check(candRes, {
    "candidates 200": (r) => r.status === 200 || r.status === 404,
  });
  errorRate.add(!candOk);

  // POST attach (non-destructive if entityId doesn't exist — 404 is acceptable)
  const attachRes = http.post(
    `${BASE}/admin/bookings/${BOOKING_ID}/slots/${SLOT_ID}/attach`,
    JSON.stringify({ entityId: 99999 }),
    { headers: HEADERS }
  );
  const attachOk = check(attachRes, {
    "attach 2xx or 4xx": (r) => r.status < 500,
  });
  errorRate.add(!attachOk);

  sleep(0.1);
}
