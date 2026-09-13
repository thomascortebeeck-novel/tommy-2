/**
 * Task 5 (marketing-email-core plan): hasBooked audience filter + suppression
 * exclusion — integration tests against real Postgres.
 *
 * Unlike marketing.test.ts (fully mocked @novel/db), this exercises the real
 * SQL produced by buildAudienceFilter so "matches only the seeded user" claims
 * are actually proven against live data, not just asserted on SQL text.
 * Mirrors booking-state-machine.integration.test.ts's DB setup/gating.
 *
 * Gated by RUN_DB_TESTS=1 so `pnpm verify` / `pnpm -C services/api test` stay
 * green without a live DB:
 *
 *   pnpm db:up && pnpm db:seed
 *   RUN_DB_TESTS=1 pnpm -C services/api test -- marketing-audience-filter
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { closePool, getPool, query } from "@novel/db";
import { createApp, type AppDeps } from "../app.js";
import { buildAudienceFilter } from "../routes/marketing.js";

const RUN_DB_TESTS = process.env["RUN_DB_TESTS"] === "1";

const here = dirname(fileURLToPath(import.meta.url));
const SCHEMA_PATH = resolve(here, "../db/schema.sql");

function nextFriday(): string {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + 6);
  while (d.getUTCDay() !== 5) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

let seq = 0;
function tag(label: string): string {
  seq += 1;
  return `mk-aud-${label}-${Date.now()}-${seq}`;
}

async function createUser(label: string): Promise<{ userId: number; email: string }> {
  const uid = tag(label);
  const email = `${uid}@example.com`;
  const { rows } = await query<{ user_id: number }>(
    `INSERT INTO users (firebase_uid, email, language, marketing_opt_in)
     VALUES ($1, $2, 'nl', true) RETURNING user_id`,
    [uid, email],
  );
  return { userId: rows[0]!.user_id, email };
}

async function createBooking(userId: number): Promise<number> {
  const { rows } = await query<{ booking_id: number }>(
    `INSERT INTO bookings (user_id, type, group_size, budget_tier, date, language, status)
     VALUES ($1, 'single', 2, 2, $2, 'nl', 'queued') RETURNING booking_id`,
    [userId, nextFriday()],
  );
  return rows[0]!.booking_id;
}

async function suppress(email: string, opts: { lifted?: boolean } = {}): Promise<void> {
  await query(
    `INSERT INTO email_suppressions (email, reason, lifted_at)
     VALUES (lower($1), 'bounce', $2)`,
    [email, opts.lifted ? new Date().toISOString() : null],
  );
}

/** Runs the real builder output against real Postgres, scoped to the given
 *  seeded user ids so unrelated rows in the shared local DB never leak in. */
async function matchingUserIds(
  filterExpr: Record<string, unknown>,
  scopeUserIds: number[],
): Promise<number[]> {
  const { clause, params } = buildAudienceFilter(filterExpr, 2);
  const sql =
    "SELECT u.user_id FROM users u WHERE u.marketing_opt_in = true AND u.user_id = ANY($1) " +
    clause +
    " ORDER BY u.user_id";
  const { rows } = await query<{ user_id: number }>(sql, [scopeUserIds, ...params]);
  return rows.map((r) => r.user_id);
}

