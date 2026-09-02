# Branded Email Verification (NOVA-316) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace Firebase's unbranded, silently-failing verification email with a Novel-branded email that we mint, render, queue, send via Resend, and track — and keep Firebase Auth and our `users` table in sync.

**Architecture:** Firebase stays the identity authority (it mints the `oobCode` and validates it). We take over delivery and presentation. The API calls `generateEmailVerificationLink()`, extracts the `oobCode`, rebuilds the URL against our own `/verify-email` page, renders through the existing `renderMarketingEmail` branded shell as `kind='transactional'` (no unsubscribe footer), and inserts into `email_messages`. The worker — the **only** service with a Resend key — dispatches it. On click, our page calls `applyActionCode`, then the API re-reads Firebase via `getUser()` and writes `users.email_verified_at`.

**Tech Stack:** TypeScript, Express, Postgres (`@novel/db`), firebase-admin, React + Vite, Vitest, Playwright, Resend.

**Spec:** `docs/superpowers/specs/2026-07-16-branded-email-verification-design.md`

## Global Constraints

- **The AI must never send email.** Every local/test path runs `MAIL_TRANSPORT=capture`. Never set `MAIL_TRANSPORT=resend` in any `.env`, test, or script.
- **The API never sends email.** It only inserts into `email_messages`. Only the worker has `RESEND_API_KEY` (`deploy.yml:217-225`). A direct send from the API silently no-ops in prod.
- **Email must never block the funnel.** Every enqueue/link-generation failure is caught and logged; `GET /me` still returns 200.
- **Verification is informational only.** Nothing gates on `emailVerified` in this change. Do not add guards, redirects, or blocking UI.
- **Copy rules (VOICE-AND-TONE):** no dashes in customer copy, no raw ISO dates. Enforced by existing tests.
- **DB writes:** every DDL goes in BOTH `services/api/src/db/schema.sql` (idempotent, dev source of truth) AND a new dated file in `services/api/src/db/migrations/`. Never run `pnpm db:seed` against prod.
- **Branch:** `feat/nova-316-branded-email-verification` (already created off `develop`). Never push without explicit per-push approval.
- **i18n:** every user-facing string gets both `nl` and `en` keys in `apps/web/src/i18n/locales/`.

## File Structure

| File | Responsibility |
|---|---|
| `services/api/src/lib/email-verification.ts` **(new)** | The whole feature's server logic: build link, enqueue, sync. Injected deps, no global state. |
| `services/api/src/lib/__tests__/email-verification.test.ts` **(new)** | Unit tests for the above. |
| `services/api/src/auth/firebase.ts` | Export `getAdminAuth()`; surface `email_verified` from the token. |
| `services/api/src/app.ts` | Widen the `VerifyToken` contract. |
| `services/api/src/routes/me.ts` | `GET /me` flag + enqueue; `POST /me/email-verified`; `POST /me/resend-verification`. |
| `services/api/src/routes/middleware.ts` | Hydrate `emailVerified` in `applyImpersonation`. |
| `services/api/src/db/schema.sql` | `users.email_verified_at` + `email_verification` template seed. |
| `services/api/src/db/migrations/2026-07-16-email-verification.sql` **(new)** | Same DDL for prod, applied by hand. |
| `packages/shared/src/messaging-policy.ts` | Add `email_verification` to `OUTBOUND_TRIGGERS`. |
| `apps/web/src/pages/VerifyEmailPage.tsx` **(new)** | The branded landing page: success / expired / already-verified. |
| `apps/web/src/components/VerifyEmailBanner.tsx` | Rewire from localStorage to `/me`; add Resend button. |
| `apps/web/src/auth/AuthContext.tsx` | Delete the client-side `sendEmailVerification`. |
| `apps/web/src/pages/SignInPage.tsx` | Delete `setVerifyEmailNotice()`. |
| `apps/web/src/App.tsx` | Register `/verify-email` (public route — the user may click from any browser). |
| `.github/workflows/deploy.yml` | `WEB_BASE_URL` on the API job. |
| `infra/main.tf` | `roles/firebaseauth.admin` on `novel-prod-run-sa`. |

---

### Task 1: Schema — `email_verified_at` + template seed

**Files:**
- Modify: `services/api/src/db/schema.sql` (users ALTER block; template seed near `:1545`)
- Create: `services/api/src/db/migrations/2026-07-16-email-verification.sql`

**Interfaces:**
- Consumes: nothing.
- Produces: column `users.email_verified_at TIMESTAMPTZ NULL`; `marketing_templates` row with `template_key='email_verification'`, `kind='transactional'`, `status='active'`.

**Note on the template row:** `cta_url` is seeded as a placeholder. It is **overridden per-send** with the user's verify link in Task 5 — `cta_url` is a static column and the link is per-user. Do not rely on the seeded value.

- [ ] **Step 1: Add the column to schema.sql**

Add next to the other idempotent user ALTERs (e.g. after the `terms_accepted_at` block around `:742`):

```sql
-- NOVA-316: branded email verification. Nullable timestamp, presence = verified
-- (mirrors terms_accepted_at rather than phone_verified's boolean: the timestamp
-- is free and audit-useful). This column is a MIRROR of Firebase Auth, written
-- only after a server-side getUser() re-read confirms it — never from a client
-- claim, and never from the ID token (whose email_verified claim stays cached
-- for up to an hour after the user actually verifies).
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;
```

- [ ] **Step 2: Add the template seed to schema.sql**

Append to the `INSERT INTO marketing_templates` VALUES list (around `:1545`), before its `ON CONFLICT`:

```sql
  ('email_verification', 'email', 'transactional', 'Email verification',
   'Bevestig je e-mailadres',
   'Confirm your email address',
   E'Hoi {{first_name}},\n\nNog één klik en je account is klaar. Bevestig hieronder je e-mailadres.\n\nWas jij dit niet? Dan mag je deze mail rustig negeren.',
   E'Hi {{first_name}},\n\nOne click and your account is ready. Confirm your email address below.\n\nWasn''t you? You can safely ignore this mail.',
   'Bevestig mijn e-mailadres', 'Confirm my email address',
   'https://app.novel-experience.com/verify-email', 'email_verification', NULL, 'active'),
```

Verify the existing statement ends with `ON CONFLICT (template_key) DO NOTHING;` — if it does not, the seed is not idempotent and re-running `db:seed` will error. Fix it if needed.

- [ ] **Step 3: Create the prod migration**

Create `services/api/src/db/migrations/2026-07-16-email-verification.sql` with the DDL copied **verbatim**, following the header convention of the existing `2026-07-12-taxonomy-admin-seo.sql`:

```sql
-- NOVA-316 branded email verification — prod migration, 2026-07-16.
-- schema.sql stays the dev source of truth; this file is the hand-applied
-- prod copy. NEVER run `pnpm db:seed` against prod: it also upserts dev fixtures.
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;

INSERT INTO marketing_templates
  (template_key, channel, kind, name, subject_nl, subject_en, body_md_nl, body_md_en,
   cta_label_nl, cta_label_en, cta_url, utm_campaign, goal, status)
VALUES
  ('email_verification', 'email', 'transactional', 'Email verification',
   'Bevestig je e-mailadres',
   'Confirm your email address',
   E'Hoi {{first_name}},\n\nNog één klik en je account is klaar. Bevestig hieronder je e-mailadres.\n\nWas jij dit niet? Dan mag je deze mail rustig negeren.',
   E'Hi {{first_name}},\n\nOne click and your account is ready. Confirm your email address below.\n\nWasn''t you? You can safely ignore this mail.',
   'Bevestig mijn e-mailadres', 'Confirm my email address',
   'https://app.novel-experience.com/verify-email', 'email_verification', NULL, 'active')
ON CONFLICT (template_key) DO NOTHING;
```

- [ ] **Step 4: Apply locally and verify**

```bash
cd /c/Users/ThomasCortebeeck/novel-experience-paperclip
pnpm db:seed
```

Then confirm both landed (no `psql` on this box — use node/pg):

```bash
node -e "const{Client}=require('pg');const c=new Client({connectionString:'postgres://novel:novel@localhost:5432/novel'});c.connect().then(()=>c.query(\"SELECT column_name FROM information_schema.columns WHERE table_name='users' AND column_name='email_verified_at'\")).then(r=>{console.log('column rows:',r.rowCount);return c.query(\"SELECT template_key,kind,status FROM marketing_templates WHERE template_key='email_verification'\")}).then(r=>{console.log(r.rows);return c.end()})"
```

Expected: `column rows: 1` and `[ { template_key: 'email_verification', kind: 'transactional', status: 'active' } ]`

- [ ] **Step 5: Re-run seed to prove idempotency**

```bash
pnpm db:seed
```

Expected: succeeds again with no error (this is the exact class of bug that bit `uq_one_active_dayof_custom` in NOVA-315).

- [ ] **Step 6: Commit**

```bash
git add services/api/src/db/schema.sql services/api/src/db/migrations/2026-07-16-email-verification.sql
git commit -m "feat(db): users.email_verified_at + email_verification template (NOVA-316)"
```

