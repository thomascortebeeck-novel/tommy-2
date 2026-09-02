# CLAUDE.md — luwte

Project instructions for Claude Code. Read before doing anything in this repo.

## What this is

**luwte** — a shared logbook and daily structure for someone recovering from
psychosis and depression, their family, and their care team. Dutch-first,
Belgium. Web app (PWA) in v1; Android after the pilot.

**The product principle, from which everything else follows:**

> luwte is a logbook and a nudge, not a doctor.

Source documents, both binding:

- [docs/PRD.md](docs/PRD.md) — what to build and why
- [docs/BRAND.md](docs/BRAND.md) — **read before writing any UI or copy**
- [PLAN.md](PLAN.md) — phase roadmap and decision log
- [docs/superpowers/plans/](docs/superpowers/plans/) — per-phase implementation plans
- [docs/BRAND-QA.md](docs/BRAND-QA.md) — the checklist every screen passes before it is done
- [docs/HOW-IT-WORKS.md](docs/HOW-IT-WORKS.md) — the whole system in plain language: roles,
  user stories, pages, data, permissions, architecture. Keep it current when
  behaviour changes; it is the document a non-engineer reads.

## Working rules

1. **Keep this file current.** After any change that alters architecture,
   adds a dependency, changes a rule, or completes a phase, update the
   Changelog at the bottom and the relevant section here. Do this as the last
   step of the work, in the same commit. A change nobody recorded is a change
   the next session repeats.
2. **Use the terminal directly for project setup.** PowerShell is available
   and you should drive it — Firebase CLI, gcloud, npm, git, project
   creation, auth flows. Do not hand the user a list of commands to run when
   you can run them yourself. Interactive browser-based logins
   (`firebase login`, `gcloud auth login`) are started by you; the user only
   completes the browser step.
3. **Never merge to GitHub.** The AI may push branches (with per-push
   approval) and open pull requests. Merging is a human action, performed by
   the human in the GitHub UI. The only exception is an explicit, in-the-moment
   instruction from Thomas to merge. No `gh pr merge`, no direct push to
   `main`, no releases.
4. **Every push needs explicit approval**, including dev branches. Ask, wait,
   then push.
5. **Never send email.** Any email flow is configured and triggered by a human.
6. **Ask before deleting data.** Firestore deletes, collection wipes,
   destructive migrations — every time.
7. **BRAND.md is not decoration.** Its rules are enforced by tests
   (`packages/core/src/copy-lint.ts`). If a rule blocks you, the copy is
   wrong, not the rule.
8. **Tests before implementation** for security rules, Cloud Functions,
   date/timezone logic, and copy. UI gets a smoke test plus the brand QA pass.

## Stack and repository

TypeScript end to end, pnpm workspaces + Turborepo, Node 20+. **No JVM in the
build or the runtime.**

```
apps/web/         the whole app — patient, supporter and clinician
packages/core/    types, i18n dictionaries, copy-lint — no React, no Firebase
packages/ui/      design tokens, primitives, windline, chart — no Firebase
functions/        Cloud Functions gen2 — written, never deployed
firestore/        rules, indexes, rules tests
docs/             PRD, BRAND, QA checklist, plain-language guide, per-phase plans
scripts/          emulators.mjs (the Windows AF_UNIX wrapper), make-admin.mjs
```

**There is no `apps/console`.** PLAN.md called for one; the console is routes
under `/console` in `apps/web` instead (D19). See "The console lives in
`apps/web`" below before creating a second app.

Remote: `https://github.com/thomascortebeeck-novel/luwte.git`

### Java is needed for the emulators, not for the code

The Firebase Emulator Suite ships as Java binaries — Firestore, Auth, Pub/Sub
and Storage emulators are all JVM processes, so `firebase emulators:start`
needs a JRE regardless of the codebase language. JDK 21 is installed at
`C:\Program Files\Microsoft\jdk-21.0.12.8-hotspot`.

The other Novel repos never need this because they keep data in Postgres and
use Firebase only for auth and FCM.

**Always start the emulators with `pnpm emulators`, never `firebase
emulators:start`.** Java's NIO selector needs an AF_UNIX socket in the system
temp directory, and on this machine AF_UNIX `connect` inside
`%LOCALAPPDATA%\Temp` fails with "Invalid argument" — `bind` succeeds,
`connect` does not — so the emulator dies with "failed to create a child
event loop". `scripts/emulators.mjs` redirects the socket to a repo-local
`.emulator-tmp/`. Not a JDK version issue: 17 and 21 fail identically and
both work once redirected.

Note the `TEMP` seen inside Claude Code's shell is the 8.3 short form
(`C:\Users\THOMAS~1\...`) while the real user variable is the long path. Both
fail here, so the wrapper is needed either way.

**If a run is killed, its Java grandchildren can survive and hold the ports.**
The wrapper kills the whole tree on exit, and does it with `spawnSync` — an
async spawn inside a `process.on('exit')` handler is scheduled and then never
runs, which is how the emulators kept surviving a normal stop.

**A force-kill of the wrapper still orphans them**, and no handler code can
fix that: `taskkill /F` on the parent runs no handlers at all. `Ctrl-C` and
`emulators:exec` clean up properly; killing the process from outside does
not. That is why the wrapper now names the pid holding each port on startup
rather than letting Firebase say only "port taken". It kills nothing itself —
a held port may be an emulator someone is running on purpose.

Two things that waste time if you forget them: **Java is not on PATH** in this
shell, so prefix with
`export PATH="/c/Program Files/Microsoft/jdk-21.0.12.8-hotspot/bin:$PATH"`.
And **piping `pnpm emulators` into `head`** closes the pipe early, kills the
wrapper before its cleanup runs, and orphans Java — redirect to a file and
grep that instead.

### Firestore, decided 2026-08-04 — do not relitigate

The other Novel repos are Postgres + Express on Cloud Run, with Firebase for
auth and push only. luwte deliberately diverges and follows the PRD's
Firestore design. Thomas confirmed this after being shown the trade-off.

Why: PRD 5.3 makes the circle document the access control list, with security
rules resolving every read through it, and PRD 5.6 needs offline-first writes
for the check-in. Firestore is genuinely good at both, and it removes an API
tier from a solo part-time build.

The cost is real and accepted: security rules are their own skill, and this
is not the stack with the most muscle memory behind it.

### Firebase projects

| Alias | Project ID | Use |
|---|---|---|
| — | `demo-luwte` | **local development.** Not a real project; emulator-only by the `demo-` prefix. |
| `dev` | `luwte-dev` | deployed staging only. Not used by local work. |
| `prod` | `luwte-prod` | real family data. Blaze enabled. |

**Local work uses none of the real projects.** Developing against the database
holding a real person's health records is not acceptable, and `demo-luwte`
makes it impossible rather than merely discouraged.

## Commands

```bash
pnpm install       # once, after corepack enable
pnpm emulators     # Firebase emulators — run alongside pnpm dev
pnpm dev           # apps/web on localhost:5173
pnpm verify        # the full gate: lint, typecheck, test, build
pnpm test:rules    # the access-control matrix, against a real emulator
pnpm test          # vitest, whole workspace
pnpm typecheck     # tsc, strict, whole repo
pnpm lint          # eslint
pnpm build         # turbo run build

node scripts/make-admin.mjs <uid>   # the one thing no screen can do

```

`pnpm test:rules` is **not** part of `pnpm verify`, because it needs Java and
an emulator. CI runs both. Run it yourself after touching
`firestore/firestore.rules` — that file is the access-control design, and a
mistake there is the most expensive kind in this product.

`lint`, `typecheck` and `test` run once at the root, not per package: one
ESLint config, one tsconfig, one Vitest config over `{apps,packages}/*/src`.
Turborepo orchestrates `build` and `dev` only; there is one app, so per-package
tasks would be ceremony.

## Non-negotiables that are easy to break by accident

- **No streaks, points, badges, milestones, or achievements. Ever.**
- **Reactions are warm only** — heart, applause, proud, and nothing else. The
  rules refuse any other type, so it survives the app being bypassed. Adding
  a cold one is not a feature request, it is a change to what this product is.
  They are **icons with the word as the accessible name**, and "trots" is a
  sparkle rather than a star or a medal: a star is the rating glyph and a
  medal is a badge, and an icon can smuggle in gamification where the copy
  never would.
- **A dose is never *pushed*.** No post, no notification, no trace in the feed.
  `shouldPostCompletion` refuses anything without an activity id, so this holds
  where the decision is made rather than in every caller. A feed item for every
  pill turns adherence into a performance for the family, and that — not the
  reading — was always the harm.
- **Anyone the person chooses may be granted medication or doses** (D29, built
  2026-08-05). This reverses the old rule that only a clinician could see
  either. The old argument was good — a permission that is never offered
  cannot be granted by mistake on a bad day — and *the person is in full
  control* is the deeper principle. **Three things carry the weight the ban
  used to:** they are two permissions, not one (`medication` is what is
  prescribed, `doses` is whether it was taken); a dose still never reaches the
  feed; and turning either on shows a confirmation naming the person and what
  it means, then writes to a log at `/circle/log` that only they can read.
  Narrowing stays instant and silent — asking somebody whether they are sure
  they want to stop sharing is the app arguing with them about their own
  decision.
- **A nurse reads medication if granted, and never prescribes** (D30, built
  2026-08-05). `isPrescriber` requires `role == 'clinician'`, so that half
  needed no code. Two halves did. **A nurse card requires admin verification
  like a clinician card** — without that, D23 is bypassed by calling somebody
  a nurse. And **verification records *which*** (`careRole`, derived from the
  discipline), so a verified nurse cannot then be named a clinician and
  inherit prescribing. The admin decides what kind of professional; the
  patient decides whose; neither decides the other's half.
- **A nurse still suggests rather than places.** "A supporter may offer, never
  place" is the resolution of the central tension of this product and does not
  bend for a job title. "Suggest a week" needed no new concept: a *recurring*
  suggestion is one offer accepted with one tap that then lands on every day
  it names.
- **luwte may carry a conclusion somebody else is licensed to draw, and may
  never draw one.** Under EU MDR it is *intended purpose* that makes software a
  medical device. Relaying a CE-marked device's own result, attributed to it,
  is a conduit (MDCG 2019-11: storage and communication without modifying the
  data). Generating an alert, or saying "you may be relapsing", is clinical
  monitoring — Class IIa, notified body, not survivable here. No predictor, no
  interpretation in luwte's own voice, ever.
- **No red, no green-as-good, no traffic-light coding.** There is no bad score.
- **No bold text.** Weights 400 and 500 only.
- **`--zeeglas` is the person's own data. `--amber` is where another human has
  been.** Never mix them. Never use amber for a system message. **In light
  mode amber is a border colour, never a text colour** — 3.82:1 clears the
  3:1 floor for a mark and fails the 4.5:1 floor for text. `contrast.test.ts`
  asserts both halves.
