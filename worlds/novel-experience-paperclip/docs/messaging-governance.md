# Messaging governance — email · WhatsApp · SMS · push

**Status: LOCKED (operator directive, 2026-07-01). Same weight as a §15 locked
decision — do not weaken, and do not add triggers without operator sign-off.**

Machine-readable source of truth:
[`packages/shared/src/messaging-policy.ts`](../packages/shared/src/messaging-policy.ts)
(enforced by [`messaging-policy.test.ts`](../packages/shared/src/__tests__/messaging-policy.test.ts)).

## The rule

Novel Experience — the app **and** the autonomous build agents (CEO, builders,
worker code, crons, models) — **never decides on its own to send an email, fire
a push notification, or start a WhatsApp conversation.**

A message may leave the system in exactly two ways:

1. **`system_event`** — a specific, pre-approved lifecycle event fires a
   **template-only** message (the allowlist below). No agent, cron, or model may
   invent a new one.
2. **`admin`** — a human admin explicitly triggers it from the ops console
   (e.g. "email audience X", an ad-hoc customer-service reply). Never automated,
   never AI-initiated.

There is deliberately **no `agent` / `ai` / `autonomous` initiator.**

## Transactional vs marketing (consent model)

| | Transactional / operational | Marketing |
|---|---|---|
| **What** | Service messages tied to something the user did — welcome, booking received, booking confirmed, the whole day-of experience sequence | Promotional broadcasts an admin targets at an audience |
| **Opt-in?** | **No.** Always sent (it's the service they asked for) | **Yes.** Only to users with `marketingOptIn === true` |
| **Who fires** | `system_event` (allowlist) | `admin` only (`audience_broadcast`) |
| **Example** | "Your booking is confirmed" always goes out | "New winter experiences in Antwerp" only to opted-in users |

A user may still **mute a channel** (e.g. turn WhatsApp off in `user_channel_prefs`)
— that is a *channel-reachability* gate, separate from marketing consent. It must
**never** be repurposed to let a user opt out of a transactional message: booking
confirmation and day-of instructions are not opt-out-able.

Enforce with `canSendCategoryToUser(category, { marketingOptIn })` and, at any
broadcast site, `assertAudienceSendAllowed("marketing", recipient)`.

### Consent capture

- **At account creation:** the signup/onboarding flow captures **Terms &
  Conditions acceptance (required)** and a **marketing opt-in (optional,
  default off)**. Store `termsAcceptedAt` + `termsVersion` and `marketingOptIn`
  (+ `marketingOptInAt`). No account without accepted terms.
- **In the profile:** a **marketing communication** setting the user can toggle
  any time (`PATCH /me/consent`), independent of any transactional messaging.
- Consent changes are **append-only auditable** (GDPR): keep a history, never a
  silent overwrite.

## Allowed automated sends (`system_event`, transactional, template-only)

### Customer lifecycle — the operator's approved touchpoints

| # | Trigger event | Channel | Template | Fires when |
|---|---------------|---------|----------|------------|
| 1 | `account_created` | email | `user_welcome_email` | A new account is created |
| 2 | `booking_created` | email | `user_booking_received_email` | A booking is placed (enters `queued`) |
| 3 | `booking_confirmed` | email | `user_booking_confirmed_email` | Booking reaches `confirmed` — **every** slot confirmed |
| 4 | `booking_confirmed_whatsapp` | WhatsApp | `user_booking_confirmed` | Booking reaches `confirmed` — **first** WhatsApp message |
| 5 | `payment_succeeded` | email | `user_payment_succeeded_email` | Payment completed via Stripe checkout — receipt/confirmation email |

### Day-of experience sequence — ordered, scheduled off `booking_slots`

The day-of "reveal" is **not one message** — it's a sequence fired against the
activity/restaurant schedule for that booking:

| Step | Trigger event | Channel | WhatsApp component | Fires when |
|------|---------------|---------|--------------------|------------|
| 1 | `day_of_reveal` | WhatsApp | CTA/map link | **Start of the day** — reveal + the day's plan + directions to the **first** location |
| 2 | `dayof_post_activity` | WhatsApp | CTA/map link | **After the activity** — restaurant instructions + directions + a local **fun / historical fact** for where they are |
| 3 | `dayof_dinner_game_offer` | WhatsApp | reply buttons (Yes/No) | **At dinner** — "want to play a game?" |
| 4 | `dayof_dinner_game` | WhatsApp | interactive | On a **"Yes"** button reply — the interactive game (reply-gated) |

### Post-experience feedback — 1–5 quick-reply asks (transactional)

After the evening the couple is asked to score their experience. Each ask is a
WhatsApp `interactive` **reply-button 1–5** message, template-only, in the app
voice (NL + EN). The overall score measures **how good the engagement was** and is
**attributed to the content items** the booking delivered (content-engine rule d).

| Trigger event | Channel | Fires when |
|---------------|---------|------------|
| `dayof_feedback_activity` | WhatsApp | After the evening — **only if** the booking had an activity |
| `dayof_feedback_restaurant` | WhatsApp | After the evening — **only if** the booking had a restaurant |
| `dayof_feedback_overall` | WhatsApp | After the evening — **always**; the overall Novel Experience score |

"Only ask both if both were there": use `feedbackAsksForBooking({ hadActivity,
hadRestaurant })`. Scores land in `reviews` (activity/restaurant, by `slot_type`),
`experience_review` (overall), and `content_feedback` (overall attributed to each
delivered content item).

Plus the pre-existing operational sends: `day_of_reminder`, `booking_declined`,
and `partner_outreach` (WhatsApp/email, **admin**-initiated when advancing an
approved booking).

**WhatsApp interactive components** (Cloud API): use `interactive` messages —
`reply_buttons` for Yes/No choices, `cta_url`/`location` for directions/maps —
where the table calls for them. All customer copy is **template-only** and must
follow the app's tone of voice (`docs/brand/VOICE-AND-TONE.md`), NL + EN. The
game offer's Yes/No copy is written in that voice, not generic.

## Allowed admin actions (never automated, never AI-initiated)

- **`audience_broadcast`** (marketing) — "email / message audience X". A human
  admin composes and triggers it; recipients are **filtered to
  `marketingOptIn === true`**. The AI must not author, schedule, or fire it.
- **`cs_reply`** (transactional) — an ad-hoc reply on an open thread. Free-form
  only inside the 24-hour WhatsApp customer-service window and only when a human
  admin sends it (`POST /admin/conversations/:id/send`, behind `requireAdmin`);
  outside the window it is template-only.

## Explicitly forbidden (hard rail)

- Any **marketing / promotional / newsletter** send the system originates itself
  (marketing is admin-triggered **and** opt-in-gated only).
- **Re-engagement / win-back / "we miss you" / nurture / drip** sequences.
- **Cart/booking-abandonment** chasers, cross-sell, upsell blasts.
- **AI-authored free-form** customer or partner text on any channel.
- **Autonomous push notifications** of any kind.
- Sending **any** message to a user who lacks the required consent for its
  category, or a transactional message dressed up to carry marketing.
- The build agents adding, scheduling, or "optimising" any of the above.

## How it's enforced

- **In code:** `assertOutboundAllowed({ trigger, channel, templateId })` before
  writing any outbound row (throws for a non-allowlisted trigger, a free-form
  `system_event` send, or a mismatched template); `assertAudienceSendAllowed`
  before any broadcast (throws for a non-opted-in marketing recipient).
- **In CI:** `messaging-policy.test.ts` pins the allowlist, the day-of sequence,
  the transactional/marketing split, and the admin escape hatch.
- **For the autonomous agents:** the ban is a locked decision in the root
  `CLAUDE.md` and the CEO planner's locked-decisions prompt.
- **Global guardrail:** the operator's machine-level PreToolUse hook independently
  blocks the AI from ever *sending* email by any means.

## Changing this policy

Adding a trigger, a channel, a category, or an admin action is a governance
change. It requires explicit operator approval and a matching update to
`messaging-policy.ts`, `messaging-policy.test.ts`, and this doc — in the same change.

## Delta 2026-07-08 (operator-approved)
- New allowlist row `booking_approved` / whatsapp / `user_booking_approved` — fires exactly once per booking (worker step_key guard) when an admin approves it.
- New allowlist row `flow_booking_confirmed` / whatsapp / `whatsapp_flow_node` — booking reaches `confirmed` → start active admin-authored flows (e.g. the couple challenge). The first node is an opt-in with reply buttons; progression past it is reply-gated on the couple's button press. Node copy is admin-authored and surprise-safety guarded by the flow engine.
- New admin-only action `start_flow` — an admin manually starts an admin-authored flow on a chosen booking from the Ops console (never automated, never AI-initiated).

## Delta 2026-07-09 — Flows v2 triggers

- `dayof_flow` (whatsapp, templateId `whatsapp_flow_node`): the day-of sweep
  materialises nodes of the booking's admin-authored day-of flow (custom
  template or theme flow) at segment-anchored times. Node content only —
  `{{token}}` placeholder substitution, surprise-guardrail checked per node.
