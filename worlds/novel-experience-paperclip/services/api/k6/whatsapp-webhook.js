// k6 stress test for WhatsApp webhook (NOVA-297).
// Tests GET verify handshake + POST inbound message ingestion.
// 50 VUs × 30 s, p95 < 500 ms, errors < 1%.
//
//   BASE_URL=http://localhost:8080 WA_VERIFY_TOKEN=my-token k6 run services/api/k6/whatsapp-webhook.js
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
const VERIFY_TOKEN = __ENV.WA_VERIFY_TOKEN || "test-verify-token";

export default function () {
  // GET verify — challenge echo (or 403 when token not configured)
  const challenge = `c${Math.floor(Math.random() * 1e9)}`;
  const verifyRes = http.get(
    `${BASE}/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=${VERIFY_TOKEN}&hub.challenge=${challenge}`,
  );
  check(verifyRes, {
    "verify responds": (r) => r.status === 200 || r.status === 403,
  });

  // POST — ack when app secret not configured, or 401 on bad sig
  // In CI without WHATSAPP_APP_SECRET, the endpoint acks 200 silently.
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
                  from: "32495000000",
                  timestamp: "1700000000",
                  type: "text",
                  text: { body: "stress test" },
                },
              ],
            },
          },
        ],
      },
    ],
  });

  const postRes = http.post(`${BASE}/webhooks/whatsapp`, body, {
    headers: { "Content-Type": "application/json" },
  });
  check(postRes, {
    "webhook POST ack or signature check": (r) => r.status === 200 || r.status === 401,
  });

  sleep(0.5);
}
