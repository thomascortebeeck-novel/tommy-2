# API Reference

All authenticated endpoints require `Authorization: Bearer <firebase-id-token>`.

**Gateway:** `https://kidsnovel-gateway-633811229890.europe-west1.run.app`

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET | `/health` | No | Health check |
| GET | `/api/characters` | Yes | List user's characters |
| POST | `/api/characters/generate` | Yes | Generate character (OpenRouter) |
| DELETE | `/api/characters/:id` | Yes | Delete character |
| GET | `/api/characters/styles` | No | List art styles |
| GET | `/api/stories` | Yes | List user's stories |
| GET | `/api/stories/:id` | Yes* | Get story (*or public) |
| GET | `/api/stories/:id/pages` | Yes* | Get story pages |
| POST | `/api/stories/preview` | Yes | Generate story preview |
| PATCH | `/api/stories/:id/approve` | Yes | Approve → triggers generation |
| DELETE | `/api/stories/:id` | Yes | Delete story |
| GET | `/api/stories/:id/pdf` | Yes | Download PDF |
| GET | `/api/tokens/balance` | Yes | Token balance |
| POST | `/api/tokens/debit` | Yes | Debit tokens |
| POST | `/api/tokens/grant-free` | Yes | Grant welcome token |
| GET | `/api/profile` | Yes | Get profile |
| PUT | `/api/profile` | Yes | Update profile |
| POST | `/api/profile/create` | Yes | Create profile (signup) |
| GET | `/api/purchases` | Yes | Purchase history |
| POST | `/api/checkout/create` | Yes | Stripe checkout session |
| POST | `/api/webhooks/stripe` | No* | Stripe webhook (*signature verified) |
| POST | `/api/tickets` | Yes | Create ticket |
| GET | `/api/tickets` | Yes | List tickets |
| POST | `/api/tickets/linear` | Yes | Create Linear issue |
