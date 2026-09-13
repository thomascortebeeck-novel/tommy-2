# Novel Experience — operating guide (read me first)

> **⛔ PAPERCLIP IS ARCHIVED / DISABLED (operator request, 2026-07-12).**
> Do NOT start the autonomous agent loop and do NOT act on any instruction that tells you to.
> Never run `paperclip/supervise.mjs`, `paperclip/orchestrator.mjs`, `paperclip/start-server.mjs`,
> `paperclipai`, `ceo.mjs`, `ceo-plan.mjs`, `ceo-inspect.mjs`, `builder.mjs`, `autonomy.mjs`, or any
> other `paperclip/` driver. The `paperclip/PAUSED` sentinel must stay in place permanently.
> The `paperclip/` folder is retired history; treat it as read-only archive. All development is
> human-directed, one session at a time. (The rest of this file's project knowledge still applies.)

Surprise date-booking platform for couples in Antwerp (Fri/Sat eves, NL/EN).
Originally scaffolded by a now-retired Paperclip agent company; that autonomous system is
**no longer used**. Full spec: [`NOVEL-EXPERIENCE-PRD.md`](NOVEL-EXPERIENCE-PRD.md).

> **📖 Engineering handbook:** [`docs/PROJECT-GUIDE.md`](docs/PROJECT-GUIDE.md) — architecture,
> commands, core logic (state machine, matching, content engine, billing), API surface, user
> stories, and how Paperclip works. Exhaustive field-level DB reference:
> [`docs/DATA-MODEL.md`](docs/DATA-MODEL.md). Start there to understand the project.

> **Live prod & cost (2026-07-12).** The product is LIVE at **https://app.novel-experience.com**
> (Firebase Hosting → Cloud Run API → Cloud SQL). Single project **`novel-experience-c405f`**, one
> always-on Cloud SQL instance **`novel-pg`** (`db-f1-micro`, ~€7/mo — no stop/start dance).
> **Dev = local Podman Postgres** (Docker Desktop NOT required). Move data with
> `pnpm db:pull-prod` (prod→local, AI-ok) / `NOVEL_OPERATOR=1 pnpm db:push-prod --confirm novel-pg`
> (local→prod). 🔒 **`db:push-prod` OVERWRITES PROD and is AI/automation-blocked — human interactive
> TTY only** (`packages/db/src/sync/guards.ts`; do not weaken). Runbook: `infra/README.md`.
> Detail: guide §3/§10.

> **Repo identity — don't confuse the two.** This working copy is the local folder
> **`novel-experience-paperclip`** (top level under the user home — on 2026-07-07 it was
> found accidentally moved INSIDE the dormant folder and was moved back; the temporary
> `novel-experience-design` git worktree from the landing work was folded back in and
> removed the same day — don't recreate it). Its git remote is
> **`github.com/thomascortebeeck-novel/novel-experience-new`** (branch `develop`) —
> that IS the canonical, active repo (operator-confirmed 2026-07-01). A *separate*
> local folder/repo plainly named **`novel-experience`** is the older original,
> **dormant since 2026-06-05** — do NOT build there. ⚠️ **Subagents and `isolation:"worktree"`
> default to the PRIMARY cwd = the dormant `novel-experience`**, so a delegated map/edit can
> silently target the WRONG repo and return stale files (old orange/Fredoka landing, `router.tsx`,
> a `/app` route). Bitten twice (2026-07-04): pass absolute `…/novel-experience-paperclip/…` paths
> and distrust any agent result showing the old palette/filenames — the live "Mystery" state is
> magenta/violet + Inter/Outfit, routes in `App.tsx`, pages `LandingPage.tsx`/`BrowsePage.tsx`.

> **Landing "Mystery" component library — reuse, don't rebuild** (DESIGN-TARGET §C). Swim-lanes:
> `ui/Lane.tsx` (scroll-snap row; arrows/keyboard/reduced-motion; **scrollbar hidden** via `.no-scrollbar`)
> + `ui/ThemeCard.tsx` (the ONE discovery card since 2026-07-08 — one deduped card per canonical
> theme via `lib/themeAggregate.ts`; the per-venue `BrowseCard` and the older
> `FocusCard`/`ExperienceCard`/`WobblyCircle` are DELETED, superseded by it)
> + `TonightLanes.tsx` (ONE public landing vibe lane, centered in the page gutter). Also on the landing:
> `GenreFanCarousel.tsx` (fanned genre deck — click/drag/arrows), `AnimatedTestimonials.tsx` (rotating
> stack, gradient-monogram avatars — no stock faces), `ui/GooeyText.tsx` (SVG goo-morph text),
> `ui/LiquidGlassButtonLink.tsx` (glass CTA), `ui/LanguageToggle.tsx` (**globe** language picker, scales
> past NL/EN). Card art = **mystery-safe vibe SVGs** in `apps/web/public/vibes/*.svg` (regenerate with
> `node apps/web/scripts/gen-vibe-art.mjs`) — a vibe/category, **never a real venue** (sealed until
> `day_of`); photo-swappable via the same slots / `venue-image-pipeline`. No animation lib (pure CSS/SVG);
> CSS bundle budget **60 kB**.
>
> **Landing 2026-07-05 additions:** hero visual = `PhoneChat.tsx` (scrollable WhatsApp-authentic day-of
> thread, `landing.phone.*` keys; replaced MysteryTimeline-in-hero + the old `WhatsAppDemo` section —
> both `WhatsAppDemo.tsx` and `ProofStats.tsx` are DELETED, stats were invented). `PricingCards.tsx`
> (3 tilted creative-pricing cards; fees imported from `SERVICE_FEE_EUR` in `@novel/shared` — never
> hardcode), `HowStepDoodles.tsx` (4 crayon mini-scenes for #how), USP band = 3 GIF cards (GIPHY
> hotlinks — see the gifScenes.ts caveat). Logged-in users see the app links (Home/Ontdekken/…) in the
> landing header; logged-out users see marketing anchors in the app `Navbar` — one bar, one purpose.

## Canonical docs (always honor for their domain)
- **Brand voice & tone — [`docs/brand/VOICE-AND-TONE.md`](docs/brand/VOICE-AND-TONE.md)**:
  CANON for ALL user-facing copy (headlines, buttons, empty/error/loading states,
  templates, notifications), NL **and** EN. "A friend who knows the city, plans it
  all, won't spoil the surprise" — warm, calm-confident, light wink, tease-don't-tell;
  never "elevate/curate/unforgettable/magical", no exclamation stacks. Wired into
  `ceo-plan.mjs` + `builder.mjs` so agents apply it automatically.
  **Operator rules (2026-07-05): never use the em-dash "—" in customer copy** (split the
  sentence, or use a comma/colon; page titles use "X | novel?"), and **prefer
  "momenten"/"ervaringen" over "avonden"** — experiences also happen during the day and the
  promise is *new experiences*. Both rules are in the voice doc §5.
- **Design target — [`docs/design-reference/DESIGN-TARGET.md`](docs/design-reference/DESIGN-TARGET.md)** (Mystery look; see Design direction below).

## The product (monorepo, pnpm + Turborepo)
`apps/web` React/Vite SPA (9 pages incl. full-screen `/onboarding`) · `services/api` (:8080) · `services/worker` (:8081)
· `packages/shared|db|config`. Gate: **`pnpm verify`** = lint + typecheck + test
(must stay green). 71+ tests; tests mock the DB so verify is green without a DB.

**Local DB now runs via Podman** (Docker Desktop NOT required; `podman` 5.x + a WSL
machine are installed). Live Postgres for real data:
`podman machine start && podman start novel-db` (container `novel-db` =
postgres:15, novel/novel/novel on :5432). First-time setup was:
`podman run -d --name novel-db -e POSTGRES_USER=novel -e POSTGRES_PASSWORD=novel -e POSTGRES_DB=novel -p 5432:5432 docker.io/library/postgres:15`
then `pnpm db:seed` (applies `services/api/src/db/schema.sql` + Antwerp fixtures).
`DATABASE_URL=postgres://novel:novel@localhost:5432/novel` lives in
`services/api/.env` + `services/worker/.env` (NOT root `.env` — each service's
dotenv loads its OWN cwd `.env`). The plain `podman run` has no named volume, so
removing the container loses data → just re-run `pnpm db:seed`.

**Fallback when Podman is off** (used 2026-07-01/02): a standalone Postgres (18.1) on
:5432 from Paperclip's bundled binary — cluster at `~/.novel-local-pg/data`, binary at
`~/AppData/Roaming/npm/node_modules/paperclipai/node_modules/@embedded-postgres/windows-x64/native/bin/`
(only `postgres.exe`/`pg_ctl.exe`/`initdb.exe` ship — **no `psql`**; `pg_hba` is all-`trust`).
⚠️ **Do NOT use `pg_ctl … start` from a tool/agent shell** — it detaches the postmaster,
but when the launching shell's process tree is reaped (tool timeout) the server dies with
it (you'll see it listen, then ECONNRESET→ECONNREFUSED). Instead run the postmaster as a
**persistent/background process**: `postgres.exe -D "<data>" -p 5432` (rm a stale
`postmaster.pid` first if it crashed). Then `pnpm --filter @novel/db seed`.
Either way, **if `/me` or `/me/profile` 500s, the app DB is down OR schema-drifted**
(e.g. `column "phone" does not exist` = cluster predates newer `ALTER TABLE` migrations)
→ start the DB and re-run `pnpm db:seed` (schema.sql is idempotent). Web (Vite) binds
IPv6 `[::1]:5173` only — curl 127.0.0.1 fails; `localhost` in a browser works.

## Onboarding (post-signup reactive taste quiz)
New accounts are gated into a **full-screen `/onboarding` route** (chrome-free —
`ChromeNav` returns null on `/onboarding`), **one question per page**, five in a row.
Each question is a **`DoodleScale`** (`apps/web/src/components/onboarding/`): a
**discrete 5-point scale** (values −1/−0.5/0/0.5/1) where every position shows a
hand-drawn crayon scene from `doodleScenes.tsx` — 25 authored jokes (5 axes × 5),
canon: hairless "?"-faced doodles, ink strokes, ONE magenta accent per scene. Input is
a real **radio group** (APG pattern, arrow keys + tap; copy line = the radio's label),
scenes crossfade with a spring (`.doodle-state` CSS, reduced-motion safe). The old
continuous `MysteryExplorerScale` is DELETED. **GIF variant** (operator-preferred after
A/B): `/onboarding?variant=gif` renders `GifScale` with 25 iconic GIPHY picks
(`gifScenes.ts`) — prototype-only until GDPR consent-gating + licensed swaps (caveats
in that file). `OnboardingGuard` redirects `tasteProfileDone===false` here. **This is the
one-and-only taste quiz** (product decision 2026-07-07): the standalone `/quiz` retake page
(QuizPage, useQuizDraft, QuizResumeBanner, taste-param plumbing) was DELETED; `/quiz` now
redirects to `/profile`, where the 5 scales are edited inline (compact `DoodleScale`s in
`TasteSection`, `GET`/`PATCH /me/taste-profile` — the PATCH is **axes-only**). NL/EN copy
lives under `onboarding.*` i18n keys (5-entry `copy` arrays, index = position).
Submits the same `POST /quiz` QuizSubmission (neutral categoryVector). **A final step captures
T&C + marketing consent (`ConsentCheckboxes`) AND a MANDATORY mobile number** — the whole
product is delivered over WhatsApp, so onboarding can't finish without a valid phone
(`isValidPhone`, saved via `PATCH /me/phone` — a phone-only endpoint that does NOT touch the
other profile columns). Finish is disabled until phone-valid **and** terms-accepted. The
day-of WhatsApp experience is **transactional (core product), not an opt-in** — the booking
page presents it as what-to-expect and always sends `whatsappOptIn:true`; the marketing
checkbox is the only real opt-in.

## Run it
```powershell
# The app — FULL stack (web :5173 + api :8080 + worker :8081). START THE DB FIRST.
podman machine start; podman start novel-db     # local Postgres (Docker is NOT installed → use Podman; `pnpm db:up` fails)
pnpm dev                                         # web + api + worker together (Turborepo)
#   ⚠️ Web-only `pnpm --filter @novel/web dev` has NO :8080 API → /me,/bookings,/browse ERR_CONNECTION_REFUSED + blank pages.
#   Granular alt: `pnpm --filter @novel/web dev` + `WORKER_SHARED_SECRET=novel-dev-worker-secret-2026 pnpm --filter @novel/api dev`
```

⛔ **The Paperclip autonomous loop is ARCHIVED (2026-07-12) — do NOT start it.** The former
boot commands (`paperclip/start-server.mjs`, `paperclip/supervise.mjs`,
`paperclip/orchestrator.mjs`, and every `ceo-*`/`builder` driver) have been intentionally
removed from this runbook. The `paperclip/PAUSED` sentinel stays in place permanently so an
accidental relaunch spends **no** Claude/Max tokens. Do not delete it, do not resume the loop.
All work is human-directed.

## How autonomy works (no manual kicks)
Paperclip's own heartbeat dispatch is unreliable on this crash-recovered instance
(watchdog re-blocks issues), so agents are driven by **local scripts** (PRD §17's
sanctioned "local scheduler" alternative). The board (issues, agents, comments)
stays updated as a view.

- **`orchestrator.mjs`** — the loop, and the **single driver** (PRD §17). When it
  runs, the Paperclip builder *agents* are PAUSED so they don't double-dispatch;
  the orchestrator spawns builders directly and updates the board via the API
  (agents show "paused" in the UI but issues still move + get built). Each cycle:
  `ceo-inspect` (periodically), `ceo-plan` (periodically), **unblock**, build all `todo`,
  then **verify** — a loop-level `pnpm verify` on the combined tree that files a *critical*
  regression ticket if red (catches cross-issue breakage the per-builder verify misses).
  `getIssues` fetches with a server-side status filter (`?status=todo,in_progress,blocked`)
  so real work is never truncated out of the window by the ~hundreds of cancelled issues.
  It also **auto-cancels watchdog noise** (`Review productivity for NOVA-x`, ~5/min) and
  **builds high-priority tickets first**. Edits to the `.mjs` drivers need an orchestrator
  restart; ceo-inspect/ceo-plan/autonomy are spawned fresh each cycle (live without restart).
- **`ceo-inspect.mjs`** — CEO *discovers* problems by actually testing the live app
  (headless render probe of :5173 + build + API) **and screenshots it each cycle**
  (`paperclip/design-shots/`, gitignored) + a color/section fingerprint, critiquing the
  look vs the design target — files both stability AND design-polish fix tickets.
- **`ceo-plan.mjs [N]`** — CEO *invents* N improvement tickets from the spec + board.
- **`autonomy.mjs [NOVA-x …]`** — runs builders **serially** (file lock
  `paperclip/.build.lock`), each: `claude` edits files → `pnpm verify` → mirrors to board.
- **`builder.mjs`** — the build engine (one issue via `BUILDER_ISSUE_JSON`).

**Efficiency guards (2026-07-02, after a token-waste review).** (1) **Spend-limit
circuit breaker** — if any Claude call returns a spend/rate-limit error, the orchestrator
writes `PAUSED` and STOPS instead of spinning every 60s (the logs had 117 wasted
spend-limit calls). Raise the limit + delete `PAUSED` to resume. (2) **ceo-inspect noise
filter** — only files a "browser error" ticket for a REAL app error (uncaught JS / React
error / chunk-load fail / 4xx-5xx resource); Chrome's own `WARNING:`/internal logs (the
`external_registry_loader … Access is denied` flood, NOVA-38xx) are skipped. (3) **Robust
unblock parse** — the CEO unblock step tolerates prose/fences and LOGS the raw output on
failure (was silently "skipping", so blocked tickets never cleared). (4) **Per-ticket
commit** — `builder.mjs` commits each ticket's slice locally on green (`feat(NOVA-x): …`,
paperclip/ excluded) so work is delivered + can't be lost; it still NEVER pushes (human
merges). (5) **Money/security review gate** — a change touching billing/stripe/ledger/
messaging-policy/auth/consent gets a loud `🔒 NEEDS HUMAN REVIEW` comment + high priority;
passing tests alone don't clear it (the Stripe double-charge passed a test asserting the bug).

**Blocked items are auto-resolved.** The CEO classifies each blocked ticket:
`retry` → reset to `todo` (+reassign) so a builder takes it; `needs-human` →
comments **NEEDS HUMAN: <reason>** and leaves it for you. Up to 2 auto-retries,
then it escalates.

## Design direction (operator-chosen)
The target UI aesthetic is the **"Mystery"** look in
[`docs/design-reference/trymystery.html`](docs/design-reference/trymystery.html) —
brief in [`DESIGN-TARGET.md`](docs/design-reference/DESIGN-TARGET.md). `ceo-plan.mjs`
reads it (first **6000 chars**) and prioritises evolving `apps/web` toward it:
violet→magenta gradient, Outfit/Inter type, pill buttons, a phone-mockup hero,
how-it-works/included/chips/cities/final-CTA. Keep the `novel?` name; adopt the
*look*. Apply palette/type via the single swap point
`packages/config/src/brand-tokens.css` (operator-approved, not a §15 violation).

**Operator direction 2026-07-01 (see `DESIGN-TARGET.md` §A–D — HIGH priority):**
- **Product = Activity and/or Restaurant ONLY.** A "Novel" is single (one Activity
  *or* Restaurant), multi (Activity + Restaurant), or themed. **No drinks/dessert/
  rides steps or tiles anywhere** (`booking_slots.slot_type ∈ {activity,restaurant}`).
- **Onboarding = the taste quiz right after sign-up** (gated on `tasteProfileDone`).
  *(The original "two-scale + secondary taps" QuizPage take on this was superseded by
  the doodle onboarding — see §Onboarding — and deleted 2026-07-07; the 5-axis model
  is unchanged.)*
- **Home = swim-lane discovery.** *(Superseded 2026-07-08: the four venue-row
  lanes (Popular/New/Activities/Restaurants) collapsed into ONE "Explore by
  vibe" lane of deduped `ThemeCard`s — venue rows are mystery-safe and thus
  indistinguishable; the theme is the discovery unit.)*
- **Profile page** ("Your Experience Profile"): stats, referral, hobbies→tags,
  restrictions (3 groups), completeness, loyalty. Feature-inspiration, Mystery look.

## When YOU (human) are actually needed
Only for things agents can't/shouldn't do — the orchestrator prints these as
"NEEDS YOUR INPUT":
- **API keys / secrets** (Firebase `VITE_FIREBASE_*`, Stripe, WhatsApp, Maps) — paste into `.env`.
- **External services / infra provisioning**, a **product/legal decision**.
- **git push / PR merge** (hard-gated — agents open PRs, you merge in GitHub).
Everything else proceeds on its own.

## Hard rails (agents never bypass — PRD §15/§24)
No git push/merge · no email · no DB row deletes · template-only messaging ·
parameterized + user-scoped SQL · frontend never imports `pg` · pinned stack ·
10-state booking machine · append-only billing. Builder edits are **edits-only**,
verify-gated; review/commit/push stay human (CLAUDE.md global rules apply).

### Messaging governance (LOCKED, operator 2026-07-01)
The app **and the agents never autonomously decide** to send email, push, or start
a WhatsApp conversation. Outbound originates ONLY from (1) a pre-approved lifecycle
event in `AUTOMATED_MESSAGE_ALLOWLIST` (all **transactional**, template-only), or
(2) an explicit human-admin action. **Transactional vs marketing:** transactional/
service messages (welcome, booking received, booking confirmed, the day-of experience
sequence) are always sent, no opt-in; **marketing** (admin `audience_broadcast`) goes
only to `marketingOptIn === true`. **Consent** (T&C required + marketing opt-in
optional) is captured at **account creation** and editable in the **profile**. The
**day-of reveal is a sequence** — `day_of_reveal` (day plan + directions) →
`dayof_post_activity` (restaurant instructions + directions + local fun/historical
fact) → `dayof_dinner_game_offer` (Yes/No buttons) → `dayof_dinner_game` — using
WhatsApp **interactive components** (reply buttons, cta_url/location maps), copy in
`docs/brand/VOICE-AND-TONE.md`, NL+EN. Enqueue sites call `assertOutboundAllowed()`;
broadcast sites call `assertAudienceSendAllowed()`. **No** autonomous marketing /
re-engagement / win-back / nurture / drip / abandonment / cross-sell, no autonomous
push, no AI-authored free-form customer text. Source of truth:
`packages/shared/src/messaging-policy.ts` (guarded by `messaging-policy.test.ts`) +
[`docs/messaging-governance.md`](docs/messaging-governance.md).

### Content / story engine + feedback (operator 2026-07-02)
- **Post-experience feedback** (3 new transactional WhatsApp 1–5 quick-reply asks in the
  allowlist): `dayof_feedback_activity` / `dayof_feedback_restaurant` (each only if that
  slot existed) / `dayof_feedback_overall` (always). Helper `feedbackAsksForBooking({hadActivity,hadRestaurant})`.
  Scores land in `reviews` (per slot) + `experience_review` (overall); the **overall
  Novel-Experience score is the engagement signal**, attributed to every content item the
  booking delivered (`content_feedback`).
- **Admin-authored interactive content ("story engine")** — selection logic in
  `packages/shared/src/content-engine.ts` (pure, unit-tested; `content-engine.test.ts`).
  Admins author facts/games/instructions/prompts with multi-parameter targeting +
  an editorial weight; the system only **selects + sends** approved items on the four
  existing day-of triggers (no new sends, no AI copy). Rules enforced: (a) positional
  budget 1-before / 2-between / 1-after (`dayOfContentBudget` → 2 extras single-slot, 4
  both); (b) couple-fit; (d) feedback quality prior; (e) never repeat what a couple already
  saw. Schema: `content_item|content_rule_set|content_predicate|content_delivery|content_feedback`
  (+ `content_feedback_aggregate` view) in `schema.sql`. Wiring into the worker day-of path
  + admin CRUD/UI is the remaining slice.
- **Booking form:** the day-of WhatsApp guidance is **transactional (the product), not an
  opt-in** — the booking page shows it as what-to-expect and always sends `whatsappOptIn:true`
  (a user can still mute the channel later). The date picker enforces `min` = next valid
  Fri/Sat ≥5 days and maps the API's `lead_time`/`weekday`/`slot_full` 422s to specific copy
  (was a bare "something went wrong").

## Marketing platform — email + attribution/GTM + web push (2026-07-10 → 07-12)

Admin Marketing tab — a 3-channel platform (email + web push, atop the WhatsApp engine). **All merged to develop:** **email core** (PR #36), **email UX** (PR #40, the re-land of the stranded #37), **attribution + GTM** (Phase 2, PR #39), **web push (FCM, Phase 3)** (PR #43). Every lane obeys the hard-rail messaging policy (`packages/shared/src/messaging-policy.ts`): transactional lifecycle triggers (allowlisted, template-only) + admin marketing broadcasts (opt-in gated). No autonomous / nurture / drip on any channel, ever.

> ⚠️ **Stacked-PR stranding trap — bit twice this cycle (#37, then #42).** A PR whose base is another *unmerged* to-develop PR gets STRANDED when the parent merges first: GitHub does not reliably auto-retarget the child in time, so the child merges into the (already-merged) parent branch and its commits never reach develop (silent — CI stays green, the code is just absent). **Rule: point every PR's base at `develop` directly; never stack a to-develop PR on another to-develop PR.** Recovery both times = rebase the child's commits straight onto current develop + open a fresh PR whose base IS develop.

- **Email core:** 4 tables (schema.sql NOVA-310) — `marketing_templates` (bilingual, kind marketing|transactional, status draft|active|archived), `email_messages` (real outbox: html+headers snapshot, `dedupe_key` UNIQUE, `delivery_status`), `email_events` (Svix webhook log, append-only), `email_suppressions`. Enqueue (adhoc `/automations/:id/run` + triggers account_created / `payment_succeeded` / booking_confirmed) → worker `POST /tasks/dispatch-email` → Resend → `POST /webhooks/resend` (Svix HMAC). Renderer `services/api/src/lib/marketing-email.ts`, shared `MARKETING_TOKENS` catalog (renderer + UI picker, never drift). RFC 8058 one-click unsubscribe.
- **CAPTURE IS THE ONLY GUARD against real sends:** `resolveMailTransport` returns `resend` when `RESEND_API_KEY` is set AND `MAIL_TRANSPORT` unset, so any `.env` carrying the key MUST pin `MAIL_TRANSPORT=capture`. Dev API+worker pin capture in deploy.yml; only the prod worker sends. E2E forces capture.
- **Traps (all fixed, keep in mind):** (1) `overview.sent` MUST read `email_messages.delivery_status IN ('sent','delivered','bounced','complained')`, NOT an email_events 'sent' row (never written in capture/dev → reads 0). (2) Suppression rule §3.4: marketing blocked by ANY active suppression, transactional by `reason='bounce'` ONLY (enforced at enqueue, worker dispatch, webhook). (3) `API_BASE_URL` must be set on prod API or unsubscribe/List-Unsubscribe links render as localhost. (4) Resend webhook writes must be one `withTransaction`, retry-safe (no early-return on ON CONFLICT dup).
- **Attribution + GTM (Phase 2):** two sinks — (a) server-side `conversions` table (NOVA-311, append-only, `provider_ref` UNIQUE = Stripe session id, `utm_campaign` joins marketing_templates) written by the `checkout.session.completed` webhook (autocommit-independent from billing_ledger, try/catch-isolated, idempotent + self-healing on retries, booking + voucher); (b) client GTM `purchase` dataLayer event (container `GTM-PG93XKCC`, `VITE_GTM_ID`), gated on advertising consent, hashing user_id + email in BOTH sha256 and md5. Advertising consent = cookie category (CONSENT_VERSION 1→2) + `users.advertising_opt_in(+_at)` + `user_consent_log` kind `'advertising'` (NOTE its `marketing_opt_in` is NOT NULL, so advertising rows carry it). GTM loads via one `subscribe()` consent-store listener in App (all grant paths route through `commit()`). Retention NULLs `conversions.user_id` on anonymize, keeps the row.
- **Web push (Phase 3, FCM):** third channel on the SAME templates→automations→enqueue→outbox→dispatch pipeline. NOVA-313: `marketing_templates`/`automations` channel `+ push`; `push_subscriptions` (per-device FCM tokens, active = `revoked_at IS NULL`) + `push_messages` outbox (mirrors email_messages) + `user_channel_prefs.push_enabled`. Triggers mirror email (account_created / booking_created / booking_confirmed / payment_succeeded → 4 governance push rows). Opt-in via the ProfilePage toggle → `apps/web/src/lib/push.ts` (permission → FCM getToken → `POST /me/push-subscriptions`); service worker `apps/web/public/firebase-messaging-sw.js` reuses the existing Firebase project. Worker `POST /tasks/dispatch-push` sends via FCM HTTP v1. **`PUSH_TRANSPORT=capture` is the only guard against real sends** — hardened so a bare `GOOGLE_APPLICATION_CREDENTIALS` resolves to `none`; sending needs explicit `PUSH_TRANSPORT=fcm` OR the FCM-specific `FCM_SERVICE_ACCOUNT`. Retention nulls `push_subscriptions.fcm_token` (+revoke) and scrubs `push_messages` PII. FCM is free (no per-message cost).
- **Go-live (admin-owned, infra/README.md):** verify novel-experience.com in Resend (SPF+DKIM), webhook → https://api.novel-experience.com/webhooks/resend, Secret Manager `resend-api-key`/`resend-webhook-secret`/`unsubscribe-secret`, `API_BASE_URL` on prod API, Cloud Scheduler `novel-prod-dispatch-email` (*/5), `VITE_GTM_ID=GTM-PG93XKCC`. **Web push go-live:** `fcm-service-account` secret (Firebase Admin JSON) → prod worker gets `PUSH_TRANSPORT=fcm`; repo secret `VITE_FIREBASE_VAPID_KEY` (public Web Push cert) on the web build; terraform `dispatch_push` Cloud Scheduler (*/5 → `/tasks/dispatch-push`). Deploy is now prod-only via `workflow_dispatch` (single GCP project `novel-experience-c405f`, WIF, terraform-managed — #41 infra consolidation; dev is fully local).

## Shipped 2026-07-06/07 (PR #20 + #21) — product rules & ops tooling

1. **Venue secrecy is a HARD product rule (the Novel USP).** Users never see a
   partner venue's name, photo, address, or detail page — anywhere, ever. The
   public `GET /browse/:kind/:id` endpoint and venue detail pages are GONE;
   discovery deep-links go to **taxon pages** mirroring the booking
   vocabularies (`/browse/category/:slug`, `/browse/food_type/:slug`,
   `/browse/theme/:slug` — see gotcha 9f; aggregate counts + price bands only,
   leak-tested). Guest intent is taxon-level ONLY:
   `novel.pendingIntent = { kind, value }` (older `themeTag`/`bookingType`/
   `mode` intents fail the guard and self-clean). Browse pages carry NO
   custom-vs-theme chooser — that decision lives exclusively in the booking
   flow's mode picker. Cards show mystery vibe art (`public/vibes/*.svg`) when
   no photo data — never venue photos.
   Admin surfaces (Ops console, matching, attach) still see venues: that's the job.
2. **Canonical taxonomy = the 5 `EXPERIENCE_THEMES`** (foodie / adventurous /
   artsy / cozy / nightlife, packages/shared). Never invent tags — `date_night`
   was fixture-seeded rot (73 rows cleaned via UPDATE). UI renders canonical
   tags only; the internal `categories` dimension stays matching-only.
3. **One card everywhere — and one card PER THEME:** `ui/ThemeCard` renders the
   landing lane, Home lane and Browse grid. Venue rows are mystery-safe, so
   per-venue cards degenerate into identical "Surprise evening" duplicates —
   `lib/themeAggregate.ts` collapses `/browse` rows into one summary per
   canonical theme (count, kinds, price spread). Invariant (e2e-pinned in
   home-swim-lanes.spec): no two cards share a `data-theme` or an href.
4. **Ops-console test tooling** (admin `/admin`):
   - "Bypass date rules (test mode)" switch → `app_settings`
     (`booking_date_rules_bypass`) via GET/PATCH `/admin/settings`. While ON,
     `POST /bookings` skips MIN_LEAD_DAYS + Fri/Sat (past dates still rejected);
     the funnel mirrors it through public `GET /bookings/config`.
   - Booking detail → "Berichten (WhatsApp preview)": `GET
     /admin/bookings/:id/messages` rendered as chat bubbles (queued/sent), and
     "Simuleer dag-zelf": `POST /admin/bookings/:id/simulate-dayof` runs the
     worker day-of + send sweeps pinned to the booking's own evening —
     server-gated on the bypass flag. See docs/e2e-journey-runbook.md.
5. **`WHATSAPP_TRANSPORT=capture` in services/worker/.env is the ONLY thing
   preventing real WhatsApp sends** — real Meta Cloud API credentials are
   configured there. Never remove/override it without an explicit operator ask.
6. **E2E CI budget:** the Playwright job runs 290 tests → 35-min timeout, 2
   workers (every run since Jul 4 died 'cancelled' at 20 min / 1 worker); axe
   loads from node_modules, the index.html CSP blocks CDN scripts.
   ⚠️ `test.use({ reducedMotion: "reduce" })` silently no-ops here (matchMedia
   still reports no-preference) — use `page.emulateMedia({ reducedMotion:
   "reduce" })` before goto. And register `page.waitForResponse` BEFORE the
   click that triggers a stubbed request (instant fulfill loses the race).
7. **Shipped 2026-07-07 (E2E repair + a11y hardening, full 290-suite green):**
   (a) Quiz "Next" on step 4 auto-submitted and SKIPPED the restrictions step —
   React reused the button DOM node when swapping Next→Submit, so the click's
   default action fired on the new type=submit. Rule: give conditionally-swapped
   buttons distinct `key`s. (b) 44px tap-target minimum is enforced by
   responsive.spec on every visible landing control (Chip has `min-h-11` on its
   interactive variant; small visuals like dot pagination live INSIDE a 44px
   button). (c) `FormField` (BookingPage) associates label↔control via
   useId+cloneElement — keep it; bare sibling labels leave fields unlabelled.
   (d) aria-labels must CONTAIN the visible text (label-in-name) — see
   `bookingStatus.reveal.mapAriaLabel`. (e) Dead components ExperienceCard/
   FocusCard/WobblyCircle deleted; BrowseCard is the one card.
8. **Shipped 2026-07-08 (theme cards + CI hygiene):** (a) Discovery surfaces
   show ONE `ThemeCard` per canonical theme (see §3 above); authored scenes in
   `public/vibes/theme-*.svg` (one distinct hue+motif per vibe, never venue
   photos). (b) ⚠️ **`pnpm verify` can replay a stale turbo cache for
   `@novel/web:test`** — it stayed green locally while two guard tests
   (locale-parity REQUIRED_KEYS, seo route-count) failed on CI after the /quiz
   removal. After deleting features or touching i18n/route registries, re-run
   `pnpm --filter @novel/web exec vitest run` (uncached) before claiming green.
   (c) Workflow triggers: CI/E2E/Integration/Lighthouse run `push` only on
   develop/main + `pull_request` for branches — do NOT restore
   `push: branches: ["**"]`; it double-bills every PR push (~60 vs ~30
   job-min). (d) Local win32 Playwright visual baselines are gitignored —
   baselines are Linux-generated (e2e/VISUAL-SNAPSHOTS.md).
9. **Shipped 2026-07-08 (custom-vs-theme booking model):**
   (a) The booking form's first step is a two-card mode picker
   (`booking-mode-custom` / `booking-mode-theme`, art in
   `public/vibes/mode-*.svg`). CUSTOM = 1–2 slots (`single`/`multi` on the
   wire), each an activity or restaurant steered by an optional
   `chosenCategory` (activity categories / restaurant food types from
   `GET /browse/taxonomy`; NULL = "surprise me"). THEME = `type: "themed"` +
   `themeId`; the SERVER derives both slots from the `themed_experiences`
   preset (its activity/restaurant land as `preferred_entity_id`, pinned rank 1
   by the match task when eligible). Clients send NO slots for themed.
   (b) REMOVED: `booking_slots.mystery_mode` and `bookings.theme_tags`
   (columns dropped via idempotent `DROP COLUMN IF EXISTS` in schema.sql;
   `bookings.theme_id` added). The matcher's `themeBonus`/`MATCH_W_THEME_BONUS`
   went with them — steering = per-slot category (restaurants: full §6.2
   category weight when the food type matches) + occasion affinity.
   (c) Booking-403 root cause: accounts predating the onboarding consent step
   have `terms_accepted_at` NULL → `POST /bookings` 403 `terms_not_accepted`.
   `OnboardingGuard` now also gates on `termsAccepted` and routes to
   `/onboarding?step=consent` (consent-only mode: quiz pages skipped and POST
   /quiz NOT sent — never clobber real taste axes with neutral defaults).
   (d) Shared slot-kind icons live in `ui/icons.tsx` (TicketIcon/ForkIcon/
   SparkIcon) and vibe art paths in `lib/themeArt.ts` — import from there,
   never redeclare per-component.
   (e) Browse pages carry NO booking-shape decisions (operator, same day):
   the "How do you want to experience this?" chooser was removed; each taxon
   page's CTA parks the pick only, and the booking form's mode picker is the
   single place custom-vs-theme is chosen. /browse/taxonomy is cached
   in-process 60 s (bypassed under NODE_ENV=test — suites share an app
   instance and would leak mocks through the cache).
   (f) **Discovery = the booking vocabularies** (operator, same day — replaced
   the per-vibe pages/cards): three public taxon page kinds —
   `/browse/category/:slug` (activity categories), `/browse/food_type/:slug`
   (restaurant cuisines), `/browse/theme/:slug` (themed_experiences PRESETS —
   `/browse/theme/…` now takes a preset slug, NOT a canonical vibe tag).
   Backed by same-shaped API endpoints (counts + price bands; preset returns
   its marketing identity). Cards: ONE `ui/DiscoveryCard` for all three kinds
   (see §10a); aggregation in `lib/discovery.ts` over `/browse?limit=200`
   rows (the projection now exposes mystery-safe `categories`/`food_types`
   slugs; default limit 50 starves later sections on venue-heavy catalogs).
   Intent v3: `novel.pendingIntent = { kind: "category"|"food_type"|"theme",
   value: slug }` → /book seeds an activity/restaurant slot or preselects the
   preset (theme mode). ⚠️ pg returns BIGSERIAL as strings — `theme_id` is
   Number()-coerced at the API edge (taxonomy, preset endpoint, browse rows);
   keep it that way or BookingCreate.themeId (z.number) 422s.
10. **Shipped 2026-07-08 (unified discovery cards + intent hardening):**
   (a) `ui/DiscoveryCard` is THE card — one component, one size, for activity
   categories, restaurant food types AND theme presets, on the landing
   "Tonight" lanes, the Home lanes and the Browse sections (PresetCard/
   TaxonCard deleted). Testids: `discovery-card` (root, `data-kind`/`data-slug`),
   `discovery-card-link` (stretched link → taxon page), `discovery-card-book`
   (CTA — parks the intent, guests → /signup, users → /book). Lanes/sections
   everywhere run activities → themes → cuisines (operator order); the landing
   gained the cuisines lane.
   (b) ⚠️ **Never touch `novel.pendingIntent` inside a render or a useState
   initializer.** main.tsx runs StrictMode: initializers are double-invoked in
   dev, so a clear() there consumes the intent before the render React keeps
   reads it — /book silently fell back to a default custom evening ON DEV ONLY
   (e2e runs a production build and stayed green). BookingPage reads pure in
   the initializer and clears in a mount effect; the regression test renders
   inside `<React.StrictMode>` (BookingPage.test).
   (c) SignInPage: when a parked intent exists and no explicit deep-link target
   was set, post-auth lands on `/book` (returning users; new users reach it via
   onboarding's `consumePendingIntentTarget`).
   (d) The booking form's "Your evening" phone card (`MysteryTimeline`) takes a
   `stops` prop and mirrors the picks LIVE: a chosen category/cuisine label or
   the preset name un-blurs its stop (hint = slot kind); "surprise me" stays
   sealed. Status pages keep the state-machine arc — don't pass `stops` there.
   (e) **Status labels are split by audience** (operator, same day):
   `home.status.*` = CUSTOMER brand voice — queued/matching/awaiting_approval/
   approved all read "Being planned"/"Wordt gepland", contacting = "Locking it
   in", confirmed = "Locked in"/"Geregeld", no_availability = "Fully booked".
   `admin.state.*` = the REAL machine states (Ops console only). Never leak
   ops language ("Awaiting approval") to customer surfaces, and never collapse
   states in the admin queue — it needs to see what requires action.
   ⚠️ The ops namespace is `admin.state`, NOT `admin.status` — `admin.status`
   is the pre-existing table-header STRING, and a same-named object next to it
   is a duplicate JSON key (last one wins, whole sub-tree silently dropped,
   raw keys render). `check-i18n.mjs` now has a DUPLICATE failure class that
   scans the raw locale text and fails the gate on exactly this.
   (f) ⚠️ **Local dev never records Stripe charges.** With real test keys,
   checkout runs on Stripe's hosted page but the `billing_ledger` charge row
   is written ONLY by the `checkout.session.completed` webhook — which cannot
   reach localhost (and `STRIPE_WEBHOOK_SECRET` is empty in services/api/.env).
   Fulfilment is unaffected (the match task dispatches at booking CREATION,
   not at payment), but admin refunds 404 `no_charge_found` for such bookings.
   To test the money path locally: `stripe listen --forward-to
   localhost:8080/billing/webhook` and put the printed `whsec_…` in
   `STRIPE_WEBHOOK_SECRET`. Verify payments server-side via Stripe's API
   (sessions list), not via the ledger.

11. **Shipped 2026-07-08 (partner experiences + admin ops clarity):**
   (a) **Every partner experience scores the five taste-quiz axes.** Activities
   keep `axis_scores` JSONB (keys UNprefixed: `active_calm`, …); restaurants
   gained the missing three REAL columns (`axis_active_calm`,
   `axis_handson_spectator`, `axis_heady_sensory` — migration in schema.sql,
   default 0 = neutral = old behaviour) and the worker's restaurant
   `entityAxes` now carries all five. The Partners tab forms (activity AND
   restaurant) render 5 sliders flanked by the SAME quiz pole labels
   (`onboarding.<axis>.poleL/R`; -1 = left pole) — never invent new pole
   wording, reuse those keys. ActivityForm also collects `categories`
   (comma input → weight 0.8): an activity without categories is invisible
   to chosen-category matching and the browse lanes.
   ⚠️ **chosen_category is a HARD filter** (operator rule, same day): in the
   worker's handleMatch, a picked activity category / cuisine excludes every
   entity that doesn't carry it (activity_has_category / restaurant food
   types); NULL = "surprise me" = full pool. The category weight only shapes
   ranking WITHIN the filtered pool — never lets an off-category venue in.
   (b) **Admin queue shows composition, not just "single".** GET
   /admin/bookings returns `theme_name` + `slots[{slot_type,
   chosen_category}]` (LATERAL json_agg); the UI renders `BookingComposition`
   tags ("Theme · X" or "Activity · Creative"/"Restaurant · Surprise",
   testid `booking-composition`) in the queue and the detail header. The
   unused `top_candidate_*` fields were dropped from the queue response.
   (c) ⚠️ **pg returns BIGINT as strings — coerce at the API boundary, not in
   the client.** The Ops "Attach" button silently did nothing: candidates'
   `entity_id` (BIGINT) round-tripped as a string, the attach route required
   `typeof === "number"` → 422, and the mutation had no onError. Fixed by
   Number()-mapping candidates/slots in admin.ts responses, accepting numeric
   strings in the attach route, and surfacing attach errors in the panel.
   Every new admin endpoint returning SERIAL/BIGINT ids must Number() them.
   (d) **Approve now notifies the couple** (operator-approved): the worker's
   orchestrate `approved → contacting` transition enqueues ONE WhatsApp
   (`whatsapp_messages` step_key `booking_approved`, template
   `user_booking_approved`, NOT EXISTS-idempotent). Governance: new
   `booking_approved` trigger + allowlist row in
   `packages/shared/src/messaging-policy.ts` — any new automated send needs
   the same trio (trigger + allowlist row + template) and operator sign-off.
   Locally the capture transport records it (visible in the booking's
   "Messages (WhatsApp preview)" panel); nothing actually sends.
   (e) Queue/detail dates render via `formatBookingDate` (short human date,
   locale-aware) — don't print raw ISO timestamps in the Ops console.

12. **Shipped 2026-07-08 late (games/flows wired + conversations merged):**
   (a) ⚠️ Two bugs killed the "booking confirmed" WhatsApp: partner-confirm
   enqueued it scheduled for the booking EVENING, and the dispatch sweep
   skipped body-NULL rows forever. Now: enqueue `scheduled_for = now()`,
   and dispatch RENDERS template-only rows at send time (renderTemplate from
   template_id + booking lang/date) and backfills `body = COALESCE(body,…)`.
   Never insert whatsapp_messages rows assuming someone else renders them —
   dispatch is the renderer of last resort.
   (b) **Conversations tab = merged two-way threads.** GET /admin/conversations
   returns one row per couple (outbound whatsapp_messages ⋈ users + inbound
   conversations, keyed `p:<phone>`/`u:<userId>`); GET
   /admin/conversations/thread?userId=&phone= returns both directions sorted,
   outbound rows carry step_key/bookingId. Replying still requires an inbound
   thread (24h window anchored on the couple's message) — outbound-only
   threads are read-only (`admin.conversations.noReplyChannel`).
   (c) **The NOVA-299 flow engine is now WIRED.** booking_confirmed flows
   start on BOTH confirm paths (partner accept + admin send-confirmation →
   api `startConfirmedFlows` in routes/flows.ts) AND the worker legacy
   auto-confirm (`startBookingConfirmedFlows`). The WhatsApp inbound webhook
   advances the newest active flow state by from_phone via worker
   /tasks/flow/advance. Every flow-node send is logged to whatsapp_messages
   (step_key `flow:<flow name>`, sent_at set → dispatch never re-sends).
   (d) **Admin Games tab** (`ui/GamesTab`, `/admin/flows` CRUD in
   routes/flows.ts): authors think in step numbers — the API maps
   stepOrder-based nextRules onto node UUIDs. ⚠️ Node edits NEVER update
   rows: PATCH with `nodes` creates a NEW flow version and deactivates the
   old (append-only §24.2; in-flight whatsapp_flow_state keeps old nodes).
   Adhoc start: POST /admin/flows/:id/start {bookingId} (admin action
   `start_flow`; automated starts ride allowlist row `flow_booking_confirmed`).
   (e) Seeded game **'Couple challenge'** (schema.sql, fixed UUIDs
   `a11ce000-…cc01..04`, trigger booking_confirmed): buttons offer (cc_yes/
   cc_no) → challenge or polite close. The pattern for every new game:
   first node = opt-in buttons, progression reply-gated.
   (f) **Flows v2 (2026-07-09,
   docs/superpowers/specs/2026-07-09-conversation-flows-and-games-design.md):**
   the day-of sequence is now FLOW-DRIVEN. `whatsapp_flows.kind` = game |
   dayof_custom (exactly ONE active — partial unique index) | dayof_theme
   (per themed_experiences); `family_id` groups append-only versions (played-
   before checks, analytics and media aggregate per FAMILY, never per
   version — versioning copies family + game_profiles forward). Day-of nodes
   anchor to typed segments (reveal/before_first/during_activity/between/
   during_restaurant/…, `dayof/flowSequence.ts` resolves them onto the
   booking's real timeline via the shared `computeAnchors`); segments a
   booking lacks are skipped, so ONE custom template serves 1- and 2-leg
   bookings. The sweep renders `{{token}}` placeholders + surprise-guardrail
   per node; no active flow → legacy builder fallback. **Games are matched**
   (`gameMatcher.ts`): hard filters (timing tag, never-played family,
   venue-attached only at its venue) → attached wins outright → else
   0.50·axisAlignment + 0.25·priority/10 + 0.25·feedback (½ engagement from
   flow_state accepted/completed, ½ inherited evening rating; both gated ≥2
   samples, neutral 0.5 below). Picks/skips recorded once per (booking,node)
   in `game_slot_picks`. **Feedback asks are reply-CHAINED** (one at a time,
   activity→restaurant→overall) and bare 1–5 replies are captured via worker
   `/tasks/feedback/capture` into reviews/experience_review BEFORE the flow
   engine sees the digit.
   (g) **Flows v2 Phases 3–4:** node media (image/PNG/MP4 — GIFs travel AS
   MP4, WhatsApp has no GIF type) uploads via POST /admin/media → adapter in
   `api/lib/mediaStorage.ts` (local disk dev, Firebase Storage when
   FIREBASE_STORAGE_BUCKET is set, path {env}/whatsapp/flow-assets/{yyyy-mm});
   sha256 dedupe; WhatsApp caps 5MB/16MB at upload. media_url/media_mime ride
   whatsapp_messages; buttons win over media in one message; pre-reveal media
   without the spoiler-safe attestation is dropped (flow-engine path,
   reveal_step 0). The Games tab is now the FLOWS surface: day-of templates +
   theme flows render as segment swim-lanes (segment select + "+min" offset
   per block, game_slot blocks matched|pinned), theme flows are created from
   the taxonomy picker, games keep the flat editor + matching profile.
   (h) **Flows v2 traps (hard-won):**
   - Partial unique index `uq_one_active_dayof_custom` = ONE active custom
     template. Re-versioning MUST deactivate the old flow BEFORE inserting
     the new one inside the same transaction (flows.ts does this) or the
     index collides mid-tx. POST maps that collision to 409
     `custom_template_already_active`.
   - Everything about a game keys on `family_id`, never the flow id:
     played-before, engagement/rating aggregates, pinned slots, media.
     Any new re-version path MUST inherit family_id and copy game_profiles
     forward, or edited games silently re-match as "new".
   - `bookings.dayof_plan` (facts/game-offer knobs) is SUPERSEDED whenever
     an active day-of flow exists — the sweep ignores it entirely on the
     flow path. It only drives the legacy fallback (no active template).
     Don't "fix" per-booking plan edits that have no effect; that's why.
   - Feedback asks go out ONE at a time (chained on replies). Never insert
     all three at once — a bare "1-5" reply becomes ambiguous again.
   - Worker vitest enforces a 75% BRANCH coverage threshold via
     `pnpm verify` (test:coverage). New defensive branches need tests or
     the gate fails even though `pnpm -r test` is green — that mismatch is
     the tell. Delete unreachable branches instead of testing them.
   - Spec + plans: docs/superpowers/specs/2026-07-09-conversation-flows-
     and-games-design.md, docs/superpowers/plans/2026-07-09-flows-games-
     phase{1-2,3-4}.md. Deferred polish: drag-drop canvas, media library
     browser.
   (i) **2026-07-10 review hardening (PR #31) — traps:**
   - Inbound WhatsApp phones are normalized to E.164-with-'+' ONCE at the
     webhook boundary (`normalizeWaPhone`, webhooks.ts) — Meta sends bare
     digits, everything downstream (users.phone, flow_state.from_phone,
     feedback capture, thread merging) matches exact strings. Never compare
     raw `msg.from`; write webhook tests with realistic bare-digit `from`.
   - `booking_slots_active_entity_uniq` is on (slot_type, matched_entity_id):
     activity N + restaurant N is LEGAL (ids come from different sequences).
     Same constraint name as the old single-column version — don't "restore" it.
   - Day-of sweep idempotency = ONE step_key preload per booking into a Set
     (`existingSteps`) — new materialisation paths must check/add to that
     Set, not issue per-node COUNT queries (that N+1 was removed).
   - Browse cache key deliberately EXCLUDES cursor/limit: the SQL fetches the
     full venue set and the route slices per page. Re-adding pagination to
     the key silently turns every next page into a full-scan cache miss.
   - Bundle trap: a bare dynamic `import("firebase/firestore")` defeats
     tree-shaking (+168 kB raw). Firestore loads ONLY via lib/firestoreClient.ts
     (static named imports inside the lazy chunk; vendor-firestore in vite
     manualChunks) and must stay out of the eager lib/firebase.ts.
   - Tailwind: the brand preset has NO `violet` color — shadeless
     bg/text/border/ring-violet are silent no-ops. Use `periwinkle` (solid) or
     default violet-NN shades (alpha); brand-token colors don't support `/NN`
     alpha modifiers (no <alpha-value> in the preset).
   - GamesTab `toEditorNodes`/`toPayloadNodes` are exported with a round-trip
     test (GamesTab.roundtrip.test.tsx) — change the payload shape there and
     in that test together.
   - Review claim verified FALSE (don't "re-fix"): feedback asks do NOT run
     forever on completed bookings — `completed` is excluded from the sweep
     scan, so gating `enqueueFeedbackAsks` on experience_review would only
     suppress slot-asks for couples who reviewed in-app.
   (j) **2026-07-10 voice/tone + Maps + demo-sim traps:**
   - Customer copy rules (operator): NO em/en dashes and NO raw YYYY-MM-DD
     dates in any customer-facing text (WhatsApp templates, flow nodes, game
     content, venue fun_facts, emails). `formatBookingDate()` renders human
     dates; `templates.test.ts` scans every rendered template for dashes —
     it will fail your PR if you reintroduce one. Canon: docs/brand/VOICE-AND-TONE.md.
   - Google Maps directions need NO API key: `mapsDirectionsUrl(address)`
     (worker templates.ts) builds a universal maps.google.com/dir link. Flow
     nodes get it via `{{first_venue_maps_url}}` / `{{next_venue_maps_url}}`.
   - Worker task `asOf` (dayof/dispatch) is Zod `.datetime()` — UTC 'Z' ONLY;
     "+02:00" offsets are rejected with 422.
   - Webhook sims: `provider_message_id` is globally UNIQUE — a reused wamid
     is silently skipped (idempotency guard) and NOTHING routes. Mint fresh
     ids per run. Rating replies need ~2s spacing: the chained next-ask is
     fire-and-forget, and `feedback/capture` only matches SENT asks.
   - `advanceActiveFlow` targets the LATEST active flow run for the phone —
     in simulations, reply to each game right after its slot starts, before
     the next sweep starts another game.
   - PR-stacking trap (how PR #31 got lost): a stacked PR whose base branch
     already merged does NOT auto-retarget unless the base branch was deleted.
     Check `gh pr view N --json baseRefName` before merging stacked PRs.

   (k) **2026-07-11 comm-flow rebuild (branch feat/comm-flows-tab; plan:
   docs/superpowers/plans/2026-07-11-comm-flow-canvas-plan.md). Describes the
   FINAL state — several earlier-in-the-branch designs were superseded, noted
   inline so you don't resurrect them:**

   - **Comm flows tab has two SUB-tabs (FlowsTab.tsx): Custom + Theme.** The
     Games tab is kind='game' only. (Superseded: the earlier single
     family-grouped list and the `groupByFamily` helper are gone.)

   - **Custom = FOUR shape-keyed templates, NOT one-serves-all.** Column
     `whatsapp_flows.custom_shape` ∈ {activity, restaurant, activity_restaurant,
     restaurant_activity}; partial unique index `uq_one_active_dayof_custom_shape`
     = one active template PER shape (replaced `uq_one_active_dayof_custom`; the
     409 handler + tests key off the NEW name). The worker computes each
     booking's shape with `customShapeForLegs(orderedLegs)` (sequence.ts) and
     selects the matching active dayof_custom template STRICTLY — no fallback,
     so a shape with no authored template gets NO custom flow. FlowCreate
     requires `customShape` for dayof_custom. (Superseded: the segment-skipping
     "one template serves 1- and 2-leg" model — the resolver still skips absent
     segments, but selection is now per-shape.)

   - **Day-of editor is a node+edge canvas, NOT segment lanes.** Vertical
     timeline of MILESTONE nodes (start + venue arrivals + wrap-up, from the
     booking) and COMPONENT nodes (message/buttons/game_slot/directions), joined
     by TRIGGER connectors carrying the timing. A component's segment is DERIVED
     from which BAND it sits in (BANDS/SEG_BAND in GamesTab.tsx) — there is NO
     per-node segment dropdown anymore. Timing chips compile "before/after the
     milestone anchor" + "+N after previous" into offset_min (editing a delay
     shifts later cards in the band). NL/EN toggle lives on each message
     FIELD's header (TokenTextarea), not the page header. No graph library —
     hand-rolled SVG/flexbox (bundle budget).
     - **Rendered as a CONNECTED diagram (matches the show_widget mockup).**
       Nodes stack FLUSH in a centered `max-w-3xl` column; each trigger is a
       centered pill with 1px connector stubs above and below, so
       milestone→trigger→component→trigger reads as one continuous vertical
       spine (verify: every card center and pill center share the same x). Nodes
       are colour-coded by type via `TYPE_ACCENT` (GamesTab.tsx): violet
       message, emerald game_slot, sky directions, gold milestones — surfaced as
       a dot LEGEND (`admin.flows.legend.*`), a per-node type CHIP, and a 4px
       left accent bar. Solid SVG arrows overlay button routing only. Colours
       are default-Tailwind (brand palette has no green/blue); only `amber-*` is
       lint-forbidden. (Superseded: the earlier left dashed-rail "spine" and
       left-aligned floating pills — the connecting lines were missing; do not
       reintroduce them.)

   - **Editable per-flow start time:** `whatsapp_flows.reveal_time` (HH:MM,
     nullable → MORNING_REVEAL_HOUR default). Threaded through
     computeAnchors/resolveFlowSequence; the first milestone is an editable
     clock. Zod `RevealTime`.

   - **Themed experiences now have full admin CRUD.** `themed_experiences`
     gained `description` + `active`. Endpoints (admin.ts): GET/POST/PATCH/DELETE
     `/admin/themes`; **DELETE = ARCHIVE (active=false)** — the no-DELETE rail
     (§24.2) + bookings.theme_id FK forbid removal (reversible via PATCH active).
     Inactive themes are excluded from /browse listings and their
     /browse/theme/:slug page 404s. The public theme page (TaxonPage
     ThemePresetPage) renders the admin `description` when set. Slug is
     immutable after create (keeps the URL stable). ThemesPanel.tsx = the UI;
     each theme's WhatsApp story is its dayof_theme flow (edit via GameEditor).
     Custom experiences keep category/food_type URLs and get NO page — unrelated
     to the comm flow.

   - {{token}} vocabulary is packages/shared/src/flow-tokens.ts — editor
     picker/validation, preview, AND worker renderer all import it. Adding a
     token = manifest entry + buildFlowBodyParams (worker dayof/tokenParams.ts).
     Unknown tokens and pre-reveal venue tokens BLOCK save in the editor.
   - offset_min is -120..600: negative = before the anchor, stricter
     author-time spoiler rule (SEGMENT_REVEALED_BEFORE_ANCHOR).
   - booking_slots.confirmed_time write path: PATCH
     /admin/bookings/:id/slots/:slotId/time (+ per-slot editor in booking
     detail). All "arrival at location N" timing reads it.
   - Travel: bookings.travel_mode gained 'bike'; transit gaps + {{travel_minutes}}
     tokens are haversine estimates (matching/geo.ts), clamped 5-45 min,
     fixed-gap fallback. POST /bookings now persists
     maxDistanceKm/travelMode/notes/accessibilityNeeds (were dropped).
   - Timezone: brusselsUtcOffset(date) is DST-aware — never reintroduce a
     fixed +02:00.
   - node type 'directions' (day-of only): caption + directions_target →
     whatsapp_messages.cta_url → dispatch sends interactive cta_url; flow-engine
     path skips the type.
   - Meta compliance is UNRESOLVED: business-initiated day-of sends need an
     approved opener template + 24h-window tracking before real sends — memo:
     docs/superpowers/specs/2026-07-11-meta-template-strategy-memo.md.

## Critical gotchas (hard-won — don't relearn these)
1. **Run the server via `node paperclip/start-server.mjs`, not `paperclipai run`.**
   The repo `.env` sets `DATABASE_URL=…:5432` (the app's DB); `paperclipai run` from
   the repo picks it up → tries :5432 instead of its embedded PG (:54329) → bare
   `AggregateError`. The launcher strips it + refuses to start a 2nd server.
2. **One-time Microsoft Defender exclusion** (admin PowerShell) for the embedded
   Postgres binaries + `~/.paperclip`, else PG child procs die `0xC0000142`.
3. **Claude Max token** lives in `.env` (`CLAUDE_CODE_OAUTH_TOKEN`, reused from
   trader-paperclip). Drivers strip harness `ANTHROPIC_*/CLAUDE*` env before calling
   `claude` (else 401). Never set `ANTHROPIC_API_KEY`.
4. Stop a runaway: kill the :3100 server's tree (`MSYS_NO_PATHCONV=1 taskkill /T /F /PID <pid>`).
5. **Web app must boot with EMPTY Firebase config** (blank-page bug, fixed). `firebase.ts`
   only inits when `isFirebaseConfigured`; `auth`/`db` are `null` otherwise, so every
   consumer (`AuthContext`, `lib/api.ts`, `useBookingStatus.ts`) must guard null. A bad
   `VITE_FIREBASE_API_KEY` throws `auth/invalid-api-key` → React never mounts → blank.
   Probe renders headlessly: `chrome --headless --dump-dom http://localhost:5173` → `#root` non-empty.
   (Firebase IS now configured for real — but keep the guard; CI/other envs still boot empty.)
6. **Each service loads its OWN `services/<svc>/.env`, NOT root `.env`** — the API/worker
   run with cwd=`services/api|worker`, so `import "dotenv/config"` reads that folder's
   `.env`. Put `DATABASE_URL`, `FIREBASE_PROJECT_ID`, `GOOGLE_CLOUD_PROJECT`, `ADMIN_UIDS`,
   `WORKER_SHARED_SECRET`, `SLACK_WEBHOOK_URL` there. **`firebase-admin verifyIdToken`
   reads `GOOGLE_CLOUD_PROJECT`** (not `FIREBASE_PROJECT_ID`) for the aud check — missing
   it → every token 401s. Root `.env` is only for Vite (web) + the paperclip drivers.
7. **Restart that frees a port:** killing a tsx-watch API can leave the old child bound to
   :8080. Kill the PID owning the port: `Get-NetTCPConnection -LocalPort 8080` → taskkill,
   then relaunch. External `curl`/`wget` are blocked by a hook → use the context-mode
   `ctx_execute` tool for HTTP (localhost + external).
8. **Docker build in monorepo — use `pnpm deploy`, not per-package COPY.** `packages/config`
   has no JS deps so pnpm never creates a `node_modules` for it; copying it in a Dockerfile
   fails with "not found". The correct pattern for all services:
   ```dockerfile
   RUN pnpm install --frozen-lockfile          # deps stage (full workspace install)
   RUN pnpm --filter @novel/api deploy --prod /deploy   # self-contained bundle
   COPY --from=deploy-stage /deploy ./         # runtime stage
   CMD ["pnpm", "start"]
   ```
   Also: the `prepare` script runs husky, which isn't a prod dep → add `--ignore-scripts`
   if doing a prod-only install in a separate stage.
9. **Escape backticks inside `.mjs` prompt template literals.** `ceo-plan.mjs` had a raw
   `` `pnpm verify` `` inside its backtick-delimited prompt → `SyntaxError: Unexpected
   identifier 'pnpm'` → the CEO's **Plan step silently crashed every cycle** (only Discover
   filed tickets). Any backtick inside these prompts must be `\``. `node --check` the drivers
   after editing.
10. **Local app DB without Docker/Podman:** if the containered Postgres isn't up, run a
    standalone PG on :5432 from Paperclip's bundled binary
    (`@embedded-postgres/windows-x64/native/bin/` under the `paperclipai` package): run the
    postmaster as a **persistent** process `postgres.exe -D "~/.novel-local-pg/data" -p 5432`
    (NOT `pg_ctl start` from a tool shell — see the DB-fallback note above for why), then
    `pnpm --filter @novel/db seed` (DATABASE_URL already in `services/api/.env`).
    **Vite binds IPv6 `[::1]:5173` only** — `curl 127.0.0.1:5173` fails; use `[::1]`/a browser.
11. **pg type boundaries (cost 3 prod bugs, 2026-07-06):** node-postgres returns
    BIGINT/BIGSERIAL as **strings** and DATE columns as **JS Date objects**. A string
    bookingId dispatched to the worker fails its Zod schema (422 → booking stranded in
    `queued`); a Date object hitting `` `${date}T20:00…` `` builds an Invalid Date (the
    day-of sweep was fully inert) or an unparseable `GMT+0200` literal (rolled back partner
    accepts). Rule: `Number()` ids and `date::text AS date` at every query boundary; unit
    tests with mocked query layers will NOT catch this — the journey E2E will.

## Booking journey — built + proven end to end (2026-07-06)
Spec `docs/superpowers/specs/2026-07-05-e2e-booking-journey-design.md` (D1–D9), all landed:
- **Public discovery** (superseded 2026-07-08 — see gotcha 9f): `/browse` + taxon pages
  need no auth (`optionalAuth` middleware — guests get neutral personalisation). A taxon
  page CTA parks the pick only (`novel.pendingIntent = { kind, value }`,
  `apps/web/src/lib/pendingIntent.ts`); it survives signup+onboarding → `/book` preloaded
  (seeded slot or preselected preset). The old detail-page scope chooser is gone;
  `preferredEntity` pinning (`breakdown.pinned`) remains for theme presets server-side.
- **Fulfilment:** partner accepts are per-slot (booking `confirmed` only when the last open
  slot confirms; the accepting partner's other tokens are voided). `POST /tasks/escalate`
  (env `PARTNER_CONFIRM_TIMEOUT_MS`, default 24h) times out silent partners → next ranked
  candidate; declines escalate too; exhaustion → `no_availability`. Auto user-confirmation
  email on `confirmed` (idempotent via `email_outbox`). Escalate/accept skip entities held
  by another active booking (`booking_slots_active_entity_uniq`). ⚠️ Open product decision:
  that index locks a venue to ONE active booking globally, even completed ones — needs
  per-date scoping before real inventory grows.
- **Day-of:** legs ordered by `booking_slots.confirmed_time` (restaurant-first works);
  admin-editable JSONB `bookings.dayof_plan` (facts before / game offer after, per leg,
  cap 3); offsets compressible (`DAYOF_OFFSETS_COMPRESSED=1`).
- **Test mode:** `E2E_TEST_MODE=1` (hard-refused in production; docs/PROJECT-GUIDE.md §Test
  mode) → same-day + any-weekday bookings, 30s partner window, compressed day-of offsets,
  forced capture transports (`MAIL_TRANSPORT=capture` → `email_outbox` rows;
  `WHATSAPP_TRANSPORT=capture` → `sent_at` without network), and the `Bearer e2e-uid:<uid>`
  auth bypass (admin via `ADMIN_UIDS`).
- **The acceptance gate:** `pnpm --filter @novel/web journey` boots api :8091 / worker
  :8092 / vite :4173 against the podman `novel-db` Postgres and drives the WHOLE journey
  (guest browse → … → `completed`) in `apps/web/e2e/full-journey.spec.ts` (skipped unless
  `E2E_JOURNEY=1`, so `pnpm verify` is unaffected). Runbook: `docs/e2e-journey-runbook.md`.
  Run it after touching booking/fulfilment/day-of code — it catches what mocked unit tests
  can't (see gotcha 11).
- **Admin panel:** `http://localhost:5173/admin` (full stack up; signed-in uid must be in
  `services/api/.env` `ADMIN_UIDS` — checked via `GET /admin/check`).

## Live config & integrations (wired 2026-06-30 — full stack runs locally now)
- **Firebase = real project `novel-experience-c405f`** (account thomas@novel-experience.com).
  `VITE_FIREBASE_*` in root `.env`; Email/Password enabled. **Admin user**
  thomas@novel-experience.com, UID `bISCE0Tvi0a6vKbZEHJM1gtBaHH3` in `ADMIN_UIDS`.
  Admin console = **`/admin`** (no nav link — type the URL); `requireAdmin` checks the caller's
  `firebase_uid` against `ADMIN_UIDS`, so signing in with any OTHER account (e.g. `thomas.cortebeeck@…`)
  yields "you need admin access". Grant more: `podman exec novel-db psql -U novel -d novel -c "SELECT
  firebase_uid, email FROM users;"` → add UID to `ADMIN_UIDS` → restart API.
  Google sign-in: provider **ENABLED** in the console; app-side button is NOVA-140.
- **DB** = Podman Postgres, seeded (see product section). App verified end-to-end:
  auth + `/browse` real Antwerp data + `/me` + `/admin/bookings` all 200.
- **Slack alerts** → `SLACK_WEBHOOK_URL` (in all 3 envs) posts to **#claude-errors**
  (Incoming Webhook). App-level `notifyCritical` is ticket NOVA-141.
- **GitHub remote** `origin → github.com/thomascortebeeck-novel/novel-experience-new`
  — **now PRIVATE** (operator chose private; pre-launch commercial code). Push policy
  (hard rail + global hook `guard-global.mjs`): **every push is human-gated** (hook ASKs
  each push); **direct push to `main`/`master`/`production` is DENIED** even for baseline.
  So agents/AI **open PRs only** (push a dev branch + `gh pr create` with per-push OK);
  **the human creates `main` and merges in the GitHub UI**. Two gotchas hit on first push:
  (a) the guard scans the WHOLE command string — if `main` appears anywhere (e.g. a
  `git branch -D main` in the same line as a `git push`), it trips the prod-branch DENY;
  keep push commands clean (feature branch only, no "main" token). (b) the gh OAuth token
  has scopes `gist,read:org,repo` but **no `workflow`** → GitHub rejects any push that
  adds/edits `.github/workflows/*` until you run **`gh auth refresh -h github.com -s workflow`**
  (interactive, in your own PowerShell). After that, `git push -u origin <branch>` works.
  **First push DONE (2026-06-30):** PR **#1** is open with base branch **`baseline`**
  (the AI can't create `main`, so `baseline` = the initial-scaffold commit serves as the
  PR base; rename `baseline`→`main` in the GitHub UI when you want the conventional name).
  `workflow` scope was granted, so workflow files push fine now.
- **Integration keys — now WIRED** (all in gitignored envs, per-service rule gotcha #6):
  **Stripe** test (`STRIPE_SECRET_KEY`/`STRIPE_RESTRICTED_KEY` in `services/api/.env`;
  checkout build NOVA-282 uses HOSTED Checkout + dynamic `price_data`, single €3.99/multi
  €4.99/themed €5.90 — so **no `pk_test` needed**). **WhatsApp** test sandbox
  (`WHATSAPP_API_TOKEN` = TEMPORARY ~24h token, `WHATSAPP_PHONE_ID=1230424783482502`,
  `WHATSAPP_VERIFY_TOKEN`; prod number is backlog NOVA-283). **Maps** `VITE_MAPS_API_KEY`
  (restricted browser key; billing on). **Resend** email `RESEND_API_KEY` +
  `RESEND_FROM=onboarding@resend.dev` (verify the domain to email real partners).
  Email is admin-TRIGGERED only — the AI never sends (hard rail).

## Hosting, DNS & cloud infra (2026-07-12)
- **Firebase Hosting is LIVE** → **https://novel-experience-c405f.web.app**.
  `firebase.json` = `public: apps/web/dist`, SPA rewrites, security headers. Deploy:
  `pnpm --filter @novel/web build && firebase deploy --only hosting --project novel-experience-c405f`.
  `.firebaserc` has `{{PROJECT_ID}}` placeholders → **always pass `--project`**.
  ⚠️ **Frontend-only for now:** the build bakes `VITE_API_BASE_URL` (still localhost), so
  dynamic features (auth-backed data, booking) need the Cloud Run API + a rebuild.
  **Prod deploys are human-gated** — hand the operator the deploy command, don't fire it.
- **Custom domain `app.novel-experience.com`**: ownership TXT added
  (`app → hosting-site=novel-experience-c405f`); still needs the **A records** from the
  Firebase Hosting wizard added at Host `app` in Namecheap, then SSL auto-provisions.
- **DNS (Namecheap `novel-experience.com`)**: Resend email records ADDED
  (`resend._domainkey` DKIM, `send` SPF TXT + MX); SendGrid REMOVED; Gmail MX intact;
  **apex `A @ 34.136.28.237` + `www` CNAME are still FlutterFlow (the LIVE marketing site)
  — do NOT touch until a deliberate Firebase cutover** (would take the live site down).
- **GCP cloud infra = Terraform in `infra/`**, consolidated onto ONE project,
  **`novel-experience-c405f`** (same project as Firebase Hosting). Live: Cloud Run `novel-api`/
  `novel-worker`, Artifact Registry `novel-images`, one always-on Cloud SQL instance
  `novel-pg` (`db-f1-micro`, **public IP / no authorized networks / TLS-only — access only via the
  IAM-authenticated Cloud SQL Auth Proxy**, no VPC), a dedicated Cloud Run runtime SA
  `novel-prod-run-sa` (`secretAccessor` + `cloudsql.client`), GitHub-Actions IAM SA +
  **WIF (Workload Identity Federation)** trusting only `thomascortebeeck-novel/novel-experience-new`.
  Runtime secrets are NAMED and out-of-band (not Terraform-managed), injected by
  `deploy.yml`: `database-url`, `worker-shared-secret`, `whatsapp-app-secret`,
  `whatsapp-verify-token`, `whatsapp-api-token`, `whatsapp-phone-id`, `resend-webhook-secret`,
  `unsubscribe-secret`, `resend-api-key`. GitHub secrets (prod deploy): `GCP_PROJECT_ID_PROD`,
  `GCP_REGION_PROD`, `WIF_PROVIDER_PROD`, `WIF_SERVICE_ACCOUNT_PROD` + a `production` Environment
  (the required-reviewer rule needs a paid GitHub plan — NOT set; the manual `workflow_dispatch`-only
  trigger is the human gate). Full provisioning/cutover sequence: `infra/README.md`.
  - **CUTOVER EXECUTED 2026-07-12 — prod infra is LIVE.** `novel-pg` RUNNABLE + `schema.sql` applied
    (58 tables); **10 Secret Manager secrets** set (the 9 above + `fcm-service-account` = Firebase
    Admin SA key for FCM web push); `api.novel-experience.com` Cloud Run domain mapping created (DNS
    `CNAME api → ghs.googlehosted.com` added; managed TLS provisioning); Cloud Scheduler
    `dayof-sweep` + `dispatch` + `dispatch-push` all live; WIF + both SAs + the 4 `*_PROD` GitHub
    secrets + `production` env set; `novel-experience.com` Search-Console-verified. Terraform state
    lives LOCALLY at `infra/terraform.tfstate` (gitignored, operator machine) — no GCS backend yet.
  - **GO-LIVE COMPLETE 2026-07-12.** All 3 deploy jobs green (api + worker → Cloud Run, web →
    Firebase Hosting); `app.novel-experience.com` + API live and functional (verified web / `/livez` /
    `/sitemap.xml` / `/browse` all 200). Trigger a prod deploy with
    `gh workflow run Deploy --repo thomascortebeeck-novel/novel-experience-new --ref develop -f environment=prod`
    (admin-only per hard rails). Two things had to be fixed first: GitHub Actions **billing** (a $0
    Actions spending limit blocked all jobs), and the CI SA needed **`roles/firebasehosting.admin`**
    (else `firebase deploy` 403s) — now in `infra/main.tf`.
  - **CRITICAL web-build gotcha (cost several debug cycles).** The SPA needs the FULL set of
    build-time `VITE_` vars, and #41's deploy rewrite dropped most → the live frontend silently pointed
    at `localhost:3000` and had no Firebase auth. `deploy.yml`'s **Build web** step MUST pass:
    `VITE_API_BASE_URL` (currently the stable Cloud Run URL `https://novel-api-76bcmmaxva-ew.a.run.app`;
    unset → localhost fallback → dead API); the Firebase web config —
    `VITE_FIREBASE_API_KEY` (repo **secret**, the `AIza…` key, else GitHub push-protection blocks the
    commit), `VITE_FIREBASE_AUTH_DOMAIN=novel-experience-c405f.firebaseapp.com`,
    `_PROJECT_ID=novel-experience-c405f`, `_STORAGE_BUCKET=novel-experience-c405f.firebasestorage.app`,
    `_MESSAGING_SENDER_ID=462692375085`, `_APP_ID=1:462692375085:web:6b6158d9960fe692bb36a4` (without
    these `isFirebaseConfigured=false` → login dead); `VITE_GTM_ID=GTM-PG93XKCC` +
    `VITE_FIREBASE_VAPID_KEY` (repo secret, public web-push cert) + `VITE_SITE_URL`. Every `VITE_`
    change is build-time inlined → needs a manual redeploy. Retrieve the (public) Firebase web config:
    `curl -H "Authorization: Bearer $(gcloud auth print-access-token)" -H "x-goog-user-project: novel-experience-c405f" https://firebase.googleapis.com/v1beta1/projects/novel-experience-c405f/webApps/-/config`
    (needs `firebase.googleapis.com` enabled + `gcloud auth application-default set-quota-project novel-experience-c405f`).
  - **Gotchas found live:** (a) `themed_experiences` stores its NL copy in `description` (NOT
    `description_nl` like the taxonomy tables) — `sitemap.ts` uses `ELIGIBLE_THEME` for it. (b) GTM is
    **consent-gated** (`gtm.ts` injects `gtm.js` only after advertising opt-in) — the GTM console's
    static-snippet install check always reads "not installed"; verify via GA4 Realtime. (c) `/healthz`
    can be hijacked by corporate TLS proxies → use `/livez`. **Optional polish:** the
    `api.novel-experience.com` CNAME (`→ ghs.googlehosted.com`) isn't added yet — add it, then switch
    `VITE_API_BASE_URL` to the custom domain.
  **Dev is local-only** (Podman Postgres) — there is no cloud dev tier or dev project anymore.
  **Safety split**: the AI may read prod (`pnpm db:pull-prod`, `pnpm db:migrate-prod` — additive
  schema only) but prod writes (`pnpm db:push-prod`) and any teardown are **operator-only**,
  gated behind `NOVEL_OPERATOR=1` + an interactive TTY. Full cutover runbook (provisioning →
  data migration → deploy/DNS → legacy teardown) and the complete named-secret list:
  **`infra/README.md`**. Terraform apply is human-gated (`terraform apply`, no `-var env=dev`
  two-project split anymore — single `project_id=novel-experience-c405f`). Terraform via winget
  (binary under `~/AppData/Local/Microsoft/WinGet/Packages/Hashicorp.Terraform_*/terraform.exe`,
  NOT on the default PATH). ADC gotcha:
  `gcloud auth application-default set-quota-project novel-experience-c405f`.
  The legacy two-project resources (`novel-exp-dev`, `novel-exp-prod`) are being decommissioned
  (cutover Phase 4, `infra/README.md`) — do not provision anything new against them.

## GitHub Actions CI status (as of 2026-07-08)
- All six workflows green on `develop` (CI · E2E ~11 min · Integration · Lighthouse ·
  Stress · Deploy). Triggers: `pull_request` covers branches; `push` fires only on
  develop/main (cost — see gotcha 8c in "What connects/matters"); every workflow has
  `concurrency` auto-cancel, so superseded develop runs showing "cancelled" is normal.
- ⚠️ **If every job dies in ~4s with 0 steps**, it's not the code: check the run
  annotation — "recent account payments have failed or your spending limit needs to
  be increased" = fix in GitHub Settings → Billing & plans, then re-run (seen 2026-07-08).
- **Deploy** — WIF auth, Firebase CLI for web, `docker build/push` + Cloud Run for
  api/worker; Dockerfiles use **`pnpm --filter <pkg> deploy --prod /deploy`** (see
  gotcha #8 below).

## Live IDs
Paperclip company **Novel Experience** `24525126-43a6-4e38-9692-0b950d12ca82` ·
CEO `c82eaba8-08df-463c-a596-8700ecdcf2ab` · builders Frontend/Backend/Worker/Data/QA/DevOps/Security.

## Runtime machinery is gitignored
`paperclip/{orchestrator,supervise,autonomy,builder,bootstrap-build,start-server,ceo,ceo-plan,ceo-inspect}.mjs`,
`.build.lock`, logs, `.paperclip/`, `.env` are local-only — never part of a product PR.
Product code the agents write (e.g. `apps/web/src/lib/useBookingStatus.ts`) IS tracked.

## Vite Firebase config (don't reship the unconfigured-bundle bug)
Vite's `envDir` is `apps/web`, which has NO `.env`, so it never reads the
monorepo-root `.env` — a plain build/dev runs **auth-disabled** unless the keys are
in an `apps/web/.env.*.local` (gitignored via `.env.*.local`). Two such files mirror
the root `VITE_*` keys: **`.env.production.local`** (baked by `pnpm --filter @novel/web
build`) and **`.env.development.local`** (loaded by `pnpm --filter @novel/web dev`).
Neither loads under `--mode e2e` (that uses `.env.e2e`). If `ceo-inspect` ever logs
"Firebase not configured" again, one of these is missing — regenerate from root `.env`.

## Build quality gates (mandatory for every builder ticket)

Every feature ticket the builder closes MUST include:

1. **Verify step** — `pnpm verify` (lint + typecheck + unit tests) must stay green. This is already gated in `autonomy.mjs`. Builders must NOT mark a ticket done if verify fails.
2. **Playwright E2E test** — every user-facing feature gets at least one Playwright test covering the happy path (add to `apps/web/e2e/`). UI changes must not break the existing visual snapshot suite.
3. **Stress / load test** — any new API endpoint or booking-flow change must include a [k6](https://k6.io/) stress test in `services/api/k6/` (or `__tests__/stress/`). Minimum: 50 VUs × 30 s, p95 latency < 500 ms, error rate < 1%. The builder writes the k6 script; a human runs it before prod merge.

Builder prompt in `builder.mjs` must remind agents of these three gates explicitly.

**How each gate is enforced (don't regress this):** (1) `pnpm verify` is the hard
gate — `builder.mjs` only advances a ticket to `in_review` when it's green, and CI
re-runs it (`ci.yml`). (2) Playwright runs as a **blocking** CI gate (`e2e.yml` →
`test:e2e`) — it catches regressions; coverage of NEW features is flagged, see next.
(3) k6 runs in CI via `stress.yml` against a booted API on a throwaway Postgres —
a no-op until a real (non-`template.js`) script exists, then enforcing. **Coverage
flag:** `builder.mjs` compares file mtimes around the build and, when product
source changed without a matching e2e/k6 test, prepends `⚠️ DoD GAP` to the ticket
comment (advisory — never blocks the loop, so a flaky test can't wedge autonomy).
The human reviewer resolves DoD-GAP-flagged tickets before merge. k6 template +
runner: `services/api/k6/template.js` (hits the real `/healthz`, NOT `/health`).

## WAT scheme (Nate Herk — mandatory for every agent interaction)

Before writing ANY code or making a plan, every agent (builder, CEO, inspect) MUST internally answer:

**W — What is the actual problem?**
State the root cause in one sentence. Not the symptom, not the ticket title — the underlying reason this needs to change.

**A — What are ALL the options?**
List at least 3 approaches (including "do nothing"). For each: pros, cons, effort, risk. No straw men.

**T — What is the best Trade-off?**
Pick one option and justify it against the others. Call out the main risk and how it's mitigated.

Only after WAT is answered does the agent write code. This prevents: tunnelling on the first solution, gold-plating, and building the wrong thing confidently.

Wire into `builder.mjs` system prompt so every builder call begins with WAT before touching files.
