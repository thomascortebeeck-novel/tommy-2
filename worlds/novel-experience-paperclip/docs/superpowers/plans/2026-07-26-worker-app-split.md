# Worker `app.ts` god-file split (review C3)

> Behaviour-preserving refactor. The existing worker test suite is the safety net —
> **no new tests**, no logic changes. `pnpm --filter @novel/worker typecheck test`
> after every extraction; full `pnpm turbo run lint typecheck test` before push.

**Goal:** Split `services/worker/src/app.ts` (3930 LOC) into focused per-handler
modules. `app.ts` becomes the thin Express factory (`createApp`) + route wiring +
error handler, and re-exports the few symbols external code imports from it.

**Why:** single 3930-LOC file mixing 13 task handlers, shared helpers, and the
router; flagged repeatedly by the 2026-07-24 review (C3). Hard to hold in context,
hard to test a handler in isolation.

## Test-compat contract (MUST preserve — external importers of `./app.js`)

These are imported from `app.js` by tests / `flowEngine.ts` / `tokenParams.ts` /
`index.ts`. Each must remain importable from `app.ts` (define or re-export):

- `createApp` (value) — stays in `app.ts`.
- `WorkerDeps`, `DbQuery`, `DbWithTransaction` (types) — moved to `deps.ts`, **re-exported** from `app.ts`.
- `resolvePartnerConfirmTimeoutMs` (value) — moved to `handlers/escalate.ts`, **re-exported** from `app.ts`.
- Also keep re-exporting `DbClient`, `FetchImpl` from `app.ts` (belt-and-braces; cheap).

## Target structure

```
services/worker/src/
  app.ts               createApp + routes + error handler + re-exports (target ≲350 LOC)
  deps.ts              WorkerDeps, DbQuery, DbWithTransaction, DbClient, FetchImpl, workerAuth, sleep
  handlers/
    venues.ts          loadBookingVenues                     (shared)
    partner.ts         makePartnerToken, notifyPartnerSlack  (shared: orchestrate + escalate)
    dispatch-whatsapp.ts  handleDispatch + DispatchSummary
    dispatch-email.ts     handleDispatchEmail + DispatchEmailSummary
    dispatch-push.ts      handleDispatchPush + DispatchPushSummary
    revalidate.ts      handleRevalidate + RevalidateSummary + AffectedSlot
    match.ts           handleMatch
    feedback.ts        FEEDBACK_ASKS, feedbackAskAnswered, enqueueFeedbackAsks,
                       handleFeedbackCapture, FeedbackCaptureResult, startBookingConfirmedFlows
    orchestrate.ts     handleOrchestrate + OrchestrateOpts
    escalate.ts        resolvePartnerConfirmTimeoutMs, handleEscalate, EscalateSummary
    essentials.ts      enqueueEssentials24h, escapeEssentialsHtml, slotTimingTag, resolveGameSlots
    day-of.ts          handleDayOf + DayOfSummary
    contingency.ts     handleContingency + ContingencySummary
    retention.ts       handleRetention + RetentionSummary
```

## Dependency edges (drive extraction order — extract dependencies first)

- `loadBookingVenues` ← createApp, `startBookingConfirmedFlows` (feedback), day-of
- `makePartnerToken` ← orchestrate ; `notifyPartnerSlack` ← orchestrate, escalate
- `startBookingConfirmedFlows` (feedback) ← orchestrate
- `enqueueFeedbackAsks` (feedback) ← feedback-capture, day-of
- `enqueueEssentials24h` / `resolveGameSlots` (essentials) ← day-of
- `handleOrchestrate` ← createApp, escalate
- `sleep` ← dispatch-email, dispatch-push (move to `deps.ts`)

No import cycles result: feedback/essentials/venues/partner are leaves; orchestrate
depends on feedback+partner+venues; escalate on orchestrate+partner; day-of on
essentials+feedback+venues.

## Extraction order (each = one commit; typecheck+test after each)

1. **`deps.ts`** — move the shared types + `workerAuth` + `sleep`; `app.ts` imports back what it still needs and re-exports the types. Verify.
2. **`handlers/venues.ts`** — `loadBookingVenues`. Verify.
3. **`handlers/partner.ts`** — `makePartnerToken`, `notifyPartnerSlack`. Verify.
4. **`handlers/dispatch-whatsapp.ts`**, **`dispatch-email.ts`**, **`dispatch-push.ts`** — the three independent sweep leaves (one commit each). Verify.
5. **`handlers/revalidate.ts`**. Verify.
6. **`handlers/match.ts`**. Verify.
7. **`handlers/feedback.ts`** — incl. `startBookingConfirmedFlows`. Verify.
8. **`handlers/orchestrate.ts`** — imports feedback/partner/venues. Verify.
9. **`handlers/escalate.ts`** — imports orchestrate/partner; re-export `resolvePartnerConfirmTimeoutMs` from `app.ts`. Verify.
10. **`handlers/essentials.ts`**. Verify.
11. **`handlers/day-of.ts`** — imports essentials/feedback/venues. Verify.
12. **`handlers/contingency.ts`**. Verify.
13. **`handlers/retention.ts`**. Verify.
14. **Final** — `app.ts` trimmed to `createApp` + wiring + re-exports; distribute the top-of-file imports to the modules that use them (each module owns its imports); `app.ts` keeps only what `createApp`/routes need. Full `pnpm turbo run lint typecheck test`; commit.

## Mechanics per extraction

- Read the handler's line range + its summary interface + any helper it solely owns.
- Create the module with a focused import header (copy only the imports it uses from `app.ts`'s top block; add `import type { WorkerDeps, ... } from "../deps.js"`).
- Delete the moved lines from `app.ts`; add `import { handleX } from "./handlers/x.js"` near the top; keep the route wiring calling `handleX(...)` unchanged.
- Leave `flowEngine.ts` / `tokenParams.ts` importing types from `./app.js` (re-exported) — no churn there.
- Run `pnpm --filter @novel/worker typecheck test`; commit.

## Out of scope

No behaviour change, no route changes, no new tests, no changes to `matching/*` or
`dayof/*` submodules (already well-factored). `admin.ts` split is a separate PR.
