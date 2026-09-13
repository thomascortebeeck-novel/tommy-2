# Admin "View as User" (read-only impersonation) — Design

**Date:** 2026-07-12
**Status:** Approved (design)
**Ticket:** NOVA-314 (proposed)

## Problem

Admins need to see the platform exactly as a specific logged-in user sees it — their
bookings, profile, vouchers, and personalized content — to verify that things rendered
and behaved correctly for that user. Today there is no way to do this short of asking
the user for screenshots or logging into their account.

## Goal

A bottom-left popup, visible only to admins, that lets an admin search for a user by
email or name and switch into a **read-only** "view as" of that user's point of view.
While active, the admin browses the normal customer app and sees the target user's data.
A persistent banner shows who is being viewed and offers a one-click exit. Every
start/stop is audited.

## Non-goals

- **No write actions** while viewing as a user. This is strictly read-only (QA/verify).
  The admin cannot create bookings, edit the user's profile, or trigger payments/messages
  as the user.
- No Firebase custom-token minting / real session takeover.
- No impersonating other admins.
- No impersonating anonymized (GDPR-scrubbed) users.

## Architecture

The whole feature rests on **one seam**: the API's auth middleware. There is no token
minting and no per-route change.

### Identity model (existing)

Auth is Firebase ID tokens sent as `Authorization: Bearer <jwt>`. `requireAuth`
(`services/api/src/routes/middleware.ts`) verifies the token and sets `req.uid` (the
Firebase UID), `req.userEmail`, `req.userName`. Downstream routes resolve the app's
`user_id` from `firebase_uid`. Admin = the caller's UID is in the `ADMIN_UIDS` env
allowlist, enforced by `requireAdmin`.

### The seam — header-based act-as in `requireAuth`

