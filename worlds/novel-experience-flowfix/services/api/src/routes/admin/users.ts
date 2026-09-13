/**
 * Admin user directory: searchable/paginated list (excludes GDPR-anonymized
 * rows) + a full per-user detail panel (profile, taste, restrictions, bookings,
 * billing).
 */
import type { IRouter } from "express";
import { query } from "@novel/db";

export function registerUserRoutes(router: IRouter): void {
  // ── GET /admin/users ─────────────────────────────────────────────────────
  // Searchable, paginated user list. Excludes GDPR-anonymized rows.
  router.get("/users", async (req, res, next) => {
    const q = typeof req.query["q"] === "string" ? req.query["q"].trim() : "";
    const page = Math.max(1, parseInt(String(req.query["page"] ?? "1"), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query["limit"] ?? "20"), 10) || 20));
    const offset = (page - 1) * limit;

    try {
      const countResult = await query<{ total: string }>(
        `SELECT COUNT(*) AS total
         FROM users u
         WHERE u.anonymized_at IS NULL
           AND ($1 = '' OR u.first_name ILIKE '%' || $1 || '%'
                        OR u.last_name  ILIKE '%' || $1 || '%'
                        OR u.email      ILIKE '%' || $1 || '%'
                        OR u.phone      ILIKE '%' || $1 || '%')`,
        [q]
      );
      const total = parseInt(countResult.rows[0]?.total ?? "0", 10);

      const listResult = await query<{
        user_id: number;
        first_name: string | null;
        last_name: string | null;
        email: string | null;
        language: string;
        created_at: string;
        booking_count: string;
        taste_done: boolean;
      }>(
        `SELECT
           u.user_id, u.first_name, u.last_name, u.email, u.language, u.created_at,
           COUNT(DISTINCT b.booking_id) AS booking_count,
           (tp.user_id IS NOT NULL) AS taste_done
         FROM users u
         LEFT JOIN user_taste_profile tp ON tp.user_id = u.user_id
         LEFT JOIN bookings b ON b.user_id = u.user_id AND b.anonymized_at IS NULL
         WHERE u.anonymized_at IS NULL
           AND ($1 = '' OR u.first_name ILIKE '%' || $1 || '%'
                        OR u.last_name  ILIKE '%' || $1 || '%'
                        OR u.email      ILIKE '%' || $1 || '%'
                        OR u.phone      ILIKE '%' || $1 || '%')
         GROUP BY u.user_id, tp.user_id
         ORDER BY u.created_at DESC
         LIMIT $2 OFFSET $3`,
        [q, limit, offset]
      );

      res.json({
        users: listResult.rows.map((u) => ({
          ...u,
          booking_count: parseInt(String(u.booking_count), 10),
        })),
        total,
        page,
        limit,
      });
    } catch (err) {
      next(err);
    }
  });

  // ── GET /admin/users/:id ──────────────────────────────────────────────────
  // Full user detail: profile, taste axes, restrictions, bookings, billing.
  router.get("/users/:id", async (req, res, next) => {
    const rawId = req.params["id"] ?? "";
    const userId = parseInt(rawId, 10);
    if (isNaN(userId)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }

    try {
      const userResult = await query<{
        user_id: number;
        first_name: string | null;
        last_name: string | null;
        email: string | null;
        language: string;
        created_at: string;
        anonymized_at: string | null;
      }>(
        `SELECT user_id, first_name, last_name, email, language, created_at, anonymized_at
         FROM users WHERE user_id = $1`,
        [userId]
      );

      if (userResult.rowCount === 0) {
        res.status(404).json({ error: "not_found" });
        return;
      }

      const user = userResult.rows[0]!;

      const [tasteResult, restrictionsResult, cuisineResult, historyResult, bookingsResult, billingResult] =
        await Promise.all([
          query<{
            axis_active_calm: number;
            axis_handson_spectator: number;
            axis_novelty_comfort: number;
            axis_heady_sensory: number;
            axis_lively_intimate: number;
            category_vector: Record<string, number>;
            preferred_occasion: string | null;
            preferred_theme_tags: string[];
            updated_at: string;
          }>(
            `SELECT axis_active_calm, axis_handson_spectator, axis_novelty_comfort,
                    axis_heady_sensory, axis_lively_intimate, category_vector,
                    preferred_occasion, preferred_theme_tags, updated_at
             FROM user_taste_profile WHERE user_id = $1`,
            [userId]
          ),
          query<{ restriction: string }>(
            `SELECT restriction FROM user_restrictions WHERE user_id = $1`,
            [userId]
          ),
          query<{ food_type: string }>(
            `SELECT food_type FROM user_cuisine_blocklist WHERE user_id = $1`,
            [userId]
          ),
          query<{
            id: number;
            entity_type: string;
            entity_id: number;
            category: string | null;
            done_at: string;
          }>(
            `SELECT id, entity_type, entity_id, category, done_at
             FROM user_experience_history
             WHERE user_id = $1
             ORDER BY done_at DESC
             LIMIT 20`,
            [userId]
          ),
          query<{
            booking_id: number;
            type: string;
            status: string;
            date: string;
            group_size: number;
            budget_tier: number;
            created_at: string;
          }>(
            `SELECT booking_id, type, status, date, group_size, budget_tier, created_at
             FROM bookings
             WHERE user_id = $1 AND anonymized_at IS NULL
             ORDER BY created_at DESC
             LIMIT 10`,
            [userId]
          ),
          query<{
            id: number;
            booking_id: number;
            type: string;
            amount_eur: string;
            provider_ref: string | null;
            created_at: string;
          }>(
            `SELECT id, booking_id, type, amount_eur, provider_ref, created_at
             FROM billing_ledger
             WHERE user_id = $1
             ORDER BY created_at DESC
             LIMIT 10`,
            [userId]
          ),
        ]);

      res.json({
        user: {
          ...user,
          taste: tasteResult.rows[0] ?? null,
          restrictions: restrictionsResult.rows.map((r) => r.restriction),
          cuisine_blocklist: cuisineResult.rows.map((r) => r.food_type),
          experience_history: historyResult.rows,
          bookings: bookingsResult.rows,
          billing: billingResult.rows,
        },
      });
    } catch (err) {
      next(err);
    }
  });
}
