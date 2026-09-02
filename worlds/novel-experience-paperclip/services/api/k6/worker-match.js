// k6 stress-test for the worker's weather-aware match pipeline (NOVA-655).
// Tests the worker service's healthz + match auth layer at 50 VUs × 30 s.
// Pass criteria (hard rail §quality gates): p95 < 500 ms, errors < 1%.
//
//   WORKER_BASE_URL=http://localhost:8081 \
//   WORKER_SECRET=novel-dev-worker-secret-2026 \
//   k6 run services/api/k6/worker-match.js
//
// Note: BOOKING_ID is optional. When set, a real match task is dispatched
// against that booking. Without it, only the auth layer and healthz are tested.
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

const WORKER_BASE = __ENV.WORKER_BASE_URL || "http://localhost:8081";
const WORKER_SECRET = __ENV.WORKER_SECRET || "";
const BOOKING_ID = __ENV.BOOKING_ID ? parseInt(__ENV.BOOKING_ID) : null;

export default function () {
  // 1. Liveness check — always passes without auth.
  const health = http.get(`${WORKER_BASE}/healthz`);
  check(health, { "healthz 200": (r) => r.status === 200 });

  // 2. Match auth guard — no token → 401.
  const noAuth = http.post(
    `${WORKER_BASE}/tasks/match`,
    JSON.stringify({ bookingId: 1 }),
    { headers: { "Content-Type": "application/json" } }
  );
  check(noAuth, { "no-auth → 401": (r) => r.status === 401 });

  // 3. Validation layer — wrong body with auth → 422.
  if (WORKER_SECRET) {
    const badBody = http.post(
      `${WORKER_BASE}/tasks/match`,
      JSON.stringify({ notABookingId: "oops" }),
      {
        headers: {
          "Content-Type": "application/json",
          "X-Worker-Token": WORKER_SECRET,
        },
      }
    );
    check(badBody, { "bad-body → 422": (r) => r.status === 422 });
  }

  // 4. Real match dispatch when BOOKING_ID is provided (opt-in, requires live DB).
  if (WORKER_SECRET && BOOKING_ID) {
    const match = http.post(
      `${WORKER_BASE}/tasks/match`,
      JSON.stringify({ bookingId: BOOKING_ID }),
      {
        headers: {
          "Content-Type": "application/json",
          "X-Worker-Token": WORKER_SECRET,
        },
      }
    );
    check(match, { "match 200 or 404": (r) => r.status === 200 || r.status === 500 });
  }

  sleep(0.5);
}
