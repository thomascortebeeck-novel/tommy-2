# Business Context

> AI-powered platform for parents to create personalized children's storybooks starring their family.

## Token Economy

| Action | Cost |
|--------|------|
| Character generation (approve) | 1 token |
| Story preview | 1 token |
| Story page generation | 1 token/page |
| Welcome bonus | +1 free token |

**Packages:** 20 tokens (€4.99) · 50 tokens (€9.99) · 100 tokens (€17.49)

## External Services

| Service | Purpose |
|---------|---------|
| OpenRouter | AI text (Claude Sonnet 4) + image generation (Gemini 2.5 Flash) |
| Stripe | Payment processing (EUR, test mode) |
| Linear | Support ticket management |
| Firebase | Auth, Firestore (realtime status), Storage (user uploads) |
| GCP Cloud Run | Microservices hosting |
| GCP Cloud Tasks | Story generation queue (retries, OIDC) |
| GCP Cloud SQL | PostgreSQL 15 |
| GCP Cloud Storage | Story images, covers, PDFs (6 buckets, `kidsnovel-` prefix) |