- **A colour used as text is a different pairing from the same colour used as
  a fill.** `--on-self` was added because light `--diep-l` on `--zeeglas-l` is
  4.20:1; contrast is symmetric, so `--zeeglas-l` *as text* fails identically,
  and the calendar drew "today" that way from Phase 5 until 2026-08-05. Use
  **`--self-text`** for text and `--self` for fills, borders and strokes.
- **`--line` is decoration; `--edge` is a control.** A hairline between
  sections may be 1.2:1. The border of a field, the ring of an unticked dose,
  an unselected dot on a scale and a progress pip may not — WCAG 1.4.11 asks
  3:1 because each carries information. `--line` for the first, `--edge` for
  the second, and a test asserts `--line` stays too faint to be mistaken for
  the second.
- **`contrast.test.ts` enumerates rather than remembers.** Every token × both
  surfaces × both themes, plus a guard that reads every stylesheet and fails
  on any colour token the file does not cover. Both AA failures found so far
  were the same mistake — a stylesheet started using a colour and nobody added
  the pairing — so a new token now fails at the moment the CSS is written.
  Adding one means deciding its floor and putting it in `TEXT_TOKENS` or
  `MARK_TOKENS`.
- **No comma before `en` or `of` in Dutch.** Copy-lint refuses it. Every comma
  the app genuinely needs — `Mis je ze, dan gebeurt er niets`, and every list —
  is untouched, which is why the rule is that narrow.
- **Sans for everything the app says; serif only for what a person wrote.**
- **No exclamation marks. No emoji in system copy. `je`, never `u`.**
- **On a missed day, say nothing.** No catch-up prompt, no visible gap.
- **Never chase.** One notification per event, maximum three categories a day.
- **No photographs of people.** No mascots, no growth metaphors.
- **Firebase Analytics stays disabled.** No third-party analytics.
- Health data is GDPR Art. 9 special category. EU regions only
  (`eur3` / `europe-west1`).

## Current state

**Phases 0 to 7 complete, and 9.** A family can be invited and the
permissions changed; the psychiatrist is verified by a person and can open a
patient and change what is prescribed; the calendar takes suggestions that
never place themselves; finishing something planned shares it to the circle,
who can only answer warmly.

**738 unit tests plus 547 security-rules tests.** `pnpm verify` green.

The product produces the thing that changes an appointment: a chart with
medication changes as vertical rules, adherence as a count, and the person's
own diary lines, printable to A4.

The phases were built **0–4, 6.2, 7, 5, 6.3, 9** rather than in order, because
Thomas wanted the psychiatrist's in-app overview early and that needs the
circle, and because Phase 9 turned up two defects worth fixing before a pilot.

Every screen, by who it is for:

| For | Screens |
|---|---|
| Everyone | sign-in and sign-up (**password or Google**), onboarding (**three branches — see below**), consent (Art. 9 *or* confidentiality), crisis |
| The patient | Today (windline, **the check-in itself from the chosen hour**, medication with "iets anders genomen?", activities, practices), check-in with the weekly akathisia screen and the hopelessness path, medication with "ask for a change" and "weer zelf beheren", the calendar and its suggestions tray, Overview and the diary archive, the printable report, the feed, settings (**including the light/dark switch**), the circle screens, `/dokter` to add a doctor by code **or by name**, `/plan` — **the six-step safety plan**, one page |
| A supporter | `/following` — who shares with them, their feed, their calendar, and a suggest form |
| A clinician | `/console` — the verification application when unverified, otherwise their connection code, patient list, per-patient overview, medication editor, and the approve/decline of what a patient asked for |
| An admin | `/admin` — the clinician verification queue. The **only** screen that writes `clinicians/` |
| Nobody, but useful | `/styleguide` |

**Next:** Phase 8 — hardening, the accessibility pass, GDPR export and
deletion, and the family pilot. Phase 10 is the thirteen features Thomas
asked for; the plan and its priority order are in
[docs/superpowers/plans/2026-08-05-phase-10-thirteen-features.md](docs/superpowers/plans/2026-08-05-phase-10-thirteen-features.md).
**All thirteen now have their data layer.** Feature 11, the watch data, was
never blocked — see "Watch data comes through the phone, not through Garmin"
below — and its model, rules, consent item, platform seam and import are built.
**Only the Android shell that calls them is missing**, and only because no
Android SDK is installed here.

**Now: Phase 8 — Milestone B.** The plan is
[docs/superpowers/plans/2026-08-05-phase-8-and-android.md](docs/superpowers/plans/2026-08-05-phase-8-and-android.md),
which also covers the Android app.

Done: **the accessibility pass** (P8.1), **GDPR export and erasure** (P8.2),
**the full rules matrix** (P8.3), **the error-handling sweep** (P8.4), the
paperwork as [docs/GDPR.md](docs/GDPR.md) (P8.5), **the Stanley–Brown safety
plan** — six sections on one page, replacing the single warning-signs list —
**the person's own crisis contacts**, and **supporter guidance on
`/following`**. All of
[docs/superpowers/plans/2026-08-06-safety-plan-supporters-and-hardening.md](docs/superpowers/plans/2026-08-06-safety-plan-supporters-and-hardening.md)
has landed.

**Still open: the family pilot (P8.6), and it is the only thing left.** Its
readiness audit is done and its three blockers are fixed — see the changelog
and [.superpowers/sdd/pilot-readiness-audit.md](.superpowers/sdd/pilot-readiness-audit.md).
**What remains is not code.** `deploy.yml` is not on `main`, so no deploy has
ever run and `workflow_dispatch` does not yet appear in the Actions UI:
merging lands the workflow and fires the first dev deploy, prod is a second,
approved dispatch after that, and then the app goes onto real phones.
One thing P8.1 could not do here: a **real
screen-reader pass in Dutch** needs NVDA or VoiceOver driven by a person.
Accessible names, tab order and focus are verified; how it *sounds* is not. **Exit is v1 live, and then the PRD's own rule applies — stop, and two
months of real use before building anything else.**

**Prod is live and empty on purpose.** Nobody signs in until the pilot, and the
pilot needed P8.2 to exist first — which it now does.

### Watch data comes through the phone, not through Garmin

This file previously said feature 11 needed Garmin's enterprise approval, a
server and Blaze. All three are true of **Garmin's cloud Health API**, and
that is the wrong way in.

**Garmin Connect for Android writes to Health Connect** — steps, resting heart
rate and aggregated sleep, one-way, which is the direction luwte needs. Health
Connect is an **on-device** API, so there is no Garmin agreement, no OAuth
client secret, no webhook, no server and **no Blaze**: the app reads locally
and writes to Firestore as the patient, through the rules that already exist.
It also works with any watch that writes there — Fitbit, Samsung, Oura — so
building against Garmin's API would have bought a Garmin-only feature at the
price of a backend.

What is genuinely lost: **ECG is not a Health Connect data type**, nor are
Body Battery or Stress, so the ECG piece would still need Garmin's own API and
is deliberately deferred. HRV support is ambiguous and must be tested on a
real device rather than designed around. And the gate moves rather than
vanishes — Google Play wants a Health apps declaration with a per-data-type
justification and a public privacy policy.

Everything already decided still holds, because none of it was about the
transport: the patient decides who sees it (Art. 15), resting heart rate is
stored and not charted by default, it needs its own consent item, and luwte
may carry a conclusion somebody else is licensed to draw and may never draw
one.

Nothing needs a Firebase project. `pnpm emulators` plus `pnpm dev` is the
whole setup.

### A build with no `.env.production` is a blank white screen

`pnpm build` reads `apps/web/.env.production`, which is **not in the
repository** — the values differ per project and CI supplies them. Miss it and
Vite substitutes `undefined` for every `VITE_FIREBASE_*`, **the build still
succeeds**, and Firebase throws while its modules are evaluating — before any
React error boundary exists to catch it. The deployed result is nothing at all.

For this app that is the worst failure there is: somebody opens luwte to write
down how their day went and gets a white page, with no way to tell whether it
is them, their phone, or us. Three things now stand between that and a person:

- `client.ts` names the missing variables rather than letting the SDK fail
  somewhere deep.
- `index.html` carries fallback markup **inside `#root`**, which React replaces
  the instant it mounts and which stays put when it never does — in both
  languages, with the crisis link still working. It is plain markup and not a
  script, because the CSP is `script-src 'self'` and would block one.
- The deploy workflow greps the built bundle for the project id, so a
  misconfigured deploy fails in CI instead of on somebody's phone.

`.env.development` exists and is used by `pnpm dev`, which is why this never
shows up locally.

### Deploying