---

### Task 2: Governance — allowlist the trigger

**Files:**
- Modify: `packages/shared/src/messaging-policy.ts:113-181`
- Test: `packages/shared/src/__tests__/messaging-policy.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `"email_verification"` is a valid `OutboundTrigger`.

- [ ] **Step 1: Write the failing test**

Add to `packages/shared/src/__tests__/messaging-policy.test.ts`, next to the existing `OUTBOUND_TRIGGERS` assertions (~`:280`):

```ts
it("allowlists email_verification (operator-approved 2026-07-16, NOVA-316)", () => {
  expect(OUTBOUND_TRIGGERS).toContain("email_verification");
});
```

- [ ] **Step 2: Run it to make sure it fails**

```bash
cd /c/Users/ThomasCortebeeck/novel-experience-paperclip
pnpm --filter @novel/shared test -- messaging-policy
```

Expected: FAIL — `expected [ … ] to include 'email_verification'`

- [ ] **Step 3: Add the trigger**

In `packages/shared/src/messaging-policy.ts`, add immediately after the `"account_created"` entry (`:115`):

```ts
  /** Signup needs its address confirmed → branded verification email.
   *  Operator-approved 2026-07-16 (NOVA-316). Transactional, email only:
   *  it carries no marketing content and must reach the user regardless of
   *  marketing_opt_in. Not admin-authored — the body is a seeded template and
   *  the CTA link is minted per-user by Firebase Admin. */
  "email_verification",
```

- [ ] **Step 4: Run the test**

```bash
pnpm --filter @novel/shared test -- messaging-policy
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/messaging-policy.ts packages/shared/src/__tests__/messaging-policy.test.ts
git commit -m "feat(shared): allowlist email_verification trigger (NOVA-316)"
```

---

### Task 3: Expose Firebase Admin auth + the `email_verified` claim

**Files:**
- Modify: `services/api/src/auth/firebase.ts`
- Modify: `services/api/src/app.ts:32` (the `VerifyToken` type)

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `getAdminAuth(): Auth` — the initialized `firebase-admin/auth` instance.
  - `VerifyToken` now resolves `{ uid: string; email?: string; name?: string; emailVerified?: boolean }`.

**Why the claim matters even though the DB column is authoritative:** a Google sign-up arrives already verified. Without the claim, `GET /me` would mail those users a pointless verification email.

- [ ] **Step 1: Widen the VerifyToken contract**

In `services/api/src/app.ts`, change the `VerifyToken` type (`:32`) to include the flag:

```ts
export type VerifyToken = (
  token: string,
) => Promise<{ uid: string; email?: string; name?: string; emailVerified?: boolean }>;
```

- [ ] **Step 2: Update firebase.ts**

Replace the body of `services/api/src/auth/firebase.ts` with:

```ts
/**
 * Firebase Admin auth verifier (PRD §FR-AUTH, §11).
 * Initialises once; uses emulator when FIREBASE_AUTH_EMULATOR_HOST is set.
 */
import { initializeApp, getApps } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import type { VerifyToken } from "../app.js";

function initFirebase() {
  if (getApps().length === 0) {
    // ADC — no explicit credential needed when running on GCP / with GOOGLE_APPLICATION_CREDENTIALS
    initializeApp();
  }
}

/**
 * The initialized Admin Auth instance (NOVA-316).
 *
 * verifyIdToken only fetches public signing keys and needs NO IAM, but
 * generateEmailVerificationLink/getUser call Identity Toolkit and DO: the
 * runtime SA needs roles/firebaseauth.admin. Auth "working" is therefore not
 * evidence that these calls will — they 403 without the grant (infra/main.tf).
 */
export function getAdminAuth(): Auth {
  initFirebase();
  return getAuth();
}

export function makeFirebaseVerifyToken(): VerifyToken {
  const auth = getAdminAuth();
  return async (token: string) => {
    const decoded = await auth.verifyIdToken(token);
    return {
      uid: decoded.uid,
      email: decoded.email,
      name: decoded.name,
      emailVerified: decoded.email_verified,
    };
  };
}
```

- [ ] **Step 3: Typecheck**

```bash
pnpm --filter @novel/api typecheck
```

Expected: clean. If another implementation of `VerifyToken` (e2e/test stubs) now fails to satisfy the type, it will surface here — the new field is optional, so stubs should still compile.

- [ ] **Step 4: Commit**

```bash
git add services/api/src/auth/firebase.ts services/api/src/app.ts
git commit -m "feat(api): export getAdminAuth + surface email_verified claim (NOVA-316)"
```

---

### Task 4: `buildVerificationLink` — mint the link, rebuild it as ours

**Files:**
- Create: `services/api/src/lib/email-verification.ts`
- Create: `services/api/src/lib/__tests__/email-verification.test.ts`

**Interfaces:**
- Consumes: `getAdminAuth` (Task 3) — but injected, not imported, in the function itself.
- Produces:
  ```ts
  export interface VerificationAuth {
    generateEmailVerificationLink(email: string): Promise<string>;
    getUser(uid: string): Promise<{ emailVerified: boolean }>;
  }
  export function buildVerificationLink(
    auth: VerificationAuth,
    email: string,
    webBaseUrl: string,
  ): Promise<{ url: string; oobCode: string }>;
  ```

Returns the code alongside the URL deliberately: Task 5 needs the `oobCode` for the `dedupe_key`, and re-parsing it back out of the URL we just built would duplicate the parse and force a non-null assertion.

- [ ] **Step 1: Write the failing test**

Create `services/api/src/lib/__tests__/email-verification.test.ts`:

```ts
import { describe, it, expect, vi } from "vitest";
import { buildVerificationLink, type VerificationAuth } from "../email-verification.js";

function fakeAuth(link: string): VerificationAuth {
  return {
    generateEmailVerificationLink: vi.fn().mockResolvedValue(link),
    getUser: vi.fn(),
  };
}

describe("buildVerificationLink (NOVA-316)", () => {
  it("rebuilds the Firebase link against our own page, carrying the oobCode", async () => {
    const auth = fakeAuth(
      "https://novel-experience-c405f.firebaseapp.com/__/auth/action?mode=verifyEmail&oobCode=ABC123&apiKey=xyz",
    );
    const r = await buildVerificationLink(auth, "a@b.com", "https://app.novel-experience.com");
    expect(r.url).toBe("https://app.novel-experience.com/verify-email?oobCode=ABC123");
    expect(r.oobCode).toBe("ABC123");
  });

  it("never points at firebaseapp.com (the whole point of the change)", async () => {
    const auth = fakeAuth("https://x.firebaseapp.com/__/auth/action?oobCode=Q");
    const r = await buildVerificationLink(auth, "a@b.com", "https://app.novel-experience.com");
    expect(r.url).not.toContain("firebaseapp.com");
  });

  it("tolerates a trailing slash on the base url", async () => {
    const auth = fakeAuth("https://x.firebaseapp.com/__/auth/action?oobCode=Q");
    const r = await buildVerificationLink(auth, "a@b.com", "https://app.novel-experience.com/");
    expect(r.url).toBe("https://app.novel-experience.com/verify-email?oobCode=Q");
  });

  it("throws when the link carries no oobCode rather than mailing a dead link", async () => {
    const auth = fakeAuth("https://x.firebaseapp.com/__/auth/action?mode=verifyEmail");
    await expect(
      buildVerificationLink(auth, "a@b.com", "https://app.novel-experience.com"),
    ).rejects.toThrow(/oobCode/);
  });

  it("throws on an unparseable link rather than mailing a dead link", async () => {
    const auth = fakeAuth("not-a-url");
    await expect(
      buildVerificationLink(auth, "a@b.com", "https://app.novel-experience.com"),
    ).rejects.toThrow();
  });
});
```

- [ ] **Step 2: Run it to make sure it fails**

```bash
pnpm --filter @novel/api test -- email-verification
```

Expected: FAIL — cannot resolve `../email-verification.js`

- [ ] **Step 3: Write the minimal implementation**

Create `services/api/src/lib/email-verification.ts`:

```ts
/**
 * Branded email verification (NOVA-316).
 *
 * Firebase stays the identity authority: it mints the oobCode and it alone can
 * flip emailVerified. We take over delivery and presentation — the stock
 * Firebase mail is unbranded, sends from firebaseapp.com, and dead-ends on a
 * Firebase-hosted page.
 *
 * Spec: docs/superpowers/specs/2026-07-16-branded-email-verification-design.md
 */

/** The slice of firebase-admin's Auth this module needs. Narrow on purpose: it
 *  keeps the unit tests free of the Admin SDK. */
export interface VerificationAuth {
  generateEmailVerificationLink(email: string): Promise<string>;
  getUser(uid: string): Promise<{ emailVerified: boolean }>;
}

/**
 * Mint a verification link and rebuild it to point at OUR page.
 *
 * generateEmailVerificationLink returns a URL aimed at Firebase's action
 * handler with the oobCode as a query param. We keep the code and throw the
 * rest away. Doing it here rather than via the Console's "customize action URL"
 * setting keeps the whole flow in code and reviewable.
 */
