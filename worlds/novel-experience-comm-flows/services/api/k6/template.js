// k6 stress-test template — copy this per endpoint/flow and swap the request.
// Pass criteria (hard rail §quality gates): 50 VUs × 30 s, p95 < 500 ms, errors < 1%.
//
//   BASE_URL=http://localhost:8080 k6 run services/api/k6/template.js
//
// Install k6 once: https://k6.io/docs/getting-started/installation/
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

export default function () {
  // `/healthz` is the API's real liveness route (services/api/src/app.ts).
  // Replace with the endpoint your ticket changed.
  const res = http.get(`${BASE}/healthz`);
  check(res, { "status is 200": (r) => r.status === 200 });
  sleep(1);
}
