/**
 * Admin router. Mounts the per-feature admin sub-routers under /admin; every
 * route requires auth + admin. Each feature group lives in ./admin/* and
 * registers its routes on the shared router via a register*Routes(router[, deps])
 * function — identical paths + middleware to the pre-split monolith (review C4).
 */
import { Router, type IRouter } from "express";
import type { AppDeps } from "../app.js";
import { requireAuth, requireAdmin } from "./middleware.js";
import { registerThemeRoutes } from "./admin/themes.js";
import { registerSettingsRoutes } from "./admin/settings.js";
import { registerBookingRoutes } from "./admin/bookings.js";
import { registerOpsListRoutes } from "./admin/ops-lists.js";
import { registerComplianceRoutes } from "./admin/compliance.js";
import { registerConversationRoutes } from "./admin/conversations.js";
import { registerBroadcastRoutes } from "./admin/broadcast.js";
import { registerUserRoutes } from "./admin/users.js";
import { registerOutreachRoutes } from "./admin/outreach.js";

export function adminRouter(deps: AppDeps): IRouter {
  const router = Router();

  // All admin routes require auth + admin
  router.use(requireAuth(deps));
  router.use(requireAdmin(deps));

  // GET /admin/check — lightweight server-side admin verification for the UI
  router.get("/check", (_req, res) => {
    res.json({ isAdmin: true });
  });

  // Feature groups (paths are distinct across groups, so registration order is
  // behaviour-neutral; kept roughly in the original file order for readability).
  registerThemeRoutes(router);
  registerSettingsRoutes(router);
  registerBookingRoutes(router, deps);
  registerOpsListRoutes(router);
  registerComplianceRoutes(router);
  registerConversationRoutes(router);
  registerBroadcastRoutes(router);
  registerUserRoutes(router);
  registerOutreachRoutes(router, deps);

  return router;
}
