/**
 * Shared route middleware: Bearer auth + admin gate.
 */
import type { Request, Response, NextFunction } from "express";
import { timingSafeEqual } from "node:crypto";
import { isE2ETestMode } from "@novel/shared";
import { query } from "@novel/db";
import type { AppDeps } from "../app.js";

export interface AuthRequest extends Request {
  uid: string;
  userEmail?: string;
  userName?: string;
  /** NOVA-314: set when an admin is viewing-as another user; the real admin uid. */
  impersonatorUid?: string;
  /** From the ID token on a normal request; from the TARGET's DB row when
   *  impersonating (NOVA-316) — otherwise view-as would show the admin's status. */
  emailVerified?: boolean;
}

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
    email_verified_at: string | null;
  }>(
    `SELECT firebase_uid, email, first_name, last_name, email_verified_at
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
  r.emailVerified = target.email_verified_at !== null;
  return false;
}

/** J7 (spec D8): E2E auth-bypass bearer prefix — `Bearer e2e-uid:<firebase_uid>`. */
const E2E_BEARER_PREFIX = "e2e-uid:";
/** Firebase UIDs are ≤128 chars; restrict the bypass to a safe charset. */
const E2E_UID_RE = /^[A-Za-z0-9_-]{1,128}$/;

export function requireAuth(deps: AppDeps) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) {
      res.status(401).json({ error: "missing_token" });
      return;
    }
    const token = header.slice(7);

    // J7 (spec D8): test-mode-only auth bypass. Guarded FIRST by
    // isE2ETestMode() — off flag or NODE_ENV=production means this branch
    // never runs and an `e2e-uid:` token falls through to the real Firebase
    // verifier below, which rejects it (completely inert code path).
    //
    // Resolution mirrors the real token path exactly: middleware only yields
    // the uid (the real path yields decoded.uid); the user row itself is
    // looked up / upserted downstream by the routes (GET /me creates it via
    // `INSERT ... ON CONFLICT (firebase_uid)`, other routes 404 when absent).
    // requireAdmin composes on top unchanged — an e2e uid present in the
    // adminUids allowlist gets admin, any other uid gets 403.
    if (isE2ETestMode() && token.startsWith(E2E_BEARER_PREFIX)) {
      const uid = token.slice(E2E_BEARER_PREFIX.length);
      if (!E2E_UID_RE.test(uid)) {
        res.status(401).json({ error: "invalid_token" });
        return;
      }
      (req as AuthRequest).uid = uid;
      // Deterministic test email (mirrors decoded.email on the real path) so
      // downstream upserts/notifications behave like a real account. Test-mode
      // only — this branch is unreachable in production (guard above).
      (req as AuthRequest).userEmail = `${uid}@e2e.novel.test`;
      if (await applyImpersonation(req, res, deps)) return;
      next();
      return;
    }

    try {
      const decoded = await deps.verifyToken(token);
      (req as AuthRequest).uid = decoded.uid;
      (req as AuthRequest).userEmail = decoded.email;
      (req as AuthRequest).userName = decoded.name;
      (req as AuthRequest).emailVerified = decoded.emailVerified;
      if (await applyImpersonation(req, res, deps)) return;
      next();
    } catch {
      res.status(401).json({ error: "invalid_token" });
    }
  };
}

/**
 * Optional auth (IA spec 2026-07-04 §browse-public): resolves the uid when a
 * valid Bearer token is present, continues as an anonymous guest otherwise.
 * Routes behind this must treat a missing `uid` as "guest" and expose no
 * user-specific data on that path.
 */
export function optionalAuth(deps: AppDeps) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) {
      next();
      return;
    }
    const token = header.slice(7);
    if (isE2ETestMode() && token.startsWith(E2E_BEARER_PREFIX)) {
      const uid = token.slice(E2E_BEARER_PREFIX.length);
      if (E2E_UID_RE.test(uid)) {
        (req as AuthRequest).uid = uid;
        (req as AuthRequest).userEmail = `${uid}@e2e.novel.test`;
      }
      next();
      return;
    }
    try {
      const decoded = await deps.verifyToken(token);
      (req as AuthRequest).uid = decoded.uid;
      (req as AuthRequest).userEmail = decoded.email;
      (req as AuthRequest).userName = decoded.name;
      (req as AuthRequest).emailVerified = decoded.emailVerified;
    } catch {
      // Invalid/expired token → continue as guest; browsing must not 401.
    }
    if ((req as AuthRequest).uid && await applyImpersonation(req, res, deps)) return;
    next();
  };
}

export function requireAdmin(deps: AppDeps) {
  return (req: Request, res: Response, next: NextFunction) => {
    const uid = (req as AuthRequest).uid;
    if (!deps.adminUids.includes(uid)) {
      res.status(403).json({ error: "forbidden" });
      return;
    }
    next();
  };
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

/**
 * Phase 6: the discovery-automation routine authenticates with a **scoped**
 * shared secret — `Authorization: Bearer service:<DISCOVERY_SERVICE_SECRET>` —
 * instead of a full-admin Firebase identity. Applied ONLY to the discovery
 * surface (all of /admin/discovery-jobs + POST /admin/suggestions), so a leak of
 * the routine's secret can create suggestions and manage discovery jobs but can
 * NOT publish or reach any other admin route. A valid service token short-circuits;
 * anything else falls through to the normal Firebase requireAuth + requireAdmin,
 * so human admins keep working unchanged.
 */
export function serviceOrAdmin(deps: AppDeps) {
  const authed = requireAuth(deps);
  const admin = requireAdmin(deps);
  const PREFIX = "Bearer service:";
  return (req: Request, res: Response, next: NextFunction) => {
    const secret = deps.discoveryServiceSecret;
    const hdr = req.headers.authorization;
    if (secret && typeof hdr === "string" && hdr.startsWith(PREFIX)) {
      const provided = hdr.slice(PREFIX.length);
      if (safeEqual(provided, secret)) {
        (req as AuthRequest).uid = "service:discovery";
        next();
        return;
      }
      res.status(401).json({ error: "invalid_service_token" });
      return;
    }
    // Not a service token → normal admin path (chain requireAuth → requireAdmin).
    authed(req, res, (err?: unknown) => {
      if (err) { next(err); return; }
      if (res.headersSent) return; // requireAuth already answered (401)
      admin(req, res, next);
    });
  };
}