`.github/workflows/deploy.yml`, and [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for
what exists in each project. **dev deploys itself when something reaches
`main`** — the merge was the human decision and this only follows it. **prod is
`workflow_dispatch` only**, and the `production` environment now **carries a
required reviewer**: `luwte-prod` holds one family's health records and a deploy
nobody chose is not acceptable there. That is the standing rule, not a
preference.

**CI holds no key.** Deploys authenticate by Workload Identity Federation, so
GitHub presents a token that expires in an hour and no credential to Google
exists anywhere. Two conditions must hold, and the second does real work:
`assertion.repository` pins the trust to this repository — without it a
federation provider trusts *every* workflow on GitHub, which is how this is
usually got wrong — and `assertion.environment == 'production'` means **the prod
identity can only be assumed by a job GitHub has already made somebody
approve**. "Prod deploys are admin-only" is therefore enforced by Google IAM
rather than by everyone remembering it.

**The deployer cannot read health data.** Hosting, rules and indexes only — no
`datastore.owner`, no `datastore.user`. A compromised CI run could serve a bad
build and still could not read one check-in.

Rules and indexes ship **with** the app and before it — better for the database
to be stricter than the app for a moment than looser. Hosting is free on Spark,
so `luwte-dev` still needs no billing.

**A Firestore database's location is permanent.** Both are `eur3` per PRD §4;
prod additionally has delete protection. Changing either means export, delete
and re-import.

**The hosting emulator applies no custom headers at all**, so the CSP cannot be
tested through `pnpm emulators`. It was verified by serving the real build with
the real header from a static server; `connect-src` still needs confirming
against a real deploy, because a local build talks to emulators where a
deployed one talks to googleapis.com.

### Local development touches no Firebase project at all

The dev config uses the project id **`demo-luwte`**. Firebase treats any
`demo-` prefixed id as emulator-only: the SDKs and the emulator suite both
refuse to contact live Google services for it. A missing or mistyped
`VITE_USE_EMULATORS` therefore fails loudly instead of silently writing to a
database holding a real person's health records.

Consequence worth knowing: **clone the repo, `pnpm emulators`, `pnpm dev`, and
everything works.** No Firebase project, no login, no billing.

`luwte-dev` is now only useful as a deployed staging target — somewhere to try
a real build that is not the project holding real family data. It is free on
Spark and nothing breaks if it is deleted; local work does not use it.

### Nothing in development needs billing. Keep it that way.

The emulator suite covers auth, firestore, functions, pubsub, hosting and the
UI — all local, all free. The app makes **no callable function calls and uses
no Cloud Storage**, so there is no deployed service it depends on.

The report is printed by the browser rather than rendered by a Cloud Function
(D16), which removed the last thing that would have required Blaze on dev.
Before adding anything that needs billing, check whether it can be done on the
device instead — for Article 9 data that is usually the better answer anyway.

### Cloud Functions, and why Blaze is not needed to build them

`functions/` holds `sendCheckinReminder` (PRD 5.4) and `onPostCreate`. Both
are **written, bundled and verified loading in the emulator, but never
deployed** — Thomas decided on 2026-08-04 not to put Blaze on `luwte-dev`.

**Neither is on the critical path.** The app works with no functions at all:
the reminder is a nudge and the notification is a courtesy. Nothing a person
does depends on either firing.

**The Functions emulator does not need billing.** Blaze is only required to
deploy. So functions are developed and exercised locally as normal; the only
thing missing is a live schedule, which no amount of local work would prove
anyway.

`@luwte/core` is bundled into the function with esbuild rather than resolved
as a workspace dependency, because pnpm symlinks do not survive the deploy
upload. `functions/lib/` is generated — never edit it, never commit it.

**The decision of whom to disturb never lives in a function.** It is a pure,
tested function in core and the Cloud Function is plumbing around it —
`reminders.ts` for the daily nudge, `whoToNotify` in `feed.ts` for a post.
Follow that shape for anything new. `remindedOn` is what makes "never chase"
true rather than aspirational: without it an hourly job would fire every hour
until midnight.

For a post, **both sides must agree and the patient is asked first**: their
`feed` grant governs, and the supporter's own preference can only narrow it.

### Verified against the emulators, 2026-08-04

- Auth holds `email` and auth machinery only — no custom claims, and nothing
  clinical. PRD 5.5 option 1 holds in practice. **One qualification since
  Google sign-in landed:** a Google account's profile *does* arrive with
  `displayName` and `photoURL` attached to the Firebase user, and luwte
  **never reads either**. The name the app uses is the one typed in
  onboarding, and there are no photographs anywhere in this product. Do not
  start reading them because they happen to be there.
- The consent record stores version, grants, locale, `grantedAt` and a null
  `withdrawnAt`, keyed by version so re-consenting to the same version
  cannot silently duplicate.
- Nothing is pre-ticked on the consent screen and the action stays disabled
  until both required items are granted.

### Navigation is a tab bar on a phone and a top row on a desktop

Until 2026-08-06 there was **no persistent navigation at all**. Today ended in
a stack of five full-width buttons and every other screen carried a single
"Vandaag" to get back, so moving from the calendar to the feed meant going home
first. `AppNav` replaced that with five destinations — Vandaag, agenda,
gedeeld, overzicht, instellingen — and Today's footer went back to one action.

**One component, one render.** It lives in the header in the DOM, which is
where a navigation landmark belongs, and CSS places it: `position: fixed` along
the bottom below 768px, back in the flow of the top bar above it. Duplicating
the markup per breakpoint is how two navigations drift apart.

`--nav-height` is a token because `Screen` reserves room for the bar in its
own padding. Doing that per screen would hide exactly one control on whichever
screen somebody forgot, and nobody would notice which.

**Icons only on the phone, and the word is still in the DOM.** Thomas asked
for the labels off the tab bar; they are visually hidden rather than deleted,
because a link with no accessible name is announced as "link" and nothing
else, which would leave the whole bar unusable with a screen reader. Above
768px they come back on screen, where there is room. If a sixth destination is
ever added, reconsider — five glyphs is near the limit of what is recognisable
without words, and concentration is the thing this app cannot assume.

The current tab is marked by full-strength text *and* a rule above it — never
colour alone (WCAG 1.4.1), the same reason there is no traffic-light coding
anywhere. The active state is `--text` rather than an accent: `--self` means
the person's own data and `--human` means somebody else was here, and which
tab you are on is neither.

**Google's button is Google's**, unaltered four-colour mark and all. It is the
one place a colour outside the palette appears, and it appears because people
recognise that control rather than read it. The container stays luwte's, so it
does not shout over the primary action beside it.

### Two ways in, and the screen never says whether an address has an account

**A password, or a Google account.** The emailed sign-in link was removed
(2026-08-06, Thomas): it asked somebody who is unwell to leave the app, find a
mail client and come back, and it broke the ways mail links always break —
opened on another device, rewritten by a corporate scanner, expired after an
hour.

**Signing in and creating an account are separate paths.** The old screen
guessed: `signInOrRegister` tried to sign in and created an account when that
failed. Modern Firebase answers a wrong password *and* an unknown address with
the same `auth/invalid-credential`, so mistyping your own password tried to
register you, failed as already-in-use, and reported "signing in didn't work" —
never *your password is wrong*, which was the one fact that would have helped.

**No message reveals whether an address has an account**, and here that is a
health disclosure rather than a security nicety: confirming it tells whoever
asked that a named person keeps a logbook for psychosis and depression, and
anybody can ask from a sign-up form with no password. So an unknown address and
a wrong password give identical wording, registering over an existing address
does not say it exists, and the reset screen says the same thing either way.
`authErrorKey` in core is where that lives, with the tests that hold it.

**Password reset is not optional now.** With a password as the only
address-based way in, forgetting it would otherwise mean losing months of a
person's own record. `resetPassword` deliberately does not throw for an
unknown address, so it cannot be used to enumerate.

Minimum eight characters and **no composition rules** — NIST SP 800-63B;
demanding a symbol produces `Passw0rd!` and a note beside the bed, which is
worse for somebody whose concentration is affected. The requirement is shown
while typing rather than as a rejection afterwards.

### Three people arrive at onboarding, and they need different things said

`users.role` already had the vocabulary — `patient | supporter | clinician` —
and onboarding now branches on it instead of hardcoding `patient` for everyone.
Where the answer is knowable it is **inferred, never asked**: a pending invite
carries the role the patient chose, which is a better answer than anything the
arriving person could tell us. Only someone with no invite is asked, once.

**Asking is safe because choosing grants nothing.** Verification is an admin
write to `clinicians/{uid}` that no client may touch (D20), so "I am a
clinician" changes which screens you see and never what you may read.

Two consequences that are easy to undo by accident:

- **`checkinHour` is written once, by `saveOnboarding`, for the person who was
  actually asked.** `ensureAccount` no longer seeds a default at first sign-in,
  because a default written before anyone knows who this is survives an
  onboarding that deliberately never asked. `isDueForReminder` refuses a
  candidate with no hour rather than picking one — the refusal lives there so
  no caller has to remember that a supporter is not a patient.
- **A supporter's consent is to confidentiality, not to Article 9.** They store
  no health data of their own; they are shown someone else's. The rules accept
  `essential` plus *either* `healthData` or `confidentiality`, and refuse a
  record agreeing to neither. `CONSENT_ITEMS_FOLLOWING` also carries its own
  wording for the two shared items, because the patient's text describes an
  hour this person was never asked for.

Home is not the same place for everyone: the Gate sends a supporter to
`/following` and a clinician to `/console`, and only ever from `/`.

### The circle is the access control list — read this before touching rules

PRD 5.3. Every read of patient data resolves through the reader's entry in
`patients/{pid}/circle/{uid}`. Writes stay self-only: reading how someone felt
is one thing, authoring it is another.

Two exceptions to "self-only", both deliberate and both fenced: a **verified
clinician** writes medication (below), and a **circle member** may react and
comment on a post and may create an activity as `suggested`. Those are the
only places one person authors anything about another.

**The rule that matters most: a circle member can write nothing in `circle/`
at all.** Not "cannot grant themselves more" — cannot touch the document, so
there is no field left to be clever with. A family member must never be able
to widen their own access, and during an episode the temptation is real.

The one exception is redeeming an invite, and it is fenced hard: the entry
must be for yourself, name an invite that is unused, unexpired and belongs to
this patient, and carry **exactly** the role and permissions the patient put
in it. Without that last clause a feed-only invite could be redeemed into a
card that sees everything.

PRD 5.4 puts redemption in a Cloud Function. Doing it in rules keeps the
project billing-free and the database enforces the invariant either way; a
function would additionally guarantee single use under a race, where this
relies on the client transaction. Revisit if invites become more than a family
sharing a link.

**Most of `rules.test.ts` is written as the attacks someone would actually
try**, and named that way. **Add to them rather than trimming them.** If one
starts failing, the question is what broke, not whether the test is too strict.

**`matrix.test.ts` is the complement, and it is generated rather than
remembered.** Every reader × collection × operation cell — six readers, twelve
sub-collections, read/create/update/delete — so a collection nobody wrote a
test for shows as a failing cell instead of as silence. It reads
`PATIENT_SUBCOLLECTIONS` from the source and **fails when a collection exists
there and has no row**, the same guard shape as `contrast.test.ts` and
`erasure.test.ts`; both halves were proved by injection before being trusted.
Two things stay out of it on purpose. **Shape rules** — a date matching its
document id, a required `source` — belong in `rules.test.ts`, because a
generated suite that checks them needs a valid fixture per collection and
becomes a second implementation of the app. And the **three deliberate write
exceptions** (a verified clinician writing medication, a member creating a
`suggested` activity, a member reacting or commenting) are excluded rather than
encoded: a generated suite that quietly reproduces an exception stops being a
check on it.

**On invites, `get` and `list` are split, and the split is the security.**
Naming a code is the capability — that is what a shared link is, so any
signed-in person may read an invite they can name. But a single `allow read`
also permits listing the collection, and a signed-in stranger could then
enumerate every open invite and redeem one belonging to someone else. The
invite would be genuine and every other check would pass. So `list` is the
issuer's alone, which also forces the query to filter on `patientId`. Found
while building the circle screens, when the screen needed to list the
patient's own invites (D17).

**A revoked member cannot rejoin by redeeming again**, because redemption is a
`create` and the document already exists. That is the right fence, but it
means the patient must be able to restore, or revoking by accident locks
someone out for good. Hence "weer toelaten" on the member screen (D18).

### Erasure is a separate path, which is why every other refusal survives

GDPR Art. 15 and Art. 17, both **on the device** — the report set that
precedent (D16) and a Cloud Function would need Blaze to do what the client
already has permission for. Full reasoning in [docs/GDPR.md](docs/GDPR.md).

This database refuses `delete` nearly everywhere **on purpose**, and those
refusals are load-bearing: `changeLog` may only grow because it draws the
vertical rules on the chart a psychiatrist reads. Erasure is not an edit — it
is the record ceasing to exist — but a rule cannot tell the two apart by
looking at one delete. So the person writes **`erasureStartedAt`** onto their
own patient document and `erasing()` is what opens the door. Normal operation
is untouched.

**`erasing()` requires the patient document to exist.** It briefly did not, on
the theory that a missing one proved erasure was under way. Ten rules tests
failed and all were right: **no patient document is the ordinary state before
onboarding finishes**, so the permissive version switched off delete-protection
for anybody who had not got that far. Nothing is lost — the patient document is
removed *after* the subtree it heads, so nothing is ever stranded, and the
recovery is to re-create it, which `create` already allows.

**`PATIENT_SUBCOLLECTIONS` is enumerated, and a test reads `paths.ts` and fails
on anything it does not cover.** Same guard as `contrast.test.ts`, with a worse
failure mode: there it costs an unreadable label, here it costs health data
outliving somebody's request to erase it, with nothing on either side to show
it. It earned its keep the day it was written, failing within a minute of
`health` being added to paths.

Two conflicts are decided rather than left implicit, and both are written down:
a supporter's **comment goes with the post** it hangs on, and a **decided**
verification request is **kept** under Art. 17(3)(e), so a clinician erasing
their account leaves that one document behind.

### Medication ownership — settled

**Whoever the person granted it sees medication** (D29). `canReadMedication`
and `canReadDoses` are two separate gates and neither checks the role: what
governs is the permission the person actually set. The reversal is recorded
above and in the changelog; the tests that asserted the old refusal were
rewritten rather than deleted, so the diff shows what changed and why.

**The permission log is a record, not a control.** Security rules cannot
require that changing a circle document also writes a log entry, so a client
that skipped it would leave no trace — the boundary is the circle document,
which only the patient may write. What the log buys is that "what did I agree
to in March" has an answer that is not memory, which matters most for exactly
the decisions somebody might make on a bad day. It is append-only and
self-only in both directions: it lists everyone, so a member who could read it
would learn what every other member was given.

`medications/**` is writable by the patient **and** by a clinician who passes
all three of: verified by an admin, in this patient's circle with `medication`
granted, and holding `role == 'clinician'` there. Removing any one of the
three opens a hole, and there is a test for each.

`prescribedBy` carries ownership. The patient may never set it — otherwise
they could author provenance and "your doctor set this" would mean nothing —
and once it is set, only that clinician edits the line.

**The patient can always ask.** On a prescribed entry they may write
`pendingChange` and nothing else — `onlyProposes()` requires it to be the sole
changed key, so a request cannot hide a real edit. The prescriber applies or
clears it.

That is how "if a doctor is assigned, they approve" is enforced: **the answer
is `prescribedBy`**, which is already on the document. Rules cannot query the
circle for "is there a clinician somewhere", and a flag on the patient
document saying so would be written by the patient and therefore worth
nothing.

**A prescription outlives the circle entry that authorised it**, so there is a
fourth branch: when the prescriber is gone — no circle entry, or a revoked one
— the patient may clear `prescribedBy` and take the line back. Without it a
single revocation froze a line permanently, and the person locked out was its
owner. `onlyReleases()` keeps a release from carrying a dose change, so it
cannot become a way to edit a prescription nobody will ever see.

The invariant this leaves is narrower than it first reads, and worth stating
honestly: **the patient cannot disown a prescription while that clinician is
still theirs.** They can always revoke and then release — two writes, both
visible. Any stronger promise would be decoration, because the circle is theirs
to change. What actually protects provenance is `logOnlyGrows`.

**The line that must never blur:** *what you are prescribed* is a clinical
decision; *whether you took it* (`doses/**`) is always the patient's own
record. A prescribing clinician can read adherence and cannot write it.

`changeLog` may only grow. Shortening it would erase a dose change that
happened, and those changes are what draw the vertical rules on the chart.

**Verification is a decision a person makes at `/admin`** (D27), not a script
somebody runs. That moved the root of trust rather than removing it:

| Document | Written by |
|---|---|
| `admins/{uid}` | **nobody, from any client** — `scripts/make-admin.mjs`, or the Admin SDK |
| `clinicianRequests/{uid}` | the applicant, for themselves. Applying grants nothing. |
| `clinicians/{uid}` | an admin, signed with their own uid |

**`admins/` is the whole chain.** An admin cannot even make another admin —
there is a test for that, and for self-promotion, and for enumerating who the
admins are. A decided request is kept, never deleted.

**A circle card naming somebody as a clinician requires that they are one.**
`clinicianIsVerified()` gates create *and* update — without the update half,
a supporter card could be edited into a clinician one, which is the same
escalation in two writes. The patient's word decides *whose* clinician someone
is; it cannot decide *that they are one*. Anyone at all can still be a
supporter: verification gates the clinical role and nothing else.

See [docs/CLINICIAN-VERIFICATION.md](docs/CLINICIAN-VERIFICATION.md). Plain
language in [docs/HOW-IT-WORKS.md](docs/HOW-IT-WORKS.md) §3.

### How a patient and their doctor find each other

**There is no public register to search.** RIZIV/INAMI publishes a web form for
humans; there is no open dataset and no API, and healthdata.be is a
research-access platform rather than a directory. So *"search for your doctor"*
can only ever mean searching clinicians who already use luwte, and the copy
says so instead of implying a national lookup and returning nothing.

What the RIZIV number is actually for: it is what the **admin** checks at
`/admin`, and the last three digits are the competency code — which is how a
psychiatrist is distinguished from a doctor in general.

`clinicianDirectory/{code}` — **the document id is the connection code**, which
gives `get`-by-code for free. Admin-written at approval, alongside the
verification it accompanies.

**There are two ways in, and the difference is who agreed to what.** A code was
*handed over*, so entering it connects immediately — the handing over is the
consent. A name found by searching was not, so that path issues an invite
addressed to that clinician and nothing exists until they accept it in their
console. Same mechanism, one extra clause: `forUid` on the invite, checked in
`redeemable()` and again on the claim, so a stranger holding the code can
neither join nor burn it. Widening `list` to the addressee is what gives the
console its inbox without a server or a second collection.

**Doing nothing is the decline**, and there is deliberately no button for it.
The invite lapses after seven days and the person who asked is told nothing —
the same silence a declined activity and a declined medication request get. A
button reporting a refusal would turn that silence into a message.

- `get` for any signed-in person; `list` only where `listed == true`, so an
  unfiltered sweep is **refused rather than quietly filtered** (the D17 lesson
  again) and a clinician who does not want to be searchable is in nobody's
  results while their code still works.
- Kept separate from `clinicians/{uid}`, which is verification state. This one
  is a nameplate — name, discipline, practice. No contact details, no patient
  data. Widening `list` here can never widen anything else.

**The connection code needed no new write path at all.** The patient always
writes their own circle, so the code merely *names* the clinician and the
patient's write is what grants — which is also why "the doctor invites the
patient" collapses into the same flow rather than needing an inverted invite.

### The calendar and the feed — the two places another person reaches in

**A supporter may offer, never place.** They can create an activity only as
`status: 'suggested'` and in their own name; accepting, declining and editing
are the patient's. Suggestions live in their own tray and never touch the
calendar until the person says so. This is PRD 6.3 and it is the resolution of
the central tension of the product — Thomas reconfirmed it on 2026-08-05 when
asking for a family-fillable calendar (D21).

**Declining is silent by rule, not by tact.** A member cannot read a declined
activity at all, so their listing must filter on status or be refused. Nothing
to poll, nothing to infer from silence.

The friction that caused — accepting a walk onto a day just to record having
done it — is solved by **"dit heb ik gedaan"** in the tray, which accepts and
completes in one tap. The calendar is for planning ahead, not for being fed
after the fact.

**One anchor date, two views of it.** The day view is the default and shows
the anchor; the week shows seven days with the anchor in the middle. Moving
shifts the same date by a day or by a week, switching never loses your place,
and tapping a day in the week opens it — so there is one add button in the
product rather than seven. **Deliberately not a time grid**: a column of
labelled empty hours is a visual reproach on a bad day, and most things here
have no time at all. What is worth taking from a calendar app is the
navigation, not the grid.

**The week is stacked at every width, and that is measured rather than
assumed.** Seven columns was built and removed: `Screen` caps at 640px for
reading comfort, so the columns land at 83px and an activity title wraps to
three lines. Widening past the reading measure to fit a grid trades what makes
every other screen legible for a desktop idiom.

**The two-tap question after finishing something now appears the first time,
then every fifth** (`shouldAskRating`). The research says keep *both* halves —
mastery and pleasure come apart, and a walk that gave one without the other is
the distinction worth recording — so what was wrong was the frequency, not the
count. It counts completions rather than answers on purpose: a skip is not met
with the same question tomorrow, because **never chase** covers this too.

**What the person expected is recorded when they plan it**, on the activity
rather than the completion, and shown beside the answer afterwards. Expected
mastery and pleasure predict more than what was obtained, which is the
mechanism the product already claims for itself. A supporter may never write
it — the rules refuse an expectation on a suggestion, and `createActivity`
drops one, because it is later quoted back as the person's own thought.

**Finishing something planned auto-posts it** to whoever was granted `feed`.
`shouldPostCompletion` refuses anything without an activity id, which is what
makes "a dose never posts" true where the decision is made rather than in
every caller. On by default, one tap to turn off.

**Reactions are heart, clap and proud, checked in the rules.** Warm-only is
not a property of the buttons rendered; it survives someone writing straight
to Firestore. Comments cannot be edited after they are read.

### The console lives in `apps/web`, not `apps/console`

PLAN.md called for a separate app. It is routes under `/console` in the same
app instead (D19), because a clinician is a circle member like any other: the
rules already resolve their reads correctly, they sign in with the same auth,
and a person can be a supporter to one patient and a clinician to another. A
second Vite app would have duplicated the shell to express a distinction the
data model does not make.

The console reuses `PatientOverview`, the same component the person sees on
their own Overview. That is deliberate: at an appointment both are looking at
one picture, and two implementations would drift.

**A collection group query is how a clinician finds their patients**, and it
needs `memberUid` on the circle document, because **inside a collection group
match the document-id wildcard is null** — `isSelf(memberUid)` there fails the
whole rule with a null value error. `resource.data` is available; the path
segments after `{path=**}` are not.

### Decisions worth knowing before changing code

- **Dark opens always**, regardless of `prefers-color-scheme` (BRAND 3.2).
- **Dutch opens always**, regardless of browser language. Same asymmetry
  argument: a Dutch speaker who is unwell and lands in English is stuck; an
  English-speaking supporter taps once. Only a remembered, explicit choice
  moves either one.
- `--on-self` exists because light-mode `--diep-l` on `--zeeglas-l` is 4.20:1
  and fails AA. The primary button label is white in light mode.
- `resolveLocale` treats anything not clearly English as Dutch.
- **Check-in dates are keyed in the patient's timezone, not UTC.**
  `packages/core/src/dates.ts`, tested across both DST transitions and the
  ISO week-year boundary. Never use `toISOString().slice(0,10)` for a date
  key — it is UTC and puts a 23:30 Brussels entry on the wrong day.
- The **midnight lock is enforced in the client, not in the rules.** Security
  rules have no timezone support, so they cannot know what "today in
  Brussels" is. The rules enforce the boundary that matters — nobody else can
  read or write — plus `document id == date field`, which is what makes an
  offline write idempotent when it syncs twice.
- The **weekly extra is anchored to the weekday the account was created.**
  If it is missed, it returns next week. The app never chases.
- `sleepHours` is the one check-in field shown as a number. It is a quantity,
  not a rating; BRAND's "never a visible number" governs the subjective
  scales, where a number invites scoring yourself.
- **The daily check-in is three scales and one number, on the circumplex.**
  Valence (`mood`) and arousal (`arousal`) span momentary affect, which is why
  `energy` and `anxiety` are gone: both were arousal, differing only in
  valence, so asking all three was the same question three ways. `sleepRested`
  went with them — largely absorbed by the two axes, and not something a watch
  can supply either, since consumer sleep staging validates weakly against
  polysomnography. **`flatness` is never folded in**: it is the *absence* of a
  response rather than a position on the circumplex, and it is what
  antipsychotics blunt. Before adding a daily item, say which existing one it
  is a rotation of.
- **`arousal` is bipolar and no other scale is**, so `CHECKIN_STEPS` carries
  `lowKey`/`highKey` per question. "weinig / veel" would ask somebody to rate
  feeling slowed down as a small amount of restlessness.
- **Recurrence is a real RFC 5545 subset** (`packages/core/src/model/recurrence.ts`):
  `FREQ` daily/weekly/monthly/yearly, `INTERVAL`, `BYDAY`, `UNTIL`. **`COUNT`
  is deliberately absent** — "ten times" cannot be answered by looking at one
  day, so it would make the predicate either expensive or wrong, and a
  recurrence that quietly shows an eleventh time is worse than one that cannot
  be expressed. **Anything unparseable means a single day**, never a guess. A
  month with no 31st is skipped rather than rolled forward, and week parity
  counts from the start's ISO week so a fortnightly rule survives the new year.
- **What was actually taken lives on `doses/`**, which is the person's own
  record in both directions: a prescribing clinician reads it — that is the
  fact they came for — and can never write it. Free text, because "de helft"
  and "150 mg" are both real answers. Offered only on a dose already ticked,
  so taking medication stays one tap.
- **The windline is not a score.** Unrest is not badness — a person can be
  unsettled and having a good week. It follows arousal **modulated by how
  unpleasant the day was**, not arousal alone: elation and agitation are both
  activated, and following the old single anxiety item drew the same restless
  line for a day spent busy and delighted. Both amplitude *and* frequency
  follow unrest, because amplitude alone reads as a chart with a y-axis where
  bigger means worse. A missed day is bridged from its neighbours, never drawn
  as a gap. It animates with `requestAnimationFrame`, so a hidden tab stops it
  for free.

## Changelog

| Date | Change |
|---|---|
| 2026-08-07 | **Pilot readiness (P8.6) — three blockers, and all three were about the first ten minutes rather than the code.** The pilot is *deploy, install as a PWA on the family's actual devices, and watch*, so the audit walked that literally. **The worst was the blank-screen fallback**, the markup inside `#root` that exists for exactly one failure — the bundle never initialises, so React never mounts. Its crisis link pointed at `/crisis`, **a React route inside that same dead bundle**, and `firebase.json` rewrites every path back to the same file: somebody in crisis tapping "Hulp nu" during a misconfigured deploy got those two lines again, forever, and never a phone number. The three numbers are now written into the markup as `tel:` links, which need no router, no bundle and no JavaScript. `fallback.test.ts` reads the real `index.html` and fails if one drifts from `CRISIS_SERVICES` or if a route link returns; proved by injection. **Second, the app might not have installed at all**: the manifest shipped a single SVG for both `any` and `maskable`, with no raster anywhere, against Chrome's documented 192/512 requirement and a Chromium tracker history of exactly this shape failing. PNGs now, a real maskable variant with the mark inside the safe zone rather than the same full-bleed art relabelled, and `apple-touch-icon.png` because iOS ignores SVG there — plus `sharp` as a dev dependency to rasterise. **Third, a check-in could vanish on iOS with nothing to catch it.** Firestore's offline queue is IndexedDB; WebKit's own 2023 policy change weakened the "a home-screen app is exempt" guarantee, and Safari has shipped a defect that wiped IndexedDB for every origin at once. There is nothing to reject in that case — the write is simply gone. `navigator.storage.persist()` is requested once somebody is signed in and can never throw into sign-in itself. **Deliberately nothing is shown to the person about unsynced data**: they wrote their day down, the sync is ours to worry about, and a badge saying otherwise on a diary entry is the alarm this product refuses to manufacture. The invite code moved `sessionStorage` → `localStorage`, which fixes iOS reclaiming a backgrounded tab and **does not** fix the home-screen storage partition — nothing client-side can, and `start_url` is fixed at build time, so the recovery is the original link and that is now written down rather than assumed. Also found and verified clean, which is worth as much: **the CSP needs no change** — every origin a deployed build reaches was traced against the app's real imports — and the other two blank-screen mitigations are real. **The deploy workflow has never run once**: `deploy.yml` is not on `main`, so `workflow_dispatch` does not even appear in the Actions UI and prod cannot currently be deployed at all. Merging lands the workflow *and* fires the first-ever dev deploy, against a project with no real data — the right order by accident. `luwte-prod` confirmed at **zero auth users**, so the `sign`/`action` rename needs no migration. 33 more unit tests (738). |
| 2026-08-07 | **The safety plan, the person's own crisis contacts, supporter guidance, and P8.4 — the last of Phase 8 before the pilot.** Five phases, 33 commits, each reviewed before the next began. **The structural finding came before any code**: Stanley and Brown's steps 4 and 5 *are* the personalised crisis contacts, so those were one data model rather than two — `/crisis` reads the plan, and there is no second list to keep in sync. **What the reviews caught is the part worth recording, because every one was a thing the app said that was not true.** The check-in was the worst: `TodayCheckin` called `onSaved` synchronously, so a refused write's `.catch` always landed on an unmounted component and Today then rendered *"Je hebt vandaag ingevuld"* **and echoed the person's own diary line back at them** for a record that did not exist — that screen was worse after the sweep than before it, because the acknowledgement was affirmative. `CircleMember` and `Settings` never rolled back an optimistic permission toggle, and **narrowing is the dangerous direction**: instant and silent by design (D29), so a failed write left the switch reading OFF while the grant was still live and completions still posting — somebody believing they had closed access to Article 9 data. And `errorNotAllowed` — *"Vraag het aan wie het deelde"* — was written for the shared-data case and reused on seven screens where the person is writing **their own record**, implying they need somebody else's permission for their own data. **`offline` cannot be said everywhere.** It promises *wat je invult wordt bewaard en later verstuurd*, which is true of a queued `setDoc` and false of a `runTransaction`, and Firebase documents that transactions fail outright offline while plain writes simply do not settle. `redeemInvite` is the only transaction in the app; it gets its own wording, the same reason `authOffline` exists. **`reportError` logs the code and never the payload**, and that is now enforced rather than intended: a review defeated the first version by execution — a getter on `.code` returning a payload-laden string printed a diary line to a console that gets screenshotted into bug reports — so it matches the *shape* of a real Firebase code and falls closed on anything else, including a getter that throws. **Three guards were added and all three were proved by injection first**, which is this repo's rule and earned its keep twice over: `typeface.test.ts` scans every stylesheet for `--font-human` outside a five-entry allowlist, and found app-authored example prompts set in the serif **directly above the person's own entries** on the safety-plan screen — if that typeface is ever going to mean *a human wrote this*, it has to mean it there. The MDR boundary test in `supporting.test.ts` **missed this project's own canonical violating example** ("Jonas lijkt gespannen vandaag") because it required the words in the other order; it now catches the mechanism — a state claim about the supported person in the third person — in both languages, with the honest limit written down that a name with no pronoun still passes. And the matrix's own guard could not see `POST_SUBCOLLECTIONS`, four lines below the array it parses, so `reactions` and `comments` had real access rules and showed as silence — the exact failure the matrix exists to prevent. **Two plan defects found by building it:** `PLAN_EXAMPLE_KEYS` went dead-but-tested when the six-section screen dropped it (an intro says what goes in the box, an example shows how specific a useful answer is — different jobs, restored under `warning` only), and the tip rotation's `Math.abs` **mirrored around the 1970 epoch** rather than continuing, with the plan's own test passing either way. `sign`/`action` became `label`/`detail` now rather than never, which is safe **only** because prod is live and empty. 65 more unit tests (710), 12 more rules tests (547). |
| 2026-08-06 | **The safety plan's screen catches up to its model — six sections on one page.** `/plan` rebuilt from the single flat warning-signs list into Stanley & Brown's full six steps, each its own unit — heading, intro, its own entries, an always-open add form — because **somebody re-reads this on a bad day, and scrolling past five other steps beats finding them one screen at a time.** The MDR line stays exactly where it was, once, near the top. **Two things found while building it, not assumed away.** `readPlan` cast `data.section` straight to `PlanSection` with no check — harmless while nothing wrote a `section`, and this is the task that starts writing one on every entry, with `/plan/{entryId}` carrying no shape rule to catch a stray value; `toPlanSection` now defaults anything outside `PLAN_SECTIONS` to `warning`, so a bad value ages out instead of silently vanishing from every `entriesInSection` grouping. And an accessible-name collision the first pass missed: six sections asking near-identical questions need every field and button named by section, but an always-open add form and a row being edited can sit in the *same* section asking the *same* question, and in `warning` the field's own label and the section's own title are the identical string ("Wat je merkt") — naming every control `field – section` collided the add form with the row under edit. A test written to prove the fix caught it before it was ever committed; every row control is now named by what the person wrote on it, not only by which section it sits in. **Dropped the old example-prompt list**, on the assumption that six per-section intros now did what four warning-only examples had. That assumption went untested and was wrong: an intro says what kind of thing belongs in the box, an example shows how specific a good answer looks, and the one open-ended question of the six (`warning`) still needs both — caught in review and restored there the same day, `PLAN_EXAMPLE_KEYS` rendered again rather than merely exported. 13 more unit tests (645). |
| 2026-08-06 | **P8.3 — the access matrix, generated rather than remembered.** `rules.test.ts` is 245 attacks somebody would actually try, each written the day its feature landed, and the gap in that is structural: it can only cover what somebody thought of. `matrix.test.ts` enumerates instead — six readers × twelve sub-collections × four operations, 288 cells, plus a guard that reads `PATIENT_SUBCOLLECTIONS` and **fails when a collection exists there and has no row**. That guard is the point of the exercise: without it the table is a second thing to remember, and remembering is what was already failing. Both halves proved by injection before being trusted. **It found one wrong expectation and no wrong rule.** The plan keyed `completions` to `calendar` — a completion hangs off an activity, so that is what you would expect — and the rules say self-only; injecting `calendar` back made the cell fail, which is the rules being right. Pleasure and mastery are somebody rating their own day rather than a plan for it, and sharing one is what the feed is for, per item and by choice. The row now reads `null`, which turns the reader holding *every* permission into a standing assertion that the narrow reading holds. Two things stay out on purpose: **shape rules** (a date matching its id, a required `source`) belong in `rules.test.ts`, because checking them generically needs a valid fixture per collection and that is how a generated suite becomes a second implementation of the app; and the **three deliberate write exceptions** are excluded rather than encoded, since a generated suite that quietly reproduces an exception stops being a check on it. The delete cells run with **no `erasureStartedAt` on a patient document that exists**, so each one is refused because the record is a record — not because the fixture happened to be missing, which is the exact confusion that made `erasing()` wrong once already. 290 more rules tests (535). |
| 2026-08-06 | **The check-in moved onto Today, and the tab bar lost its words** (both Thomas). The complaint was that the check-in was too long, and **the length was the wizard rather than the questions**: four items and a diary line asked one per screen, five taps of "Verder", nine on the weekly day. On one page with every scale visible it is the same record for about a fifth of the effort, and saving replaces it with the acknowledgement rather than leaving a second button asking for the same thing. **No item was dropped, and that is a decision rather than an omission** — `mood` and `arousal` are the two axes of the circumplex and losing either stops the windline telling elated from agitated; `flatness` is not a point on that circle at all but the absence of a response, which is what antipsychotics blunt; `sleepHours` becomes automatic once Health Connect is wired. Fewer *items* would be a change to the clinical model and should be decided as one. `isCheckinTime` reuses **`checkinHour`, the hour already in Settings** — one setting rather than two that can disagree — and before that hour the screen says so while leaving the way in open, because somebody who goes to bed at six should not be told to come back later. The tab bar is now icons only on the phone, with the labels **visually hidden rather than removed**: a link with no accessible name is announced as "link" and nothing else. `/checkin` stays for editing a past day and for the weekly items, where one-per-screen is right. Also recorded: three suggestions declined with reasons — a motivational quote (positive self-statements *lower* mood in people with low self-esteem, Wood et al. 2009), mood prediction (Class IIa), and step counts (the self-scoring BRAND refuses). 2 more unit tests (626). |
| 2026-08-06 | **The app got navigation** (Thomas asked for polish, and this was the polish). There had been **none**: Today ended in a stack of five full-width buttons and every other screen carried a single "Vandaag", so getting from the calendar to the feed meant going home first. Now five destinations in one `AppNav` — **a thumb-reachable tab bar under 768px, a row in the top bar above it**, one component and one render, because duplicating the markup per breakpoint is how two navigations drift apart. `--nav-height` is a token so `Screen` reserves the room centrally; per-screen padding would hide exactly one control on whichever screen somebody forgot. **Every icon keeps its word** — an icon-only bar asks somebody to decode five glyphs and concentration is what this app cannot assume — and the current tab is marked by full-strength text *and* a rule, never colour alone (1.4.1). The active state is `--text`, not an accent: `--self` is the person's own data and `--human` is where somebody else has been, and which tab you are on is neither. **Google's button is now Google's**, unaltered four-colour mark — the one place a colour outside the palette appears, because people recognise that control rather than read it, in luwte's own container so it does not shout over the primary action. And "wachtwoord vergeten" moved from a fourth footer button to small text beside "toon wachtwoord", under the field — which is where somebody is looking at the moment they realise they cannot remember it. Verified at 320, 375 and 1280: no horizontal scroll, tabs 64×58 at the narrowest, and the last action clears the bar by 23px once scrolled. |
| 2026-08-06 | **Sign-up and sign-in rebuilt around a password or Google, and the emailed link removed** (Thomas). Walking the old screen found a live defect: `signInOrRegister` tried to sign in and **created an account when that failed** — and modern Firebase answers a wrong password and an unknown address with the same `auth/invalid-credential`, so mistyping your own password tried to register you, failed as already-in-use, and said "signing in didn't work". Never *your password is wrong*. Splitting the two paths removes that whole class. **The property the tests are built around is that nothing reveals whether an address has an account**: here that is a health disclosure, not a security nicety — confirming it says a named person keeps a logbook for psychosis and depression, and anyone can ask from a sign-up form with no password. Unknown address and wrong password read identically, registering over an existing address does not say so, and the reset screen answers the same either way. **Password reset had to come with it**, since a password is now the only address-based way in and forgetting one would otherwise cost somebody months of their own record; it does not throw for an unknown address, so it cannot enumerate either. Eight characters minimum and **no composition rules** (NIST SP 800-63B) — demanding a symbol produces `Passw0rd!` and a note beside the bed. The requirement shows while typing rather than as a rejection afterwards, `autocomplete` is `new-password` on sign-up so a password manager offers a fresh one, reveal is a **labelled button rather than an eye icon** (24px anatomy again), and closing the Google popup now says nothing at all, because changing your mind is not a failure. **Walking it also caught a copy bug I had just written**: `network-request-failed` mapped to the general `offline` string, which promises *wat je invult wordt bewaard en later verstuurd* — true of a check-in, which Firestore queues, and flatly untrue of a sign-in. Verified over the wire against the emulator: account created and landed in onboarding, wrong password answered precisely without creating anything, and a repeat address refused without confirming it. 18 more unit tests (621). |
| 2026-08-06 | **The accessibility pass's second half, and reflow was broken on the two screens that matter most.** At 320px — the width WCAG 1.4.10 requires, and what 400% zoom on a laptop comes to — the **check-in** scrolled sideways by 8px and the **crisis screen** by 4px. Both were arithmetic rather than judgement. Seven scale options at `min-width: 40px` plus six 4px gaps need 304px; the content box is 272px. And a 186px `nowrap` phone number beside "Centre de Prévention du Suicide" does not fit 224px of inner row. Fixed by dropping the scale floor to 32px — `flex: 1 1 0` still shares out the space, so options render 35px wide at 320px and larger everywhere else, and **the 48px tap height is untouched**, which is the dimension a thumb needs on a horizontal row — and by letting the crisis row **wrap rather than shrink**, because the number is the whole point of that screen. Also the **wordmark**, which rendered 24px tall while the crisis link beside it in the same bar carried `--tap-min`: two links, one sized for a thumb and one not. Two new guards, both proved by injection before being trusted: `ScaleInput.reflow.test.ts` does the arithmetic jsdom cannot (it does no layout), and `focus.test.ts` reads every stylesheet and fails on any `outline: none` — the cheapest accessibility failure to introduce and the hardest to notice, because whoever writes the CSS is holding a mouse. Checked and **already correct**: the windline honours `prefers-reduced-motion` (it is a `requestAnimationFrame` loop, so no media query could have done it), the breathing guide still guides when it cannot move because the phase word is driven by the timer rather than the transition, tab order matches visual order, and every control has an accessible name. 40 more unit tests (603). |
| 2026-08-05 | **The watch-data layer, without a line of Android.** Model, rules, consent item, the platform seam and the import — everything that has to be right regardless of transport. **A night belongs to the day you wake up**, tested across both DST transitions, because keying it to the day you fell asleep prefills the wrong check-in and does so invisibly. Split sessions are summed; several resting readings take the **lowest, never an average**, since averaging in a reading taken on the stairs reports a number that never happened and this product may relay a measurement and never manufacture one. `source` is required by the schema *and* the rules: relaying a device's own result, attributed to it, is a conduit under MDCG 2019-11, and an unattributed number in luwte's voice is luwte making a measurement claim. Its **own consent item** — agreeing to keep a logbook is not agreeing to let an app read what your watch recorded while you slept — so `CONSENT_VERSION` moved to `2026-08-05`. The seam (`health/bridge.ts`) is three methods and the browser implementation reports itself **unavailable**, with `read` throwing rather than returning empty: empty would mean "the watch recorded nothing", which is a claim about somebody's night. Only sleep and resting heart rate are read, asserted by a test — steps invite the self-scoring BRAND refuses, and every type added is another Play justification. **The Android shell is deliberately not scaffolded**: no SDK on this machine, and a hundred generated files nobody can build is worse than none. 23 more unit tests (563), 7 more rules tests (245). |
| 2026-08-05 | **GDPR export and erasure, both on the device** (P8.2), plus [docs/GDPR.md](docs/GDPR.md). The problem worth recording: this database refuses `delete` nearly everywhere **on purpose**, and a rule cannot tell an erasure from somebody deleting one inconvenient day. So `erasureStartedAt` goes on the patient document first and `erasing()` is what opens the door — normal operation keeps every refusal it had. **The order is the design**: invites, then the circle, then content, so a teardown interrupted by a flat battery leaves the person with their own data and nobody else's access to it rather than the reverse. Two conflicts decided out loud: a supporter's comment **goes with the post** it hangs on, and a *decided* verification request is **kept** under Art. 17(3)(e) — so a clinician erasing their account leaves that one document behind, which the docs say rather than bury. **`erasing()` was first written to also permit deletes when the patient document is missing**, reasoning that its absence proved erasure was under way; ten existing rules tests failed and every one was right, because no patient document is the ordinary state before onboarding finishes — that version quietly switched off delete-protection for anyone who had not got that far. The `users/{uid}` test asserting deletion was refused "because deletion must cascade" was **rewritten rather than deleted**: that cascade was a Cloud Function the project had already decided against, so Art. 17 was unimplementable and nobody had noticed. `PATIENT_SUBCOLLECTIONS` is enumerated with a guard that reads `paths.ts` — and it **earned its keep the same day**, failing within a minute of `health` being added. 23 more unit tests, 18 more rules tests. |
| 2026-08-05 | **The production project was not deployable, and "not hosted" understated it.** The hosting *site* existed and nothing else did: **no web app**, so no `VITE_FIREBASE_*` config at all; **Firestore API not even enabled**, so no database; and on GitHub **neither environment existed and not one secret was set**. A prod deploy would have failed at the first step — or, with secrets but no web app, *succeeded* and served the blank white screen this file warns about. Now: web app registered, Firestore in **`eur3` with delete protection** (the location is permanent, so it was taken from PRD §4 rather than chosen), both GitHub environments created, config secrets set per environment, and email plus passwordless link confirmed on prod. **CI authenticates by Workload Identity Federation, so no key exists anywhere** — chosen over a service account JSON because a permanent credential to a project holding one family's health records is a thing nobody remembers to rotate. Two clauses carry it: `assertion.repository` pins the trust to this repo, without which a provider trusts *every* workflow on GitHub, and `assertion.environment == 'production'` means the prod identity can only be assumed by a run somebody already approved — the standing rule enforced by Google IAM rather than by memory. The deployer holds hosting, rules and index roles and **no datastore role**, so a compromised run could serve a bad build and still not read a check-in. Verified by deploying rules and indexes to dev, which compiled and released cleanly. New guard in the workflow: the built bundle's project id must match the project being deployed, so a `production` environment holding dev's secrets fails in CI instead of serving a bundle that talks to `luwte-dev` from the prod domain. Written down in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). **Prod is deliberately live and empty** — P8.2 does not exist yet, and Art. 15 and Art. 17 are not optional for Art. 9 records. |
| 2026-08-05 | **Phase 8 opened with the accessibility pass, and it found a second failure immediately.** `contrast.test.ts` said "these are the pairs actually rendered today" — an instruction followed for the pairs somebody thought about and missed for the ones nobody did, which is how a light-mode failure shipped from Phase 5 to August. It now **enumerates**: every token × both surfaces × both themes, plus a guard that reads every stylesheet and fails on any colour it does not cover. The guard was proved by adding a fake token and watching it fail. The enumeration then caught `--line` at 1.18–1.33:1 doing the job of a control edge — field borders, the unticked dose ring, unselected scale dots, progress pips — where 1.4.11 asks 3:1. New `--edge` token, sixteen declarations moved, and `--line` keeps only the decoration. Same shape as the `--self-text` fix: a new token, never a relaxed floor. |
| 2026-08-05 | **Reactions became icons** — heart, applause, a sparkle for "trots" — with the word kept as the accessible name. Not a star and not a medal: a star is the rating glyph and a medal is a badge, and an icon can smuggle in gamification where the copy never would. The clap took three attempts, and the first two were only rejected by rendering them at 150px and looking: anatomy does not survive 24px. **And fewer commas** — 25 strings, plus a copy-lint rule refusing `, en` and `, of` in Dutch so it stays fixed. Narrow on purpose: `Mis je ze, dan gebeurt er niets` and every list keep theirs. |
| 2026-08-05 | **The Garmin block was the wrong architecture, not a closed door.** Garmin's *cloud* API does need approval, a server and Blaze — but Garmin Connect for Android writes steps, resting HR and sleep to **Health Connect**, which is on-device. No agreement, no client secret, no webhook, no backend, and it works with any watch that writes there rather than Garmin alone. ECG is not a Health Connect type and stays deferred; the gate becomes Google Play's health declaration. Recorded with the Phase 8 and Android plan in [docs/superpowers/plans/2026-08-05-phase-8-and-android.md](docs/superpowers/plans/2026-08-05-phase-8-and-android.md), which also settles Capacitor over a rewrite, local notifications over FCM for the daily reminder (free, no server, works offline), App Links for the invite, and no usage analytics on Android either. |
| 2026-08-05 | **D30 built — a nurse.** Most of it was already true: `isPrescriber` requires `role == 'clinician'`, and the activity `create` branch already refuses anything but a suggestion from a circle member. Two things were not. **A nurse card needs admin verification**, or D23 is bypassed by calling somebody a nurse instead of a doctor. And **verification now records *which*** — `careRole`, derived from the discipline the admin checked — because without it a verified nurse could be named a clinician on a card and inherit prescribing, which is the one thing the decision forbids. `psycholoog` is non-prescribing for the same reason as `verpleegkundige`, and `andere` resolves to the narrower answer. A verification written before `careRole` reads as clinician, since clinician was the only verified role at the time. **"Suggest a week" needed no new concept**: a recurring suggestion is one offer accepted with one tap that lands on every day it names — a batch of fourteen to accept individually was the tedium the decision was about. `circleRoleClinician` renamed "Zorgverlener" → "Arts", because a nurse *is* a zorgverlener and the old word stopped being precise. 27 more unit tests (478), 11 more rules tests (220). |
| 2026-08-05 | **The early-warning-signs plan** (feature 5). The person's own pairs of *what I notice* and *what I do*, with its own `plan` permission — sharing what you do when it starts going wrong is a different decision from sharing how a Tuesday felt. Deliberately not a clinical key: the point of a relapse-prevention plan is that the people around you know it, so a confirmation would put friction on the thing that works. **luwte never matches anything against it, and the screen says so** — comparing a check-in to somebody's warning signs is clinical monitoring, Class IIa, the line this product does not cross. Delete is allowed here unlike almost everywhere else, because a plan is a current intention rather than a record. |
| 2026-08-05 | **Breathing, grounding, and a diary question that changes** (feature 5). Short, guided, externally focused and eyes open is the safe subset for somebody with a psychosis history; long silent unguided sitting is where the case reports come from — so a timed breathing guide and 5-4-3-2-1 grounding, and a test asserting those are the only two. No meditation timer, no body scan, no video. **Neither records anything**, because "ignoring it costs nothing" is only true while there is nothing to ignore it against. The diary question rotates by day with the original wording still in the rotation. |
| 2026-08-05 | **D29 built — family may be granted medication and doses.** The reversal of a rule this file called non-negotiable, decided by Thomas and now in the code. Three things carry the weight the ban used to. They are **two permissions**, because *what you are prescribed* and *whether you took it* are clinically different questions and somebody may well want a partner to see the first and not the second. A dose **still never reaches the feed** — being allowed to look is not the same as being told, and a notification per pill is what turned adherence into a performance. And turning either on **stops to say what it means**, naming the person, then writes to a log at `/circle/log` only they can read; narrowing stays instant and silent. Every test that asserted the old refusal was **rewritten to assert what replaced it**, never deleted, so the diff records the reversal. Walked over the wire as the brother: granted neither 403/403, doses only 403/200, medication only 200/403, both 200/200, revoked 403/403 — and refused writing either. `permissionsSchema` defaults `doses` to false so a card written before D29 parses as never granted. 22 more unit tests (451), 13 more rules tests (201). |
| 2026-08-05 | **The calendar's two views, and asking how it went less often.** One anchor date with a day view and a week view of it, navigable in either direction, today one tap away. Seven columns was built and then removed after measuring: inside the 640px reading measure they come out at 83px and a title wraps to three lines, so the week stays stacked. The completion question keeps both halves — mastery and pleasure genuinely come apart — and now appears the first time then every fifth, counting completions rather than answers so a skip is not re-asked tomorrow. What somebody *expected* is captured at planning time and shown beside the answer, which is the half of the research that predicts more; a supporter can never write it. **Two live defects found by walking it.** A second "Vandaag" button that did something different from the footer's — unresolvable through a screen reader, now "Terug naar vandaag" and only present once you have left. And `ActivityRating` rendered two scales with the question only in an `aria-label`, so a sighted person saw seven identical dots between "weinig" and "veel", twice, with nothing saying which was which. 30 more unit tests (412), 2 more rules tests (188). |
| 2026-08-05 | **A live AA failure in the light theme, shipped since Phase 5.** `--on-self` exists because `--diep-l` on `--zeeglas-l` is 4.20:1 — and contrast is symmetric, so `--zeeglas-l` **as text** fails identically. The calendar had been drawing "today" in it the whole time. It survived because `contrast.test.ts` lists "the pairs actually rendered today" and the button was the pairing anybody looked at. Fixed the way that file prescribes for amber — a darker `--self-text` (#3A755D, 4.62:1) rather than a relaxed floor — with a test asserting the old colour still fails, so the reason is recorded rather than erased. |
| 2026-08-05 | **Real recurrence.** The field was already an rrule string, deliberately, but only three exact values were ever parsed — so a fortnightly appointment or a monthly depot injection could not be written down at all. Now a genuine RFC 5545 subset. `COUNT` is refused on purpose: it cannot be answered from one day. The compatibility property has its own tests — the three previously-storable rules still mean exactly what they meant. One test failed on the first run and **the test was what was wrong**: 2026-12-30 is 21 weeks after the fixture start, which is odd. 26 more unit tests (382). |
| 2026-08-05 | **Two decisions recorded that this file previously stated as absolute** (D29, D30). Thomas decided family may be granted medication and dose access, split into two permissions and never in the feed; and that a nurse role reads medication, never prescribes, needs verification, and still *suggests* rather than places. **Neither is built** — the code still refuses — so the non-negotiables above now say "cannot currently" with the decision beside them, rather than "never". Also recorded the MDR line for wearable data: luwte may carry a conclusion somebody else is licensed to draw, and may never draw one. |
| 2026-08-05 | **The daily check-in goes from six items to four**, before the pilot writes data in the old shape — afterwards it is a migration of real health records rather than an edit. The circumplex model says valence and arousal span momentary affect: `energy` and `anxiety` were both arousal differing only in valence, which is why answering all three felt like the same question three ways, and `sleepRested` is largely absorbed by the pair. `flatness` stays separate on purpose — it is the absence of a response, not a point on the circumplex, and it is what antipsychotics blunt. Fixing the windline came with it: it followed the single anxiety item, so a day spent busy and *delighted* drew the same restless line as one spent agitated. It now follows arousal modulated by unpleasantness, which is the actual high-arousal/unpleasant corner. `arousal` needed per-question scale ends, since "weinig / veel" would ask somebody to rate feeling slowed down as a small amount of restlessness. |
| 2026-08-05 | The pilot's small things: the **light-theme switch** (the palette, persistence and contrast floors had existed since Phase 0 — only the switch in Settings was missing), **Google sign-in** beside email with the disclosure stated on the screen, and **what was actually taken** on a dose. That last is the question a tick cannot answer, and it reaches the printable A4 as the days something different was taken. Setting up **Firebase Hosting** found that `pnpm build` with no `.env.production` ships a **blank white screen** — the build succeeds and Firebase throws while its modules evaluate, before any error boundary exists. Fixed with fallback markup inside `#root` (plain markup, because the new CSP is `script-src 'self'`), named variables in the failure, and a CI step that greps the built bundle for the project id. |
| 2026-08-05 | **Phase 9 complete** — P9.5 search by name, and P9.4 addressed invites underneath it. The two ways in differ in who agreed to what: a code was *handed over*, so it connects; a name was *found*, so it asks. `forUid` is the whole of it — one clause in `redeemable()`, one on the claim, and `list` widened to the addressee, which gives the console an inbox with no server and no second collection. Doing nothing is the decline and there is no button for it. Walked over the wire as three people: a stranger holding the code can neither join (403) nor burn it (403), an unverified doctor is refused (403) and the same doctor accepted once approved (200). Two defects found in `readMedicationMarkers` while wiring adoption into it: every changeLog entry drew a vertical rule, so a release printed a raw uid onto the A4 a psychiatrist reads — ownership changes are now logged and never drawn; and the marker date used `toISOString().slice(0, 10)`, the UTC antipattern this file warns about, putting a 23:30 Brussels change on the wrong day. 11 more rules tests (182), 11 more unit tests (347). |
| 2026-08-05 | P9.4 — **a doctor hands over a code and the person is connected.** The research finding that shaped it: there is no public register to search — RIZIV publishes a web form, not an API — so the directory can only ever cover clinicians who already use luwte, and the copy says that rather than implying a national lookup. `clinicianDirectory/{code}` uses the code as the document id, so `get`-by-code is free and a doctor who does not want to be listed still has a working code; `list` is restricted to `listed == true`, so an unfiltered sweep is refused rather than filtered. **It needed no new write path**: the patient always writes their own circle, so the code names the clinician and the patient's write grants — which is also why "the doctor invites the patient" collapses into this same flow. 8 more rules tests (171). Walked as three people: applied, approved, code issued, wrong code refused plainly, right code confirmed and connected. |
| 2026-08-05 | P9.3 — **verification of a clinician is now a decision a person makes at `/admin`** (Thomas, D27), not a script somebody runs. A clinician applies with their name, discipline and RIZIV number; an admin checks it against the register and approves. That moved the root of trust down one level rather than removing it: `admins/` is written only with the Admin SDK, and an admin cannot even make another admin. Also the clamp Thomas approved: **a circle card naming somebody as a clinician requires that they are one**, on create *and* update, since without the update half a supporter card could be promoted in a second write. Anyone can still be a supporter — verification gates the clinical role only. `scripts/make-admin.mjs` refuses any project id not starting with `demo-`. 18 more rules tests (163), 8 more unit tests (336). Walked it as three people: applied, approved, and confirmed 403 → 200 on naming her as clinician either side of the decision. |
| 2026-08-05 | P9.2 — onboarding branches on who arrived, so a supporter is no longer told "dit is een schriftje dat onthoudt wat jij vergeet" and asked what hour to remind him to check in. Inferred from a pending invite where possible, asked once otherwise; choosing grants nothing, because verification is an admin write. Walking it caught three things tests did not: the shared consent items still described "het uur van je herinnering" to someone never asked for one; the security rules refused a supporter's consent record outright, because they hardcoded `healthData == true`; and `ensureAccount` seeded a default `checkinHour` at first sign-in, so the nudge would have survived anyway — with `functions/` defaulting an absent hour to 9am, moving the bug rather than fixing it. All three fixed, and the refusal now lives in `isDueForReminder`. 2 more rules tests (145), 1 more unit test (332). |
| 2026-08-05 | Phase 9 planned, and its first defect fixed. **Revoking a prescriber froze their prescriptions permanently** — proven against the emulator before it was believed: the patient was refused an edit and refused a release, and the revoked doctor could not even read the document their patient's `pendingChange` was addressed to. A fourth update branch lets the patient take a line back once the prescriber is gone, and `onlyReleases()` stops that release carrying a dose change. An existing test broke and was right to: it asserted an invariant stronger than the system can deliver, using a state the rules cannot produce. Replaced with the real one — no disowning while the clinician is *still theirs* — plus a test for the two-write path, so the weakening is recorded rather than hidden. 10 more rules tests (143). |
| 2026-08-05 | CLAUDE.md audited against the repo. Corrected the two places that said `apps/console` — it does not exist and the console is routes in `apps/web` (D19), which a future session would otherwise have built wrong. Replaced the stale "what exists" paragraph with a table by role, and added the calendar and feed sections, which existed only in the changelog. **Fixed a live AA failure found in the audit:** a chosen reaction drew its label in `--human`, and light-mode amber on the background is 3.82:1. BRAND-QA had predicted exactly this "when the feed lands" and named the fix — the label is `--text` and the amber is the border. `contrast.test.ts` now asserts both floors, so amber text fails the suite rather than shipping. |
| 2026-08-05 | Medication tightened to the care team, and the patient given a way to ask. Family and friends are never offered the `medication` toggle and are refused the read even when a card carries it — `canReadClinical` checks the role as well as the permission. On a prescribed entry the patient may write `pendingChange` and nothing else; the prescriber approves, which applies exactly what was asked and logs it, or clears it, which says nothing. "If a doctor is assigned they approve" resolves to `prescribedBy`, already on the document, because rules cannot query the circle and a patient-written flag would be worthless. 14 more rules tests (133). Caught in walking it: approving diffed a partial proposal against the whole medication and wrote three phantom log entries per approval — the log draws the chart's vertical rules, so that mattered. |
| 2026-08-05 | The feed (PRD 6.4). Finishing a planned activity auto-posts it for whoever was granted `feed`; **a dose never posts**, enforced in `shouldPostCompletion` rather than left to each caller. Reactions are heart/clap/proud and the rules refuse anything else, so warm-only survives a client writing straight to Firestore. Comments cannot be edited after they are read. A supporter side (`/following`) shows who shares with them, their feed, and their calendar with a suggest form that says plainly it is an offer. `onPostCreate` written and loading in the emulator, not deployed; whom to notify is a pure tested function in core, and both the patient's grant and the supporter's own preference must agree. Sharing is on by default with a one-tap off switch. 14 more rules tests (119). Thomas confirmed suggest-then-accept stays — the calendar is not directly writable by supporters (D21). |
| 2026-08-04 | Phase 5 — the calendar. A week with today in the middle, activities with daily/weekly/weekday recurrence expanded on the device, a separate suggestions tray, and the optional two-tap pleasure/mastery question after ticking something off. **A supporter may suggest and nothing else** — not place, not accept their own suggestion, not edit. And **declining is silent by rule, not by tact**: a member cannot read a declined activity at all, so their listing must filter on status or be refused. 17 more rules tests (105). Verified over the wire: suggest 200, place directly 403, accept own suggestion 403, read after decline 403, unfiltered listing 403 — while the patient keeps the full record of what was offered. |
| 2026-08-04 | Phase 7 — the clinician console, as routes in `apps/web` rather than a separate app (D19). Patient list from a collection group query, per-patient overview reusing the same `PatientOverview` component the patient sees, and the medication editor. Medication ownership settled: `prescribedBy`, a verified-clinician document nobody can write from a client (D20, [docs/CLINICIAN-VERIFICATION.md](docs/CLINICIAN-VERIFICATION.md)), and a `changeLog` that may only grow. 24 more rules tests (88). Walked end to end: a verified psychiatrist prescribed, changed a dose, and the change appeared as a vertical rule on the patient's own chart. Confirmed over the wire that the patient cannot edit or disown a prescription, that a clinician cannot erase the log or tick a dose, and that self-verification is refused. |
| 2026-08-04 | Phase 6.2 — the circle screens. Invite with the permissions chosen up front, per-person permissions as the sentences themselves, revoke and restore, and a join flow that holds the code across sign-in and onboarding so a link works for someone without an account. **Found and fixed a real hole while building it:** `allow read` on invites permitted listing the collection, so any signed-in stranger could enumerate every open invite and redeem one belonging to someone else. Split into `get` (anyone who can name the code) and `list` (the issuer only). Five more rules tests. Walked end to end against the emulators as two people, and confirmed over the wire that a redeemer cannot widen their own card, read what they were not granted, enumerate invites, or un-revoke themselves — all four refused with 403. `.firebaserc` gained the `demo-luwte` hosting target, without which `pnpm emulators` did not start at all. |
| 2026-08-04 | Invite redemption fenced against privilege escalation: a redeemed circle entry must carry exactly the role and permissions the invite held. 13 more rules tests (59 total) covering escalation, self-promotion to clinician, expired and already-claimed invites, forged invites, and arriving pre-revoked to stay hidden. Added [docs/HOW-IT-WORKS.md](docs/HOW-IT-WORKS.md), the plain-language description of the whole system, which also records that medication ownership must move to the clinician when the console lands. |
| 2026-08-04 | Circle access control (PRD 5.3). Reads of check-ins, weekly items, medication and doses now resolve through the circle document; writes stay self-only. 13 new rules tests cover the attacks that matter — a member widening their own access, un-revoking themselves, adding themselves to a circle, reading another member's entry, or authoring someone else's check-in. Phases reordered to 6 → 7 → 5 so the clinician overview arrives sooner. |
| 2026-08-04 | Local development moved to `demo-luwte`, a project id Firebase treats as emulator-only. The repo now needs no Firebase project to run. |
| 2026-08-04 | Phase 4 complete — **Milestone A**. Insights chart (2/6/12 weeks, medication changes as vertical rules, `--zeeglas` only, series told apart by opacity), diary archive in the serif, adherence as a count rather than a percentage, and a printable A4 report. The report renders in the browser rather than in a Cloud Function (D16), so health data never leaves the device and dev needs no billing. |
| 2026-08-04 | Phase 3 complete. Medication with a `changeLog` written from the first entry, keyed `doses` so an offline tick is idempotent, the medication screen, and optional practices as plain text with no completion state. Today now follows PRD 6.2 order: windline, check-in, medication, practices. |
| 2026-08-04 | The windline (BRAND 3.7) — unrest per day in `packages/core/src/windline.ts`, geometry in `packages/ui/src/windline/`. A missed day is bridged from its neighbours so the line never shows a gap. Both amplitude and frequency follow unrest, because amplitude alone reads as a chart with a y-axis. Now sits at the top of Today. GitHub Actions runs the full gate plus the rules matrix on every PR. |
| 2026-08-04 | Notification preferences (four categories, all individually disableable), a settings screen, and Google Calendar export via a prefilled template link — deliberately no OAuth, no calendar scopes, no stored token. `sendCheckinReminder` written and verified loading in the emulator; not deployed, since Blaze stays off `luwte-dev` by decision. |
| 2026-08-04 | Phase 2 complete, minus the reminder function (needs Blaze on dev). Europe/Brussels date logic tested across both DST transitions; check-in and weekly models, rules and rules tests; six-question check-in with diary line and weekly akathisia screen; top-of-scale hopelessness goes to the crisis screen with no notification to anyone. Walked end to end against the emulators and checked at the database. Added `docs/EMAIL-SETUP.md` for the admin-only email configuration. |
| 2026-08-04 | Phase 1 complete. Firebase client with offline persistence, security rules with 17 table-driven tests, sign-in (email link + password), four onboarding screens, GDPR Art. 9 consent, empty Today, route gate. Walked end to end against the emulators in Dutch and English. Copy-lint and the brand guard each caught a false positive in their own rules — both narrowed and given regression tests. |
| 2026-08-04 | Firestore confirmed over the house Postgres stack — settled. Created `luwte-dev` and `luwte-prod`, aliased in `.firebaserc`, `dev` active. JDK 21 installed. Diagnosed and worked around a Windows AF_UNIX failure that killed the Firestore emulator; `pnpm emulators` now wraps it. Emulators verified starting and stopping cleanly. |
| 2026-08-04 | Aligned with the house stack: `apps/app` → `apps/web` (`@luwte/web`), Turborepo added, `pnpm verify` gate. Clarified that the JRE is for the Firebase emulators only — no JVM in build or runtime. Recorded the Firestore-vs-Postgres divergence (D11 in PLAN.md) as reversible until Phase 1 lands. Pushed `phase-0-foundations` to GitHub. |
| 2026-08-04 | Phase 0 complete. Monorepo, i18n (nl/en), copy-lint, design tokens, primitives, ScaleInput, PWA shell, crisis screen, styleguide. 90 tests green. Found and fixed a light-mode AA contrast failure on the primary button; added `contrast.test.ts`. Logged a known issue: amber-as-text in light mode is 3.82:1, to resolve when the feed lands in Phase 6 (see docs/BRAND-QA.md). |
| 2026-08-04 | Repo created. PLAN.md roadmap approved: web-first v1, family pilot, clinician console in scope, Dutch + English. Phase 0 plan written and started. |