export async function buildVerificationLink(
  auth: VerificationAuth,
  email: string,
  webBaseUrl: string,
): Promise<{ url: string; oobCode: string }> {
  const firebaseLink = await auth.generateEmailVerificationLink(email);
  const oobCode = new URL(firebaseLink).searchParams.get("oobCode");
  if (!oobCode) {
    throw new Error(
      "Firebase verification link carried no oobCode; refusing to send a dead link",
    );
  }
  const base = webBaseUrl.replace(/\/+$/, "");
  // The code rides along: the caller needs it for the dedupe_key, and
  // re-parsing it out of the URL we just built would duplicate this parse.
  return { url: `${base}/verify-email?oobCode=${encodeURIComponent(oobCode)}`, oobCode };
}
```

- [ ] **Step 4: Run the tests**

```bash
pnpm --filter @novel/api test -- email-verification
```

Expected: PASS (5 tests)

- [ ] **Step 5: Commit**

```bash
git add services/api/src/lib/email-verification.ts services/api/src/lib/__tests__/email-verification.test.ts
git commit -m "feat(api): buildVerificationLink mints branded verify URLs (NOVA-316)"
```

---

### Task 5: `enqueueVerificationEmail` — render branded, insert to queue

**Files:**
- Modify: `services/api/src/lib/email-verification.ts`
- Modify: `services/api/src/lib/__tests__/email-verification.test.ts`

**Interfaces:**
- Consumes: `buildVerificationLink` (Task 4); `renderMarketingEmail`, `MarketingTemplateRow` from `../marketing-email.js`.
- Produces:
  ```ts
  export interface VerificationDeps {
    auth: VerificationAuth;
    query: <T>(sql: string, params?: unknown[]) => Promise<{ rows: T[]; rowCount: number | null }>;
    webBaseUrl: string;
  }
  export function enqueueVerificationEmail(
    deps: VerificationDeps,
    user: { userId: number; uid: string; email: string; firstName?: string | null; lang: "nl" | "en" },
  ): Promise<void>;
  ```

**Critical detail:** `cta_url` is a **static column** on `marketing_templates`, but the verify link is per-user. So we read the row and spread it with an overridden `cta_url`. Do not try to pass the link through `RenderParams` — the renderer only substitutes tokens in subject/body, never in `cta_url` (`marketing-email.ts:169-181`).

- [ ] **Step 1: Write the failing tests**

Append to `services/api/src/lib/__tests__/email-verification.test.ts`:

```ts
import { enqueueVerificationEmail, type VerificationDeps } from "../email-verification.js";

const TEMPLATE_ROW = {
  template_key: "email_verification",
  kind: "transactional" as const,
  subject_nl: "Bevestig je e-mailadres",
  subject_en: "Confirm your email address",
  body_md_nl: "Hoi {{first_name}},\n\nBevestig hieronder.",
  body_md_en: "Hi {{first_name}},\n\nConfirm below.",
  cta_label_nl: "Bevestig mijn e-mailadres",
  cta_label_en: "Confirm my email address",
  cta_url: "https://app.novel-experience.com/verify-email",
  utm_campaign: "email_verification",
};

function depsWith(inserts: unknown[][]): VerificationDeps {
  return {
    auth: {
      generateEmailVerificationLink: vi
        .fn()
        .mockResolvedValue("https://x.firebaseapp.com/__/auth/action?oobCode=CODE1"),
      getUser: vi.fn(),
    },
    webBaseUrl: "https://app.novel-experience.com",
    query: vi.fn(async (sql: string, params?: unknown[]) => {
      if (sql.includes("FROM marketing_templates")) {
        return { rows: [TEMPLATE_ROW], rowCount: 1 };
      }
      inserts.push(params ?? []);
      return { rows: [], rowCount: 1 };
    }) as VerificationDeps["query"],
  };
}

describe("enqueueVerificationEmail (NOVA-316)", () => {
  it("inserts a branded transactional row carrying the per-user link", async () => {
    const inserts: unknown[][] = [];
    const deps = depsWith(inserts);
    await enqueueVerificationEmail(deps, {
      userId: 7,
      uid: "uid7",
      email: "a@b.com",
      firstName: "Tom",
      lang: "en",
    });

    expect(inserts).toHaveLength(1);
    const [userId, toEmail, subject, html, , templateKey, kind, dedupeKey] = inserts[0]!;
    expect(userId).toBe(7);
    expect(toEmail).toBe("a@b.com");
    expect(subject).toBe("Confirm your email address");
    expect(templateKey).toBe("email_verification");
    expect(kind).toBe("transactional");
    expect(dedupeKey).toBe("verify:uid7:CODE1");
    // branded shell present
    expect(html).toContain("novel?");
    expect(html).toContain("#7c3aed");
    // per-user link present, firebase link absent
    expect(html).toContain("https://app.novel-experience.com/verify-email?oobCode=CODE1");
    expect(html).not.toContain("firebaseapp.com");
  });

  it("never renders an unsubscribe footer (transactional auth mail must not offer opt-out)", async () => {
    const inserts: unknown[][] = [];
    await enqueueVerificationEmail(depsWith(inserts), {
      userId: 7,
      uid: "uid7",
      email: "a@b.com",
      firstName: "Tom",
      lang: "en",
    });
    const html = inserts[0]![3] as string;
    expect(html).not.toMatch(/unsubscribe/i);
    expect(html).not.toMatch(/uitschrijven|schrijf je hier uit/i);
  });

  it("renders Dutch when lang is nl", async () => {
    const inserts: unknown[][] = [];
    await enqueueVerificationEmail(depsWith(inserts), {
      userId: 7,
      uid: "uid7",
      email: "a@b.com",
      firstName: "Tom",
      lang: "nl",
    });
    expect(inserts[0]![2]).toBe("Bevestig je e-mailadres");
  });

  it("throws when the seeded template row is missing (loud, not silent)", async () => {
    const deps = depsWith([]);
    deps.query = vi.fn(async () => ({ rows: [], rowCount: 0 })) as VerificationDeps["query"];
    await expect(
      enqueueVerificationEmail(deps, {
        userId: 7,
        uid: "uid7",
        email: "a@b.com",
        firstName: "Tom",
        lang: "en",
      }),
    ).rejects.toThrow(/email_verification/);
  });
});
```

- [ ] **Step 2: Run to verify failure**

```bash
pnpm --filter @novel/api test -- email-verification
```

Expected: FAIL — `enqueueVerificationEmail is not a function`

- [ ] **Step 3: Implement**

Append to `services/api/src/lib/email-verification.ts`:

```ts
import { renderMarketingEmail, type MarketingTemplateRow } from "./marketing-email.js";

const TEMPLATE_KEY = "email_verification";

export interface VerificationDeps {
  auth: VerificationAuth;
  query: <T>(sql: string, params?: unknown[]) => Promise<{ rows: T[]; rowCount: number | null }>;
  webBaseUrl: string;
}

export interface VerificationUser {
  userId: number;
  uid: string;
  email: string;
  firstName?: string | null;
  lang: "nl" | "en";
}

/**
 * Render the branded verification mail and put it on the queue.
 *
 * The API NEVER sends: only the worker holds RESEND_API_KEY (deploy.yml). This
 * inserts into email_messages; the worker's dispatch-email task picks it up
 * within ~5 min and Resend webhooks record delivery into email_events.
 */
export async function enqueueVerificationEmail(
  deps: VerificationDeps,
  user: VerificationUser,
): Promise<void> {
  const tplResult = await deps.query<MarketingTemplateRow>(
    `SELECT template_key, kind, subject_nl, subject_en, body_md_nl, body_md_en,
            cta_label_nl, cta_label_en, cta_url, utm_campaign
       FROM marketing_templates
      WHERE template_key = $1 AND status = 'active'`,
    [TEMPLATE_KEY],
  );
  const tpl = tplResult.rows[0];
  if (!tpl) {
    throw new Error(
      `marketing_templates row "${TEMPLATE_KEY}" is missing or not active; ` +
        "verification mail cannot render (re-apply schema.sql seed)",
    );
  }

  const { url, oobCode } = await buildVerificationLink(deps.auth, user.email, deps.webBaseUrl);

  // cta_url is a STATIC column; the verify link is per-user. Override it here.
  const rendered = renderMarketingEmail({ ...tpl, cta_url: url }, user.lang, {
    first_name: user.firstName ?? null,
  });

  // dedupe_key includes the oobCode, NOT just the uid: a per-user key would make
  // the resend button silently no-op on the UNIQUE collision. Single-fire of the
  // initial send is guaranteed upstream by GET /me's (xmax = 0) is_new check.
  await deps.query(
    `INSERT INTO email_messages
       (user_id, to_email, subject, html, headers, template_key, kind, dedupe_key)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (dedupe_key) DO NOTHING`,
    [
      user.userId,
      user.email,
      rendered.subject,
      rendered.html,
      JSON.stringify(rendered.headers),
      TEMPLATE_KEY,
      "transactional",
      `verify:${user.uid}:${oobCode}`,
    ],
  );
}
```

- [ ] **Step 4: Run the tests**

```bash
pnpm --filter @novel/api test -- email-verification
```

Expected: PASS (9 tests).

The params array is exactly `[userId, to_email, subject, html, headers, template_key, kind, dedupe_key]` — `$1..$8`, matching the test's 8-element destructure position for position. `kind` is passed as a param rather than hardcoded in the SQL precisely so the test can assert it.

- [ ] **Step 5: Commit**

```bash
git add services/api/src/lib/email-verification.ts services/api/src/lib/__tests__/email-verification.test.ts
git commit -m "feat(api): enqueueVerificationEmail renders branded mail to queue (NOVA-316)"
```

---

### Task 6: `syncVerificationStatus` — mirror Firebase into our DB

**Files:**
- Modify: `services/api/src/lib/email-verification.ts`
- Modify: `services/api/src/lib/__tests__/email-verification.test.ts`

**Interfaces:**
- Consumes: `VerificationDeps` (Task 5).
- Produces: `export function syncVerificationStatus(deps: VerificationDeps, uid: string): Promise<boolean>` — returns the authoritative verified state.

- [ ] **Step 1: Write the failing tests**

Append to the test file:

```ts
import { syncVerificationStatus } from "../email-verification.js";

