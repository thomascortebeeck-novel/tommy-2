// k6 stress test — PATCH /me/taste-profile (NOVA-3864 retake flow).
// 50 VUs × 30 s, p95 < 500 ms, error rate < 1%.
//
// Requires a valid Firebase ID token for an existing user:
//   AUTH_TOKEN=<token> BASE_URL=http://localhost:8080 k6 run services/api/k6/taste-retake.js
//
// Without AUTH_TOKEN the test verifies the endpoint returns 401 (not 404/500),
// confirming the route is registered and auth middleware is in place.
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
const TOKEN = __ENV.AUTH_TOKEN || "";

const PAYLOAD = JSON.stringify({
  axes: {
    active_calm: 0.3,
    handson_spectator: -0.2,
    novelty_comfort: 0.5,
    heady_sensory: 0.1,
    lively_intimate: -0.1,
  },
  categoryVector: { food: 0.7, art: 0.5, music: 0.4 },
  restrictions: [],
  cuisineBlocklist: [],
  themePreferences: ["foodie"],
});

export default function () {
  const headers = {
    "Content-Type": "application/json",
    ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
  };

  const res = http.patch(`${BASE}/me/taste-profile`, PAYLOAD, { headers });

  if (TOKEN) {
    check(res, { "status 200": (r) => r.status === 200 });
  } else {
    // Without a token, 401 confirms auth middleware is in place.
    check(res, { "auth required (401)": (r) => r.status === 401 });
  }

  sleep(1);
}
