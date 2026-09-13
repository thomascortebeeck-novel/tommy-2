# Onboarding — post-signup reactive taste quiz

> Split out of CLAUDE.md 2026-08-06. Read when touching the onboarding flow,
> the taste quiz, or `apps/web/src/pages/OnboardingPage.tsx`.

## Onboarding (post-signup reactive taste quiz)
New accounts are gated into a **full-screen `/onboarding` route** (chrome-free —
`ChromeNav` returns null on `/onboarding`), **one question per page**, five in a row.
Each question is a **`DoodleScale`** (`apps/web/src/components/onboarding/`): a
**discrete 5-point scale** (values −1/−0.5/0/0.5/1) where every position shows a
hand-drawn crayon scene from `doodleScenes.tsx` — 25 authored jokes (5 axes × 5),
canon: hairless "?"-faced doodles, ink strokes, ONE magenta accent per scene. Input is
a real **radio group** (APG pattern, arrow keys + tap; copy line = the radio's label),
scenes crossfade with a spring (`.doodle-state` CSS, reduced-motion safe). The old
continuous `MysteryExplorerScale` is DELETED. **`GifScale` (self-hosted meme WebPs,
`gifScenes.ts`) is now the DEFAULT stage** (operator decision 2026-07-18, superseding the
"GIF is a variant" note this used to say) — `?variant=doodle` keeps the original crayon
`DoodleScale`, `?variant=stock` swaps in the licensed Pexels lookalike set. `OnboardingGuard`
redirects `tasteProfileDone===false` here — and (PR #53, 2026-07-13)
it now wraps EVERY signed-in surface: `/home`, `/book`, `/browse` (+ taxon pages), `/profile`; `/`
redirects logged-in users to `/home`. So onboarding is MANDATORY before any platform page (guests
still see public routes — the guard no-ops without a user; the verify-email banner therefore only
shows in-platform, never on the marketing `/`).
**(2026-07-22)** The redirect DECISION ITSELF now lives in one place —
`apps/web/src/lib/onboardingRedirect.ts`'s `resolveOnboardingPath()`, shared by
`OnboardingGuard` (catch-all for anyone landing on a gated route) AND `SignInPage` (decides
the destination BEFORE navigating, so signup/sign-in/Google never visibly flash through
`/home` first). A `Sign out` link is now present on every onboarding sub-screen
(`OnboardingSignOutLink`) — safe to use since `tasteProfileDone` stays false until `POST
/quiz` commits, so signing back in routes straight back to `/onboarding`. `GifScale`/`DoodleScale`
give their `<fieldset>` `min-w-0` — a bare `<fieldset>` has an implicit `min-width: min-content`
that browsers won't let `width: 100%` override, which was overflowing the GIF stage past the
page's right padding on mobile. Back/Next buttons use one fixed `justify-between` layout on every
step (previously step 0 conditionally hid Back + centered Next, causing a visible position jump
once step 1 introduced Back). **This is the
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
**WhatsApp phone-OTP verification** (build-flag `VITE_REQUIRE_PHONE_VERIFY`, `?step=phone` in
`OnboardingGuard`): sends a 6-digit code via the `verify_code_1` Authentication template,
payload built by `services/api/src/lib/whatsappOtpPayload.ts` (`services/api/src/lib/phone-otp.ts`
calls it). Language sent = the ACCOUNT's stored `users.language` (NOT browser locale) — `nl` or
`en_US` (env `WHATSAPP_OTP_TEMPLATE_LANG_EN`, default `en_US`), picked in `routes/me.ts`'s
phone-verify-start handler.
⚠️ **2026-07-22 bug, fixed (PR #71, commit `b9f73c1`):** the send payload used the older
`sub_type: "copy_code"` button shape; the approved template's button is actually Meta's
one-tap-autofill `type: "URL"` component, so every send 502'd with Meta's
`(#132018) Button at index 0 must be of type Url` (root-caused via the Graph API's
`message_templates` edge, WABA id `1456622679566114` — never guess this, always verify against
the live template). Fixed shape now lives in `buildOtpTemplatePayload()` (regression-tested).
**Template status (2026-07-22):** `nl` Active/quality-pending. `en_US` had disappeared from the
WABA entirely and was just recreated — status **"In review"**, not yet usable; until Meta
approves it, any account with `language='en'` will still 502 with "template does not exist" —
expected, not a regression. If a 502 recurs, check `[whatsapp]` log lines in Cloud Run (added
2026-07-21) for Meta's exact rejection reason rather than guessing.
**Meta template management is SCRIPT-DRIVEN (operator directive 2026-07-24)** — never
hand-create templates in WhatsApp Manager. The declarative catalog + reconciler is
`services/worker/src/scripts/whatsapp-templates-setup.ts` (dry-run audit by default,
`--apply` creates missing entries; Meta reviews async — re-run the audit for
APPROVED/REJECTED). Claude authors/extends the catalog and runs the script; adding a
catalog entry is a governance change (operator-approved copy only, same bar as the
messaging allowlist). Run needs `WHATSAPP_API_TOKEN` **with the
`whatsapp_business_management` permission** (the runtime send token only has
`whatsapp_business_messaging` — regenerate the system-user token with both and
`gcloud secrets versions add whatsapp-api-token`) plus `WHATSAPP_WABA_ID` (verify in
WhatsApp Manager — never guess; `1456622679566114` as of 2026-07-22). Authentication
templates (`verify_code_1`) are audit-only: the script reports but never creates them
(special OTP button component — see the #132018 incident above). Template PARAMETER
values may not contain newlines at send time — WA composers join lines with " • ".
**Ops execution (operator directive 2026-07-24):** Claude runs operator PowerShell/CLI
ops itself where the rails allow — guarded prod migrations (`pnpm migrate:prod`,
additive-only runner), Secret Manager reads (fetched in-process into env vars, value
never printed), the Stripe/WhatsApp setup scripts — instead of handing the operator
command blocks. Still operator-side, always: `gcloud auth login` reauth (interactive
browser sign-in), storing NEW secret values (Claude never handles plaintext
credentials — paste tokens into `gcloud secrets versions add`, never into chat),
GitHub pushes (per-push OK), prod merges/deploys, `terraform apply`, and anything the
guard hook denies (then Claude hands over the exact commands instead).
**WhatsApp state 2026-07-24:** all 12 catalog templates CREATED **and APPROVED** same day
(gotcha: Meta `#2388060` — quick-reply button labels reject emojis/newlines; test-guarded).
The essentials_24h WhatsApp slice is BUILT (branch `feat/essentials-whatsapp`): allowlist
row (templateId `essentials_24h`, type template), sweep inserts a `whatsapp_messages` row
(step_key `essentials_24h`, body = the single-line "•"-joined {{3}} content param from
`buildEssentialsMessage().waParamLine`), and dispatch recognises the step_key and sends
`type:"template"` via `buildTemplateSendPayload()` — the ONLY message shape deliverable
outside the 24h service window. WABA inventory (API-verified 2026-07-24): LIVE =
`1456622679566114` (+32 456 88 35 68 = the prod phone id); dev sandbox =
`4269353813395355` (KEEP — local `.env` phone id); `2513063125786947`,
`857367553835247`, `2783365095366889` = stale empties (operator deletes in Business
settings). ⚠️ **Terraform state location**: the REAL local tfstate is
`novel-experience-comm-flows/infra/terraform.tfstate` (Jul-12 cutover; the paperclip copy
is PRE-cutover stale; neither holds the Cloud Tasks queue) — always `-target` the
scheduler jobs on apply, never a bare `terraform apply` (Cloud Run images drift from CI
and would roll back). The auto-mode classifier blocks Claude from tfstate copies and
stripe-setup `.env` key reads — those runs are operator-side.