describe("syncVerificationStatus (NOVA-316)", () => {
  function syncDeps(emailVerified: boolean) {
    const calls: string[] = [];
    const deps = {
      auth: {
        generateEmailVerificationLink: vi.fn(),
        getUser: vi.fn().mockResolvedValue({ emailVerified }),
      },
      webBaseUrl: "https://app.novel-experience.com",
      query: vi.fn(async (sql: string) => {
        calls.push(sql);
        return { rows: [], rowCount: 1 };
      }),
    } as unknown as VerificationDeps;
    return { deps, calls };
  }

  it("writes the timestamp when Firebase says verified", async () => {
    const { deps, calls } = syncDeps(true);
    await expect(syncVerificationStatus(deps, "uid7")).resolves.toBe(true);
    expect(calls.some((s) => /UPDATE users/.test(s) && /email_verified_at/.test(s))).toBe(true);
  });

  it("writes NOTHING when Firebase says not verified — a client cannot fake it", async () => {
    const { deps, calls } = syncDeps(false);
    await expect(syncVerificationStatus(deps, "uid7")).resolves.toBe(false);
    expect(calls.some((s) => /UPDATE users/.test(s))).toBe(false);
  });

  it("is idempotent: re-syncing does not move an existing timestamp", async () => {
    const { deps, calls } = syncDeps(true);
    await syncVerificationStatus(deps, "uid7");
    const update = calls.find((s) => /UPDATE users/.test(s))!;
    expect(update).toMatch(/email_verified_at IS NULL/);
  });
});
```

- [ ] **Step 2: Run to verify failure**

```bash
pnpm --filter @novel/api test -- email-verification
```

Expected: FAIL — `syncVerificationStatus is not a function`

- [ ] **Step 3: Implement**

Append to `services/api/src/lib/email-verification.ts`:

```ts
/**
 * Re-read Firebase and mirror the result into users.email_verified_at.
 *
 * Deliberately takes NO caller-supplied verification claim. The client calling
 * POST /me/email-verified is a signal to go look, never a claim to record — so a
 * forged call from an unverified user writes nothing. This also sidesteps the
 * stale-claim trap: the ID token's email_verified stays cached for up to an hour
 * after the user verifies, so reading the token here would report false.
 *
 * The `email_verified_at IS NULL` guard keeps it idempotent: the FIRST
 * verification's timestamp is the one that sticks.
 */
export async function syncVerificationStatus(
  deps: VerificationDeps,
  uid: string,
): Promise<boolean> {
  const record = await deps.auth.getUser(uid);
  if (!record.emailVerified) return false;

  await deps.query(
    `UPDATE users
        SET email_verified_at = now()
      WHERE firebase_uid = $1 AND email_verified_at IS NULL`,
    [uid],
  );
  return true;
}
```

- [ ] **Step 4: Run the tests**

```bash
pnpm --filter @novel/api test -- email-verification
```

Expected: PASS (12 tests)

- [ ] **Step 5: Commit**

```bash
git add services/api/src/lib/email-verification.ts services/api/src/lib/__tests__/email-verification.test.ts
git commit -m "feat(api): syncVerificationStatus mirrors Firebase into users (NOVA-316)"
```

---

### Task 7: Routes — `/me` flag + enqueue, verify, resend

**Files:**
- Modify: `services/api/src/routes/me.ts:18-71`
- Test: `services/api/src/__tests__/me-email-verification.test.ts` **(new)**

**Interfaces:**
- Consumes: `enqueueVerificationEmail`, `syncVerificationStatus`, `VerificationDeps` (Tasks 5-6); `getAdminAuth` (Task 3).
- Produces:
  - `GET /me` response gains `emailVerified: boolean`.
  - `POST /me/email-verified` → `{ emailVerified: boolean }`.
  - `POST /me/resend-verification` → `202 {}` | `429 { error: "rate_limited" }`.

- [ ] **Step 1: Write the failing tests**

Create `services/api/src/__tests__/me-email-verification.test.ts`. Follow the existing app-test harness in this directory (`admin-test-tools.test.ts` is the closest model for stubbing `verifyToken` and `@novel/db`):

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { makeApp } from "../app.js";

const rows: Record<string, unknown[]> = {};
const queryMock = vi.fn();
vi.mock("@novel/db", () => ({
  query: (...a: unknown[]) => queryMock(...a),
  withTransaction: vi.fn(),
}));

const enqueueMock = vi.fn().mockResolvedValue(undefined);
const syncMock = vi.fn().mockResolvedValue(true);
vi.mock("../lib/email-verification.js", () => ({
  enqueueVerificationEmail: (...a: unknown[]) => enqueueMock(...a),
  syncVerificationStatus: (...a: unknown[]) => syncMock(...a),
}));
vi.mock("../auth/firebase.js", () => ({ getAdminAuth: () => ({}) }));

function appWith(verified: boolean) {
  return makeApp({
    verifyToken: async () => ({
      uid: "uid7",
      email: "a@b.com",
      name: "Tom",
      emailVerified: verified,
    }),
  } as never);
}

beforeEach(() => {
  queryMock.mockReset();
  enqueueMock.mockClear();
  syncMock.mockClear();
});

describe("GET /me emailVerified (NOVA-316)", () => {
  it("reports emailVerified from the DB column, not the token claim", async () => {
    queryMock
      .mockResolvedValueOnce({
        rows: [{ user_id: 7, language: "en", terms_accepted_at: null, is_new: false,
                 email_verified_at: "2026-07-16T10:00:00Z" }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });

    // Token claim says FALSE (stale, as it is for up to an hour after verifying)
    const res = await request(appWith(false)).get("/me").set("Authorization", "Bearer t");
    expect(res.status).toBe(200);
    expect(res.body.emailVerified).toBe(true);
  });

  it("enqueues the verification mail on a real signup", async () => {
    queryMock
      .mockResolvedValueOnce({
        rows: [{ user_id: 7, language: "en", terms_accepted_at: null, is_new: true,
                 email_verified_at: null }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    await request(appWith(false)).get("/me").set("Authorization", "Bearer t");
    expect(enqueueMock).toHaveBeenCalledTimes(1);
  });

  it("does NOT enqueue on re-login", async () => {
    queryMock
      .mockResolvedValueOnce({
        rows: [{ user_id: 7, language: "en", terms_accepted_at: null, is_new: false,
                 email_verified_at: null }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    await request(appWith(false)).get("/me").set("Authorization", "Bearer t");
    expect(enqueueMock).not.toHaveBeenCalled();
  });

  it("does NOT enqueue for a Google signup that arrives already verified", async () => {
    queryMock
      .mockResolvedValueOnce({
        rows: [{ user_id: 7, language: "en", terms_accepted_at: null, is_new: true,
                 email_verified_at: null }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    await request(appWith(true)).get("/me").set("Authorization", "Bearer t");
    expect(enqueueMock).not.toHaveBeenCalled();
  });

  it("still returns 200 when the enqueue throws — email never blocks the funnel", async () => {
    enqueueMock.mockRejectedValueOnce(new Error("identity toolkit 403"));
    queryMock
      .mockResolvedValueOnce({
        rows: [{ user_id: 7, language: "en", terms_accepted_at: null, is_new: true,
                 email_verified_at: null }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const res = await request(appWith(false)).get("/me").set("Authorization", "Bearer t");
    expect(res.status).toBe(200);
  });
});

describe("POST /me/email-verified (NOVA-316)", () => {
  it("re-reads Firebase and returns the authoritative answer", async () => {
    const res = await request(appWith(false))
      .post("/me/email-verified")
      .set("Authorization", "Bearer t");
    expect(res.status).toBe(200);
    expect(res.body.emailVerified).toBe(true);
    expect(syncMock).toHaveBeenCalledWith(expect.anything(), "uid7");
  });
});

describe("POST /me/resend-verification (NOVA-316)", () => {
  it("enqueues when under the limit", async () => {
    queryMock
      .mockResolvedValueOnce({ rows: [{ user_id: 7, language: "en", email_verified_at: null }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ recent: "0", today: "0" }], rowCount: 1 });
    const res = await request(appWith(false))
      .post("/me/resend-verification")
      .set("Authorization", "Bearer t");
    expect(res.status).toBe(202);
    expect(enqueueMock).toHaveBeenCalledTimes(1);
  });

  it("429s inside the 60s window", async () => {
    queryMock
      .mockResolvedValueOnce({ rows: [{ user_id: 7, language: "en", email_verified_at: null }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ recent: "1", today: "1" }], rowCount: 1 });
    const res = await request(appWith(false))
      .post("/me/resend-verification")
      .set("Authorization", "Bearer t");
    expect(res.status).toBe(429);
    expect(enqueueMock).not.toHaveBeenCalled();
  });

  it("429s past 5 sends in a day", async () => {
    queryMock
      .mockResolvedValueOnce({ rows: [{ user_id: 7, language: "en", email_verified_at: null }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ recent: "0", today: "5" }], rowCount: 1 });
    const res = await request(appWith(false))
      .post("/me/resend-verification")
      .set("Authorization", "Bearer t");
    expect(res.status).toBe(429);
  });

  it("no-ops for an already-verified user", async () => {
    queryMock.mockResolvedValueOnce({
      rows: [{ user_id: 7, language: "en", email_verified_at: "2026-07-16T10:00:00Z" }],
      rowCount: 1,
    });
    const res = await request(appWith(true))
      .post("/me/resend-verification")
      .set("Authorization", "Bearer t");
    expect(res.status).toBe(202);
    expect(enqueueMock).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run to verify failure**

```bash
pnpm --filter @novel/api test -- me-email-verification
```

Expected: FAIL

- [ ] **Step 3: Implement**

In `services/api/src/routes/me.ts`, add imports:

```ts
import {
  enqueueVerificationEmail,
  syncVerificationStatus,
  type VerificationDeps,
} from "../lib/email-verification.js";
import { getAdminAuth } from "../auth/firebase.js";
```

Add a deps builder above `meRouter`:

```ts
/** WEB_BASE_URL is where the verify link points (the web app, not the API).
 *  Set on the prod API job in deploy.yml; localhost default for dev. */
