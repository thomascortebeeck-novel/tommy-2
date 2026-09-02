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