The admin keeps their own real Firebase token (that's what proves they are an admin).
The web app adds a header `X-Impersonate-User-Id: <userId>` to normal ("data-plane")
requests. In `requireAuth`, after the real token is verified and `callerUid` is known:

1. If `X-Impersonate-User-Id` is absent → behave exactly as today.
2. If present:
   - **Authorize:** require `callerUid ∈ adminUids`, else `403 forbidden`. A non-admin
     sending the header is rejected — no privilege escalation is possible.
   - **Enforce read-only:** require a safe HTTP method (`GET`/`HEAD`/`OPTIONS`), else
     `403 { error: "impersonation_read_only" }`. This is the real read-only guard and is
     independent of anything the UI does.
   - **Resolve target:** `SELECT firebase_uid, email, first_name, last_name FROM users
     WHERE user_id = $1 AND anonymized_at IS NULL`. Not found → `404
     { error: "impersonation_target_not_found" }`. If the target's `firebase_uid` is
     itself in `adminUids` → `403 { error: "impersonation_target_forbidden" }`.
   - **Swap:** set `req.uid` / `req.userEmail` / `req.userName` to the target's values,
     and stamp `req.impersonatorUid = callerUid` for audit/logging.

Because downstream routes already key off `req.uid`, `/me`, bookings, vouchers, and all
personalized content reflect the target user automatically with zero route changes.

The header carries the opaque app `user_id` (a BIGINT), not the Firebase UID, so Firebase
UIDs are never exposed to the client.

### Control-plane endpoints (real admin only — never carry the act-as header)

Mounted under the existing admin router (already gated by `requireAuth` + `requireAdmin`):

- `GET /admin/users/search?q=<term>` — autocomplete for target selection. Case-insensitive
  match on email OR name; excludes anonymized users; excludes admins (optional but tidy);
  limit ~10. Returns `[{ userId, email, name }]`. Does **not** return `firebase_uid`.
- `POST /admin/impersonation/log` `{ targetUserId, action: 'start' | 'stop' }` — writes the
  audit trail. Validates `targetUserId` exists.

These calls are issued by a dedicated admin client path that never attaches
`X-Impersonate-User-Id`, so they always run under the real admin identity.

### Schema — one new table

Mirrors the existing `booking_slot_audit` admin-action pattern. Added idempotently to
`services/api/src/db/schema.sql`:

```sql
CREATE TABLE IF NOT EXISTS admin_impersonation_log (
  id             BIGSERIAL PRIMARY KEY,
  admin_uid      TEXT   NOT NULL,
  target_user_id BIGINT NOT NULL REFERENCES users(user_id),
  action         TEXT   NOT NULL CHECK (action IN ('start','stop')),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

No other schema change — identity swap uses the existing `users` table.

### Frontend

- **Impersonation store** (`apps/web/src/impersonation/`), consistent with the existing
  `AuthContext` pattern: holds `{ target: { userId, email, name } | null }`, persisted to
  **sessionStorage** (survives reload, dies with the tab). Exposes `startViewAs(target)` /
  `exitViewAs()` and the current target.
- **`ImpersonationBar`** — a floating widget mounted at app root, bottom-left, rendered
  only when `GET /admin/check` reports `isAdmin`:
  - **Inactive:** a compact "View as user" launcher → opens a search popover. Typing
    debounces into `GET /admin/users/search`; picking a result calls `startViewAs` +
    `POST /admin/impersonation/log {action:'start'}` and closes the popover.
  - **Active:** a persistent banner — "Viewing as {name} · {email} — read-only" — with an
    **Exit** button that calls `exitViewAs` + `POST .../log {action:'stop'}`.
- **`lib/api.ts`:** on data-plane requests, attach `X-Impersonate-User-Id` from the store
  when a target is set. The control-plane calls (`/admin/users/search`,
  `/admin/impersonation/log`) and the `GET /admin/check` gate bypass the header (real admin).
  Simplest implementation: read the target from the store inside `request()`, plus an
  option flag (e.g. `{ asAdmin: true }`) on the control-plane calls to suppress it.
- While viewing-as, the `/admin` panel naturally shows "access denied" (the effective
  identity is a normal user) — this is expected; the floating bar stays mounted so the
  admin can exit. Obvious write buttons may also be visually disabled for clarity, but the
  server-side method guard is the guarantee.

## Security envelope

- Server-authoritative throughout. The header is inert for non-admins (403), read-only is
  enforced by HTTP method, targets must exist and must not be admins or anonymized users.
- Every start/stop is audited with `admin_uid` + `target_user_id`.
- **Available in production** (read-only + fully audited) — that is the point: QA'ing real
  users' views. E2E/dev auth paths are untouched.

## Error handling

| Condition | Response | Client behavior |
|---|---|---|
| Non-admin sends act-as header | `403 forbidden` | (should never happen from UI) |
| Mutating method while acting | `403 impersonation_read_only` | toast: "Action blocked while viewing as a user" |
| Target not found | `404 impersonation_target_not_found` | clear impersonation + toast |
| Target is an admin | `403 impersonation_target_forbidden` | toast: "Cannot view as another admin" |

## Testing

**API (`services/api`):**
- middleware: admin + act-as `GET` swaps identity; non-admin + header → 403; act-as +
  `POST` → 403 `impersonation_read_only`; target missing → 404; target-is-admin → 403;
  no header → unchanged behavior.
- `GET /admin/users/search`: admin-gated; matches email/name; excludes anonymized; shape.
- `POST /admin/impersonation/log`: admin-gated; writes a row; validates target.

**Web (`apps/web`):**
- store persistence across reload (sessionStorage) and `exitViewAs` clears it.
- `ImpersonationBar` renders only when `isAdmin`.
- `lib/api.ts` attaches `X-Impersonate-User-Id` only on data-plane requests, never on the
  admin control-plane calls.

## Rollout

Pure additive change: one new table (idempotent DDL), one middleware branch, two admin
endpoints, one frontend widget + store + one-line api client change. No migration of
existing data, no config required to ship (works in dev/capture and prod identically since
it relies only on `ADMIN_UIDS`, which already exists).