function verificationDeps(): VerificationDeps {
  return {
    auth: getAdminAuth(),
    query,
    webBaseUrl: process.env.WEB_BASE_URL ?? "http://localhost:5173",
  };
}
```

Change the upsert (`:30-36`) to return the new column:

```ts
      const upsertResult = await query<{
        user_id: number;
        language: string;
        terms_accepted_at: string | null;
        email_verified_at: string | null;
        is_new: boolean;
      }>(
        `INSERT INTO users (firebase_uid, email, first_name)
         VALUES ($1, $2, $3)
         ON CONFLICT (firebase_uid) DO UPDATE
           SET email = EXCLUDED.email
         RETURNING user_id, language, terms_accepted_at, email_verified_at, (xmax = 0) AS is_new`,
        [uid, userEmail ?? null, userName ?? null]
      );
```

Add the enqueue inside the existing `is_new` branch, after the `account_created` block (`:51`):

```ts
        // NOVA-316: branded verification mail on a real signup only. Skipped for
        // providers that arrive pre-verified (Google), since there is nothing to
        // confirm. Fire-and-forget by design: a mail failure must never block or
        // fail GET /me — but unlike the old client-side call, the failure lands
        // in the logs and the queue rather than a console nobody reads.
        const { emailVerified } = req as AuthRequest;
        if (!emailVerified && userEmail) {
          try {
            await enqueueVerificationEmail(verificationDeps(), {
              userId: user.user_id,
              uid,
              email: userEmail,
              firstName: userName ?? null,
              lang: user.language === "nl" ? "nl" : "en",
            });
          } catch (verifyErr) {
            console.error("[me] verification enqueue failed", verifyErr);
          }
        }
```

Add `emailVerified` to the response (`:59-67`):

```ts
        emailVerified: user.email_verified_at !== null,
