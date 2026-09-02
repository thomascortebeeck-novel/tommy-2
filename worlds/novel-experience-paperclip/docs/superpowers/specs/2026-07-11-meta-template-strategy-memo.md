# Meta template strategy for day-of WhatsApp sends — decision memo

**Date:** 2026-07-11 · **Status:** Awaiting Thomas's decision · **Context:** comm-flow plan Phase 6 (docs/superpowers/plans/2026-07-11-comm-flow-canvas-plan.md, D6)

## The problem

Our internal "template-only" rail (`assertOutboundAllowed`, allowlist in
`packages/shared/src/messaging-policy.ts`) is governance, **not** the WhatsApp
Business template API. Outbound business-initiated sends go out as plain
text/interactive messages. Meta only allows those inside a **24-hour customer
service window** opened by the user's last inbound message. The 09:00 day-of
reveal is business-initiated by definition — outside a window, Meta rejects it
in production. Locally and in capture transport everything works, which hides
the problem until real volume hits.

WhatsApp is production-live (number +32 456 88 35 68, permanent token) with
`WHATSAPP_TRANSPORT=capture` currently the only guard.

## The options

**(a) Register every day-of step as an approved Meta template.**
Every canvas message becomes a parameterized template that Meta reviews
(hours-to-days turnaround, rejection risk per edit). Kills the free-form
canvas: every copy tweak re-enters Meta review. Safest compliance, worst
authoring model. Not recommended.

**(b) Rely on the couple keeping the window open.**
The booking-confirmation exchange and evening replies usually keep a window
alive — but "usually" fails exactly on the quiet couple who never replies, and
the reveal at 09:00 is 12+ hours after any booking-day conversation. Silent
delivery failures on the most important message of the product. Not
recommended.

**(c) Hybrid — one approved opener, free copy inside the window (recommended).**
Register ONE Meta template: the 09:00 reveal, parameterized
(name/time/venue-1), ending in a quick-reply button ("Klaar voor vandaag?").
Template messages are always deliverable; the button tap opens a fresh 24h
window; every subsequent canvas message that day rides the window as free
copy. Admin edits to everything except the opener stay instant. The opener's
copy becomes the one thing that needs Meta review when it changes.

## What (c) requires

**In Meta Business Manager (admin, manual):** create the template (e.g.
`dayof_reveal_v1`, language nl + en, body params + one quick-reply button),
wait for approval, note the exact template name.

**In code (one small phase, ~1-2 days):**
1. `whatsapp.ts`: a `buildTemplatePayload(toPhone, templateName, lang, params)`
   builder + send path (type "template").
2. Day-of sweep: the reveal-segment's first message materialises with
   `template_id = 'meta:dayof_reveal_v1'` + params instead of a rendered body;
   dispatch sends it as a template message.
3. Window tracking: `MAX(created_at)` of inbound rows per user (webhook
   already stores inbound); dispatch defers non-template rows whose user has
   no open window (`scheduled_for` bumped, retried each 5-min sweep) instead
   of failing them.
4. Canvas: mark the reveal lane's first block with a "Meta template" badge so
   admins know that copy is review-gated.

**Risks:** template rejection (mitigate: neutral copy, no promo tone);
the couple never taps the button (mitigate: the template itself carries the
essential info — venue 1 + time — so the evening works even without a tap;
subsequent nudges defer until any inbound arrives).

## Decision needed from Thomas

Confirm option (c) (or pick a/b), then: 1) admin registers the opener template
in Meta Business Manager, 2) we build the four code items above as Phase 6b.
Until then, capture transport keeps local/dev fully testable and nothing in
production sends day-of flows.
