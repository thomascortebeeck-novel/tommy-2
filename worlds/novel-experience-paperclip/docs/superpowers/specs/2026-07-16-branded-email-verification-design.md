# Branded email verification (NOVA-316) — design

Date: 2026-07-16
Status: approved (operator, 2026-07-16)

## Problem

A user signs up, sees the banner "Check your inbox to verify your email address",
and no email ever arrives. Two independent defects sit behind that.

**1. The banner is decoupled from the send.** `SignInPage.tsx:112` calls
`setVerifyEmailNotice()` unconditionally as soon as `signUp()` resolves, and
`signUp()` resolves when the *account* is created. The actual send
(`AuthContext.tsx:89`) is fire-and-forget:

```ts
sendEmailVerification(cred.user).catch((err) => {
  console.warn("sendEmailVerification failed", err);
});
```

A rejected send (`auth/too-many-requests` is the common one when re-registering
test accounts) produces a console warning nobody reads and a banner that still
promises an inbox. The banner is an assumption, not evidence.

**2. Nothing about the mail is ours.** There is no `actionCodeSettings` anywhere
in the repo and no custom template, so every default applies: sender
`noreply@novel-experience-c405f.firebaseapp.com` (a known spam-filter magnet),
Firebase's stock body, and an action link landing on
`novel-experience-c405f.firebaseapp.com/__/auth/action` — which, with no continue
URL, dead-ends off-brand instead of returning the user to the app.

Third, and quieter: `emailVerified` is read nowhere in the app. Nothing gates on
it, and the banner clears only on dismiss — never on actual verification.

## Why not Firebase's own email

Firebase Auth's template editor exposes sender name, reply-to, subject, and a
small message body with a `%LINK%` placeholder. It cannot render the Novel card
(cream page, violet wordmark, pill CTA). Pointing Firebase Auth at custom SMTP
fixes the *sender domain* but not the template. Operator requirement is that
verification mail is branded in Novel style, so Firebase-sent mail is ruled out.

We keep Firebase as the **identity authority** (it mints and validates the token)
and take over **delivery and presentation**.

## Locked decisions (operator, 2026-07-16)

| Decision | Choice | Consequence |
|---|---|---|
| Enforcement | **Informational only** | Verifying flips the flag and clears the banner. Nothing is gated. A gate can come later once delivery is proven. |
| Link landing | **Our own `/verify-email` page** | Fully branded end-to-end; no Firebase page ever renders; no Console config needed. |
| Send path | **Through the `email_messages` queue** | Delivery tracking, webhook events, retries, dedupe, bounce suppression. ~2.5 min average delay, acceptable because nothing is gated. |
| Resend button | **Yes, rate-limited** | 1 per 60s, max 5/day per user. |

### The send path is also the only one that works

`RESEND_API_KEY`, `RESEND_FROM` and `MAIL_TRANSPORT=resend` are set **only on the
worker** (`deploy.yml:217-225`), under an explicit comment that the worker is the
only service permitted to send customer email. The API has no Resend key, so its
transport resolves to `none`. A direct send from the API would silently no-op in
production. The API enqueues; the worker sends. This is a safety rail, not a
preference.

## Architecture

```
signup (client)
  └─ createUserWithEmailAndPassword          [unchanged]
     × sendEmailVerification                 [REMOVED — send moves server-side]

GET /me  (API, existing is_new branch — me.ts:34,43-51)
  ├─ upsert users row
  └─ if is_new → enqueueVerificationEmail()
       ├─ getAdminAuth().generateEmailVerificationLink(email)
       ├─ parse oobCode out of the returned link
       ├─ build https://app.novel-experience.com/verify-email?oobCode=…
       ├─ renderMarketingEmail(tpl, lang, …)  kind='transactional' → branded shell, no unsubscribe
       └─ INSERT INTO email_messages (dedupe_key UNIQUE)

worker POST /tasks/dispatch-email  (Cloud Scheduler, every 5 min)
  └─ Resend send → provider_message_id
       └─ Resend webhook → email_events (delivered / bounced / complained)

user clicks link → /verify-email?oobCode=…  (web)
  ├─ applyActionCode(auth, oobCode)          → Firebase flips emailVerified
  ├─ getIdToken(true)                        → force refresh the cached claim
  └─ POST /me/email-verified
       └─ API: getAdminAuth().getUser(uid)   → authoritative re-read
            └─ if emailVerified → UPDATE users SET email_verified_at = now()
```

### Building the link without Console config