```

Add the two routes after the `GET /` handler:

```ts
  /**
   * POST /me/email-verified — called by the web /verify-email page right after
   * applyActionCode succeeds. Carries NO body: it is a signal to go look, not a
   * claim to trust. The API re-reads Firebase itself (NOVA-316).
   */
  router.post("/email-verified", requireAuth(deps), async (req, res, next) => {
    const { uid } = req as AuthRequest;
    try {
      const verified = await syncVerificationStatus(verificationDeps(), uid);
      res.json({ emailVerified: verified });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /me/resend-verification — the banner's Resend button.
   *
   * Rate limited by COUNTING ROWS, not in-process state: the API runs multiple
   * Cloud Run instances, so memory-based counters would not hold. 1 per 60s and
   * 5 per day per user, which is enough to recover from a spam-foldered mail and
   * not enough to weaponise the endpoint against an address.
   */
  router.post("/resend-verification", requireAuth(deps), async (req, res, next) => {
    const { uid, userEmail, userName } = req as AuthRequest;
    try {
      const userResult = await query<{
        user_id: number;
        language: string;
        email_verified_at: string | null;
      }>(
        `SELECT user_id, language, email_verified_at FROM users WHERE firebase_uid = $1`,
        [uid]
      );
      const user = userResult.rows[0];
      if (!user) return res.status(404).json({ error: "user_not_found" });

      // Already done, or no address to send to: succeed quietly rather than error.
      if (user.email_verified_at !== null || !userEmail) return res.status(202).json({});

      const limitResult = await query<{ recent: string; today: string }>(
        `SELECT
           count(*) FILTER (WHERE created_at > now() - interval '60 seconds') AS recent,
           count(*) FILTER (WHERE created_at > now() - interval '1 day')      AS today
         FROM email_messages
        WHERE user_id = $1 AND template_key = 'email_verification'`,
        [user.user_id]
      );
      const limits = limitResult.rows[0];
      if (limits && (Number(limits.recent) > 0 || Number(limits.today) >= 5)) {
        return res.status(429).json({ error: "rate_limited" });
      }

      await enqueueVerificationEmail(verificationDeps(), {
        userId: user.user_id,
        uid,
        email: userEmail,
        firstName: userName ?? null,
        lang: user.language === "nl" ? "nl" : "en",
      });
      res.status(202).json({});
    } catch (err) {
      next(err);
    }
  });
```

- [ ] **Step 4: Run the tests**

```bash
pnpm --filter @novel/api test -- me-email-verification
```

Expected: PASS (10 tests). If `makeApp`'s signature differs from the sketch, copy the harness shape from `services/api/src/__tests__/admin-test-tools.test.ts` verbatim rather than inventing one.

- [ ] **Step 5: Commit**

```bash
git add services/api/src/routes/me.ts services/api/src/__tests__/me-email-verification.test.ts
git commit -m "feat(api): /me emailVerified + verify + rate-limited resend routes (NOVA-316)"
```

---

### Task 8: Impersonation must not leak the admin's status

**Files:**
- Modify: `services/api/src/routes/middleware.ts:9-15` (AuthRequest), `:25-78` (`applyImpersonation`), `:122-125` + `:158-161` (populate)
- Test: `services/api/src/__tests__/middleware.impersonation.test.ts` (existing — extend it)

**Interfaces:**
- Consumes: `VerifyToken.emailVerified` (Task 3).
- Produces: `AuthRequest.emailVerified?: boolean`.

**Why:** `applyImpersonation` swaps `uid`/`userEmail`/`userName` to the target's DB row and runs *after* the token fields are assigned. Left alone, an admin viewing-as-a-user sees the **admin's** verified status beside the target's name.

- [ ] **Step 1: Write the failing test**

Add to the existing impersonation test file:

```ts
it("hydrates emailVerified from the target, not the admin (NOVA-316)", async () => {
  // admin token is verified; target row is NOT verified
  const req = await runImpersonation({
    adminToken: { uid: "adminUid", emailVerified: true },
    targetRow: { firebase_uid: "targetUid", email: "t@x.com", first_name: "T",
                 email_verified_at: null },
  });
  expect(req.uid).toBe("targetUid");
  expect(req.emailVerified).toBe(false);
});
```

Match the file's existing helper names; if `runImpersonation` does not exist, follow whatever harness the neighbouring tests use.

- [ ] **Step 2: Run to verify failure**

```bash
pnpm --filter @novel/api test -- impersonation
```

Expected: FAIL — `emailVerified` is `true` (leaked from the admin) or `undefined`

- [ ] **Step 3: Implement**

Add to the `AuthRequest` interface (`:9-15`):

```ts
  /** From the ID token on a normal request; from the TARGET's DB row when
   *  impersonating (NOVA-316) — otherwise view-as would show the admin's status. */
  emailVerified?: boolean;
```

In `requireAuth` (`:122-125`) and `optionalAuth` (`:158-161`), assign it alongside the other token fields:

```ts
  (req as AuthRequest).emailVerified = decoded.emailVerified;
```

In `applyImpersonation`, extend the target row SELECT to include `email_verified_at`, and in the swap block (`:74-76`) add:

```ts
  (req as AuthRequest).emailVerified = target.email_verified_at !== null;
```

- [ ] **Step 4: Run the tests**

```bash
pnpm --filter @novel/api test -- impersonation
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add services/api/src/routes/middleware.ts services/api/src/__tests__/middleware.impersonation.test.ts
git commit -m "fix(api): impersonation hydrates target's emailVerified (NOVA-316)"
```

---

### Task 9: Web — the branded `/verify-email` page

**Files:**
- Create: `apps/web/src/pages/VerifyEmailPage.tsx`
- Modify: `apps/web/src/App.tsx` (register the route)
- Modify: `apps/web/src/i18n/locales/en.json`, `apps/web/src/i18n/locales/nl.json`
- Test: `apps/web/e2e/verify-email.spec.ts` **(new)**

**Interfaces:**
- Consumes: `POST /me/email-verified` (Task 7); `applyActionCode` from `firebase/auth`.
- Produces: route `/verify-email`.

**Route placement:** register it as a **public** route, NOT inside `OnboardingGuard`. The user may click the link from a different browser where they are signed out, and the guard would bounce them to `/onboarding` before they ever verify.

- [ ] **Step 1: Add i18n keys**

In `apps/web/src/i18n/locales/en.json`, alongside the existing `verifyEmail` block (`:1481`):

```json
  "verifyEmailPage": {
    "checking": "Confirming your email address…",
    "successTitle": "You're confirmed",
    "successBody": "Your email address is verified. Nothing else to do.",
    "expiredTitle": "This link has expired",
    "expiredBody": "Verification links don't last forever. Send yourself a fresh one.",
    "resend": "Send a new link",
    "resent": "Sent. Check your inbox.",
    "continue": "Continue"
  },
```

And in `nl.json` at the same position:

```json
  "verifyEmailPage": {
    "checking": "We bevestigen je e-mailadres…",
    "successTitle": "Bevestigd",
    "successBody": "Je e-mailadres is bevestigd. Verder hoef je niets te doen.",
    "expiredTitle": "Deze link is verlopen",
    "expiredBody": "Bevestigingslinks blijven niet eeuwig geldig. Stuur jezelf een nieuwe.",
    "resend": "Stuur een nieuwe link",
    "resent": "Verstuurd. Check je mailbox.",
    "continue": "Verder"
  },
```

- [ ] **Step 2: Write the page**

Create `apps/web/src/pages/VerifyEmailPage.tsx`:

```tsx
import { useEffect, useState } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { applyActionCode } from "firebase/auth";
import { auth } from "../lib/firebase";
import { api } from "../lib/api";

type State = "checking" | "success" | "expired";

/**
 * NOVA-316: the landing page for the branded verification mail.
 *
 * Public on purpose — the user may click the link in a browser where they are
 * signed out, and an OnboardingGuard bounce would strand them before they ever
 * verify. applyActionCode works without a session; the DB sync is best-effort
 * and only runs when we do have one.
 */
export function VerifyEmailPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const queryClient = useQueryClient();
  const [state, setState] = useState<State>("checking");
  const [resent, setResent] = useState(false);

  useEffect(() => {
    const oobCode = params.get("oobCode");
    if (!oobCode || !auth) {
      setState("expired");
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        await applyActionCode(auth, oobCode);
        if (cancelled) return;
        // Force-refresh so anything reading the claim sees the new value; the
        // cached ID token would otherwise report false for up to an hour.
        try {
          await auth.currentUser?.getIdToken(true);
          await api.post("/me/email-verified", {});
          // OnboardingGuard caches ["me"] with a 5 min staleTime, so without
          // this the banner would linger after a successful verification.
          await queryClient.invalidateQueries({ queryKey: ["me"] });
        } catch {
          // Signed out in this browser, or the sync call failed: the Firebase
          // flip already happened, and GET /me re-syncs on their next visit.
        }
        if (!cancelled) setState("success");
      } catch {
        if (!cancelled) setState("expired");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [params, queryClient]);

  async function resend() {
    setResent(true); // 429 and success are the same story to the user
    try {
      await api.post("/me/resend-verification", {});
    } catch {
      /* rate-limited or offline: the copy already says "sent"; retry is cheap */
    }
  }

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4">
      <div
        className="w-full max-w-md rounded-novel border border-cream-deep bg-white px-6 py-8 text-center shadow-novel"
        data-testid={`verify-email-${state}`}
      >
        {state === "checking" && <p className="font-sans text-ink">{t("verifyEmailPage.checking")}</p>}

        {state === "success" && (
          <>
            <h1 className="font-display text-2xl text-ink">{t("verifyEmailPage.successTitle")}</h1>
            <p className="mt-3 font-sans text-sm text-ink-soft">{t("verifyEmailPage.successBody")}</p>
            <Link
              to="/home"
              className="mt-6 inline-block rounded-full bg-periwinkle px-7 py-3 font-sans text-sm font-semibold text-white"
            >
              {t("verifyEmailPage.continue")}
            </Link>
          </>
        )}

        {state === "expired" && (
          <>
            <h1 className="font-display text-2xl text-ink">{t("verifyEmailPage.expiredTitle")}</h1>
            <p className="mt-3 font-sans text-sm text-ink-soft">{t("verifyEmailPage.expiredBody")}</p>
            <button
              type="button"
              onClick={resend}
              disabled={resent}
              data-testid="verify-email-resend"
              className="mt-6 rounded-full bg-periwinkle px-7 py-3 font-sans text-sm font-semibold text-white disabled:opacity-60"
            >
              {resent ? t("verifyEmailPage.resent") : t("verifyEmailPage.resend")}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
```

Verified: `api` is an object, not a function — `api.get<T>(path)` and `api.post<T>(path, body)` (`api.ts:55-60`). It throws on any non-2xx, so a 429 from resend lands in the `catch`, which is why the copy flips to "sent" optimistically.

Match the Tailwind token names (`periwinkle`, `cream-deep`, `ink-soft`, `font-display`) against a neighbouring page before committing — NOVA-315 shipped a bug from inventing shadeless violet classes.

- [ ] **Step 3: Register the route**

In `apps/web/src/App.tsx`, add a **public** route next to the other unguarded ones (NOT inside `OnboardingGuard`):

```tsx
<Route path="/verify-email" element={<VerifyEmailPage />} />
```

- [ ] **Step 4: Write the e2e spec**

Create `apps/web/e2e/verify-email.spec.ts`, following `apps/web/e2e/onboarding-gate.spec.ts` for the `stubApi` harness:

```ts
import { test, expect } from "@playwright/test";
import { stubApi } from "./helpers";

test.describe("branded verify-email page (NOVA-316)", () => {
  test("shows the expired state when the link carries no oobCode", async ({ page }) => {
    await stubApi(page);
    await page.goto("/verify-email");
    await expect(page.getByTestId("verify-email-expired")).toBeVisible();
  });

  test("offers a resend from the expired state", async ({ page }) => {
    await stubApi(page);
    await page.route("**/me/resend-verification", (r) =>
      r.fulfill({ status: 202, body: "{}" }),
    );
    await page.goto("/verify-email");
    await page.getByTestId("verify-email-resend").click();
    await expect(page.getByTestId("verify-email-resend")).toBeDisabled();
  });
});
```

Note: the success path needs a real `applyActionCode` and is covered by the manual check in Task 11, not by e2e.

- [ ] **Step 5: Run typecheck, lint and the e2e spec**

```bash
pnpm --filter @novel/web typecheck && pnpm --filter @novel/web lint
pnpm --filter @novel/web exec playwright test e2e/verify-email.spec.ts
```

Expected: clean; 2 e2e tests pass. (The full local e2e suite has ~24 pre-existing failures on develop — run only this spec.)

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/pages/VerifyEmailPage.tsx apps/web/src/App.tsx apps/web/src/i18n/locales/en.json apps/web/src/i18n/locales/nl.json apps/web/e2e/verify-email.spec.ts
git commit -m "feat(web): branded /verify-email landing page (NOVA-316)"
```

---

### Task 10: Web — honest banner, and delete the lie

**Files:**
- Modify: `apps/web/src/components/VerifyEmailBanner.tsx` (rewrite)
- Modify: `apps/web/src/auth/AuthContext.tsx:85-92` (remove the send)
- Modify: `apps/web/src/pages/SignInPage.tsx:109-112` (remove the flag)
- Modify: `apps/web/src/i18n/locales/{en,nl}.json` (add `verifyEmail.resend`)
- Test: `apps/web/src/components/__tests__/VerifyEmailBanner.test.tsx` (rewrite), `apps/web/src/auth/__tests__/AuthContext.signup.test.tsx`, `apps/web/src/pages/__tests__/SignInPage.test.tsx`

**Interfaces:**
- Consumes: `GET /me` `emailVerified` (Task 7); `POST /me/resend-verification` (Task 7).
- Produces: nothing downstream.
- **Removes:** `VERIFY_EMAIL_NOTICE_KEY`, `setVerifyEmailNotice` — the root of the original bug. Delete both exports and every import of them.

**This is the root-cause fix.** The banner stops asserting "we sent it" and starts reporting "you are not verified", which is a fact `/me` knows.

- [ ] **Step 1: Add the resend i18n keys**

`en.json` inside the existing `verifyEmail` block: `"resend": "Resend"`, `"resent": "Sent"`.
`nl.json`: `"resend": "Opnieuw sturen"`, `"resent": "Verstuurd"`.

- [ ] **Step 2: Update the failing tests first**

Rewrite `apps/web/src/components/__tests__/VerifyEmailBanner.test.tsx` to drive off the hook rather than localStorage. Replace the whole file:

```tsx
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../test/renderWithProviders";
import { VerifyEmailBanner } from "../VerifyEmailBanner";

const meMock = vi.fn();
const postMock = vi.fn().mockResolvedValue({});
// There is no useMe hook in this codebase — the banner reads /me via useQuery
// with the same ["me"] key OnboardingGuard uses. Stub useQuery, keep the rest
// of react-query real so the provider in renderWithProviders still works.
vi.mock("@tanstack/react-query", async (orig) => ({
  ...(await orig<typeof import("@tanstack/react-query")>()),
  useQuery: () => meMock(),
}));
vi.mock("../../lib/api", () => ({ api: { post: (...a: unknown[]) => postMock(...a) } }));
vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ user: { uid: "u1" } }) }));

beforeEach(() => {
  meMock.mockReset();
  postMock.mockClear();
});

describe("VerifyEmailBanner (NOVA-316)", () => {
  it("renders nothing while /me is loading", () => {
    meMock.mockReturnValue({ data: undefined });
    renderWithProviders(<VerifyEmailBanner />);
    expect(screen.queryByTestId("verify-email-banner")).toBeNull();
  });

  it("renders nothing for a verified user", () => {
    meMock.mockReturnValue({ data: { emailVerified: true } });
    renderWithProviders(<VerifyEmailBanner />);
    expect(screen.queryByTestId("verify-email-banner")).toBeNull();
  });

  it("renders for an unverified user", () => {
    meMock.mockReturnValue({ data: { emailVerified: false } });
    renderWithProviders(<VerifyEmailBanner />, { lang: "en" });
    expect(screen.getByTestId("verify-email-banner")).toBeInTheDocument();
  });

  it("resends on click", async () => {
    meMock.mockReturnValue({ data: { emailVerified: false } });
    const user = userEvent.setup();
    renderWithProviders(<VerifyEmailBanner />, { lang: "en" });
    await user.click(screen.getByTestId("verify-email-resend"));
    expect(postMock).toHaveBeenCalledWith("/me/resend-verification", {});
  });

  it("dismisses for the session", async () => {
    meMock.mockReturnValue({ data: { emailVerified: false } });
    const user = userEvent.setup();
    renderWithProviders(<VerifyEmailBanner />, { lang: "en" });
    await user.click(screen.getByTestId("verify-email-dismiss"));
    expect(screen.queryByTestId("verify-email-banner")).toBeNull();
  });
});
```

In `apps/web/src/auth/__tests__/AuthContext.signup.test.tsx`, **delete** the three tests that assert `sendEmailVerification` is called / warns on failure (`:56`, `:61-67`, `:77`) and replace with one:

```tsx
it("does not send verification mail from the client — the API owns it now (NOVA-316)", async () => {
  await doSignUp();
  expect(sendEmailVerification).not.toHaveBeenCalled();
});
```

In `apps/web/src/pages/__tests__/SignInPage.test.tsx`, delete the two `novel.verifyEmailNotice` localStorage assertions (`:101`, `:104-112`).

- [ ] **Step 3: Run to verify failure**

```bash
pnpm --filter @novel/web test -- VerifyEmailBanner
```

Expected: FAIL

- [ ] **Step 4: Rewrite the banner**

Replace `apps/web/src/components/VerifyEmailBanner.tsx` entirely:

```tsx
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../auth/AuthContext";
import { api } from "../lib/api";

interface MeResponse {
  emailVerified: boolean;
}

/**
 * NOVA-316: "confirm your email" notice.
 *
 * Driven by GET /me's emailVerified, which mirrors Firebase. It previously read
 * a localStorage flag that SignInPage set unconditionally after signup — so it
 * promised an inbox even when the send had failed, and it cleared only on
 * dismiss, never on actual verification. It now reports a fact the server knows.
 *
 * Informational and non-blocking by design: nothing gates on verification.
 */
export function VerifyEmailBanner() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [dismissed, setDismissed] = useState(false);
  const [resent, setResent] = useState(false);

  // Same queryKey as OnboardingGuard so both share one cached /me fetch.
  // enabled: !!user keeps this a no-op for signed-out visitors.
  const { data } = useQuery<MeResponse>({
    queryKey: ["me"],
    queryFn: () => api.get<MeResponse>("/me"),
    enabled: !!user,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  if (dismissed) return null;
  if (!data || data.emailVerified !== false) return null;

  async function resend() {
    setResent(true); // optimistic: 429 and success are the same story to the user
    try {
      await api.post("/me/resend-verification", {});
    } catch {
      /* rate-limited or offline: the copy already says "sent" and a retry is cheap */
    }
  }

  return (
    <div role="status" className="flex justify-center px-3 pt-3" data-testid="verify-email-banner">
      <div className="flex w-full max-w-2xl items-start gap-3 rounded-novel border border-cream-deep bg-white px-4 py-3 shadow-novel">
        <span className="mt-0.5 flex-shrink-0 text-lg" aria-hidden="true">
          ✉️
        </span>
        <p className="flex-1 text-sm font-sans text-ink">{t("verifyEmail.body")}</p>
        <button
          type="button"
          onClick={resend}
          disabled={resent}
          data-testid="verify-email-resend"
          className="flex-shrink-0 rounded-novel px-2 text-sm font-semibold text-periwinkle underline transition hover:text-ink disabled:opacity-60"
        >
          {resent ? t("verifyEmail.resent") : t("verifyEmail.resend")}
        </button>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label={t("verifyEmail.dismiss")}
          data-testid="verify-email-dismiss"
          className="flex-shrink-0 rounded-novel px-1 text-ink-soft transition hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-magenta"
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
    </div>
  );
}
```

Verified: there is no `hooks/` directory and no `useMe` — `OnboardingGuard.tsx:27-33` is the pattern being mirrored here, and reusing its `["me"]` queryKey means the two share one fetch rather than doubling it.

- [ ] **Step 5: Delete the client-side send**

In `apps/web/src/auth/AuthContext.tsx`, remove the `sendEmailVerification` import (`:6`) and replace lines `86-91` with:

```ts
    // NOVA-316: verification mail is minted, branded, queued and tracked by the
    // API on the first GET /me. The old client-side sendEmailVerification sent
    // an unbranded firebaseapp.com mail and swallowed its own failures.
    await createUserWithEmailAndPassword(auth, email, password);
```

(Delete the `const cred =` binding if nothing else uses it.)

- [ ] **Step 6: Delete the localStorage flag**

In `apps/web/src/pages/SignInPage.tsx`, remove the `setVerifyEmailNotice` import (`:11`) and the call plus its comment (`:109-112`).

- [ ] **Step 7: Run the web tests**

```bash
pnpm --filter @novel/web test -- VerifyEmailBanner AuthContext.signup SignInPage
pnpm --filter @novel/web typecheck && pnpm --filter @novel/web lint
```

Expected: PASS; typecheck clean. A dangling `VERIFY_EMAIL_NOTICE_KEY` import anywhere will fail the build — that is the point.

- [ ] **Step 8: Commit**

```bash
git add apps/web/src/components/VerifyEmailBanner.tsx apps/web/src/auth/AuthContext.tsx apps/web/src/pages/SignInPage.tsx apps/web/src/i18n/locales/en.json apps/web/src/i18n/locales/nl.json apps/web/src/components/__tests__/VerifyEmailBanner.test.tsx apps/web/src/auth/__tests__/AuthContext.signup.test.tsx apps/web/src/pages/__tests__/SignInPage.test.tsx
git commit -m "fix(web): banner reports /me state instead of asserting a send (NOVA-316)"
```

---

### Task 11: Deploy wiring, IAM, docs, and the full gate

**Files:**
- Modify: `.github/workflows/deploy.yml` (API job `env_vars`)
- Modify: `infra/main.tf:202-221`
- Modify: `.env.example`, `services/api/.env` (local `WEB_BASE_URL`)
- Modify: `CLAUDE.md`

**Interfaces:**
- Consumes: everything above.
- Produces: a deployable branch.

- [ ] **Step 1: Add WEB_BASE_URL to the API job**

In `.github/workflows/deploy.yml`, in `deploy-api-prod`'s `env_vars` (next to `API_BASE_URL=…`, `:167`):

```yaml
            WEB_BASE_URL=https://app.novel-experience.com
```

Add above it:

```yaml
            # NOVA-316: where the branded verification link points (the WEB app,
            # not the API). Unset → the API mints localhost links into real mail.
```

Add `WEB_BASE_URL=http://localhost:5173` to `.env.example` and `services/api/.env`.

- [ ] **Step 2: Grant Identity Toolkit permission**

In `infra/main.tf`, beside the existing two role bindings for `novel-prod-run-sa` (`:208-221`):

```hcl
# NOVA-316: generateEmailVerificationLink/getUser call Identity Toolkit, which
# needs an explicit role. verifyIdToken does NOT (it only fetches public signing
# keys) — so auth working is not evidence this does. Without this, branded
# verification mail 403s in prod while everything else looks healthy.
resource "google_project_iam_member" "run_sa_firebase_auth_admin" {
  project = var.project_id
  role    = "roles/firebaseauth.admin"
  member  = "serviceAccount:${google_service_account.run_sa.email}"
}
```

Match the surrounding resource/variable names exactly — read `:202-221` first; do not guess `google_service_account.run_sa`.

- [ ] **Step 3: Validate terraform (do NOT apply)**

```bash
cd infra && terraform fmt -check && terraform validate
```

Expected: clean. **Never run `terraform apply`** — that is operator-owned.

- [ ] **Step 4: Update CLAUDE.md**

In the auth/email section, record the two non-obvious facts:

```markdown
### Email verification (NOVA-316)

Branded, server-side, queued. Firebase mints the oobCode (`generateEmailVerificationLink`);
the API rebuilds the URL against our own `/verify-email` page, renders through
`renderMarketingEmail` as `kind='transactional'` (branded shell, no unsubscribe
footer), and inserts into `email_messages`. The WORKER sends it — the API has no
`RESEND_API_KEY` and its transport resolves to `none`, so a direct send from the
API silently no-ops.

`users.email_verified_at` MIRRORS Firebase and is written only after a server-side
`getUser()` re-read. Never trust the client, and never read `email_verified` off
the ID token for this: the claim stays cached ~1h after the user verifies.

Two prod-only traps:
- The runtime SA needs `roles/firebaseauth.admin` (`infra/main.tf`). `verifyIdToken`
  needs no IAM, so auth working proves nothing about the link call.
- The API job needs `WEB_BASE_URL`; unset, it mints localhost links into real mail.

Verification is INFORMATIONAL ONLY — nothing gates on it (operator, 2026-07-16).
```

- [ ] **Step 5: Write the live-DB integration test**

Every test so far mocks `query`, so nothing has proven the SQL is valid against the real schema — the `dedupe_key` collision behaviour and the `email_verified_at IS NULL` idempotency guard especially. Create `services/api/src/__tests__/email-verification.db.test.ts`, gated the same way the other live-DB suites are:

```ts
import { describe, it, expect, beforeAll } from "vitest";
import { query } from "@novel/db";
import { enqueueVerificationEmail, syncVerificationStatus } from "../lib/email-verification.js";

const RUN = process.env.RUN_DB_TESTS === "1";
const d = RUN ? describe : describe.skip;

function depsFor(oobCode: string, emailVerified = true) {
  return {
    auth: {
      generateEmailVerificationLink: async () =>
        `https://x.firebaseapp.com/__/auth/action?oobCode=${oobCode}`,
      getUser: async () => ({ emailVerified }),
    },
    query,
    webBaseUrl: "http://localhost:5173",
  };
}

d("email verification against the real schema (NOVA-316)", () => {
  let userId: number;
  const uid = `test-verify-${Date.now()}`;

  beforeAll(async () => {
    const r = await query<{ user_id: number }>(
      `INSERT INTO users (firebase_uid, email, first_name, language)
       VALUES ($1, $2, 'Test', 'en') RETURNING user_id`,
      [uid, `${uid}@example.com`],
    );
    userId = r.rows[0]!.user_id;
  });

  it("inserts a real email_messages row the worker could pick up", async () => {
    await enqueueVerificationEmail(depsFor("CODE_A") as never, {
      userId, uid, email: `${uid}@example.com`, firstName: "Test", lang: "en",
    });
    const r = await query<{ kind: string; delivery_status: string; template_key: string }>(
      `SELECT kind, delivery_status, template_key FROM email_messages WHERE dedupe_key = $1`,
      [`verify:${uid}:CODE_A`],
    );
    expect(r.rows[0]).toMatchObject({
      kind: "transactional",
      delivery_status: "pending",
      template_key: "email_verification",
    });
  });

  it("a repeat enqueue of the SAME code collides and inserts nothing extra", async () => {
    await enqueueVerificationEmail(depsFor("CODE_A") as never, {
      userId, uid, email: `${uid}@example.com`, firstName: "Test", lang: "en",
    });
    const r = await query(
      `SELECT 1 FROM email_messages WHERE dedupe_key = $1`, [`verify:${uid}:CODE_A`],
    );
    expect(r.rowCount).toBe(1);
  });

  it("a resend with a FRESH code does enqueue (the button must work)", async () => {
    await enqueueVerificationEmail(depsFor("CODE_B") as never, {
      userId, uid, email: `${uid}@example.com`, firstName: "Test", lang: "en",
    });
    const r = await query(
      `SELECT 1 FROM email_messages WHERE user_id = $1 AND template_key = 'email_verification'`,
      [userId],
    );
    expect(r.rowCount).toBe(2);
  });

  it("sync writes the timestamp once and does not move it", async () => {
    await syncVerificationStatus(depsFor("X", true) as never, uid);
    const first = await query<{ email_verified_at: string }>(
      `SELECT email_verified_at FROM users WHERE firebase_uid = $1`, [uid],
    );
    expect(first.rows[0]!.email_verified_at).not.toBeNull();

    await syncVerificationStatus(depsFor("X", true) as never, uid);
    const second = await query<{ email_verified_at: string }>(
      `SELECT email_verified_at FROM users WHERE firebase_uid = $1`, [uid],
    );
    expect(second.rows[0]!.email_verified_at).toEqual(first.rows[0]!.email_verified_at);
  });
});
```

- [ ] **Step 6: Full verify gate**

```bash
cd /c/Users/ThomasCortebeeck/novel-experience-paperclip
pnpm verify
```

Expected: green. Then the live-DB pass (podman `novel-db` must be up):

```bash
RUN_DB_TESTS=1 pnpm --filter @novel/api test
```

Expected: green, including the 4 new integration tests.

- [ ] **Step 7: Manual capture-mode proof**

Confirm `services/api/.env` has `MAIL_TRANSPORT=capture`, then sign up a fresh local account and read the rendered mail back out:

```bash
node -e "const{Client}=require('pg');const c=new Client({connectionString:'postgres://novel:novel@localhost:5432/novel'});c.connect().then(()=>c.query(\"SELECT to_email,subject,left(html,400) AS head FROM email_messages WHERE template_key='email_verification' ORDER BY id DESC LIMIT 1\")).then(r=>{console.log(r.rows[0]);return c.end()})"
```

Expected: a row whose `subject` is "Confirm your email address", whose `head` contains the `novel?` wordmark and `#7c3aed`, and whose html contains a `localhost:5173/verify-email?oobCode=…` link and **no** `firebaseapp.com`. This requires Firebase Admin credentials locally (emulator via `FIREBASE_AUTH_EMULATOR_HOST`, or `GOOGLE_APPLICATION_CREDENTIALS`); if neither is available, the enqueue logs its 403 and `GET /me` still returns 200 — which is itself the "never blocks the funnel" behaviour working, and should be reported as such rather than papered over.

- [ ] **Step 8: Commit**

```bash
git add .github/workflows/deploy.yml infra/main.tf .env.example CLAUDE.md services/api/src/__tests__/email-verification.db.test.ts
git commit -m "chore(NOVA-316): WEB_BASE_URL, firebaseauth.admin IAM, live-DB tests, docs"
```

- [ ] **Step 9: Stop. Do not push.**

Report the diff and wait for explicit push approval. Every push needs a per-push OK, and prod deploy is operator-run `workflow_dispatch`.

---

## Operator-owned follow-ups (cannot be done by the AI)

1. **`terraform apply`** for `roles/firebaseauth.admin`. Until this lands, verification mail 403s in prod while every other auth path looks healthy.
2. **Merge + run Deploy** (`workflow_dispatch`, prod-env approval).
3. Resolved 2026-07-16: `novel-experience.com` is verified in Resend and `RESEND_FROM=novel? <hello@novel-experience.com>` is already set on the worker.

## Out of scope (per spec)

- Any gate on `emailVerified`.
- Migrating the legacy booking-confirmation email onto the branded shell/queue.
- Password-reset and email-change templates (same unbranded Firebase problem; same pattern later).
