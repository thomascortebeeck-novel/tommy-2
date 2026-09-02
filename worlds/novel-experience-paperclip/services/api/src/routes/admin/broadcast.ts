/**
 * Admin marketing broadcast (governance: audience_broadcast). Filters to
 * marketing_opt_in=true users; assertAudienceSendAllowed enforces the consent
 * gate per-recipient so any inconsistency throws before a row is written.
 * Transactional sends (booking confirmed, day-of) never route through here.
 */
import type { IRouter } from "express";
import { query } from "@novel/db";
import { assertAudienceSendAllowed } from "@novel/shared";

export function registerBroadcastRoutes(router: IRouter): void {
  // POST /admin/broadcast — admin-triggered marketing broadcast.
  router.post("/broadcast", async (req, res, next) => {
    const { templateId } = (req.body ?? {}) as { templateId?: string };
    if (!templateId?.trim()) {
      res.status(422).json({ error: "templateId required" });
      return;
    }

    try {
      const { rows } = await query<{ user_id: number; marketing_opt_in: boolean }>(
        `SELECT user_id, marketing_opt_in FROM users WHERE marketing_opt_in = true`
      );

      const eligible: number[] = [];
      for (const recipient of rows) {
        assertAudienceSendAllowed("marketing", { marketingOptIn: recipient.marketing_opt_in });
        eligible.push(recipient.user_id);
      }

      res.json({ ok: true, templateId: templateId.trim(), recipientCount: eligible.length });
    } catch (err) {
      next(err);
    }
  });
}
