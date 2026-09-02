# Admin "View as User" (read-only impersonation) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let an admin search for any user and switch into a strictly read-only "view as" of that user's point of view, via a bottom-left popup, with every start/stop audited.

**Architecture:** One seam — the API auth middleware honors an `X-Impersonate-User-Id` header (opaque `user_id`) *only* when the real caller's Firebase UID is in `ADMIN_UIDS`, swapping `req.uid`/email/name to the target; read-only is enforced by rejecting non-GET methods while the header is present. No token minting, no per-route change. The web app carries the header on data-plane requests (a module store + a one-line api-client change) and renders an admin-only `ImpersonationBar`. Target search reuses the existing `GET /admin/users?q=` endpoint; a new audit table and a tiny log endpoint record start/stop.

**Tech Stack:** Express + TypeScript API (`services/api`), Postgres via `@novel/db` (`query`), React + Vite + react-query web app (`apps/web`), Firebase Auth (ID tokens), vitest + supertest (API), Playwright (web e2e).

## Global Constraints

- Repo root: `C:\Users\ThomasCortebeeck\novel-experience-paperclip`. This is NOT the shell's cwd — every command must be prefixed with `cd /c/Users/ThomasCortebeeck/novel-experience-paperclip &&`. The shell resets cwd after each call.
- Admin identity = the caller's Firebase UID is in `deps.adminUids` (from `ADMIN_UIDS` env). There is NO role column. Never introduce one.
- DB access in the API is `import { query, withTransaction } from "@novel/db"` — a module singleton, NOT a pool on `AppDeps`.
- Never send email; never delete DB rows; every GitHub push needs explicit approval (hard rails). This feature does none of those — keep it that way.
- Never stage/commit anything under `paperclip/` (leave `paperclip/supervise.mjs` untracked).
- Commit trailer on every commit: `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`.
- Read-only means read-only: while the impersonation header is present, the server rejects any method other than GET/HEAD/OPTIONS with `403 { error: "impersonation_read_only" }`.
- New UI strings must be added to BOTH locale resource files (nl + en) or `pnpm -C apps/web i18n:check` fails.
- Branch: `feat/admin-impersonation` (already created off `develop`).

---

### Task 1: Schema — `admin_impersonation_log` audit table

**Files:**
- Modify: `services/api/src/db/schema.sql` (append a new section at end of file)

**Interfaces:**
- Produces: table `admin_impersonation_log (id BIGSERIAL PK, admin_uid TEXT, target_user_id BIGINT FK users, action TEXT CHECK('start','stop'), created_at TIMESTAMPTZ)`. Consumed by Task 3 (INSERT) and the middleware audit (none — middleware does not write here).

- [ ] **Step 1: Add the DDL**

Append to `services/api/src/db/schema.sql` (mirrors the existing `booking_slot_audit` block at schema.sql:936):

```sql
-- ============ NOVA-314: Admin "view as user" (read-only impersonation) audit ============
-- Append-only trail of when an admin STARTED/STOPPED viewing the platform as a
-- specific user. The impersonation itself is header-based + server-verified in
-- requireAuth (admin-gated, read-only); this table records who viewed whom, when.
-- Never updated or deleted (§24.2 no-DELETE rail).
CREATE TABLE IF NOT EXISTS admin_impersonation_log (
  id             BIGSERIAL PRIMARY KEY,
  admin_uid      TEXT   NOT NULL,
  target_user_id BIGINT NOT NULL REFERENCES users(user_id),
  action         TEXT   NOT NULL CHECK (action IN ('start','stop')),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_impersonation_log_admin ON admin_impersonation_log(admin_uid, created_at);
```

- [ ] **Step 2: Apply to the local DB and verify idempotency**

