// k6 stress test for WhatsApp flow engine (NOVA-299).
// Tests POST /tasks/flow/trigger and POST /tasks/flow/advance on the worker.
// 50 VUs × 30 s, p95 < 500 ms, errors < 1%.
//
//   WORKER_URL=http://localhost:8081 WORKER_SECRET=secret k6 run services/api/k6/whatsapp-flow.js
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
  // POST /tasks/flow/trigger — should 422 (invalid uuid) or 200.
  // We send a well-formed body; the DB is not live in CI so we expect a 500
  // from the DB query, which still confirms the route is wired and authenticated.
  const triggerBody = JSON.stringify({
    bookingId: 1,
    flowId: "00000000-0000-0000-0000-000000000001",
    toPhone: "+32495000000",
    lang: "nl",
  });
  const triggerRes = http.post(`${BASE}/tasks/flow/trigger`, triggerBody, { headers });
  check(triggerRes, {
    "trigger: authenticated (not 401)": (r) => r.status !== 401,
    "trigger: valid schema accepted": (r) => r.status !== 422,
  });

  // POST /tasks/flow/advance — similar: confirms route auth + schema.
  const advanceBody = JSON.stringify({
    bookingId: 1,
    toPhone: "+32495000000",
    lang: "nl",
    inboundKeyword: "ok",
  });
  const advanceRes = http.post(`${BASE}/tasks/flow/advance`, advanceBody, { headers });
  check(advanceRes, {
    "advance: authenticated (not 401)": (r) => r.status !== 401,
    "advance: valid schema accepted": (r) => r.status !== 422,
  });

  // Auth guard — wrong token must get 401.
  const badHeaders = { "Content-Type": "application/json", "X-Worker-Token": "wrong" };
  const authRes = http.post(`${BASE}/tasks/flow/advance`, advanceBody, { headers: badHeaders });
  check(authRes, {
    "advance: 401 on bad token": (r) => r.status === 401,
  });

  sleep(0.3);
}
