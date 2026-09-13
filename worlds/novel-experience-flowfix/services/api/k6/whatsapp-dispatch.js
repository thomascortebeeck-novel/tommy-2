// k6 stress test for WhatsApp dispatch endpoint (NOVA-295).
// Tests POST /tasks/dispatch on the worker service.
// 50 VUs × 30 s, p95 < 500 ms, errors < 1%.
//
//   WORKER_URL=http://localhost:8081 WORKER_SECRET=secret k6 run services/api/k6/whatsapp-dispatch.js
//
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

const BASE = __ENV.WORKER_URL || "http://localhost:8081";
const SECRET = __ENV.WORKER_SECRET || "novel-dev-worker-secret-2026";

const headers = {
  "Content-Type": "application/json",
  "X-Worker-Token": SECRET,
};

export default function () {
  // POST /tasks/dispatch — confirms route is wired, authenticated, and responds.
  // When no messages are pending the response is {ok:true, dispatched:0, failed:0}.
  const res = http.post(`${BASE}/tasks/dispatch`, JSON.stringify({}), { headers });
  check(res, {
    "dispatch: 200 ok": (r) => r.status === 200,
    "dispatch: authenticated (not 401)": (r) => r.status !== 401,
    "dispatch: valid schema (not 422)": (r) => r.status !== 422,
    "dispatch: has dispatched field": (r) => {
      try {
        return typeof JSON.parse(r.body).dispatched === "number";
      } catch {
        return false;
      }
    },
  });

  // Auth guard — wrong token must get 401.
  const badRes = http.post(
    `${BASE}/tasks/dispatch`,
    JSON.stringify({}),
    { headers: { "Content-Type": "application/json", "X-Worker-Token": "wrong" } }
  );
  check(badRes, {
    "dispatch: 401 on bad token": (r) => r.status === 401,
  });

  sleep(0.3);
}
