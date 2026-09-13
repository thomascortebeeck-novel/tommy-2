# H4 — T-24h Essentials Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 24h before a confirmed booking's start, send ONE venue-anonymous essentials message (dress code, practical must-knows, min age, accessibility reassurance) via web push + system email; partners get the data fields that feed it.

**Architecture:** New pure composer module in the worker + a new pass inside the existing `/tasks/dayof` sweep (10-min Cloud Scheduler cadence; it already loads every near-date booking and computes `start`). Idempotency is DB-enforced via the existing `email_messages.dedupe_key` / `push_messages.dedupe_key` UNIQUE + `ON CONFLICT DO NOTHING` pattern — sweep downtime delays, never duplicates. WhatsApp variant DEFERRED (24h service window ⇒ needs a Meta utility template); the allowlist simply has no WA row, so it stays impossible to send accidentally.

**Tech Stack:** Express worker (vitest), zod (@novel/shared), messaging-policy allowlist, React admin (PartnersTab), Playwright not needed (no guest-surface change).

## Global Constraints

- Spec §H4 of `docs/superpowers/specs/2026-07-23-comms-city-landing-stripe-design.md`.
- Transactional per H1: sends regardless of any pref.
- Venue-anonymous copy — venue NAMES never appear ("voor jullie eerste stop: …").
- T = `startInstant(date, start_time_pref)` (schedule.ts:52; pref ?? "20:00"). Fire on the FIRST sweep at/after T-24h, `status === 'confirmed'` only.
- Migration additive + schema.sql mirror + double-apply replay before push.
- Branch `feat/h4-essentials-24h` (already created off develop @76e6c62).

---

### Task 1: Partner data — migration + zod + API upsert

**Files:**
- Create: `services/api/src/db/migrations/2026-07-23-venue-essentials.sql`
- Modify: `services/api/src/db/schema.sql` (append mirror), `packages/shared/src/schemas.ts:557-618` (ActivityCreate/Update, RestaurantCreate/Update), `services/api/src/routes/partners.ts` (POST/PATCH ×2)
- Test: `services/api/src/__tests__/partners.test.ts`

**Interfaces (produces):** columns `dress_code TEXT`, `essentials_nl TEXT`, `essentials_en TEXT`, `min_age INT` on activities AND restaurants; zod fields `dressCode: z.string().max(200).optional()`, `essentialsNl/essentialsEn: z.string().max(2000).optional()`, `minAge: z.number().int().min(0).max(21).optional()`.

