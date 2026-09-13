/**
 * Admin runtime ops flags (the Ops-console toggles, e.g. the date-rules bypass).
 */
import type { IRouter } from "express";
import { isDateRulesBypassed, setDateRulesBypass } from "../../lib/app-settings.js";

export function registerSettingsRoutes(router: IRouter): void {
  // GET /admin/settings — runtime ops flags shown in the Ops console.
  router.get("/settings", async (_req, res, next) => {
    try {
      res.json({ dateRulesBypassed: await isDateRulesBypassed() });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /admin/settings — flip runtime ops flags. Body: { dateRulesBypassed: boolean }.
  router.patch("/settings", async (req, res, next) => {
    const enabled = (req.body as { dateRulesBypassed?: unknown } | undefined)?.dateRulesBypassed;
    if (typeof enabled !== "boolean") {
      res.status(422).json({ error: "validation", detail: "dateRulesBypassed must be a boolean" });
      return;
    }
    try {
      await setDateRulesBypass(enabled);
      res.json({ dateRulesBypassed: enabled });
    } catch (err) {
      next(err);
    }
  });
}
