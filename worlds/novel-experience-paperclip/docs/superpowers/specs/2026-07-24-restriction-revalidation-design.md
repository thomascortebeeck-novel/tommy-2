# Post-Booking Restriction Revalidation — Design Spec (Wave 2)

**Status:** DRAFT for operator review. Implements review findings **A5/A6** (nothing re-checks a confirmed booking when a partner changes venue attributes or a user updates their profile). Prerequisite (the four-axis restriction model) shipped in PR #97.

**Operator decisions (2026-07-24):** trigger = **event-driven on edits** · action = **flag for ops** · scope = **ALL future confirmed bookings** (revised from the day-of window — a restriction conflict is known the moment the edit happens, so surfacing it as early as possible maximizes the time to re-match before the partner is locked in; the window is right for weather, wrong for restrictions).

## Problem
`handleMatch` picks a compliant venue at match time, but the world changes afterward:
- A partner edits a venue's `accessibility_flags` / `exposure_tags` / `dietary_options` / `min_age` (admin PATCH).
- A user edits their profile restrictions (`user_restrictions` / `user_cuisine_blocklist`).

Either can make an *already-matched, confirmed* booking non-compliant. Today only `handleContingency` re-checks anything, and only weather. This spec adds **restriction** revalidation.

## Scope
- **In scope:** every **future confirmed booking** (`date >= today`, status confirmed / awaiting-approval — i.e. it has a matched entity that could still be honored) whose matched entity or owner was just edited. No day-of window — the check runs the moment the edit lands, so a conflict surfaces with maximum lead time to resolve.
- **Only HARD gates matter.** Allergy is soft (a score bonus, never excludes) — it can never make a booking "non-compliant." Revalidation checks accessibility, exposure, dietary, and min_age only.
- **Excluded:** past bookings, cancelled/declined bookings, and bookings not yet matched (nothing to revalidate).

## Architecture

Reuses the Wave-1 primitives — `splitUserRestrictions` + `filterCandidate` hard gates — so "compliant" means exactly the same thing at match time and re-check time.

### 1. Compliance check (worker, pure-ish)
`services/worker/src/matching/compliance.ts`
```ts
// Returns the list of HARD-gate reasons the matched entity now fails (empty = compliant).
export function checkSlotCompliance(input: {
  entity: EntityCandidate;      // current attributes of booking_slots.matched_entity_id
  restrictions: SplitRestrictions; // current split of the owner's user_restrictions + blocklist
  userAge: number | null;
}): string[];
```
Internally builds the same `FilterContext` as `handleMatch` (accessibility/exposure/dietary/userAge — geo/budget/group/weather excluded; those aren't restriction compliance) and returns the fail reasons from `filterCandidate`. A booking is non-compliant iff any slot's list is non-empty.

### 2. Worker endpoint — `POST /tasks/revalidate`
Body: `{ trigger: "venue", entityType: "activity"|"restaurant", entityId } | { trigger: "user", userId }`.
Steps:
1. Resolve affected bookings — confirmed / awaiting-approval, `date >= current_date` (all future):
   - venue: bookings with a `booking_slots` row where `(matched_entity_id, slot_type) = (entityId, entityType)`.
   - user: that `user_id`'s bookings.
2. For each affected slot, load the entity's CURRENT attributes + the owner's CURRENT restrictions + age, run `checkSlotCompliance`.
3. On non-empty reasons → **flag for ops** (idempotent insert, §4) + `notifyCritical("warning", …)`.
4. Return `{ checked, flagged }`. No booking state mutation, no auto-swap.

### 3. Edit hooks (API → enqueue)
- **Venue edit** — in `services/api/src/routes/partners.ts`, after a successful activity/restaurant PATCH that touches a compliance column (`accessibility_flags`, `exposure_tags`, `dietary_options`, `min_age`), enqueue `POST /tasks/revalidate {trigger:"venue", …}` via the existing worker task-enqueue path (Cloud Tasks / worker-secret HTTP — mirror how `/tasks/match` is enqueued).
- **Profile edit** — in the `me` route that writes `user_restrictions` / `user_cuisine_blocklist`, enqueue `{trigger:"user", userId}` on change.
- Enqueue is fire-and-forget; failure to enqueue is logged, never blocks the edit.

### 4. Data model — `booking_compliance_flags`
Additive migration + schema.sql mirror + `SCHEMA_CANARIES` entry.
```sql
CREATE TABLE IF NOT EXISTS booking_compliance_flags (
  id           BIGSERIAL PRIMARY KEY,
  booking_id   BIGINT NOT NULL REFERENCES bookings(booking_id),
  slot_id      BIGINT NOT NULL REFERENCES booking_slots(slot_id),
  entity_type  TEXT NOT NULL,
  entity_id    BIGINT NOT NULL,
  reasons      TEXT[] NOT NULL,
  trigger      TEXT NOT NULL,          -- 'venue' | 'user'
  detected_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at  TIMESTAMPTZ,
  resolved_by  TEXT
);
-- fire-once per open conflict: partial unique on the unresolved row
CREATE UNIQUE INDEX IF NOT EXISTS booking_compliance_flags_open
  ON booking_compliance_flags (booking_id, slot_id) WHERE resolved_at IS NULL;
```
Insert uses `ON CONFLICT DO NOTHING` (the H4 dedupe discipline) — repeated edits don't spam flags.

### 5. Admin surface (flag for ops)
- `GET /admin/compliance-flags?status=open` — list unresolved flags joined to booking + venue summary.
- `PATCH /admin/compliance-flags/:id/resolve` — sets `resolved_at`/`resolved_by` (ops resolved it by re-matching or contacting the customer).
- Web: a small admin section (mirror an existing admin list tab) showing open flags with the reasons and a "Mark resolved" action. Re-match itself reuses the existing `/tasks/match` re-run — not rebuilt here.
- Ops alert: `notifyCritical` already routes to the shared notifier (Slack) — one alert per new flag.

## Testing
- `compliance.test.ts` — matched wheelchair-accessible venue that loses `wheelchair` → flagged; still-compliant → not; allergy change → never flags (soft).
- Worker `revalidate` integration — venue trigger flags the right in-window bookings, ignores out-of-window/non-confirmed; idempotent (second run no dup flag).
- API hook tests — a compliance-column PATCH enqueues; a non-compliance-column PATCH (e.g. description) does not.
- Migration replay (RUN_DB_TESTS) + `SCHEMA_CANARIES` entry.

## Future (deferred, out of this spec)
- **Periodic sweep** as a belt-and-suspenders backstop for *missed enqueues* only (e.g. worker down when the edit fired) — not needed for coverage now that scope is all-future-bookings. Low priority.
- Customer-facing "your booking changed" flow (the "notify user" action) if ops-only proves too manual.

## Out of scope
No auto re-match (operator chose flag-for-ops). No change to `handleMatch`. Allergy remains soft.
