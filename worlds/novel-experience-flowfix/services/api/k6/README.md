# k6 stress tests

Each file covers one endpoint or flow. Run with:

```bash
# Install k6 once: https://k6.io/docs/getting-started/installation/
k6 run services/api/k6/<script>.js
```

## Pass criteria (enforced before prod merge)
- 50 VUs × 30 s
- p95 latency < 500 ms
- error rate < 1%

## Template

Copy [`template.js`](./template.js) and point it at the endpoint you changed. It
already targets the API's real liveness route, `/healthz` (NOT `/health` — that
path 404s, which would blow the error-rate threshold). Run it with:

```bash
BASE_URL=http://localhost:8080 k6 run services/api/k6/template.js
```