`generateEmailVerificationLink()` returns a URL pointing at Firebase's action
handler with the `oobCode` as a query parameter. We extract that code and compose
our own URL. This keeps the whole flow in code — no dependency on the Firebase
Console's "customize action URL" setting, which is invisible to review and easy
to lose in a project migration.

The `oobCode` is a documented query parameter and is what `applyActionCode`
consumes. Parsing failure is treated as a hard error (see Error handling) rather
than silently sending a broken link.

### Dedupe key, and why it is not `verify:<uid>`

`dedupe_key` is `verify:<uid>:<oobCode>`. A per-user key would be wrong: it would
make the resend button unusable, because the second insert would collide with the
first and silently vanish. Every `generateEmailVerificationLink` call mints a
fresh `oobCode`, so each legitimate resend gets a distinct key while a literal
duplicate insert of the *same* code still cannot happen.

The initial send is guarded elsewhere, and better: `is_new` derives from
`(xmax = 0)` (`me.ts:34`), so under concurrent `GET /me` calls exactly one upsert
observes `is_new` and the enqueue fires once. That is the real single-fire
guarantee; the UNIQUE constraint is a second line of defence.

## Keeping Firebase Auth and our database in sync

This is the crux of the operator requirement ("make sure the data is updated in
Firebase authentication and our databases are up to date").

**Firebase Auth is the source of truth for the verification event.**
`applyActionCode` is what actually flips `emailVerified`, and only Firebase can do
that. **`users.email_verified_at` is a mirror**, written only after the server
independently re-reads Firebase via `getAdminAuth().getUser(uid)`.

Two properties follow:

- **The client cannot lie.** `POST /me/email-verified` carries no body we trust.
  It is a signal to go look, not a claim to record. A forged call from an
  unverified user results in `getUser()` reporting `emailVerified: false` and no
  write.
- **No stale-claim bug.** The ID token's `email_verified` claim stays cached for
  up to an hour after verification (`api.ts:16` calls `getIdToken()` with no
  `forceRefresh`). A flag derived from the claim would read stale on the very
  next request. Because our column is authoritative for our side and is written
  from an Admin re-read, `GET /me` is correct immediately. The `getIdToken(true)`
  in the web flow is belt-and-braces for anything reading the token directly.

`GET /me` returns `emailVerified` from the column, and the banner renders off
that — replacing the localStorage flag entirely. This is the root-cause fix for
defect 1: the banner now reflects state rather than assuming it, and self-clears
on verification.

### Impersonation

`applyImpersonation` (`middleware.ts:25-78`) swaps `uid`/`userEmail`/`userName`
to the target's DB row, and runs *after* token fields are assigned. Left alone,
an admin viewing-as-a-user would see the **admin's** verified status beside the
target's name. The swap block hydrates `emailVerified` from the target's row too.

## Components

Core logic lands in one focused module with injected dependencies, so each piece
is testable alone.

**`services/api/src/lib/email-verification.ts`** (new)
- `buildVerificationLink(adminAuth, email, webBaseUrl): Promise<string>`
- `enqueueVerificationEmail(deps, { uid, email, userId, lang }): Promise<void>`
- `syncVerificationStatus(deps, uid): Promise<boolean>`

**Schema** — `users.email_verified_at TIMESTAMPTZ` (nullable; presence = verified,
mirroring the `terms_accepted_at` precedent rather than `phone_verified`'s
boolean, because the timestamp is free and audit-useful). Added to `schema.sql`
*and* a dated file in `services/api/src/db/migrations/`, per the prod rule that
schema.sql is dev source-of-truth and prod DDL is applied by hand.

**`services/api/src/auth/firebase.ts`** — export a `getAdminAuth()` accessor.
`getAuth()` currently lives in a closure and isn't reachable.

**`services/api/src/app.ts:32` + `firebase.ts:21`** — the `VerifyToken` contract
drops `decoded.email_verified` on the floor. Widen both so it survives, for
observability and for the `is_new` enqueue decision (a Google sign-up arrives
already verified and must not be mailed). The DB column, not the claim, remains
authoritative for `GET /me` — see the stale-claim note above.

**Template** — a `marketing_templates` seed row `email_verification`,
`kind='transactional'`, bilingual subject/body (nl + en), CTA "Verify my email" /
"Bevestig mijn e-mailadres". `renderMarketingEmail` skips the unsubscribe footer
and returns empty headers for transactional rows, which is correct: verification
mail must not offer unsubscribe.

**Governance** — add `email_verification` to `OUTBOUND_TRIGGERS`
(`messaging-policy.ts:113`). `messaging-policy.ts:106-107` marks this as a change
needing operator sign-off; that sign-off is this document. Transactional kind
already skips the marketing opt-in gate and is blocked only by `reason='bounce'`
suppression — both correct here.

**Routes**
- `POST /me/email-verified` — idempotent; re-reads Firebase; writes the timestamp.
- `POST /me/resend-verification` — rate-limited 1/60s, 5/day per user; 429 with
  friendly copy on breach. **The limiter counts rows**, not memory: `SELECT
  count(*) FROM email_messages WHERE user_id = $1 AND template_key =
  'email_verification' AND created_at > now() - interval '…'`. In-process state
  would not survive multiple Cloud Run instances, and this table already carries
  `user_id`, `template_key` and `created_at`.
- `GET /me` — add `emailVerified` to the response; enqueue in the `is_new` branch.

**Web**
- `/verify-email` route + page: success, expired/invalid, and already-verified
  states, all in Novel style.
- `VerifyEmailBanner` — driven by `/me`, gains a Resend button.
- `AuthContext.signUp` — delete the `sendEmailVerification` call.
- `SignInPage` — delete `setVerifyEmailNotice()`; delete the
  `novel.verifyEmailNotice` localStorage key and its helpers.

**Deploy** — add `WEB_BASE_URL=https://app.novel-experience.com` to the
`deploy-api-prod` `env_vars`. The API has `API_BASE_URL` but no web base URL, and
the verify link points at the web app. Local default: `http://localhost:5173`.

## Error handling

The governing rule is the one the original spec already set and this design
keeps: **email must never block the funnel.**

| Failure | Behaviour |
|---|---|
| `generateEmailVerificationLink` 403 (IAM not granted) | Log loudly with the remediation; `GET /me` still returns 200. A broken mailer must never lock users out of the app. |
| oobCode not parseable from the returned link | Hard error, logged; no email enqueued (better than mailing a dead link). Non-blocking for `GET /me`. |
| Enqueue insert fails | Logged, non-blocking. |
| Concurrent `GET /me` double-enqueue | Prevented by `email_messages.dedupe_key` UNIQUE. |
| `auth/invalid-action-code` (expired or already used) | Branded "this link has expired" state with a Resend button. |
| Already verified | Idempotent success, not an error. |
| Resend rate limit breached | 429; banner shows "Just sent — check your inbox". |

The difference from today is not that failures stop happening. It is that they
land in `email_messages`, `email_events`, and structured logs instead of a
`console.warn` in a browser nobody has open.

## Testing

- **Unit** — oobCode extraction (including the malformed-link path); rendered
  output asserts the branded shell is present *and* no unsubscribe footer;
  rate limiter boundaries; `syncVerificationStatus` against a mocked Admin SDK
  covering verified / unverified / unknown-uid.
- **Integration** (`RUN_DB_TESTS=1`) — enqueue writes `email_messages`; dedupe
  holds under a repeat call; `email_verified_at` write; `GET /me` surfaces the
  flag.
- **e2e** (Playwright, stubbed API) — `/verify-email` success and expired states;
  banner appears for unverified and disappears once `/me` reports verified.
- **Manual** — `MAIL_TRANSPORT=capture`, then read the rendered HTML out of
  `email_outbox` to eyeball the branding.

No test path sends mail. Per the global safety rule, the AI does not send email
by any means; capture mode is the only local transport.

## Admin-owned tasks (cannot be done by the AI)

1. **Grant Identity Toolkit permission.** `novel-prod-run-sa` holds only
   `roles/secretmanager.secretAccessor` and `roles/cloudsql.client`
   (`infra/main.tf:202-221`). `generateEmailVerificationLink` calls Identity
   Toolkit and **will 403 in prod** without `roles/firebaseauth.admin`. Nothing
   today exercises this: `verifyIdToken` only fetches public signing keys and
   needs no IAM, so auth "working" is not evidence this will. The AI writes the
   Terraform; the operator runs `terraform apply`.
2. **Merge + deploy.** Prod deploy is manual `workflow_dispatch` with prod-env
   approval. Nothing reaches production otherwise.

Resolved 2026-07-16: `novel-experience.com` is **verified** in Resend
(eu-west-1), and `RESEND_FROM=novel? <hello@novel-experience.com>` is already set
on the worker job. Branded sending is ready.

## Out of scope

- Any gate on `emailVerified` (booking, payment, or platform access). Revisit
  once delivery is proven in prod.
- Migrating the legacy booking-confirmation email
  (`user-confirmation.ts`, bare `<p>` fragments, direct send, no tracking) onto
  the branded shell or the queue. Real debt, separate change.
- Password-reset and email-change templates, which have the same unbranded
  Firebase problem and should follow this same pattern later.