- [ ] Failing test: extend the existing POST /admin/activities + /admin/restaurants tests to send the 4 fields and assert they land in the insert params (mirror the file's insertParams capture pattern); junk `minAge: "abc"` → 422.
- [ ] Migration (both tables):

```sql
-- Spec H4 (2026-07-23): partner-provided essentials for the T-24h send.
ALTER TABLE activities  ADD COLUMN IF NOT EXISTS dress_code TEXT;
ALTER TABLE activities  ADD COLUMN IF NOT EXISTS essentials_nl TEXT;
ALTER TABLE activities  ADD COLUMN IF NOT EXISTS essentials_en TEXT;
ALTER TABLE activities  ADD COLUMN IF NOT EXISTS min_age INT;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS dress_code TEXT;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS essentials_nl TEXT;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS essentials_en TEXT;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS min_age INT;
```

- [ ] schema.sql mirror (same statements appended, comment header pattern) + replay verification (podman double-apply + RUN_DB_TESTS integration test).
- [ ] zod + partners.ts INSERT/UPDATE column additions; API suite green; commit `feat(catalog): venue essentials fields — dress_code, essentials_nl/_en, min_age (H4)`.

### Task 2: Shared — messaging-policy `essentials_24h`

**Files:**
- Modify: `packages/shared/src/messaging-policy.ts` (OUTBOUND_TRIGGERS ~:113-187; allowlist ~:217)
- Test: the policy's existing test file (grep `messaging-policy` under packages/shared/src/__tests__).

**Interfaces (produces):** trigger `"essentials_24h"`; allowlist rows:

```ts
  {
    trigger: "essentials_24h",
    channel: "push",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "user_essentials_24h_push",
    when: "First dayof sweep at/after T-24h for a confirmed booking (spec H4). Venue-anonymous.",
  },
  {
    trigger: "essentials_24h",
    channel: "email",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "user_essentials_24h_email",
    when: "Same trigger as the push row — one essentials send per booking per channel.",
  },
```

NO whatsapp row (Meta utility template pending — its absence IS the guard).

- [ ] Failing test: `assertOutboundAllowed({trigger:"essentials_24h", channel:"push", templateId:"user_essentials_24h_push"})` returns row; same for email; `channel:"whatsapp"` THROWS.
- [ ] Implement, suite green, commit `feat(policy): essentials_24h transactional trigger — push + email only (H4)`.

### Task 3: Worker — essentials composer (pure module)

**Files:**
- Create: `services/worker/src/dayof/essentials.ts`
- Test: `services/worker/src/__tests__/dayof.essentials.test.ts`

**Interfaces (produces):**

```ts
export interface EssentialsVenueInput {
  slotType: "activity" | "restaurant";
  dressCode: string | null;
  essentialsNl: string | null;
  essentialsEn: string | null;
  minAge: number | null;
  accessibilityFlags: string[];
}
export interface EssentialsInput {
  lang: "nl" | "en";
  firstName: string | null;
  startTimeLabel: string;          // "19:00"
  venues: EssentialsVenueInput[];  // confirmed_time order
  profileNeedFlags: string[];      // RESTRICTION_TO_VENUE_FLAG-mapped
}
export interface EssentialsMessage { title: string; body: string }
export function buildEssentialsMessage(input: EssentialsInput): EssentialsMessage;
```

Rules: venue-anonymous ordinals ("jullie eerste stop" / "your first stop"; single venue → no ordinal); dress_code lines per venue with a stop label only when 2 venues; essentials text language-matched (`essentialsNl` for nl, `essentialsEn` for en, fall back to the other when one is missing); `min_age` line uses the MAX across venues, only when set; reassurance line when `profileNeedFlags.length > 0` AND every flag is covered by the UNION of venue accessibilityFlags ("We hebben rekening gehouden met jullie voorkeuren — alles op de route is afgestemd." / EN equivalent); when NO venue provides any dress_code/essentials → friendly generic fallback ("Comfortabel en weerbestendig gekleed komen is altijd goed. Tot morgen om {time}!"). Title: "Morgen om {time} — de essentials" / "Tomorrow at {time} — the essentials".

- [ ] Write ~8 failing tests (both langs, ordinals, fallback, min_age max, missing-lang fallback, reassurance on full coverage, NO reassurance on partial coverage, venue names never present).
- [ ] Implement; worker suite green; commit `feat(worker): venue-anonymous T-24h essentials composer (H4)`.

### Task 4: Worker — sweep pass + enqueue (push + email)

**Files:**
- Modify: `services/worker/src/app.ts` — inside `handleDayOf`, AFTER the existing per-booking transaction block (new self-contained pass; reuses the slot-join pattern of app.ts:2455 extended with the 4 new columns + accessibility_flags, plus `SELECT restriction FROM user_restrictions`).
- Test: `services/worker/src/__tests__/app.test.ts` (new describe, reusing the makeSeqApp-style dbQuery fake).

**Fire condition:** `status === "confirmed" && now >= new Date(start.getTime() - 24*60*60*1000) && now < start` (the `< start` guard stops post-start sends after long downtime; day_of/completed handled implicitly by status).

**Enqueue (per booking, both channels):**
- `assertOutboundAllowed({ trigger: "essentials_24h", channel: "push", templateId: "user_essentials_24h_push" })` then INSERT into `push_messages` with `dedupe_key = 'essentials24:push:' + bookingId`, `ON CONFLICT (dedupe_key) DO NOTHING RETURNING id`; when a row returns → `scheduleMessage({ channel: "push", messageId, scheduledFor: now })`.
- Same for email → `email_messages` (`dedupe_key = 'essentials24:email:' + bookingId`, subject = title, html/text = body composed by Task 3).
- Column shapes: copy the INSERT column lists from `insertPushMessage`/`insertEmailMessage` (services/api/src/lib/marketing-enqueue.ts:252/:157) — the worker writes the same tables directly.
- Wrap the whole pass in try/catch → `notifyCritical` (sweep never crashes, spec §9 stance); summary counter `essentials24h`.

- [ ] Failing tests: fires at T-24h+1min (both inserts + scheduleMessage), NOT at T-25h, NOT for status=queued, dedupe conflict → no scheduleMessage, language nl/en picks the right body, venue name absent from body.
- [ ] Implement; worker suite green; commit `feat(worker): T-24h essentials send — push + email, dedupe-idempotent (H4)`.

### Task 5: Admin — PartnersTab essentials fields

**Files:**
- Modify: `apps/web/src/components/ui/PartnersTab.tsx` (ActivityForm :454 + RestaurantForm :766 — state, useEffect sync, mutation body, FieldRow inputs), `apps/web/src/i18n/locales/nl.json` + `en.json` (admin.partners.* labels)
- Test: the existing PartnersTab test file (grep) — assert fields render and ride into the POST body.

- [ ] i18n keys: `dressCode` "Dresscode", `essentialsNl` "Essentials (NL)", `essentialsEn` "Essentials (EN)", `minAge` "Minimumleeftijd", hint `essentialsHint` "Praktische must-knows: meebrengen, kledij, parkeren, vroeger komen. Gasten zien dit 24 u vooraf — zonder venuenaam." / EN mirrors.
- [ ] Both forms: 3 text inputs + 1 number input (parse int, empty → undefined), mutation bodies gain the 4 camelCase fields.
- [ ] Web tests + lint green; commit `feat(admin): partner essentials fields on activity + restaurant forms (H4)`.

### Task 6: Full verification + docs

- [ ] `pnpm turbo lint typecheck test` green.
- [ ] Local day-of simulation: run the worker sweep with asOf = T-23h59 against a stubbed booking (unit level is sufficient — the sim test IS the acceptance criterion).
- [ ] CLAUDE.md: move H4 from "spec'd, not built" to shipped-state note incl. the WhatsApp-deferred rule; commit.
