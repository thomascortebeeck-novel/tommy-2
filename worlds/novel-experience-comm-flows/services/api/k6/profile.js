// k6 stress test — NOVA-3859 Profile endpoints:
//   GET  /me/profile
//   PATCH /me  (update user fields)
//   PATCH /me/restrictions
//   PATCH /me/interests
//
// 50 VUs × 30 s, p95 < 500 ms, error rate < 1%.
//
// Without AUTH_TOKEN the test verifies that each endpoint returns 401 (not 404/500),
// confirming routes are registered and auth middleware is in place.
//
//   AUTH_TOKEN=<firebase-id-token> BASE_URL=http://localhost:8080 k6 run services/api/k6/profile.js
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

const JSON_HEADERS = {
  "Content-Type": "application/json",
  ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
};

const PATCH_ME_BODY = JSON.stringify({ city: "Antwerpen" });
const PATCH_RESTRICTIONS_BODY = JSON.stringify({
  restrictions: ["heights"],
  cuisineBlocklist: ["gluten"],
});
const PATCH_INTERESTS_BODY = JSON.stringify({ interests: ["cooking", "art"] });

export default function () {
  const expectStatus = TOKEN ? 200 : 401;
  const label = TOKEN ? "status 200" : "auth required (401)";

  const getProfile = http.get(`${BASE}/me/profile`, { headers: JSON_HEADERS });
  check(getProfile, { [`GET /me/profile — ${label}`]: (r) => r.status === expectStatus });

  const patchMe = http.patch(`${BASE}/me`, PATCH_ME_BODY, { headers: JSON_HEADERS });
  check(patchMe, { [`PATCH /me — ${label}`]: (r) => r.status === expectStatus });

  const patchRestrictions = http.patch(`${BASE}/me/restrictions`, PATCH_RESTRICTIONS_BODY, {
    headers: JSON_HEADERS,
  });
  check(patchRestrictions, {
    [`PATCH /me/restrictions — ${label}`]: (r) => r.status === expectStatus,
  });

  const patchInterests = http.patch(`${BASE}/me/interests`, PATCH_INTERESTS_BODY, {
    headers: JSON_HEADERS,
  });
  check(patchInterests, {
    [`PATCH /me/interests — ${label}`]: (r) => r.status === expectStatus,
  });

  sleep(1);
}