- `flow_game_start` (whatsapp, templateId `whatsapp_flow_node`,
  reply_buttons): a matched/pinned game slot resolves and the game flow's
  first node is sent. Progression stays reply-gated via the flow engine.
- Feedback asks (`dayof_feedback_*`) are now REPLY-CHAINED: one question at a
  time (activity → restaurant → overall) so a bare 1–5 reply is unambiguous;
  the webhook routes digits to worker `feedback/capture` before flow advance.

## Delta 2026-07-10 — payment_succeeded (operator-approved)

- New allowlist row `payment_succeeded` / email / `user_payment_succeeded_email`
  — payment completed via Stripe checkout → receipt/confirmation email.
  Transactional, `system_event` initiator, customer audience, template-only,
  email only. Fires from the Stripe webhook handler (marketing email core,
  Phase 1). Operator sign-off recorded in the marketing email core design spec
  ([`docs/superpowers/specs/2026-07-10-marketing-email-core-design.md`](superpowers/specs/2026-07-10-marketing-email-core-design.md),
  §3.5 "Trigger vocabulary").

## Delta 2026-07-12: web push (FCM), Phase 3 (operator-approved)

**Operator sign-off: approved 2026-07-12, web push Phase 3.** Four new
`push`-channel allowlist rows, each mirroring its already-approved email sibling
(same trigger, same lifecycle moment, transactional, `system_event` initiator,
customer audience, template-only). Web push is a THIRD channel on the same
templates → automations → enqueue → outbox → worker-dispatch pipeline; it adds no
new triggers or categories beyond these mirrors.