Run (uses the repo's local Postgres — see `services/api` DB config / [[novel-local-testing-tricks]]):

```bash
cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && \
  psql "$DATABASE_URL" -f services/api/src/db/schema.sql && \
  psql "$DATABASE_URL" -f services/api/src/db/schema.sql && \
  psql "$DATABASE_URL" -c "\d admin_impersonation_log"
```

Expected: both applies succeed with no error (idempotent), and `\d` shows the 5 columns + the CHECK + the FK + the index. If `DATABASE_URL` is unset, source it the way other schema work in this repo does (the local stack env; see memory).

- [ ] **Step 3: Commit**

```bash
cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && \
  git add services/api/src/db/schema.sql && \
  git commit -m "$(printf 'feat(api): admin_impersonation_log audit table (NOVA-314)\n\nCo-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>')"
```

---

### Task 2: API middleware — header-based act-as swap + read-only guard

**Files:**
- Modify: `services/api/src/routes/middleware.ts`
- Test: `services/api/src/__tests__/impersonation.test.ts` (create)

**Interfaces:**
- Consumes: `deps.adminUids` (string[]), `query` from `@novel/db`, `AuthRequest`.
- Produces: `AuthRequest.impersonatorUid?: string`; exported `applyImpersonation(req, res, deps): Promise<boolean>` (returns `true` when it has already sent an error response and the caller must `return`). Header name: `X-Impersonate-User-Id` carrying the target app `user_id`.

- [ ] **Step 1: Write the failing test**

Create `services/api/src/__tests__/impersonation.test.ts` (mirrors `test-mode.test.ts` idiom — supertest + mocked `@novel/db`):

```ts
/**
 * NOVA-314: admin read-only impersonation at the auth middleware.
 * X-Impersonate-User-Id is honored ONLY for an admin caller, ONLY on safe
 * methods, and only for a non-admin, non-anonymized target.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { createApp, type AppDeps } from "../app.js";

vi.mock("@novel/db", () => ({
  query: vi.fn(),
  withTransaction: vi.fn(),
  getPool: vi.fn(),
  closePool: vi.fn(),
  fixtures: {},
}));
import { query } from "@novel/db";
const mockQuery = query as ReturnType<typeof vi.fn>;

const ADMIN_TOKEN = "admin-tok";
const USER_TOKEN = "user-tok";

// verifyToken maps our two test bearers to two uids; admin-uid is allowlisted.
const verify = vi.fn(async (t: string) =>
  t === ADMIN_TOKEN ? { uid: "admin-uid", email: "admin@x.com", name: "Admin" }
  : { uid: "plain-user", email: "u@x.com", name: "User" });

function makeApp(overrides?: Partial<AppDeps>) {
  return createApp({
    verifyToken: verify,
    dispatch: vi.fn(),
    adminUids: ["admin-uid"],
    ...overrides,
  });
}

beforeEach(() => vi.clearAllMocks());

describe("requireAuth — X-Impersonate-User-Id (NOVA-314)", () => {
  it("no header → admin sees /admin/check as themselves (200)", async () => {
    const res = await request(makeApp()).get("/admin/check")
      .set("Authorization", `Bearer ${ADMIN_TOKEN}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ isAdmin: true });
    expect(mockQuery).not.toHaveBeenCalled(); // no impersonation lookup
  });

  it("admin + GET + valid target → identity swaps to a non-admin (admin route now 403)", async () => {
    // middleware target lookup returns a non-admin user row
    mockQuery.mockResolvedValueOnce({
      rows: [{ firebase_uid: "target-uid", email: "t@x.com", first_name: "Tara", last_name: "Test" }],
      rowCount: 1,
    });
    const res = await request(makeApp()).get("/admin/check")
      .set("Authorization", `Bearer ${ADMIN_TOKEN}`)
      .set("X-Impersonate-User-Id", "5");
    expect(res.status).toBe(403);        // effective uid is now target-uid, not admin
    expect(res.body.error).toBe("forbidden");
    // it looked the target up by user_id
    const call = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(call[0]).toContain("FROM users");
    expect(call[1]).toEqual([5]);
  });

  it("non-admin + header → 403 forbidden (header inert for non-admins)", async () => {
    const res = await request(makeApp()).get("/admin/check")
      .set("Authorization", `Bearer ${USER_TOKEN}`)
      .set("X-Impersonate-User-Id", "5");
    expect(res.status).toBe(403);
    expect(res.body.error).toBe("forbidden");
    expect(mockQuery).not.toHaveBeenCalled(); // rejected before any DB lookup
  });

  it("admin + non-GET + header → 403 impersonation_read_only (before DB lookup)", async () => {
    const res = await request(makeApp()).patch("/me/consent")
      .set("Authorization", `Bearer ${ADMIN_TOKEN}`)
      .set("X-Impersonate-User-Id", "5")
      .send({ marketingOptIn: true });
    expect(res.status).toBe(403);
    expect(res.body.error).toBe("impersonation_read_only");
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it("target not found → 404 impersonation_target_not_found", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const res = await request(makeApp()).get("/admin/check")
      .set("Authorization", `Bearer ${ADMIN_TOKEN}`)
      .set("X-Impersonate-User-Id", "999");
    expect(res.status).toBe(404);
    expect(res.body.error).toBe("impersonation_target_not_found");
  });

  it("target is itself an admin → 403 impersonation_target_forbidden", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ firebase_uid: "admin-uid", email: "admin@x.com", first_name: "A", last_name: "D" }],
      rowCount: 1,
    });
    const res = await request(makeApp()).get("/admin/check")
      .set("Authorization", `Bearer ${ADMIN_TOKEN}`)
      .set("X-Impersonate-User-Id", "2");
    expect(res.status).toBe(403);
    expect(res.body.error).toBe("impersonation_target_forbidden");
  });

  it("bad target id → 400 impersonation_target_invalid", async () => {
    const res = await request(makeApp()).get("/admin/check")
      .set("Authorization", `Bearer ${ADMIN_TOKEN}`)
      .set("X-Impersonate-User-Id", "abc");
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("impersonation_target_invalid");
    expect(mockQuery).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && pnpm -C services/api test -- impersonation`
Expected: FAIL — `applyImpersonation` not wired; `/admin/check` returns 200 (no swap) instead of 403, etc.

- [ ] **Step 3: Implement the middleware**

In `services/api/src/routes/middleware.ts`:

(a) add the import at the top (after the existing imports):
```ts
import { query } from "@novel/db";
```

(b) extend the interface:
```ts
export interface AuthRequest extends Request {
  uid: string;
  userEmail?: string;
  userName?: string;
  /** NOVA-314: set when an admin is viewing-as another user; the real admin uid. */
  impersonatorUid?: string;
}
```

(c) add the helper (place it above `requireAuth`):
```ts
/**
 * NOVA-314: read-only admin impersonation. When `X-Impersonate-User-Id` is
 * present, honor it ONLY for an admin caller, ONLY on safe (read) methods, and
 * only for a non-admin, non-anonymized target — then swap the request identity
 * to that user. Returns true when it has already sent an error response (the
 * caller must return immediately); false to continue (swapped or no-op).
 * The header carries the opaque app user_id, never a Firebase UID.
 */
export async function applyImpersonation(
  req: Request,
  res: Response,
  deps: AppDeps,
): Promise<boolean> {
  const raw = req.headers["x-impersonate-user-id"];
  if (raw === undefined) return false;
  const callerUid = (req as AuthRequest).uid;
  if (!callerUid) return false; // guest (no token) — ignore the header entirely

  // Authorize: only admins may impersonate. Inert for everyone else.
  if (!deps.adminUids.includes(callerUid)) {
    res.status(403).json({ error: "forbidden" });
    return true;
  }
  // Read-only: block every mutating method while acting as a user.
  const method = req.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    res.status(403).json({ error: "impersonation_read_only" });
    return true;
  }
  // Parse the opaque target user_id.
  const targetId = Number(Array.isArray(raw) ? raw[0] : raw);
  if (!Number.isInteger(targetId) || targetId <= 0) {
    res.status(400).json({ error: "impersonation_target_invalid" });
    return true;
  }
  // Resolve the target (must exist and not be GDPR-anonymized).
  const { rows } = await query<{
    firebase_uid: string; email: string | null;
    first_name: string | null; last_name: string | null;
  }>(
    `SELECT firebase_uid, email, first_name, last_name
       FROM users WHERE user_id = $1 AND anonymized_at IS NULL`,
    [targetId],
  );
  const target = rows[0];
  if (!target) {
    res.status(404).json({ error: "impersonation_target_not_found" });
    return true;
  }
  // Never impersonate another admin.
  if (deps.adminUids.includes(target.firebase_uid)) {
    res.status(403).json({ error: "impersonation_target_forbidden" });
    return true;
  }
  // Swap identity; remember the real admin for audit/logging.
  const r = req as AuthRequest;
  r.impersonatorUid = callerUid;
  r.uid = target.firebase_uid;
  r.userEmail = target.email ?? undefined;
  r.userName = [target.first_name, target.last_name].filter(Boolean).join(" ") || undefined;
  return false;
}
```

(d) call it at all three identity-resolution points. In `requireAuth`, inside the E2E bypass branch, replace `next(); return;` (the `return` after setting `userEmail`) with:
```ts
      if (await applyImpersonation(req, res, deps)) return;
      next();
      return;
```
and in the real-token `try` block, replace the `next();` after `userName = decoded.name;` with:
```ts
      (req as AuthRequest).userName = decoded.name;
      if (await applyImpersonation(req, res, deps)) return;
      next();
```
In `optionalAuth`, in the real-token `try` block, after `userName = decoded.name;` and before the closing of the try, the flow currently falls through to `next();` at the end. Change the end of `optionalAuth` so the swap runs when a uid was resolved:
```ts
    try {
      const decoded = await deps.verifyToken(token);
      (req as AuthRequest).uid = decoded.uid;
      (req as AuthRequest).userEmail = decoded.email;
      (req as AuthRequest).userName = decoded.name;
    } catch {
      // Invalid/expired token → continue as guest; browsing must not 401.
    }
    if ((req as AuthRequest).uid && await applyImpersonation(req, res, deps)) return;
    next();
```
(`applyImpersonation` is only reached with a uid set; a guest with the header is ignored.)

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && pnpm -C services/api test -- impersonation`
Expected: PASS (all cases).

- [ ] **Step 5: Run the full API unit suite (no regressions)**

Run: `cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && pnpm -C services/api test`
Expected: PASS. (`test-mode.test.ts` still green — the e2e bypass branch now calls `applyImpersonation`, which no-ops when no impersonation header is present.)

- [ ] **Step 6: Commit**

```bash
cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && \
  git add services/api/src/routes/middleware.ts services/api/src/__tests__/impersonation.test.ts && \
  git commit -m "$(printf 'feat(api): read-only admin impersonation in auth middleware (NOVA-314)\n\nCo-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>')"
```

---

### Task 3: API — impersonation audit log endpoint

**Files:**
- Create: `services/api/src/routes/admin-impersonation.ts`
- Modify: `services/api/src/app.ts` (import + mount under `/admin`)
- Test: `services/api/src/__tests__/admin-impersonation.test.ts` (create)

**Interfaces:**
- Consumes: `requireAuth`, `requireAdmin` from `./middleware.js`; `query` from `@novel/db`; `AuthRequest`.
- Produces: `adminImpersonationRouter(deps): IRouter` exposing `POST /impersonation/log` (mounted at `/admin` → `POST /admin/impersonation/log`), body `{ targetUserId: number, action: "start" | "stop" }`, → `201 { ok: true }`.

- [ ] **Step 1: Write the failing test**

Create `services/api/src/__tests__/admin-impersonation.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { createApp, type AppDeps } from "../app.js";

vi.mock("@novel/db", () => ({
  query: vi.fn(), withTransaction: vi.fn(), getPool: vi.fn(), closePool: vi.fn(), fixtures: {},
}));
import { query } from "@novel/db";
const mockQuery = query as ReturnType<typeof vi.fn>;

const verify = vi.fn(async (t: string) =>
  t === "admin" ? { uid: "admin-uid", email: "a@x.com" } : { uid: "plain", email: "u@x.com" });
function makeApp(o?: Partial<AppDeps>) {
  return createApp({ verifyToken: verify, dispatch: vi.fn(), adminUids: ["admin-uid"], ...o });
}
beforeEach(() => vi.clearAllMocks());

describe("POST /admin/impersonation/log (NOVA-314)", () => {
  it("admin logs a start event → 201 and inserts a row", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 1 }], rowCount: 1 });
    const res = await request(makeApp()).post("/admin/impersonation/log")
      .set("Authorization", "Bearer admin")
      .send({ targetUserId: 42, action: "start" });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ ok: true });
    const call = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(call[0]).toContain("INSERT INTO admin_impersonation_log");
    expect(call[1]).toEqual(["admin-uid", 42, "start"]);
  });

  it("rejects a bad action → 422", async () => {
    const res = await request(makeApp()).post("/admin/impersonation/log")
      .set("Authorization", "Bearer admin").send({ targetUserId: 42, action: "nope" });
    expect(res.status).toBe(422);
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it("non-admin → 403", async () => {
    const res = await request(makeApp()).post("/admin/impersonation/log")
      .set("Authorization", "Bearer user").send({ targetUserId: 42, action: "start" });
    expect(res.status).toBe(403);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && pnpm -C services/api test -- admin-impersonation`
Expected: FAIL — route 404s (not mounted).

- [ ] **Step 3: Implement the router**

Create `services/api/src/routes/admin-impersonation.ts`:

```ts
/**
 * NOVA-314: admin "view as user" audit log.
 * POST /admin/impersonation/log — records that an admin STARTED/STOPPED viewing
 * the platform as a specific user. Admin-gated; append-only.
 *
 * The impersonation itself is header-based and enforced in requireAuth; this is
 * purely the audit trail. Called by the web client WITHOUT the impersonation
 * header (real-admin identity), so it is exempt from the read-only method guard.
 */
import { Router, type IRouter } from "express";
import { query } from "@novel/db";
import type { AppDeps } from "../app.js";
import { requireAuth, requireAdmin, type AuthRequest } from "./middleware.js";

export function adminImpersonationRouter(deps: AppDeps): IRouter {
  const router = Router();
  router.use(requireAuth(deps));
  router.use(requireAdmin(deps));

  router.post("/impersonation/log", async (req, res, next) => {
    const body = (req.body ?? {}) as { targetUserId?: unknown; action?: unknown };
    const targetUserId = Number(body.targetUserId);
    const action = body.action;
    if (!Number.isInteger(targetUserId) || targetUserId <= 0 ||
        (action !== "start" && action !== "stop")) {
      res.status(422).json({ error: "validation" });
      return;
    }
    try {
      await query(
        `INSERT INTO admin_impersonation_log (admin_uid, target_user_id, action)
         VALUES ($1, $2, $3)`,
        [(req as AuthRequest).uid, targetUserId, action],
      );
      res.status(201).json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
```

In `services/api/src/app.ts`: add the import next to the other route imports (after `taxaRouter`):
```ts
import { adminImpersonationRouter } from "./routes/admin-impersonation.js";
```
and mount it with the other `/admin` routers (after `app.use("/admin", taxaRouter(deps));`):
```ts
  app.use("/admin", adminImpersonationRouter(deps));
```

- [ ] **Step 4: Run to verify it passes**

Run: `cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && pnpm -C services/api test -- admin-impersonation`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && \
  git add services/api/src/routes/admin-impersonation.ts services/api/src/app.ts services/api/src/__tests__/admin-impersonation.test.ts && \
  git commit -m "$(printf 'feat(api): POST /admin/impersonation/log audit endpoint (NOVA-314)\n\nCo-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>')"
```

---

### Task 4: Web — impersonation store (pure state)

**Files:**
- Create: `apps/web/src/impersonation/store.ts`
- Test: `apps/web/src/impersonation/store.test.ts` (create)

**Interfaces:**
- Produces (all from `store.ts`):
  - `type ImpersonationTarget = { userId: number; email: string | null; name: string }`
  - `getImpersonationTarget(): ImpersonationTarget | null`
  - `getImpersonationUserId(): string | null`
  - `impersonationHeader(): Record<string, string>` — `{ "X-Impersonate-User-Id": "<id>" }` or `{}`
  - `startViewAs(t: ImpersonationTarget): void`, `exitViewAs(): void`
  - `subscribeImpersonation(cb: () => void): () => void`, `getSnapshot(): ImpersonationTarget | null`
- Consumed by: Task 5 (`impersonationHeader`), Task 6 (via the `useImpersonation` hook).

- [ ] **Step 1: Write the failing test**

Create `apps/web/src/impersonation/store.test.ts` (node-safe — no DOM/sessionStorage required):

```ts
import { describe, it, expect, beforeEach } from "vitest";
import {
  startViewAs, exitViewAs, getImpersonationTarget,
  getImpersonationUserId, impersonationHeader, subscribeImpersonation,
} from "./store";

beforeEach(() => exitViewAs());

describe("impersonation store", () => {
  it("is empty by default", () => {
    expect(getImpersonationTarget()).toBeNull();
    expect(getImpersonationUserId()).toBeNull();
    expect(impersonationHeader()).toEqual({});
  });

  it("startViewAs sets the target and header", () => {
    startViewAs({ userId: 42, email: "t@x.com", name: "Tara Test" });
    expect(getImpersonationTarget()).toEqual({ userId: 42, email: "t@x.com", name: "Tara Test" });
    expect(getImpersonationUserId()).toBe("42");
    expect(impersonationHeader()).toEqual({ "X-Impersonate-User-Id": "42" });
  });

  it("exitViewAs clears everything", () => {
    startViewAs({ userId: 1, email: null, name: "X" });
    exitViewAs();
    expect(getImpersonationTarget()).toBeNull();
    expect(impersonationHeader()).toEqual({});
  });

  it("notifies subscribers on change", () => {
    let n = 0;
    const unsub = subscribeImpersonation(() => { n += 1; });
    startViewAs({ userId: 7, email: null, name: "Y" });
    exitViewAs();
    unsub();
    startViewAs({ userId: 8, email: null, name: "Z" });
    expect(n).toBe(2); // start + exit while subscribed; not after unsub
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && pnpm -C apps/web test -- store`
Expected: FAIL — module `./store` not found.

- [ ] **Step 3: Implement the store**

Create `apps/web/src/impersonation/store.ts`:

```ts
/**
 * NOVA-314: admin "view as user" client state.
 *
 * A plain module store (not a React context) because the non-React api client
 * (`lib/api.ts`) must read the current target synchronously to attach the
 * `X-Impersonate-User-Id` header. React consumers subscribe via
 * `useImpersonation` (useSyncExternalStore). Persisted to sessionStorage so it
 * survives a reload but dies with the tab; degrades to in-memory when storage
 * is unavailable (SSR/tests).
 */
export type ImpersonationTarget = { userId: number; email: string | null; name: string };

const KEY = "novel.impersonation.target";
const listeners = new Set<() => void>();

function safeStorage(): Storage | null {
  try {
    return typeof sessionStorage !== "undefined" ? sessionStorage : null;
  } catch {
    return null; // storage blocked (privacy mode) — fall back to in-memory
  }
}

function readInitial(): ImpersonationTarget | null {
  const s = safeStorage();
  if (!s) return null;
  try {
    const raw = s.getItem(KEY);
    return raw ? (JSON.parse(raw) as ImpersonationTarget) : null;
  } catch {
    return null;
  }
}

let current: ImpersonationTarget | null = readInitial();

function set(next: ImpersonationTarget | null): void {
  current = next;
  const s = safeStorage();
  if (s) {
    try {
      if (next) s.setItem(KEY, JSON.stringify(next));
      else s.removeItem(KEY);
    } catch {
      /* ignore storage write failures — in-memory value already updated */
    }
  }
  for (const l of listeners) l();
}

export function getImpersonationTarget(): ImpersonationTarget | null {
  return current;
}
export function getImpersonationUserId(): string | null {
  return current ? String(current.userId) : null;
}
export function impersonationHeader(): Record<string, string> {
  const id = getImpersonationUserId();
  return id ? { "X-Impersonate-User-Id": id } : {};
}
export function startViewAs(target: ImpersonationTarget): void {
  set(target);
}
export function exitViewAs(): void {
  set(null);
}
export function subscribeImpersonation(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
export function getSnapshot(): ImpersonationTarget | null {
  return current;
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && pnpm -C apps/web test -- store`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && \
  git add apps/web/src/impersonation/store.ts apps/web/src/impersonation/store.test.ts && \
  git commit -m "$(printf 'feat(web): impersonation client store (NOVA-314)\n\nCo-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>')"
```

---

### Task 5: Web — api client attaches the impersonation header

**Files:**
- Modify: `apps/web/src/lib/api.ts`

**Interfaces:**
- Consumes: `impersonationHeader` from `../impersonation/store`.
- Produces: every `api.*` method gains an optional trailing `opts?: { asAdmin?: boolean }`. When `asAdmin` is not set, data-plane requests carry `X-Impersonate-User-Id` from the store; when `asAdmin: true`, the header is suppressed (control-plane / real-admin calls). Verified by the e2e in Task 7 (there is no web unit-test harness for `fetch`; the pure header logic is already covered in Task 4).

- [ ] **Step 1: Modify `apps/web/src/lib/api.ts`**

Add the import at the top:
```ts
import { impersonationHeader } from "../impersonation/store";
```

Change `request` to accept opts and attach the header:
```ts
export interface ApiOpts {
  /** NOVA-314: suppress the X-Impersonate-User-Id header (control-plane calls
   *  that must run as the real admin, e.g. user search + impersonation log). */
  asAdmin?: boolean;
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  opts?: ApiOpts,
): Promise<T> {
  const token = await getIdToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  // NOVA-314: while an admin is "viewing as" a user, carry the target on
  // data-plane requests; control-plane calls opt out with { asAdmin: true }.
  if (!opts?.asAdmin) {
    Object.assign(headers, impersonationHeader());
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`API ${res.status}: ${body}`);
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}
```

Thread `opts` through the `api` object:
```ts
export const api = {
  get: <T>(path: string, opts?: ApiOpts) => request<T>(path, {}, opts),
  post: <T>(path: string, body: unknown, opts?: ApiOpts) =>
    request<T>(path, { method: "POST", body: JSON.stringify(body) }, opts),
  patch: <T>(path: string, body: unknown, opts?: ApiOpts) =>
    request<T>(path, { method: "PATCH", body: JSON.stringify(body) }, opts),
  delete: <T>(path: string, body?: unknown, opts?: ApiOpts) =>
    request<T>(path, {
      method: "DELETE",
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }, opts),
  postRaw: <T>(path: string, body: Blob | ArrayBuffer, contentType: string) =>
    request<T>(path, { method: "POST", body, headers: { "Content-Type": contentType } }),
};
```

- [ ] **Step 2: Typecheck (no call sites break — `opts` is optional)**

Run: `cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && pnpm -C apps/web typecheck`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && \
  git add apps/web/src/lib/api.ts && \
  git commit -m "$(printf 'feat(web): attach X-Impersonate-User-Id on data-plane requests (NOVA-314)\n\nCo-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>')"
```

---

### Task 6: Web — `ImpersonationBar` (bottom-left popup) + hook + i18n + mount

**Files:**
- Create: `apps/web/src/impersonation/useImpersonation.ts`
- Create: `apps/web/src/impersonation/ImpersonationBar.tsx`
- Modify: `apps/web/src/App.tsx` (mount the bar next to `<ConsentBanner />`)
- Modify: the two i18n resource files (nl + en). Locate them the way `pnpm -C apps/web i18n:check` does (search for an existing key such as `consent.title` to find the files); add the keys below to BOTH.

**Interfaces:**
- Consumes: `useAuth` (not needed directly — admin-ness comes from `GET /admin/check`), `api` from `lib/api`, store functions from `./store`.
- Produces: `useImpersonation()` → `{ target, startViewAs, exitViewAs }`; `<ImpersonationBar />` default-exported-or-named component mounted once at app root.

- [ ] **Step 1: Create the hook**

Create `apps/web/src/impersonation/useImpersonation.ts`:
```ts
import { useSyncExternalStore } from "react";
import {
  subscribeImpersonation, getSnapshot, startViewAs, exitViewAs,
  type ImpersonationTarget,
} from "./store";

export function useImpersonation(): {
  target: ImpersonationTarget | null;
  startViewAs: (t: ImpersonationTarget) => void;
  exitViewAs: () => void;
} {
  const target = useSyncExternalStore(subscribeImpersonation, getSnapshot, getSnapshot);
  return { target, startViewAs, exitViewAs };
}
```

- [ ] **Step 2: Add i18n keys (BOTH nl and en resource files)**

Add an `impersonation` block. English values:
```json
"impersonation": {
  "launch": "View as user",
  "searchPlaceholder": "Search by email or name",
  "searching": "Searching…",
  "noResults": "No users found",
  "viewingAs": "Viewing as {{name}}",
  "readOnly": "read-only",
  "exit": "Exit",
  "blocked": "Action blocked while viewing as a user"
}
```
Dutch values:
```json
"impersonation": {
  "launch": "Bekijk als gebruiker",
  "searchPlaceholder": "Zoek op e-mail of naam",
  "searching": "Zoeken…",
  "noResults": "Geen gebruikers gevonden",
  "viewingAs": "Bekijken als {{name}}",
  "readOnly": "alleen-lezen",
  "exit": "Stoppen",
  "blocked": "Actie geblokkeerd terwijl je als gebruiker kijkt"
}
```

- [ ] **Step 3: Create the component**

Create `apps/web/src/impersonation/ImpersonationBar.tsx`. It (a) renders nothing unless the caller is an admin (`GET /admin/check` with `asAdmin: true` so it stays visible even while impersonating); (b) inactive → a launcher + search popover over `GET /admin/users?q=` (also `asAdmin: true`); (c) active → the "viewing as" banner + Exit. Use existing Tailwind design tokens (mirror class usage in a sibling component such as `components/ConsentBanner.tsx`). Reference implementation:

```tsx
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api";
import { useImpersonation } from "./useImpersonation";

type UserRow = {
  user_id: number;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
};

function displayName(u: UserRow): string {
  return [u.first_name, u.last_name].filter(Boolean).join(" ") || u.email || `#${u.user_id}`;
}

export function ImpersonationBar() {
  const { t } = useTranslation();
  const { target, startViewAs, exitViewAs } = useImpersonation();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");

  // Admin gate — asAdmin so it survives while impersonating (the real admin
  // token is what proves admin; the header is suppressed for this call).
  const adminCheck = useQuery({
    queryKey: ["impersonation-admin-check"],
    queryFn: () => api.get<{ isAdmin: boolean }>("/admin/check", { asAdmin: true }),
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
  const isAdmin = adminCheck.data?.isAdmin === true;

  const search = useQuery({
    queryKey: ["impersonation-user-search", q],
    queryFn: () =>
      api.get<{ users: UserRow[] }>(
        `/admin/users?q=${encodeURIComponent(q)}&limit=8`,
        { asAdmin: true },
      ),
    enabled: isAdmin && open && q.trim().length >= 2,
  });

  if (!isAdmin) return null;

  async function pick(u: UserRow) {
    const targetUserId = u.user_id;
    startViewAs({ userId: targetUserId, email: u.email, name: displayName(u) });
    setOpen(false);
    setQ("");
    try {
      await api.post("/admin/impersonation/log", { targetUserId, action: "start" }, { asAdmin: true });
    } catch {
      /* audit is best-effort — never block the view */
    }
  }

  async function stop() {
    const targetUserId = target?.userId;
    exitViewAs();
    if (targetUserId !== undefined) {
      try {
        await api.post("/admin/impersonation/log", { targetUserId, action: "stop" }, { asAdmin: true });
      } catch {
        /* best-effort */
      }
    }
  }

  // Active → viewing-as banner.
  if (target) {
    return (
      <div
        data-testid="impersonation-banner"
        className="fixed bottom-4 left-4 z-50 flex items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900 shadow-lg"
      >
        <span aria-hidden>👁</span>
        <span>
          {t("impersonation.viewingAs", { name: target.name })} · {t("impersonation.readOnly")}
        </span>
        <button
          type="button"
          onClick={stop}
          className="rounded-md bg-amber-900 px-3 py-1 text-xs font-medium text-amber-50 hover:bg-amber-800"
        >
          {t("impersonation.exit")}
        </button>
      </div>
    );
  }

  // Inactive → launcher + search popover.
  return (
    <div className="fixed bottom-4 left-4 z-50">
      {open && (
        <div
          data-testid="impersonation-search"
          className="mb-2 w-72 rounded-xl border border-neutral-200 bg-white p-3 shadow-xl"
        >
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("impersonation.searchPlaceholder")}
            className="w-full rounded-md border border-neutral-300 px-2 py-1 text-sm"
          />
          <div className="mt-2 max-h-64 overflow-auto">
            {search.isFetching && (
              <p className="px-1 py-2 text-xs text-neutral-500">{t("impersonation.searching")}</p>
            )}
            {search.data?.users.length === 0 && !search.isFetching && q.trim().length >= 2 && (
              <p className="px-1 py-2 text-xs text-neutral-500">{t("impersonation.noResults")}</p>
            )}
            {search.data?.users.map((u) => (
              <button
                key={u.user_id}
                type="button"
                onClick={() => pick(u)}
                className="block w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-neutral-100"
              >
                <span className="font-medium">{displayName(u)}</span>
                {u.email && <span className="block text-xs text-neutral-500">{u.email}</span>}
              </button>
            ))}
          </div>
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-full border border-neutral-300 bg-white px-4 py-2 text-sm font-medium shadow-lg hover:bg-neutral-50"
      >
        <span aria-hidden>👁</span> {t("impersonation.launch")}
      </button>
    </div>
  );
}
```

Note: match the actual design tokens used elsewhere (the repo forbids shadeless/ad-hoc palette classes — see task history item "Sweep shadeless violet Tailwind classes to real tokens"). If `amber-*`/`neutral-*` are not in the token set, substitute the nearest approved tokens used by `ConsentBanner.tsx`. Keep `data-testid` attributes for the e2e.

- [ ] **Step 4: Mount it in `App.tsx`**

Add the import near the other component imports:
```ts
import { ImpersonationBar } from "./impersonation/ImpersonationBar";
```
Render it right after `<ConsentBanner />` (App.tsx:218):
```tsx
      <ConsentBanner />
      <ImpersonationBar />
    </>
```

- [ ] **Step 5: Typecheck, lint, i18n**

Run: `cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && pnpm -C apps/web typecheck && pnpm -C apps/web lint && pnpm -C apps/web i18n:check`
Expected: all PASS (i18n:check confirms nl/en parity for the new `impersonation.*` keys).

- [ ] **Step 6: Commit**

```bash
cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && \
  git add apps/web/src/impersonation/useImpersonation.ts apps/web/src/impersonation/ImpersonationBar.tsx apps/web/src/App.tsx apps/web/src/**/locales* apps/web/src/i18n* && \
  git commit -m "$(printf 'feat(web): admin ImpersonationBar view-as popup + i18n (NOVA-314)\n\nCo-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>')"
```
(Adjust the i18n path in `git add` to the real locale files.)

---

### Task 7: Web e2e — `admin-impersonation.spec.ts`

**Files:**
- Create: `apps/web/e2e/admin-impersonation.spec.ts`

**Interfaces:**
- Consumes: the Playwright harness conventions in `apps/web/e2e/admin-users-crm.spec.ts` (admin auth stand-in, `page.route` API mocking or the local stack — mirror exactly what that sibling spec does).

- [ ] **Step 1: Read the sibling spec to copy the harness**

Run: `cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && sed -n '1,60p' apps/web/e2e/admin-users-crm.spec.ts`
Note how it signs in as admin and how it stubs `/admin/*` responses (route mocking vs. real backend). Reuse that setup verbatim.

- [ ] **Step 2: Write the e2e spec**

Create `apps/web/e2e/admin-impersonation.spec.ts`. Mirror the admin setup from Step 1, then assert:
1. As an admin on any page, the `[data-testid="impersonation-banner"]` is absent but the launcher (`text=View as user`) is visible.
2. Click the launcher → the search popover (`[data-testid="impersonation-search"]`) appears.
3. Type a known seeded user's email (≥2 chars) → a result row appears (stub `GET /admin/users?q=` if the harness mocks, else rely on seed data).
4. Click the result → the popover closes and `[data-testid="impersonation-banner"]` shows "Viewing as …" with an Exit button. Assert a `POST /admin/impersonation/log` fired with `action: "start"` (via `page.waitForRequest`, asserting the request has NO `x-impersonate-user-id` header).
5. Assert a subsequent data-plane request (e.g. navigate to `/profile`, which calls `GET /me`) carries the `x-impersonate-user-id` header (via `page.waitForRequest` matching `/me` and checking `request.headers()`).
6. Click Exit → banner disappears, launcher returns, and a `POST /admin/impersonation/log` with `action: "stop"` fired.

Concretely, for the header assertions use:
```ts
const meReq = page.waitForRequest((r) => r.url().includes("/me") && r.method() === "GET");
// ... trigger navigation ...
expect((await meReq).headers()["x-impersonate-user-id"]).toBe(String(TARGET_USER_ID));
```
Follow the exact auth/stub scaffolding of `admin-users-crm.spec.ts`; do not invent a new harness.

- [ ] **Step 3: Run the e2e**

Run: `cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && pnpm -C apps/web test:e2e -- admin-impersonation`
Expected: PASS. If the local stack is required (not pure route-mock), start it per [[novel-local-testing-tricks]] first.

- [ ] **Step 4: Commit**

```bash
cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && \
  git add apps/web/e2e/admin-impersonation.spec.ts && \
  git commit -m "$(printf 'test(web): e2e for admin view-as impersonation (NOVA-314)\n\nCo-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>')"
```

---

### Task 8: Final gate — full verify, real-DB pass, docs, memory

**Files:**
- Modify: `C:\Users\ThomasCortebeeck\novel-experience-paperclip\CLAUDE.md` (document the feature briefly in the appropriate admin/API section)
- Modify: memory `novel-marketing-email-platform.md` is NOT the right home — instead add a short pointer in the user memory index if warranted (optional).

- [ ] **Step 1: Full workspace verify**

Run: `cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && pnpm verify`
Expected: lint + typecheck + test + i18n all green across packages.

- [ ] **Step 2: Real-DB API pass (mock-can't-catch traps)**

Run: `cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && RUN_DB_TESTS=1 pnpm -C services/api test`
Expected: green, including the new impersonation tests. This exercises the real `admin_impersonation_log` INSERT and the real `users` lookup shape (column names `firebase_uid`, `anonymized_at`, `first_name`, `last_name`) — the unit mocks can't catch a column typo.

- [ ] **Step 3: Manual real-DB smoke of the swap (optional but recommended)**

With the local stack + stub-auth admin (see [[novel-local-testing-tricks]]): as an admin, `curl` `GET /me` with `X-Impersonate-User-Id: <a real non-admin user_id>` and confirm the returned identity is the target; repeat with a `POST` and confirm `403 impersonation_read_only`; with a non-admin token confirm `403 forbidden`.

- [ ] **Step 4: Update CLAUDE.md**

Add a concise note under the admin/security section describing: read-only admin impersonation via `X-Impersonate-User-Id` (admin-gated in `requireAuth`, method-guarded read-only, target must be non-admin/non-anonymized), the `admin_impersonation_log` audit table, `POST /admin/impersonation/log`, the web `ImpersonationBar`, and that it is available in prod (relies only on `ADMIN_UIDS`). Keep it to a few lines (CLAUDE.md is loaded every session).

- [ ] **Step 5: Commit**

```bash
cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && \
  git add CLAUDE.md && \
  git commit -m "$(printf 'docs: document admin view-as impersonation (NOVA-314)\n\nCo-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>')"
```

- [ ] **Step 6: STOP — do not push.** Report the branch state and ask the user for a per-push OK (hard rail: every GitHub push needs explicit approval). When approved: push `feat/admin-impersonation` and open a PR targeting `develop` DIRECTLY (never stacked on another unmerged PR — see the stranding lesson in [[novel-marketing-email-platform]]).

---

## Self-Review

**Spec coverage:**
- Identity swap seam → Task 2 ✓
- Read-only enforcement (method guard) → Task 2 (test + impl) ✓
- Admin-only / header inert for non-admins → Task 2 ✓
- Target not-found / is-admin / anonymized excluded → Task 2 (`anonymized_at IS NULL`, admin check, 404) ✓
- Control-plane user search → reuses existing `GET /admin/users?q=` (Task 6 consumes it); no new endpoint (DRY) ✓
- Audit log table + endpoint → Tasks 1 & 3 ✓
- sessionStorage store + header attach → Tasks 4 & 5 ✓
- Bottom-left `ImpersonationBar` + admin gate that survives impersonation (`asAdmin` check) → Task 6 ✓
- Errors table (read_only/not_found/forbidden/invalid) → Task 2 responses + Task 6 best-effort handling ✓
- Testing (API unit + web store unit + e2e) → Tasks 2, 3, 4, 7 ✓
- Available in prod (only depends on ADMIN_UIDS) → no env gating added ✓

**Placeholder scan:** none — every code step has complete code. The only deferred specifics are the exact i18n file paths and the e2e harness details, both explicitly delegated to "mirror the named sibling file," which is a real, locatable reference, not a TODO.

**Type consistency:** `ImpersonationTarget { userId, email, name }` is defined in Task 4 and consumed unchanged in Tasks 6/7. `impersonationHeader()` (Task 4) is the only header source, used by Task 5. Header name `X-Impersonate-User-Id` is identical across middleware (Task 2), api client (Task 5), and e2e (Task 7). `applyImpersonation` signature is fixed in Task 2. `POST /admin/impersonation/log` body `{ targetUserId, action }` matches between Task 3 (endpoint) and Task 6 (caller).
