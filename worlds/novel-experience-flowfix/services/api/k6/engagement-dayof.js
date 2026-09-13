// k6 stress test for NOVA-300: engagement track day-of endpoint.
// Exercises the worker /tasks/dayof path (which checks engagement prefs and enqueues
// engagement track messages alongside the existing day-of sequence).
//
//   WORKER_SECRET=novel-dev-worker-secret-2026 BASE_URL=http://localhost:8081 \
//     k6 run services/api/k6/engagement-dayof.js
//
// Pass criteria: 50 VUs × 30 s, p95 < 500 ms, error rate < 1%.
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

const BASE   = __ENV.BASE_URL     || "http://localhost:8081";
const SECRET = __ENV.WORKER_SECRET || "novel-dev-worker-secret-2026";

export default function () {
  // Health check — confirms the worker is up (engagement logic lives in worker).
  const health = http.get(`${BASE}/healthz`);
  check(health, { "worker healthz 200": (r) => r.status === 200 });

  // POST /tasks/dayof with a fixed asOf timestamp so the sweep is deterministic.
  // In CI this runs against a test worker with mocked DB (no real bookings touched).
  const dayof = http.post(
    `${BASE}/tasks/dayof`,
    JSON.stringify({ asOf: "2026-07-05T10:00:00.000Z" }),
    {
      headers: {
        "Content-Type": "application/json",
        "x-worker-token": SECRET,
      },
    },
  );
  check(dayof, {
    "dayof task 200": (r) => r.status === 200,
    "dayof ok flag": (r) => {
      try { return JSON.parse(r.body).ok === true; } catch { return false; }
    },
  });

  sleep(0.5);
}