describe.skipIf(!RUN_DB_TESTS)(
  "Audience filter builder: hasBooked + suppression exclusion (real Postgres)",
  () => {
    beforeAll(async () => {
      if (!process.env["DATABASE_URL"]) {
        process.env["DATABASE_URL"] = "postgres://novel:novel@localhost:5432/novel";
      }
      const ddl = readFileSync(SCHEMA_PATH, "utf8");
      await getPool().query(ddl);
    }, 30_000);

    afterAll(async () => {
      await closePool();
    });

    // ── (a) hasBooked:true ──────────────────────────────────────────────────
    it("hasBooked:true produces SQL containing EXISTS against bookings and matches only the seeded user WITH a booking", async () => {
      const withBooking = await createUser("has-booking");
      await createBooking(withBooking.userId);
      const withoutBooking = await createUser("no-booking");

      const { clause } = buildAudienceFilter({ hasBooked: true }, 2);
      expect(clause).toContain("EXISTS");
      expect(clause).not.toContain("NOT EXISTS");
      expect(clause).toContain("bookings");

      const matched = await matchingUserIds(
        { hasBooked: true },
        [withBooking.userId, withoutBooking.userId],
      );
      expect(matched).toEqual([withBooking.userId]);
    });

    // ── (b) hasBooked:false ─────────────────────────────────────────────────
    it("hasBooked:false produces SQL containing NOT EXISTS and matches only the seeded user WITHOUT a booking", async () => {
      const withBooking = await createUser("has-booking-2");
      await createBooking(withBooking.userId);
      const withoutBooking = await createUser("no-booking-2");

      const { clause } = buildAudienceFilter({ hasBooked: false }, 2);
      expect(clause).toContain("NOT EXISTS");

      const matched = await matchingUserIds(
        { hasBooked: false },
        [withBooking.userId, withoutBooking.userId],
      );
      expect(matched).toEqual([withoutBooking.userId]);
    });

    // ── (c) active suppression excludes despite marketing_opt_in=true ──────
    it("excludes a user whose email is actively suppressed (reason=bounce, lifted_at NULL) even though marketing_opt_in=true", async () => {
      const suppressed = await createUser("suppressed");
      await suppress(suppressed.email);
      const clean = await createUser("clean");

      const matched = await matchingUserIds({}, [suppressed.userId, clean.userId]);
      expect(matched).toEqual([clean.userId]);
    });

    // ── (d) lifted suppression does NOT exclude ─────────────────────────────
    it("does NOT exclude a user whose suppression has been lifted (lifted_at IS NOT NULL)", async () => {
      const lifted = await createUser("lifted");
      await suppress(lifted.email, { lifted: true });

      const matched = await matchingUserIds({}, [lifted.userId]);
      expect(matched).toEqual([lifted.userId]);
    });

    // ── wiring: both the estimate path and the send path apply suppression ──
    describe("wiring through the real routes (both estimate + send paths)", () => {
      function makeApp(): ReturnType<typeof createApp> {
        const deps: AppDeps = {
          verifyToken: async () => ({ uid: "admin-uid" }),
          dispatch: () => {},
          adminUids: ["admin-uid"],
        };
        return createApp(deps);
      }
      const AUTH = { Authorization: "Bearer tok" };

      it("GET /admin/audiences/:id (estimate path) excludes a suppressed user from estimatedSize", async () => {
        const app = makeApp();
        // Scope precisely to this test's seeded rows via the existing
        // createdAfter field (avoids noise from other rows in the shared DB).
        const scopeStart = new Date().toISOString();
        const suppressed = await createUser("wire-est-suppressed");
        await suppress(suppressed.email);
        await createUser("wire-est-clean");

        const audRes = await query<{ id: number }>(
          `INSERT INTO audiences (name, filter_expr) VALUES ($1, $2) RETURNING id`,
          ["wiring-estimate", JSON.stringify({ createdAfter: scopeStart })],
        );
        const audienceId = audRes.rows[0]!.id;

        const res = await request(app).get(`/admin/audiences/${audienceId}`).set(AUTH);
        expect(res.status).toBe(200);
        // Only the clean user counts — the suppressed one is excluded despite
        // matching every other criterion (marketing_opt_in=true, createdAfter).
        expect(res.body.estimatedSize).toBe(1);
      });

      it("POST /admin/automations/:id/run (send path) never recruits a suppressed user as a recipient", async () => {
        const app = makeApp();
        const scopeStart = new Date().toISOString();
        const suppressed = await createUser("wire-send-suppressed");
        await suppress(suppressed.email);
        await createUser("wire-send-clean");

        const audRes = await query<{ id: number }>(
          `INSERT INTO audiences (name, filter_expr) VALUES ($1, $2) RETURNING id`,
          ["wiring-send", JSON.stringify({ createdAfter: scopeStart })],
        );
        const audienceId = audRes.rows[0]!.id;

        // Task 6: the email run path now renders per recipient, so it needs a real
        // template row for template_id='tmpl' (transactional → no unsubscribe dep).
        await query(
          `INSERT INTO marketing_templates
             (template_key, kind, name, subject_nl, subject_en, body_md_nl, body_md_en)
           VALUES ('tmpl', 'transactional', 'wiring tmpl', 'NL', 'EN', 'Hoi', 'Hi')
           ON CONFLICT (template_key) DO NOTHING`,
        );

        const autoRes = await query<{ id: number }>(
          `INSERT INTO automations (name, kind, audience_id, channel, template_id, status)
           VALUES ($1, 'adhoc', $2, 'email', 'tmpl', 'active') RETURNING id`,
          ["wiring-send-automation", audienceId],
        );
        const automationId = autoRes.rows[0]!.id;

        const res = await request(app)
          .post(`/admin/automations/${automationId}/run`)
          .set(AUTH);
        expect(res.status).toBe(202);
        // Only the clean user is a recipient — the suppressed one never reaches
        // the send path even though it forced 'adhoc' + 'active' + a real audience.
        expect(res.body.recipientCount).toBe(1);
      });
    });
  },
);
