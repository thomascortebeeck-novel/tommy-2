// k6 smoke test: /browse returns image_urls field on every result item (NOVA-3861).
//
//   BASE_URL=http://localhost:8080 AUTH_TOKEN=<firebase-id-token> k6 run services/api/k6/browse-image-urls.js
//
// Pass criteria: 50 VUs × 30 s, p95 < 500 ms, errors < 1%.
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

export default function () {
  const headers = TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {};
  const res = http.get(`${BASE}/browse`, { headers });

  check(res, {
    "status is 200": (r) => r.status === 200,
    "body has results array": (r) => {
      try {
        const body = JSON.parse(r.body);
        return Array.isArray(body.results);
      } catch {
        return false;
      }
    },
    "image_urls field present on every item": (r) => {
      try {
        const { results } = JSON.parse(r.body);
        if (!results || results.length === 0) return true;
        return results.every((item) => Object.prototype.hasOwnProperty.call(item, "image_urls"));
      } catch {
        return false;
      }
    },
    "image_blurhash field present on every item": (r) => {
      try {
        const { results } = JSON.parse(r.body);
        if (!results || results.length === 0) return true;
        return results.every((item) => Object.prototype.hasOwnProperty.call(item, "image_blurhash"));
      } catch {
        return false;
      }
    },
  });

  sleep(1);
}
