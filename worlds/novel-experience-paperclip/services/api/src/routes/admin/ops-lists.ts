/**
 * Admin read-only ops monitoring views: post-experience reviews (NOVA-10),
 * open weather-contingency flags (NOVA-17), and captured waitlist demand
 * (NOVA-63). None of these send anything — outreach stays admin-triggered.
 */
import type { IRouter } from "express";
import { query } from "@novel/db";

export function registerOpsListRoutes(router: IRouter): void {
  // GET /admin/reviews — NOVA-10 read view. Recent post-experience reviews plus
  // the per-venue aggregate that also feeds the matching layer (FR-REVIEW).
  router.get("/reviews", async (_req, res, next) => {
    try {
      const reviews = await query<{
        review_id: number;
        booking_id: number;
        user_id: number;
        rating: number;
        comment: string | null;
        language: string;
        created_at: string;
      }>(
        `SELECT review_id, booking_id, user_id, rating, comment, language, created_at
         FROM experience_review
         ORDER BY created_at DESC
         LIMIT 200`,
        []
      );

      const aggregates = await query<{
        slot_type: string;
        entity_id: number;
        review_count: number;
        avg_rating: number;
      }>(
        `SELECT slot_type, entity_id, review_count, avg_rating
         FROM entity_rating_aggregate
         ORDER BY avg_rating DESC, review_count DESC`,
        []
      );

      res.json({ reviews: reviews.rows, aggregates: aggregates.rows });
    } catch (err) {
      next(err);
    }
  });

  // GET /admin/contingencies — NOVA-17 read view. Open weather-contingency flags
  // raised by the worker day-of sweep, newest first, with the booking date + the
  // recommended indoor alternative (when one was ranked) for the admin to action.
  router.get("/contingencies", async (_req, res, next) => {
    try {
      const result = await query<{
        id: number;
        booking_id: number;
        slot_id: number | null;
        matched_entity_id: number | null;
        recommended_entity_id: number | null;
        rain_probability: number | null;
        windspeed: number | null;
        status: string;
        note: string | null;
        booking_date: string;
        created_at: string;
      }>(
        `SELECT c.id, c.booking_id, c.slot_id, c.matched_entity_id,
                c.recommended_entity_id, c.rain_probability, c.windspeed,
                c.status, c.note, b.date AS booking_date, c.created_at
           FROM booking_contingency c
           JOIN bookings b ON b.booking_id = c.booking_id
          WHERE c.status = 'needs_review'
          ORDER BY c.created_at DESC
          LIMIT 200`,
        []
      );

      res.json({ contingencies: result.rows });
    } catch (err) {
      next(err);
    }
  });

  // GET /admin/waitlist — NOVA-63 read view. Captured "coming soon" city demand,
  // newest first, plus per-city signup counts to gauge where to launch next.
  // Admin-only (router gated above); this view never sends anything — outreach is
  // admin-triggered (hard rail §15).
  router.get("/waitlist", async (_req, res, next) => {
    try {
      const entries = await query<{
        id: number;
        email: string;
        city: string;
        locale: string;
        created_at: string;
      }>(
        `SELECT id, email, city, locale, created_at
         FROM waitlist
         ORDER BY created_at DESC
         LIMIT 500`,
        []
      );

      const byCity = await query<{ city: string; signups: number }>(
        `SELECT city, count(*)::int AS signups
         FROM waitlist
         GROUP BY city
         ORDER BY signups DESC, city ASC`,
        []
      );

      res.json({ entries: entries.rows, byCity: byCity.rows });
    } catch (err) {
      next(err);
    }
  });
}
