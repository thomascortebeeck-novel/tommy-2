// k6 stress test for WhatsApp interactive button-reply webhook — NOVA-3872.
// Tests POST /webhooks/whatsapp with game_yes / game_no button payloads.
// 50 VUs × 30 s, p95 < 500 ms, errors < 1%.
//
//   BASE_URL=http://localhost:8080 k6 run services/api/k6/whatsapp-interactive.js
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

const BASE = __ENV.BASE_URL || "http://localhost:8080";

// Without WHATSAPP_APP_SECRET configured the endpoint acks 200 silently,
// so the test works whether or not the secret is in env.
const BUTTONS = ["game_yes", "game_no"];

export default function () {
  const buttonId = BUTTONS[__ITER % 2];
  const body = JSON.stringify({
    object: "whatsapp_business_account",
    entry: [
      {
        changes: [
          {
            field: "messages",
            value: {
              messages: [
                {
                  id: `wamid.k6_${__VU}_${__ITER}`,
                  from: `3249500${String(__VU).padStart(4, "0")}`,
                  timestamp: "1700000000",
                  type: "interactive",
                  interactive: {
                    type: "button_reply",
                    button_reply: { id: buttonId, title: buttonId === "game_yes" ? "Yes!" : "No" },
                  },
                },
              ],
            },
          },
        ],
      },
    ],
  });

  const res = http.post(`${BASE}/webhooks/whatsapp`, body, {
    headers: { "Content-Type": "application/json" },
  });

  check(res, {
    "interactive reply ack or signature check": (r) => r.status === 200 || r.status === 401,
  });

  sleep(0.5);
}
