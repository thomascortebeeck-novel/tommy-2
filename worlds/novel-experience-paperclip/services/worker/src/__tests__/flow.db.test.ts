/**
 * DB-backed full-flow integration test (PRD §23 Gate G4, T4.2):
 *   quiz → book → match → approve → confirm.
 *
 * Unlike `integration.test.ts` (which composes the pure pipeline in-memory),
 * this test runs the REAL worker match/orchestrate handlers over a REAL Postgres,
 * exercising the schema, the persisted `match_candidates`, and the booking state
 * machine end-to-end.
 *
 * It is GATED behind `RUN_DB_TESTS=1` so `pnpm verify` stays green with no DB:
 *
 *     pnpm db:up && pnpm db:seed          # start Postgres (docker)
 *     RUN_DB_TESTS=1 pnpm --filter @novel/worker test
 *
 * When the flag is unset the whole suite is skipped (no connection attempted),
 * so CI and the verifier never need Docker.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { assertTransition } from "@novel/shared";
import { closePool, getPool, query, withTransaction } from "@novel/db";
import { createApp, type WorkerDeps } from "../app.js";

const RUN_DB_TESTS = process.env["RUN_DB_TESTS"] === "1";

const here = dirname(fileURLToPath(import.meta.url));
// services/worker/src/__tests__ → repo root → services/api/src/db/schema.sql
const SCHEMA_PATH = resolve(here, "../../../api/src/db/schema.sql");

const WORKER_SECRET = "flow-db-test-secret";
const ANTWERP = { lat: 51.2194, lng: 4.4025 };

/** Weather stub — good forecast, so no network call and no weather exclusion. */
const fetchImpl = (async () => ({
  ok: true,
  json: async () => ({
    daily: { precipitation_probability_max: [10], windspeed_10m_max: [15] },
  }),
})) as unknown as typeof fetch;

/** A valid booking date: the next Friday at least MIN_LEAD_DAYS (5) out. */
function nextFriday(): string {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + 6);
  while (d.getUTCDay() !== 5) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

async function statusOf(bookingId: number): Promise<string> {
  const { rows } = await query<{ status: string }>(
    "SELECT status FROM bookings WHERE booking_id = $1",
    [bookingId]
  );
  return rows[0]?.status ?? "";
}

async function countRows(sql: string, params: ReadonlyArray<unknown>): Promise<number> {
  const { rows } = await query<{ count: string }>(sql, params);
  return Number(rows[0]?.count ?? 0);
}

