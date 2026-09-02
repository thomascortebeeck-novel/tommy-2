/**
 * Post-booking restriction compliance (revalidation Wave 2, §5). The worker
 * inserts a booking_compliance_flags row when a partner/user edit makes an
 * already-matched, confirmed booking non-compliant against a HARD restriction
 * gate. Ops sees the open conflicts here and resolves each one (no auto
 * re-match — operator chose flag-for-ops).
 */
import type { IRouter } from "express";
import { z } from "zod";
import { query } from "@novel/db";
import type { AuthRequest } from "../middleware.js";
import { notifySlack } from "../../lib/notifySlack.js";

const ComplianceFlagsQuery = z.object({
  status: z.enum(["open", "all"]).default("open"),
});
const ComplianceResolveParams = z.object({
  id: z.coerce.number().int().positive(),
});

export function registerComplianceRoutes(router: IRouter): void {
  // GET /admin/compliance-flags?status=open|all (default open) — open flags
  // (resolved_at IS NULL) joined to a lightweight booking + venue summary. The
  // venue name is a best-effort COALESCE across activities/restaurants keyed on
  // (entity_type, entity_id); a since-archived/removed entity simply yields null.
  router.get("/compliance-flags", async (req, res, next) => {
    const parsed = ComplianceFlagsQuery.safeParse({
      status: req.query["status"] ?? "open",
    });
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const { status } = parsed.data;

    try {
      const { rows } = await query<{
        id: number;
        booking_id: number;
        slot_id: number;
        entity_type: string;
        entity_id: number;
        venue_name: string | null;
        reasons: string[];
        trigger: string;
        detected_at: string;
        resolved_at: string | null;
        resolved_by: string | null;
        user_id: number | null;
        user_email: string | null;
        booking_date: string;
        booking_status: string;
      }>(
        `SELECT
           f.id, f.booking_id, f.slot_id, f.entity_type, f.entity_id,
           f.reasons, f.trigger, f.detected_at, f.resolved_at, f.resolved_by,
           b.user_id, b.date AS booking_date, b.status AS booking_status,
           u.email AS user_email,
           COALESCE(a.name, r.name) AS venue_name
         FROM booking_compliance_flags f
         JOIN bookings b ON b.booking_id = f.booking_id
         LEFT JOIN users u ON u.user_id = b.user_id
         LEFT JOIN activities  a ON f.entity_type = 'activity'   AND a.activity_id   = f.entity_id
         LEFT JOIN restaurants r ON f.entity_type = 'restaurant' AND r.restaurant_id = f.entity_id
         WHERE ($1 = 'all' OR f.resolved_at IS NULL)
         ORDER BY f.detected_at DESC
         LIMIT 200`,
        [status]
      );

      // BIGSERIAL / BIGINT ids arrive as strings from pg — coerce at the boundary
      // so the web client compares/renders them as numbers.
      res.json({
        flags: rows.map((f) => ({
          id: Number(f.id),
          booking_id: Number(f.booking_id),
          slot_id: Number(f.slot_id),
          entity_type: f.entity_type,
          entity_id: Number(f.entity_id),
          venue_name: f.venue_name,
          reasons: f.reasons,
          trigger: f.trigger,
          detected_at: f.detected_at,
          resolved_at: f.resolved_at,
          resolved_by: f.resolved_by,
          user_id: f.user_id === null ? null : Number(f.user_id),
          user_email: f.user_email,
          booking_date: f.booking_date,
          booking_status: f.booking_status,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /admin/compliance-flags/:id/resolve — ops marks a conflict handled.
  // Sets resolved_at = now(), resolved_by = the admin's uid (mirrors the actor
  // capture in the slot-attach audit). Idempotent-ish: an atomic UPDATE of the
  // still-open row wins; a second call finds it already resolved and returns the
  // existing row as a 200 no-op; a genuinely unknown id is 404 (the codebase's
  // "not found" convention).
  router.patch("/compliance-flags/:id/resolve", async (req, res, next) => {
    const parsed = ComplianceResolveParams.safeParse({ id: req.params["id"] });
    if (!parsed.success) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }
    const { id } = parsed.data;
    const adminUid = (req as unknown as AuthRequest).uid;

    const COLUMNS =
      `id, booking_id, slot_id, entity_type, entity_id, reasons, trigger,
       detected_at, resolved_at, resolved_by`;
    const mapFlag = (f: {
      id: number; booking_id: number; slot_id: number; entity_type: string;
      entity_id: number; reasons: string[]; trigger: string; detected_at: string;
      resolved_at: string | null; resolved_by: string | null;
    }) => ({
      id: Number(f.id),
      booking_id: Number(f.booking_id),
      slot_id: Number(f.slot_id),
      entity_type: f.entity_type,
      entity_id: Number(f.entity_id),
      reasons: f.reasons,
      trigger: f.trigger,
      detected_at: f.detected_at,
      resolved_at: f.resolved_at,
      resolved_by: f.resolved_by,
    });

    try {
      const updated = await query<Parameters<typeof mapFlag>[0]>(
        // eslint-disable-next-line no-restricted-syntax -- safe: COLUMNS is a static identifier list (never user input); values use $1/$2; SQL identifiers can't be parameterized
        `UPDATE booking_compliance_flags
            SET resolved_at = now(), resolved_by = $2
          WHERE id = $1 AND resolved_at IS NULL
          RETURNING ${COLUMNS}`,
        [id, adminUid]
      );

      if ((updated.rowCount ?? 0) > 0) {
        void notifySlack("admin/compliance", "compliance flag resolved", { id, adminUid });
        res.json({ flag: mapFlag(updated.rows[0]!) });
        return;
      }

      // Nothing updated: either already resolved (no-op 200) or missing (404).
      const existing = await query<Parameters<typeof mapFlag>[0]>(
        // eslint-disable-next-line no-restricted-syntax -- safe: COLUMNS is a static identifier list (never user input); value uses $1; SQL identifiers can't be parameterized
        `SELECT ${COLUMNS} FROM booking_compliance_flags WHERE id = $1`,
        [id]
      );
      if ((existing.rowCount ?? 0) === 0) {
        res.status(404).json({ error: "not_found" });
        return;
      }
      res.json({ flag: mapFlag(existing.rows[0]!), alreadyResolved: true });
    } catch (err) {
      next(err);
    }
  });
}
