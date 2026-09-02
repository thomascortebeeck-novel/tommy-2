// k6 stress test — NOVA-3867/NOVA-3870 consent endpoints:
//   POST  /me/consent  — T&C acceptance + marketing opt-in at signup
//   PATCH /me/consent  — profile-page preference updates
//
// 50 VUs × 30 s, p95 < 500 ms, error rate < 1%.
//
// Without AUTH_TOKEN verifies that endpoints return 401 (not 404/500),
// confirming routes are registered and auth middleware is in place.
//
//   AUTH_TOKEN=<firebase-id-token> BASE_URL=http://localhost:8080 k6 run services/api/k6/consent.js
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

// POST /me/consent bodies
const SIGNUP_CONSENT_ACCEPT = JSON.stringify({ termsAccepted: true, marketingOptIn: false });
const SIGNUP_CONSENT_MARKETING = JSON.stringify({ termsAccepted: true, marketingOptIn: true, termsVersion: "v1.0" });
const SIGNUP_CONSENT_REJECT = JSON.stringify({ termsAccepted: false, marketingOptIn: false });

// PATCH /me/consent bodies
const CONSENT_MARKETING_ON  = JSON.stringify({ marketingOptIn: true });
const CONSENT_MARKETING_OFF = JSON.stringify({ marketingOptIn: false });
const CONSENT_WHATSAPP_ON   = JSON.stringify({ whatsappEnabled: true });

export default function () {
  // Without a token: all authed endpoints must return 401 (not 404/500).
  // With a token: signup consent returns 201, profile edits return 200.
  const expectPatch  = TOKEN ? 200 : 401;
  const expectSignup = TOKEN ? 201 : 401;
  const label = TOKEN ? "authenticated" : "auth required (401)";

  // ── POST /me/consent — signup T&C acceptance ────────────────────────────────
  const r1 = http.post(`${BASE}/me/consent`, SIGNUP_CONSENT_ACCEPT, { headers: JSON_HEADERS });
  check(r1, { [`POST /me/consent termsAccepted=true — ${label}`]: (r) => r.status === expectSignup });

  const r2 = http.post(`${BASE}/me/consent`, SIGNUP_CONSENT_MARKETING, { headers: JSON_HEADERS });
  check(r2, { [`POST /me/consent marketingOptIn=true — ${label}`]: (r) => r.status === expectSignup });

  // Without a token this still returns 401; with a token it returns 422 (terms rejected).
  const r3 = http.post(`${BASE}/me/consent`, SIGNUP_CONSENT_REJECT, { headers: JSON_HEADERS });
  check(r3, { [`POST /me/consent termsAccepted=false — ${TOKEN ? "422" : "401"}`]: (r) =>
    r.status === (TOKEN ? 422 : 401) });

  // ── PATCH /me/consent — profile-page preference updates ────────────────────
  const r4 = http.patch(`${BASE}/me/consent`, CONSENT_MARKETING_ON, { headers: JSON_HEADERS });
  check(r4, { [`PATCH /me/consent marketingOptIn=true — ${label}`]: (r) => r.status === expectPatch });

  const r5 = http.patch(`${BASE}/me/consent`, CONSENT_MARKETING_OFF, { headers: JSON_HEADERS });
  check(r5, { [`PATCH /me/consent marketingOptIn=false — ${label}`]: (r) => r.status === expectPatch });

  const r6 = http.patch(`${BASE}/me/consent`, CONSENT_WHATSAPP_ON, { headers: JSON_HEADERS });
  check(r6, { [`PATCH /me/consent whatsappEnabled=true — ${label}`]: (r) => r.status === expectPatch });

  sleep(1);
}