| # | Trigger event | Channel | Template | Fires when |
|---|---------------|---------|----------|------------|
| 1 | `account_created` | push | `user_welcome_push` | A new account is created (mirrors `user_welcome_email`) |
| 2 | `booking_created` | push | `user_booking_received_push` | A booking is placed / enters `queued` (mirrors `user_booking_received_email`) |
| 3 | `booking_confirmed` | push | `user_booking_confirmed_push` | Booking reaches `confirmed`, every slot confirmed (mirrors `user_booking_confirmed_email`) |
| 4 | `payment_succeeded` | push | `user_payment_succeeded_push` | Payment completed via Stripe checkout (mirrors `user_payment_succeeded_email`) |

- **Marketing push** stays admin-only (`audience_broadcast`) and is
  double-gated: the top-level channel reachability flag `push_enabled`
  (device opt-in, `user_channel_prefs`) AND marketing consent
  `marketing_opt_in`. A non-allowlisted push trigger throws
  (`assertOutboundAllowed`); a marketing push to a non-opted-in recipient throws
  (`assertAudienceSendAllowed`).
- **Send-safety rail:** `PUSH_TRANSPORT=capture` is the ONLY guard against real
  FCM sends (mirrors `MAIL_TRANSPORT`). Only the prod worker sends
  (`PUSH_TRANSPORT=fcm` + a service-account credential); dev/CI/E2E are pinned to
  capture. A bare `GOOGLE_APPLICATION_CREDENTIALS` never opts in to real sends.
  A real push needs an explicit `PUSH_TRANSPORT=fcm` or the FCM-specific
  `FCM_SERVICE_ACCOUNT`.
- Machine-readable source: the 4 rows live in
  [`packages/shared/src/messaging-policy.ts`](../packages/shared/src/messaging-policy.ts)
  and are pinned by `messaging-policy.test.ts`.
