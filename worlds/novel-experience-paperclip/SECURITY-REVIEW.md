# Security Review — Novel Experience Monorepo

**Date:** 2026-06-28  
**Scope:** PRD §11 invariants + Locked Decisions §15 + Hard Rails §24  
**Auditor:** Claude Code (claude-sonnet-4-6)

---

## Summary Table

| # | Invariant | Verdict | Evidence (file:line) |
|---|-----------|---------|----------------------|
| 1 | Frontend never imports `pg` | **PASS** | No `pg` import in `apps/web/**`; `no-restricted-imports` rule present in `.eslintrc.cjs:29-44` |
| 2 | Parameterized queries only; no string-concatenated SQL with user input | **FLAG** | `services/api/src/routes/browse.ts:54` — `${HISTORY_WINDOW_DAYS}` interpolated into query text; value is a compile-time constant (not user input), so no injection risk today, but the pattern is a latent hazard |
| 3 | All user-data queries scoped by `user_id` | **PASS** | `GET /bookings/:id` → `WHERE booking_id = $1 AND user_id = $2` (`bookings.ts:118`); `/me` scoped by `firebase_uid` → `user_id`; `/quiz` and `/browse` both resolve `user_id` from authenticated `uid` before any data query |
| 4 | Billing ledger append-only; `provider_ref UNIQUE`; no UPDATE/DELETE | **PASS** | Schema has `provider_ref TEXT UNIQUE` (`db/schema.sql`); grep found zero `UPDATE`/`DELETE` against `billing_ledger` anywhere |
| 5 | No DB row deletes anywhere | **PASS** | Zero hits for `DELETE FROM`, `TRUNCATE`, `DROP TABLE`, `.delete(`, `.deleteMany(`, `.destroy(` in `services/**` and `packages/**` `.ts` files |
| 6 | Messaging is template-only; no email sending | **PASS** | Worker only `INSERT`s into `partner_messages` / `whatsapp_messages`; zero SMTP/SendGrid/Mailgun/nodemailer calls; code comment at `worker/src/app.ts:588` explicitly notes "NEVER actually send — just record rows" |
| 7 | State machine enforced in both api and worker | **PASS** | `admin.ts:79` calls `assertTransition(current, "approved")`; `worker/src/app.ts:168,474,581,632` all call `assertTransition` before every `UPDATE bookings SET status` |
| 8 | Worker auth — `/tasks/*` requires `X-Worker-Token` | **FLAG** | Worker enforces auth correctly (`worker/src/app.ts:55-63`). However `services/api/src/index.ts:11` defaults to `WORKER_SHARED_SECRET ?? ""` — if the env var is unset in the **api** process, it silently passes an empty-string secret. Worker startup (`worker/src/index.ts:10-12`) aborts on missing secret, but the api side does not. |
| 9 | No hardcoded secrets; `.env` gitignored | **PASS** | No hardcoded secrets found; `.gitignore` includes `.env`, `.env.local`, `.env.*.local`; only `.env.example` is committed |
| 10 | No autonomous git push / pr merge / prod deploy / email send | **PASS** | No `git push`, `gh pr merge`, deploy, or email-send calls found in any source file |

---

## FLAG Details

### FLAG 2 — Compile-time constant interpolated into SQL string (browse.ts:54)

**File:** `services/api/src/routes/browse.ts:54`

```typescript
`SELECT entity_type, entity_id FROM user_experience_history
 WHERE user_id = $1 AND done_at > now() - interval '${HISTORY_WINDOW_DAYS} days'`,
[userId]
```

**Risk:** Low — `HISTORY_WINDOW_DAYS` is exported as a numeric constant (`= 90`) from `packages/shared/src/constants.ts`. No user input touches this value. However, the pattern of using `${}` inside a query template literal is dangerous as a *code pattern*: if `HISTORY_WINDOW_DAYS` were ever replaced with a configurable/user-supplied value, this becomes an injection vector. The ESLint rule in place only restricts `pg` imports, not SQL interpolation.

**Recommended fix:** Postgres supports parameterized interval arithmetic. Replace with:

```typescript
`SELECT entity_type, entity_id FROM user_experience_history
 WHERE user_id = $1 AND done_at > now() - ($2 * interval '1 day')`,
[userId, HISTORY_WINDOW_DAYS]
```

This eliminates the string interpolation entirely and makes the pattern safe even if the value becomes dynamic in future.

---

### FLAG 8 — API silently accepts empty `WORKER_SHARED_SECRET` (api/src/index.ts:11)

**File:** `services/api/src/index.ts:11`

```typescript
const workerSecret = process.env.WORKER_SHARED_SECRET ?? "";
```

**Risk:** Medium. If `WORKER_SHARED_SECRET` is absent from the API process environment (misconfiguration, missing secret injection in deployment), the dispatcher sends `X-Worker-Token: ""`. The worker's `workerAuth` middleware performs a strict equality check (`token !== secret`). If the worker *also* starts with an empty secret (which it won't — it exits on missing secret), requests would pass unauthenticated. The immediate risk is that a misconfigured API will silently "work" while sending no meaningful auth, masking the misconfiguration. If a future code change weakens the worker startup check, the auth layer collapses silently.

**Recommended fix:** Add a startup guard in `services/api/src/index.ts`, mirroring the worker's pattern:

```typescript
const workerSecret = process.env.WORKER_SHARED_SECRET;
if (!workerSecret) {
  console.error("[api] WORKER_SHARED_SECRET is required");
  process.exit(1);
}
```

---

## Locked Decisions §15 / Hard Rails §24 Compliance Checklist

| Decision | Status |
|----------|--------|
| §15.2 — State machine enforced in both api and worker | ✅ |
| §15.3 — Billing ledger append-only; `provider_ref UNIQUE` | ✅ |
| §15.4 — Parameterized queries; user-data queries user_id scoped | ✅ (one FLAG on constant interpolation, no user-input risk) |
| §15.5 — Frontend never imports `pg`; ESLint rule enforced | ✅ |
| §15.6 — Messaging template-only; no free-form AI text | ✅ |
| §24.2 — No DB row deletes | ✅ |
| §24.2 — No email sending (recording only) | ✅ |
| §24 — No autonomous git push / pr merge / prod deploy | ✅ |

---

## OVERALL: PASS

Zero FAILs. Two FLAGs require remediation before next production deploy:
- **FLAG 2** (low risk): Eliminate SQL string interpolation in `browse.ts:54` as a hygiene fix.
- **FLAG 8** (medium risk): Add startup guard for empty `WORKER_SHARED_SECRET` in `api/src/index.ts:11`.
