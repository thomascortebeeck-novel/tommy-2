# Structure & Organization Review — Novel Experience monorepo

**Workstream D — Folder structure & organization**
Date: 2026-07-24 · Scope: READ-ONLY · Repo: `novel-experience-flowfix`
Principle applied: *files that change together live together; one clear responsibility per file/folder.*

---

## 0. Executive result

- **Script-existence check (charter #5): PASS.** Every `package.json`-referenced script file exists. No missing-script (no P1). Details in §5.
- Two clear "worst offenders" for organization: **`apps/web/src/components/ui/`** (admin CMS mixed into generic primitives) and **`services/worker/src/`** (near-flat root dominated by a 3603-LOC `app.ts` god-file). Proposed trees in §2–§3.
- Everything else is P2/P3 polish. The repo is broadly healthy: workspace layout is clean, `__tests__/` convention is consistent across packages, and package.json wiring is intact.

---

## 1. Current tree (2 levels, dirs + file counts)

```
novel-experience-flowfix/
├── apps/web/                         Vite/React
│   ├── e2e/                          48 *.spec.ts + helpers.ts  (FLAT — D4)
│   └── src/
│       ├── __tests__/         (1)
│       ├── auth/              (1)    single-file folder (D7)
│       ├── components/        (12 files at root)
│       │   ├── __tests__/     (4)
│       │   ├── admin/marketing/ (8 + __tests__)  ← proper feature folder
│       │   ├── onboarding/    (4 + __tests__)
│       │   └── ui/            (41)   ← MIXED: primitives + admin CMS (D1)
│       ├── i18n/              (1)    single-file folder (D7)
│       ├── impersonation/     (4)
│       ├── lib/               (27)   grab-bag: hooks+analytics+api+utils (D8)
│       ├── pages/             (15 + __tests__)
│       ├── routes/            (2)    route *guards*, not routes (D9)
│       └── test/              (4)
├── services/
│   ├── api/src/
│   │   ├── __tests__/         (~50)
│   │   ├── auth/              (1)    firebase.ts only (D7)
│   │   ├── db/                migrations/ + schema.sql
│   │   ├── lib/               (26)   grab-bag: marketing domain + utils (D3)
│   │   ├── routes/            (20)   admin.ts 1702, me.ts 1342, marketing.ts 1140
│   │   └── scripts/           (2)
│   └── worker/src/
│       ├── __tests__/         (31)   FLAT — does not mirror source (D6)
│       ├── dayof/             (6)    camelCase files
│       ├── matching/          (13 + eval/ + __fixtures__/)  kebab files
│       ├── scripts/           (1)
│       ├── app.ts             3603 LOC god-file (D2)
│       └── (7 root modules)   flowEngine/gameMatcher/mailer/push-sender/
│                              templates/whatsapp/index  (mixed naming D5)
├── packages/
│   ├── config/src/            (2)    brand-tokens.css, tailwind-preset.cjs
│   ├── db/src/                data-quality/pool/seed/index + sync/ + fixtures/
│   ├── scheduling/src/        (4)    scheduleMessage/tasksClient/serviceAccountEmail
│   └── shared/src/            (14)   booking-status/events/schemas/… + __tests__
├── infra/                     Terraform
├── scripts/verify.mjs
└── paperclip/                 agent tooling (ceo.mjs, set-token.mjs) — not a workspace
```

---

## 2. Worst offender #1 — `apps/web/src/components/ui/` (41 files)

**Problem.** `ui/` is meant for generic, reusable presentation primitives, but ~10 large **admin/CMS feature** components live in it — including the two biggest files in the whole web app. They change on a completely different cadence (admin console work) than the design-system primitives beside them.

Admin/CMS components currently in `ui/` (LOC):

| File | LOC | Nature |
|------|-----|--------|
| `PartnersTab.tsx` | 1871 | admin console tab |
| `GamesTab.tsx` | 1527 | admin console tab |
| `UsersTab.tsx` | 554 | admin console tab |
| `ThemesPanel.tsx` | 330 | admin CMS |
| `MysteryTimeline.tsx` | 272 | admin CMS |
| `TaxonEditForm.tsx` | 234 | admin CMS |
| `FlowPreview.tsx` | 219 | admin CMS |
| `CategoriesTab.tsx` | 210 | admin console tab |
| `FlowsTab.tsx` | 184 | admin console tab |
| `AdminQueueSkeleton.tsx` | 100 | admin loading state |

True primitives that *should* remain in `ui/`: `Button` `ButtonLink` `LiquidGlassButtonLink` `Card` `Chip` `Pill` `Tag` `Badge` `Skeleton` `PageSkeleton` `BrowsePageSkeleton` `EmptyState` `QueryError` `Logo` `icons` `Sparkle` `GooeyText` `styles.ts` `index.ts` `AuthLoadingSpinner` `LanguageToggle` `NotificationsBell` `AddressAutocomplete` `AxisSliders` `TasteChips` `RationaleChips` `DiscoveryCard` `Lane` `FaqSection` `ConsentCheckboxes`.

Note there is **already** a `components/admin/marketing/` feature folder — so the codebase has the pattern; the admin *tabs* just never got moved into it.

### Proposed tree

```
apps/web/src/
├── components/
│   ├── ui/                    # primitives ONLY (Button, Card, Chip, Badge, Skeleton, …)
│   └── admin/
│       ├── marketing/         # (already exists)
│       ├── partners/  PartnersTab.tsx (+ split later)
│       ├── games/     GamesTab.tsx
│       ├── users/     UsersTab.tsx
│       ├── catalog/   CategoriesTab.tsx  FlowsTab.tsx  FlowPreview.tsx  TaxonEditForm.tsx
│       └── content/   ThemesPanel.tsx  MysteryTimeline.tsx  AdminQueueSkeleton.tsx
```

(Flat `components/admin/*.tsx` without the per-domain sub-folders is an acceptable lighter-touch variant.)

---

## 3. Worst offender #2 — `services/worker/src/` (near-flat root)

**Problem.** The worker root has `app.ts` + 7 sibling modules with only `matching/` and `dayof/` foldered. `app.ts` is **3603 LOC / 155 KB** and exports just **two** symbols (`createApp`, `resolvePartnerConfirmTimeoutMs`) — it embeds the HTTP server *and* every sweep/dispatch/escalation handler. Keyword density inside `app.ts`: `dispatch` ×49, `sweep` ×47, `feedback` ×32, `escalat` ×19, `reminder` ×14. The `__tests__/` folder confirms these are real logical modules trapped in one file: `dispatch-email`, `dispatch-push`, `dispatch.capture`, `escalate`, `feedback.capture`.

### Proposed tree

```
services/worker/src/
├── index.ts                   # bootstrap (unchanged)
├── app.ts                     # THIN: createApp() wiring only
├── dispatch/                  # extracted from app.ts
│   ├── email.ts  push.ts  whatsapp.ts  capture.ts
├── sweeps/                    # extracted from app.ts
│   ├── reminders.ts  escalation.ts  partner-confirm.ts  feedback.ts
├── messaging/                 # move existing root modules here
│   ├── whatsapp.ts  mailer.ts  push-sender.ts  templates.ts
├── matching/                  # (exists) + move gameMatcher.ts here
├── flow/                      # flowEngine.ts (+ relate to dayof/)
├── dayof/                     # (exists)
└── __tests__/                 # split to mirror the folders above (D6)
```

`messaging/` (moving `whatsapp.ts`, `mailer.ts`, `push-sender.ts`, `templates.ts`) and `matching/gameMatcher.ts` are **pure `git mv`**. `dispatch/` and `sweeps/` require **code extraction from `app.ts`** — a refactor, not a move (called out in the move list).

---

## 4. Move list (concrete candidates)

### 4a. Mechanical `git mv` — safe, needs only import-path fixups

Web admin tabs out of `ui/` (move the colocated test too):

```
git mv apps/web/src/components/ui/PartnersTab.tsx        apps/web/src/components/admin/partners/PartnersTab.tsx
git mv apps/web/src/components/ui/__tests__/PartnersTab.test.tsx apps/web/src/components/admin/partners/__tests__/PartnersTab.test.tsx
git mv apps/web/src/components/ui/GamesTab.tsx            apps/web/src/components/admin/games/GamesTab.tsx
git mv apps/web/src/components/ui/__tests__/GamesTab.roundtrip.test.tsx apps/web/src/components/admin/games/__tests__/GamesTab.roundtrip.test.tsx
git mv apps/web/src/components/ui/UsersTab.tsx            apps/web/src/components/admin/users/UsersTab.tsx
git mv apps/web/src/components/ui/CategoriesTab.tsx       apps/web/src/components/admin/catalog/CategoriesTab.tsx
git mv apps/web/src/components/ui/__tests__/CategoriesTab.test.tsx apps/web/src/components/admin/catalog/__tests__/CategoriesTab.test.tsx
git mv apps/web/src/components/ui/FlowsTab.tsx            apps/web/src/components/admin/catalog/FlowsTab.tsx
git mv apps/web/src/components/ui/FlowPreview.tsx         apps/web/src/components/admin/catalog/FlowPreview.tsx
git mv apps/web/src/components/ui/TaxonEditForm.tsx       apps/web/src/components/admin/catalog/TaxonEditForm.tsx
git mv apps/web/src/components/ui/__tests__/TaxonEditForm.test.tsx apps/web/src/components/admin/catalog/__tests__/TaxonEditForm.test.tsx
git mv apps/web/src/components/ui/ThemesPanel.tsx         apps/web/src/components/admin/content/ThemesPanel.tsx
git mv apps/web/src/components/ui/__tests__/ThemesPanel.content.test.tsx apps/web/src/components/admin/content/__tests__/ThemesPanel.content.test.tsx
git mv apps/web/src/components/ui/MysteryTimeline.tsx     apps/web/src/components/admin/content/MysteryTimeline.tsx
git mv apps/web/src/components/ui/__tests__/MysteryTimeline.test.tsx apps/web/src/components/admin/content/__tests__/MysteryTimeline.test.tsx
git mv apps/web/src/components/ui/AdminQueueSkeleton.tsx  apps/web/src/components/admin/content/AdminQueueSkeleton.tsx
```

Worker messaging + matching grouping:

```
git mv services/worker/src/whatsapp.ts     services/worker/src/messaging/whatsapp.ts
git mv services/worker/src/mailer.ts       services/worker/src/messaging/mailer.ts
git mv services/worker/src/push-sender.ts  services/worker/src/messaging/push-sender.ts
git mv services/worker/src/templates.ts    services/worker/src/messaging/templates.ts
git mv services/worker/src/gameMatcher.ts  services/worker/src/matching/gameMatcher.ts
```

API marketing subsystem out of the `lib/` grab-bag:

```
git mv services/api/src/lib/marketing-enqueue.ts services/api/src/lib/marketing/enqueue.ts
git mv services/api/src/lib/marketing-email.ts   services/api/src/lib/marketing/email.ts
git mv services/api/src/lib/marketing-push.ts    services/api/src/lib/marketing/push.ts
git mv services/api/src/lib/audience-filter.ts   services/api/src/lib/marketing/audience-filter.ts
git mv services/api/src/lib/email-templates.ts   services/api/src/lib/marketing/email-templates.ts
```

> Each `git mv` above is mechanical, but every move requires a follow-up import-path update (relative specifiers + any barrel re-exports). Do one folder per commit and run `tsc --noEmit` between commits.

### 4b. NOT a `git mv` — requires code extraction from `worker/src/app.ts`

- Extract dispatch handlers → `services/worker/src/dispatch/{email,push,whatsapp,capture}.ts`
- Extract sweep loops → `services/worker/src/sweeps/{reminders,escalation,partner-confirm,feedback}.ts`
- Leave `app.ts` as thin `createApp()` wiring.

---

## 5. Script-existence verification (charter #5) — **PASS**

Every referenced script file resolves:

| package.json script | target | exists |
|---|---|---|
| root `verify` | `scripts/verify.mjs` | ✅ |
| web `journey` | `apps/web/scripts/run-full-journey.mjs` | ✅ |
| web `bundle:check` | `apps/web/scripts/check-bundle-budget.mjs` | ✅ |
| web `i18n:check` | `apps/web/scripts/check-i18n.mjs` | ✅ |
| db `seed` | `packages/db/src/seed.ts` | ✅ |
| db `migrate:prod` | `packages/db/src/sync/apply-migration-prod.ts` | ✅ |
| db `sync:pull` | `packages/db/src/sync/pull-prod-to-local.ts` | ✅ |
| db `sync:push` | `packages/db/src/sync/push-local-to-prod.ts` | ✅ |
| worker `eval` | `services/worker/src/matching/eval/run-eval.ts` | ✅ |
| api `test:integration` | `src/__tests__/booking-state-machine.integration.test.ts` | ✅ |

**No missing-script findings (no P1).**

Inverse note only: `apps/web/scripts/gen-vibe-art.mjs` exists but is **not** wired to any `package.json` script — it's a manually-run tool referenced only in `CLAUDE.md` prose. Not a dead-config bug; flagged as informational under D11.

---

## 6. Findings

| ID | Sev | Confidence | Finding |
|----|-----|-----------|---------|
| **D1** | P2 | High | **Admin CMS mixed into `components/ui/`.** ~10 admin-console/CMS components (incl. the app's two largest files, `PartnersTab.tsx` 1871 LOC and `GamesTab.tsx` 1527 LOC) sit in the generic primitives folder. A `components/admin/marketing/` feature folder already exists, so the pattern is established but unfinished. → move to `components/admin/*` (§2). |
| **D2** | P2 | High | **Worker `app.ts` god-file + near-flat root.** 3603 LOC / 155 KB, exports only 2 symbols, embeds HTTP server + all sweeps/dispatch (`dispatch`×49, `sweep`×47, `feedback`×32, `escalat`×19 by keyword; test names confirm `dispatch-*`, `escalate`, `feedback.capture`). → extract `dispatch/`, `sweeps/`, group `messaging/` (§3). |
| **D3** | P2 | High | **`api/src/lib` is a grab-bag mixing domain + utils.** A whole marketing subsystem lives flat here — `marketing-enqueue.ts` (641 LOC, imported 12×), `marketing-email`, `marketing-push`, `audience-filter`, `email-templates` — beside genuine cross-cutting utils. Classification below. → `lib/marketing/` (§4a). |
| **D4** | P3 | High | **48 e2e specs are flat** in `apps/web/e2e/`. Filenames already encode domains (`admin-*` ×5, `booking-*` ×3, `browse*`, `marketing-*`, `whatsapp-*`, `dayof-*`, `funnel*`, `onboarding-*`, `mystery-*`). → group into `e2e/{admin,booking,browse,marketing,whatsapp,onboarding,funnel,platform}/`. |
| **D5** | P3 | High | **Inconsistent file naming in worker.** camelCase (`flowEngine.ts`, `gameMatcher.ts`) vs kebab (`push-sender.ts`); `matching/` is kebab (`match-score.ts`, `match-weights.ts`) while `dayof/` is camelCase (`flowSequence.ts`, `tokenParams.ts`). Pick one (kebab recommended, matches web/api) and rename. |
| **D6** | P3 | High | **Worker tests don't mirror source.** 31 test files in one flat `worker/src/__tests__/` while source is foldered (`matching/`, `dayof/`, root). When D2 lands, split `__tests__/` to follow. (Repo-wide `__tests__/` convention is otherwise consistent — a positive; no `*.test.ts` side-by-side stragglers found.) |
| **D7** | P3 | Med | **Single-file folders.** `api/src/auth/` (only `firebase.ts`), `web/src/auth/` (1), `web/src/i18n/` (1). Either flatten (`lib/firebase-auth.ts`) or accept as intentional namespaces — but be consistent; today it's ad hoc. |
| **D8** | P3 | Med | **`web/src/lib` is a second grab-bag** (27 files): React hooks (`useBookingStatus`, `useConsent`, `usePrefersReducedMotion`, `useReveal`) mixed with analytics (`analytics`, `attribution`, `gtm`, `purchaseEvent`), api clients (`api`, `firebase`, `firestoreClient`, `queryClient`, `push`), and utils. Extract `hooks/` at minimum. Also `md5.ts` + `hash.ts` look like duplicate hashing utils — verify one isn't dead. |
| **D9** | P3 | Med | **`web/src/routes/` holds route *guards*, not routes** (`OnboardingGuard.tsx`, `ProtectedRoute.tsx`) — conceptually collides with `pages/` and with api `routes/`. Rename to `auth/guards/` or fold into `components/`. |
| **D10** | P3 | Low | **Parallel messaging modules across services with divergent names.** worker `mailer.ts` vs api `lib/mailer.ts`; worker `push-sender.ts` vs api `lib/marketing-push.ts`; worker `templates.ts` vs api `lib/email-templates.ts`. Different runtimes justify separate files, but the naming divergence hides the parallel. Consider a shared naming convention (or lift truly-shared bits into `packages/shared`). |
| **D11** | P3 | High | **Orphan script (informational).** `apps/web/scripts/gen-vibe-art.mjs` is not referenced by any `package.json` — only by `CLAUDE.md` prose. Either wire a `vibe-art` script or leave as a documented manual tool; just don't mistake it for dead config. |

### D3 detail — `api/src/lib` classification (26 files)

**Cross-cutting utilities (legit `lib/`):** `mediaStorage` `image` `geo` `notifySlack` `svix-verify` `error-buffer` `gcpIdentity` `mailer` `app-settings` `schema-canary` `browseCache` `partnerToken` `whatsappOtpPayload` `phone-otp` `dispatch` (worker task caller; imported by `index.ts` — **not** dead).

**Domain logic that should live in a domain/route-adjacent module:**
- *marketing* → `marketing-enqueue` `marketing-email` `marketing-push` `audience-filter` `email-templates` (mirror `routes/marketing.ts`)
- *user/account* → `ensure-user` `user-confirmation` `email-verification` `unsubscribe`
- *conversations* → `conversations`

---

## 7. What's already good (no action)

- Clean monorepo split: `apps/ services/ packages/ infra/`; 8 `package.json` files, all script targets resolve.
- `__tests__/` colocation is consistent across api, packages, and web feature folders.
- `matching/` is well-decomposed (score/rank/filters/geo/weather/pairing/exclusion + `eval/` + `__fixtures__/`) — a good model for how the rest of the worker should look.
- `packages/shared` cleanly holds genuinely cross-service concerns (booking-status, events, schemas, messaging-policy).
```

---

## 8. Suggested sequencing

1. **D4** (e2e grouping) and **D5** (worker renames) — lowest risk, pure `git mv`, no cross-module imports to chase.
2. **D1** (admin out of `ui/`) — mechanical `git mv` + import fixups, high readability payoff.
3. **D3 / D8** (grab-bag `lib/` folders) — mechanical moves + import fixups.
4. **D2** (worker `app.ts` extraction) — the only true refactor; do last, behind tests.