describe.skipIf(!RUN_DB_TESTS)("DB-backed flow: quiz → book → match → approve → confirm", () => {
  let bookingId = 0;

  beforeAll(async () => {
    // Default to the local docker DB if the caller did not export DATABASE_URL.
    if (!process.env["DATABASE_URL"]) {
      process.env["DATABASE_URL"] = "postgres://novel:novel@localhost:5432/novel";
    }

    // Apply schema (idempotent — CREATE TABLE IF NOT EXISTS).
    const ddl = readFileSync(SCHEMA_PATH, "utf8");
    await getPool().query(ddl);

    // ── quiz: a user with a taste profile (mirrors POST /quiz effect) ──────────
    // Unique firebase_uid per run; no deletes (hard rail §24.2), so rows accrete.
    const uid = `qa-flow-${Date.now()}`;
    const { rows: userRows } = await query<{ user_id: number }>(
      `INSERT INTO users (firebase_uid, email, language, home_lat, home_lng)
       VALUES ($1, $2, 'nl', $3, $4)
       RETURNING user_id`,
      [uid, `${uid}@example.com`, ANTWERP.lat, ANTWERP.lng]
    );
    const userId = userRows[0]!.user_id;

    await query(
      `INSERT INTO user_taste_profile
         (user_id, axis_active_calm, axis_handson_spectator, axis_novelty_comfort,
          axis_heady_sensory, axis_lively_intimate, category_vector)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
      [userId, -0.2, 0.6, 0.3, 0.5, -0.2, JSON.stringify({ art: 0.9, creative: 0.7 })]
    );

    // A partner + indoor activity at Antwerp centre, guaranteeing ≥1 candidate
    // regardless of whether `pnpm db:seed` has run.
    const { rows: partnerRows } = await query<{ partner_id: number }>(
      `INSERT INTO partners (company_name, whatsapp, email)
       VALUES ($1, $2, $3)
       RETURNING partner_id`,
      ["QA Flow Studio", "+320000000", "studio@example.com"]
    );
    const partnerId = partnerRows[0]!.partner_id;

    const { rows: actRows } = await query<{ activity_id: number }>(
      `INSERT INTO activities
         (partner_id, name, lat, lng, price_tier, duration_min, capacity_min, capacity_max,
          indoor_outdoor, weather_sensitive, accessibility_flags, axis_scores, category_vector)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'indoor', false, '{}', $9::jsonb, $10::jsonb)
       RETURNING activity_id`,
      [
        partnerId, "QA Paint & Sip", ANTWERP.lat, ANTWERP.lng, 2, 120, 1, 20,
        JSON.stringify({ handson_spectator: 0.7, heady_sensory: 0.4 }),
        JSON.stringify({ art: 0.9, creative: 0.8 }),
      ]
    );
    await query(
      `INSERT INTO activity_has_category (activity_id, category, weight) VALUES ($1, $2, $3)`,
      [actRows[0]!.activity_id, "art", 0.9]
    );

    // ── book: a queued booking + one activity slot (mirrors POST /bookings) ────
    const { rows: bookingRows } = await query<{ booking_id: number }>(
      `INSERT INTO bookings
         (user_id, type, group_size, budget_tier, date, start_time_pref, language,
          home_lat, home_lng, max_distance_km, travel_mode, status)
       VALUES ($1, 'single', 2, 2, $2, '20:00', 'nl', $3, $4, 25, 'car', 'queued')
       RETURNING booking_id`,
      [userId, nextFriday(), ANTWERP.lat, ANTWERP.lng]
    );
    // pg returns BIGSERIAL as a string — coerce so numeric asserts and the
    // MatchTask zod schema (bookingId: number) both hold.
    bookingId = Number(bookingRows[0]!.booking_id);

    await query(
      `INSERT INTO booking_slots (booking_id, slot_type)
       VALUES ($1, 'activity')`,
      [bookingId]
    );
  }, 30_000);

  afterAll(async () => {
    await closePool();
  });

  function app() {
    return createApp({
      dbQuery: query as unknown as WorkerDeps["dbQuery"],
      dbWithTransaction: withTransaction as unknown as WorkerDeps["dbWithTransaction"],
      workerSecret: WORKER_SECRET,
      fetchImpl,
    });
  }

  it("book: persists the booking in the queued state", async () => {
    expect(bookingId).toBeGreaterThan(0);
    expect(await statusOf(bookingId)).toBe("queued");
  });

  it("match: worker advances queued → awaiting_approval and persists candidates", async () => {
    const res = await request(app())
      .post("/tasks/match")
      .set("X-Worker-Token", WORKER_SECRET)
      .send({ bookingId });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, bookingId });

    expect(await statusOf(bookingId)).toBe("awaiting_approval");
    const candidates = await countRows(
      "SELECT count(*) AS count FROM match_candidates WHERE booking_id = $1",
      [bookingId]
    );
    expect(candidates).toBeGreaterThan(0);
  });

  it("approve: state machine permits awaiting_approval → approved (mirrors admin route)", async () => {
    expect(await statusOf(bookingId)).toBe("awaiting_approval");
    expect(() => assertTransition("awaiting_approval", "approved")).not.toThrow();

    await query(
      "UPDATE bookings SET status = 'approved' WHERE booking_id = $1",
      [bookingId]
    );
    expect(await statusOf(bookingId)).toBe("approved");
  });

  it("confirm: worker orchestration advances approved → confirmed and logs outreach", async () => {
    const res = await request(app())
      .post("/tasks/orchestrate")
      .set("X-Worker-Token", WORKER_SECRET)
      .send({ bookingId });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, bookingId });

    expect(await statusOf(bookingId)).toBe("confirmed");

    // Partner outreach + the scheduled day-of reveal were recorded (never sent —
    // hard rail §24.2). Both confirm the orchestration touched the DB.
    const partnerMsgs = await countRows(
      "SELECT count(*) AS count FROM partner_messages WHERE booking_id = $1",
      [bookingId]
    );
    expect(partnerMsgs).toBeGreaterThan(0);

    const dayOf = await countRows(
      "SELECT count(*) AS count FROM whatsapp_messages WHERE booking_id = $1 AND step_key = 'day_of_reveal'",
      [bookingId]
    );
    expect(dayOf).toBe(1);

    // Operator-approved (2026-07-08): the approved → contacting transition
    // enqueues exactly ONE "planning underway" WhatsApp to the couple
    // (booking_approved trigger, template-only, step_key-idempotent).
    const approvedMsg = await countRows(
      "SELECT count(*) AS count FROM whatsapp_messages WHERE booking_id = $1 AND step_key = 'booking_approved'",
      [bookingId]
    );
    expect(approvedMsg).toBe(1);
  });
});
