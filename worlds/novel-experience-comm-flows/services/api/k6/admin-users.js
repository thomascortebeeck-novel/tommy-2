/**
 * k6 stress test — admin users CRM endpoints (NOVA-288).
 * Exercises: GET /admin/users, GET /admin/users/:id.
 * 50 VUs × 30 s, p95 < 500 ms, error rate < 1%.
 *
 * Requires: API running on API_BASE (default http://localhost:8080).
 * Set USER_ID to a valid user id for the detail endpoint.
 * Provide a valid admin Firebase ID token via ADMIN_TOKEN env for live runs.
 */
import http from "k6/http";
import { check, sleep } from "k6";
import { Rate, Trend } from "k6/metrics";

const errorRate = new Rate("errors");
const listTrend = new Trend("users_list_duration");
const detailTrend = new Trend("users_detail_duration");

export const options = {
  vus: 50,
  duration: "30s",
  thresholds: {
    http_req_duration: ["p(95)<500"],
    errors: ["rate<0.01"],
  },
};

const BASE = __ENV.API_BASE || "http://localhost:8080";
const USER_ID = __ENV.USER_ID || "1";
const TOKEN = __ENV.ADMIN_TOKEN || "e2e-admin-token";

const HEADERS = {
  Authorization: `Bearer ${TOKEN}`,
  "Content-Type": "application/json",
};

export default function () {
  // GET /admin/users — list (empty search, page 1)
  const listRes = http.get(`${BASE}/admin/users?q=&page=1&limit=20`, { headers: HEADERS });
  listTrend.add(listRes.timings.duration);
  const listOk = check(listRes, {
    "users list 200": (r) => r.status === 200,
    "users list has users array": (r) => {
      try {
        return Array.isArray(JSON.parse(r.body).users);
      } catch {
        return false;
      }
    },
  });
  errorRate.add(!listOk);

  // GET /admin/users/:id — detail
  const detailRes = http.get(`${BASE}/admin/users/${USER_ID}`, { headers: HEADERS });
  detailTrend.add(detailRes.timings.duration);
  const detailOk = check(detailRes, {
    "user detail 2xx or 404": (r) => r.status === 200 || r.status === 404,
  });
  errorRate.add(!detailOk);

  sleep(0.1);
}
