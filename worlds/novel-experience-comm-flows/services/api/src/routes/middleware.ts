/**
 * Shared route middleware: Bearer auth + admin gate.
 */
import type { Request, Response, NextFunction } from "express";
import { isE2ETestMode } from "@novel/shared";
import type { AppDeps } from "../app.js";

export interface AuthRequest extends Request {
  uid: string;
  userEmail?: string;
  userName?: string;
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
      next();
      return;
    }

    try {
      const decoded = await deps.verifyToken(token);
      (req as AuthRequest).uid = decoded.uid;
      (req as AuthRequest).userEmail = decoded.email;
      (req as AuthRequest).userName = decoded.name;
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
  return async (req: Request, _res: Response, next: NextFunction) => {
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
    } catch {
      // Invalid/expired token → continue as guest; browsing must not 401.
    }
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
