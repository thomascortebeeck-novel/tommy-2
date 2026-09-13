# Full-journey E2E runbook

One scripted test proves the entire booking journey against the real stack:
guest browse → detail page → scope pick → signup → onboarding → preloaded
booking → payment → matching (pinned pick) → admin approve → partner outreach →
accept + 24h-timeout escalation → auto confirmation email → restaurant-first
day-of WhatsApp sequence → completed.

Spec: `apps/web/e2e/full-journey.spec.ts` · Runner: `apps/web/scripts/run-full-journey.mjs`
Design: `docs/superpowers/specs/2026-07-05-e2e-booking-journey-design.md` (D8/D9)

## Prerequisites

1. **Postgres up** (Podman): `podman machine start` then `podman start novel-db`
   (container `novel-db`, `postgres://novel:novel@localhost:5432/novel`).
2. `pnpm install` at the repo root.

## Run it

```bash
pnpm --filter @novel/web journey
# or: cd apps/web && pnpm journey
```

The runner boots the whole stack itself (nothing else may hold these ports):

| Process | Port | Env highlights |
| --- | --- | --- |
| services/api | 8091 | `E2E_TEST_MODE=1`, empty `STRIPE_SECRET_KEY` (hermetic), `STRIPE_WEBHOOK_SECRET=whsec_e2e_journey_test`, `ADMIN_UIDS=e2e-journey-admin` |
| services/worker | 8092 | `E2E_TEST_MODE=1`, `PARTNER_CONFIRM_TIMEOUT_MS=2000`, compressed day-of offsets |
| vite (`--mode e2e`) | 4173 | `VITE_E2E=true` seam, `VITE_API_BASE_URL=http://localhost:8091` |

then runs Playwright with `E2E_JOURNEY=1`. Normal `pnpm verify` / `pnpm test:e2e`
skip the spec entirely (it is gated on that env var).

## What it asserts (steps a–h)

a. A signed-out guest browses `/browse` (public since the IA restructure), opens
   an activity detail page, picks scope **multi** → routed to `/signup`,
   `novel.pendingIntent` persisted.
b. Signup (E2E seam; the verification email is a Firebase call, no-op under the
   seam), onboarding's five doodle scales + phone/consent → auto-redirect to
   `/book` with the chosen activity chip and type preselected.
c. Booking for **today** (test mode lifts lead-time and weekday rules) →
   `preferredEntity` persisted → a `checkout.session.completed` event signed
   with the webhook secret → `billing_ledger` charge (idempotent
   `provider_ref`) → payment-success panel renders.
d. Match task pins the picked activity at rank 1 (`breakdown.pinned=true`);
   restaurant candidates ranked normally.
e. Admin (`Bearer e2e-uid:` bypass, allowlisted) approves → status
   `contacting`, confirm tokens minted, partner outreach email bodies rendered
   into `partner_messages`.
f. Partner 1 accepts (slot confirmed, booking stays `contacting`). Partner 2
   never replies → `/tasks/escalate` past the 2s timeout excludes the candidate
   (`excluded_reason='timeout'`) and re-contacts candidate #2, whose accept
   confirms the booking.
g. Exactly **one** user confirmation email lands in `email_outbox`.
h. Admin sets a restaurant-first `dayof_plan` (2 facts before leg 1, game offer
   after) → day-of sweep with `asOf` emits the sequence in leg order → dispatch
   marks every message sent via the capture transport → final sweep past the
   end instant → `completed`.

## Rails (nothing external is contacted)

- `E2E_TEST_MODE=1` forces `MAIL_TRANSPORT=capture` (emails become
  `email_outbox` rows) and `WHATSAPP_TRANSPORT=capture` (rows get `sent_at`,
  no network). Real sends stay admin-configured and are never triggered here.
- Stripe: the API runs keyless; payment is proven via a **signed** webhook
  simulation (signature verification is real HMAC). With a real test key in
  `.env` the same flow reaches the genuine hosted sandbox checkout — remove the
  key override in the runner only if you want that manual variant.
- Fixtures are insert-only and unique per run; stale journey bookings from
  earlier runs are *cancelled* (UPDATE), never deleted, and same-day
  `slot_inventory` capacity is topped up so reruns always fit.

## Troubleshooting

- `ECONNREFUSED :5432` → the Podman machine or `novel-db` container is down.
- `api did not come up` → port 8091/8092/4173 already held: kill leftovers
  (`netstat -ano | findstr :8091`).
- The spec applies `schema.sql` idempotently at start, so a stale container
  schema self-heals.

## Testing communication flows without WhatsApp (Ops console)

Set `WHATSAPP_TRANSPORT=capture` in `services/worker/.env` (already set locally):
every outbound WhatsApp "send" is recorded in `whatsapp_messages` instead of
leaving the machine — even when real `WHATSAPP_API_TOKEN`/`WHATSAPP_PHONE_ID`
credentials are present. Remove the capture override only when you want REAL
sends (they go to the phone in `user_channel_prefs`).

In the Ops console (`/admin` → booking detail):

- **Berichten (WhatsApp preview)** shows the booking's outbound thread as chat
  bubbles with queued/sent status — this is what the customer would receive.
- **Simuleer dag-zelf** runs the worker's day-of + send sweeps pinned to the
  booking's own evening, so a confirmed booking's full sequence (reveal,
  directions, facts, game offer) lands in the preview immediately. The button
  only works while "Datumregels omzeilen (testmodus)" is ON (same switch that
  allows booking any date).
