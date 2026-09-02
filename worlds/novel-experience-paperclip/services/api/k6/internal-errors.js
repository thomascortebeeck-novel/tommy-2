// k6 stress test for GET /internal/errors (NOVA-3860).
// Localhost-only endpoint; run against a local API instance only.
//
//   BASE_URL=http://localhost:8080 k6 run services/api/k6/internal-errors.js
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
  const res = http.get(`${BASE}/internal/errors`);
  check(res, { "status is 200": (r) => r.status === 200 });
  sleep(1);
}
