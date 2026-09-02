/**
 * Booking state-machine integration tests — all 15 transitions against real Postgres.
 *
 * Exercises every legal transition in the 10-state machine (PRD §5.2), plus:
 *  - slot_inventory serializable conditional UPDATE (overbooking guard, NOVA-75)
 *  - billing_ledger provider_ref UNIQUE constraint (refund idempotency, PRD §4.5)
 *  - illegal transitions are rejected by assertTransition before touching the DB
 *  - cancel-after-confirm (confirmed → cancelled) persists correctly
 *
 * Gated by RUN_DB_TESTS=1 so `pnpm verify` stays green without a live DB:
 *
 *   pnpm db:up && pnpm db:seed
 *   RUN_DB_TESTS=1 pnpm --filter @novel/api test:integration
 *
 * CI: see .github/workflows/integration.yml (separate job, postgres:15 service).
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { assertTransition, canTransition, BOOKING_STATUSES } from "@novel/shared";
import { closePool, getPool, query } from "@novel/db";

const RUN_DB_TESTS = process.env["RUN_DB_TESTS"] === "1";

const here = dirname(fileURLToPath(import.meta.url));
// services/api/src/__tests__ → services/api/src → db/schema.sql
const SCHEMA_PATH = resolve(here, "../db/schema.sql");

const ANTWERP = { lat: 51.2194, lng: 4.4025 };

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

async function createUser(tag: string): Promise<number> {
  const uid = `sm-int-${tag}-${Date.now()}`;
  const { rows } = await query<{ user_id: number }>(
    `INSERT INTO users (firebase_uid, email, language, home_lat, home_lng)
     VALUES ($1, $2, 'nl', $3, $4) RETURNING user_id`,
    [uid, `${uid}@example.com`, ANTWERP.lat, ANTWERP.lng]
  );
  return rows[0]!.user_id;
}

async function createBooking(userId: number): Promise<number> {
  const { rows } = await query<{ booking_id: number }>(
    `INSERT INTO bookings
       (user_id, type, group_size, budget_tier, date, language, status)
     VALUES ($1, 'single', 2, 2, $2, 'nl', 'queued') RETURNING booking_id`,
    [userId, nextFriday()]
  );
  return rows[0]!.booking_id;
}

async function move(bookingId: number, from: string, to: string): Promise<void> {
  assertTransition(from as Parameters<typeof assertTransition>[0], to as Parameters<typeof assertTransition>[1]);
  await query(
    "UPDATE bookings SET status = $1 WHERE booking_id = $2 AND status = $3",
    [to, bookingId, from]
  );
}

describe.skipIf(!RUN_DB_TESTS)(
  "Booking state-machine: all transitions + DB constraints against real Postgres",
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

    // ── Forward happy path: queued → completed ────────────────────────────────
    it("full happy path: queued → matching → awaiting_approval → approved → contacting → confirmed → day_of → completed", async () => {
      const uid = await createUser("happy");
      const bid = await createBooking(uid);

      await move(bid, "queued", "matching");
      expect(await statusOf(bid)).toBe("matching");

      await move(bid, "matching", "awaiting_approval");
      expect(await statusOf(bid)).toBe("awaiting_approval");

      await move(bid, "awaiting_approval", "approved");
      expect(await statusOf(bid)).toBe("approved");

      await move(bid, "approved", "contacting");
      expect(await statusOf(bid)).toBe("contacting");

      await move(bid, "contacting", "confirmed");
      expect(await statusOf(bid)).toBe("confirmed");

      await move(bid, "confirmed", "day_of");
      expect(await statusOf(bid)).toBe("day_of");

      await move(bid, "day_of", "completed");
      expect(await statusOf(bid)).toBe("completed");
    });

    // ── queued transitions ────────────────────────────────────────────────────
    it("queued → matching: persists in DB", async () => {
      const uid = await createUser("q-m");
      const bid = await createBooking(uid);
      await move(bid, "queued", "matching");
      expect(await statusOf(bid)).toBe("matching");
    });

    it("queued → cancelled: user cancels early", async () => {
      const uid = await createUser("q-c");
      const bid = await createBooking(uid);
      await move(bid, "queued", "cancelled");
      expect(await statusOf(bid)).toBe("cancelled");
    });

    // ── matching transitions ──────────────────────────────────────────────────
    it("matching → awaiting_approval: match found, candidates ready", async () => {
      const uid = await createUser("m-aa");
      const bid = await createBooking(uid);
      await move(bid, "queued", "matching");
      await move(bid, "matching", "awaiting_approval");
      expect(await statusOf(bid)).toBe("awaiting_approval");
    });

    it("matching → no_availability: no candidates found", async () => {
      const uid = await createUser("m-na");
      const bid = await createBooking(uid);
      await move(bid, "queued", "matching");
      await move(bid, "matching", "no_availability");
      expect(await statusOf(bid)).toBe("no_availability");
    });

    it("matching → cancelled: cancelled during matching", async () => {
      const uid = await createUser("m-c");
      const bid = await createBooking(uid);
      await move(bid, "queued", "matching");
      await move(bid, "matching", "cancelled");
      expect(await statusOf(bid)).toBe("cancelled");
    });

    // ── awaiting_approval transitions ─────────────────────────────────────────
    it("awaiting_approval → approved: admin approves match", async () => {
      const uid = await createUser("aa-ap");
      const bid = await createBooking(uid);
      await move(bid, "queued", "matching");
      await move(bid, "matching", "awaiting_approval");
      await move(bid, "awaiting_approval", "approved");
      expect(await statusOf(bid)).toBe("approved");
    });

    it("awaiting_approval → cancelled: admin rejects match", async () => {
      const uid = await createUser("aa-c");
      const bid = await createBooking(uid);
      await move(bid, "queued", "matching");
      await move(bid, "matching", "awaiting_approval");
      await move(bid, "awaiting_approval", "cancelled");
      expect(await statusOf(bid)).toBe("cancelled");
    });

    // ── approved transitions ──────────────────────────────────────────────────
    it("approved → contacting: worker starts partner outreach", async () => {
      const uid = await createUser("ap-ct");
      const bid = await createBooking(uid);
      await move(bid, "queued", "matching");
      await move(bid, "matching", "awaiting_approval");
      await move(bid, "awaiting_approval", "approved");
      await move(bid, "approved", "contacting");
      expect(await statusOf(bid)).toBe("contacting");
    });

    it("approved → cancelled: cancelled before partner contacted", async () => {
      const uid = await createUser("ap-c");
      const bid = await createBooking(uid);
      await move(bid, "queued", "matching");
      await move(bid, "matching", "awaiting_approval");
      await move(bid, "awaiting_approval", "approved");
      await move(bid, "approved", "cancelled");
      expect(await statusOf(bid)).toBe("cancelled");
    });

    // ── contacting transitions ────────────────────────────────────────────────
    it("contacting → confirmed: partner confirms", async () => {
      const uid = await createUser("ct-cf");
      const bid = await createBooking(uid);
      await move(bid, "queued", "matching");
      await move(bid, "matching", "awaiting_approval");
      await move(bid, "awaiting_approval", "approved");
      await move(bid, "approved", "contacting");
      await move(bid, "contacting", "confirmed");
      expect(await statusOf(bid)).toBe("confirmed");
    });

    it("contacting → no_availability: all partners full", async () => {
      const uid = await createUser("ct-na");
      const bid = await createBooking(uid);
      await move(bid, "queued", "matching");
      await move(bid, "matching", "awaiting_approval");
      await move(bid, "awaiting_approval", "approved");
      await move(bid, "approved", "contacting");
      await move(bid, "contacting", "no_availability");
      expect(await statusOf(bid)).toBe("no_availability");
    });

    it("contacting → cancelled: cancelled while waiting for partner", async () => {
      const uid = await createUser("ct-c");
      const bid = await createBooking(uid);
      await move(bid, "queued", "matching");
      await move(bid, "matching", "awaiting_approval");
      await move(bid, "awaiting_approval", "approved");
      await move(bid, "approved", "contacting");
      await move(bid, "contacting", "cancelled");
      expect(await statusOf(bid)).toBe("cancelled");
    });

    // ── confirmed transitions ────────────────────────────────────────────────
    it("confirmed → day_of: experience day arrives", async () => {
      const uid = await createUser("cf-do");
      const bid = await createBooking(uid);
      await move(bid, "queued", "matching");
      await move(bid, "matching", "awaiting_approval");
      await move(bid, "awaiting_approval", "approved");
      await move(bid, "approved", "contacting");
      await move(bid, "contacting", "confirmed");
      await move(bid, "confirmed", "day_of");
      expect(await statusOf(bid)).toBe("day_of");
    });

    it("confirmed → cancelled: cancel-after-confirm persists correctly", async () => {
      const uid = await createUser("cf-c");
      const bid = await createBooking(uid);
      await move(bid, "queued", "matching");
      await move(bid, "matching", "awaiting_approval");
      await move(bid, "awaiting_approval", "approved");
      await move(bid, "approved", "contacting");
      await move(bid, "contacting", "confirmed");
      await move(bid, "confirmed", "cancelled");
      expect(await statusOf(bid)).toBe("cancelled");
    });

    // ── day_of transition ────────────────────────────────────────────────────
    it("day_of → completed: experience ends", async () => {
      const uid = await createUser("do-cp");
      const bid = await createBooking(uid);
      await move(bid, "queued", "matching");
      await move(bid, "matching", "awaiting_approval");
      await move(bid, "awaiting_approval", "approved");
      await move(bid, "approved", "contacting");
      await move(bid, "contacting", "confirmed");
      await move(bid, "confirmed", "day_of");
      await move(bid, "day_of", "completed");
      expect(await statusOf(bid)).toBe("completed");
    });

    // ── Terminal states: no transitions possible ──────────────────────────────
    it("completed is terminal: all outgoing transitions are illegal", () => {
      for (const to of BOOKING_STATUSES) {
        expect(canTransition("completed", to)).toBe(false);
      }
    });

    it("no_availability is terminal: all outgoing transitions are illegal", () => {
      for (const to of BOOKING_STATUSES) {
        expect(canTransition("no_availability", to)).toBe(false);
      }
    });

    it("cancelled is terminal: all outgoing transitions are illegal", () => {
      for (const to of BOOKING_STATUSES) {
        expect(canTransition("cancelled", to)).toBe(false);
      }
    });

    // ── Illegal transitions: assertTransition throws before any DB write ──────
    it("queued → confirmed is an illegal transition", async () => {
      const uid = await createUser("ill-1");
      const bid = await createBooking(uid);
      expect(() => assertTransition("queued", "confirmed")).toThrow(/Illegal booking transition/);
      expect(await statusOf(bid)).toBe("queued");
    });

    it("confirmed → matching is an illegal transition", () => {
      expect(() => assertTransition("confirmed", "matching")).toThrow(/Illegal booking transition/);
    });

    it("completed → cancelled is an illegal transition", () => {
      expect(() => assertTransition("completed", "cancelled")).toThrow(/Illegal booking transition/);
    });

    it("day_of → cancelled is an illegal transition", () => {
      expect(() => assertTransition("day_of", "cancelled")).toThrow(/Illegal booking transition/);
    });

    it("matching → day_of is an illegal transition", () => {
      expect(() => assertTransition("matching", "day_of")).toThrow(/Illegal booking transition/);
    });

    // ── slot_inventory: conditional UPDATE enforces capacity ─────────────────
    it("slot_inventory: booked_count < capacity guard prevents overbooking", async () => {
      const date = nextFriday();
      const startTime = `test-cap1-${Date.now()}`;

      await query(
        `INSERT INTO slot_inventory (date, start_time, capacity, booked_count)
         VALUES ($1, $2, 1, 0)`,
        [date, startTime]
      );

      // Two concurrent reserve attempts — exactly one must win.
      const reserve = (): Promise<boolean> =>
        query<{ slot_inventory_id: number }>(
          `UPDATE slot_inventory
           SET booked_count = booked_count + 1
           WHERE date = $1 AND start_time = $2 AND booked_count < capacity
           RETURNING slot_inventory_id`,
          [date, startTime]
        ).then((r) => r.rows.length > 0);

      const [a, b] = await Promise.all([reserve(), reserve()]);
      expect([a, b].filter(Boolean).length).toBe(1);

      const { rows } = await query<{ booked_count: number }>(
        "SELECT booked_count FROM slot_inventory WHERE date = $1 AND start_time = $2",
        [date, startTime]
      );
      expect(rows[0]!.booked_count).toBe(1);
    });

    it("slot_inventory: booked_count <= capacity CHECK rejects writes that would exceed capacity", async () => {
      const date = nextFriday();
      const startTime = `test-cap2-${Date.now()}`;

      await query(
        `INSERT INTO slot_inventory (date, start_time, capacity, booked_count)
         VALUES ($1, $2, 2, 2)`,
        [date, startTime]
      );

      await expect(
        query(
          `UPDATE slot_inventory
           SET booked_count = booked_count + 1
           WHERE date = $1 AND start_time = $2`,
          [date, startTime]
        )
      ).rejects.toThrow();
    });

    // ── billing_ledger: provider_ref UNIQUE = refund idempotency ─────────────
    it("billing_ledger: duplicate provider_ref is rejected (refund idempotency)", async () => {
      const userId = await createUser("billing");
      const bid = await createBooking(userId);
      const ref = `ref-idem-${Date.now()}`;

      await query(
        `INSERT INTO billing_ledger (user_id, booking_id, type, amount_eur, provider_ref)
         VALUES ($1, $2, 'refund', 9.99, $3)`,
        [userId, bid, ref]
      );

      await expect(
        query(
          `INSERT INTO billing_ledger (user_id, booking_id, type, amount_eur, provider_ref)
           VALUES ($1, $2, 'refund', 9.99, $3)`,
          [userId, bid, ref]
        )
      ).rejects.toThrow();
    });

    it("billing_ledger: two refunds with different provider_refs both succeed (append-only)", async () => {
      const userId = await createUser("billing2");
      const bid = await createBooking(userId);
      const ts = Date.now();

      await query(
        `INSERT INTO billing_ledger (user_id, booking_id, type, amount_eur, provider_ref)
         VALUES ($1, $2, 'charge', 3.99, $3)`,
        [userId, bid, `charge-${ts}`]
      );
      await query(
        `INSERT INTO billing_ledger (user_id, booking_id, type, amount_eur, provider_ref)
         VALUES ($1, $2, 'refund', 3.99, $3)`,
        [userId, bid, `refund-${ts}`]
      );

      const { rows } = await query<{ count: string }>(
        "SELECT count(*) AS count FROM billing_ledger WHERE booking_id = $1",
        [bid]
      );
      expect(Number(rows[0]!.count)).toBe(2);
    });

    // ── NOVA-659: DB-level overbooking guard ──────────────────────────────────

    // Two concurrent atomic compare-and-swap UPDATEs on the same booking row.
    // Only one can see status='contacting', so exactly one transitions and returns
    // a row; the other matches nothing (rowCount=0) — this is what the admin
    // send-confirmation route maps to 409.
    it("NOVA-659: concurrent confirm UPDATEs — exactly one wins, one returns rowCount=0", async () => {
      const uid = await createUser("nova659-concurrent");
      const bid = await createBooking(uid);
      await move(bid, "queued", "matching");
      await move(bid, "matching", "awaiting_approval");
      await move(bid, "awaiting_approval", "approved");
      await move(bid, "approved", "contacting");
      expect(await statusOf(bid)).toBe("contacting");

      const confirm = (): Promise<number> =>
        query<{ booking_id: number }>(
          `UPDATE bookings SET status = 'confirmed'
           WHERE booking_id = $1 AND status = 'contacting'
           RETURNING booking_id`,
          [bid]
        ).then((r) => r.rows.length);

      const [a, b] = await Promise.all([confirm(), confirm()]);
      const winners = [a, b].filter((n) => n === 1).length;
      const losers  = [a, b].filter((n) => n === 0).length;
      expect(winners).toBe(1);
      expect(losers).toBe(1);
      expect(await statusOf(bid)).toBe("confirmed");
    });

    // The partial unique index booking_slots_active_entity_uniq prevents the same
    // matched_entity_id from appearing in two active (non-cancelled/refunded) slots.
    // A second insert/update claiming the same entity must fail with a unique
    // violation — this is the hard DB backstop beneath the application-level guard.
    it("NOVA-659: booking_slots_active_entity_uniq rejects duplicate active entity", async () => {
      const ts = Date.now();
      const uid1 = await createUser(`nova659-idx1-${ts}`);
      const uid2 = await createUser(`nova659-idx2-${ts}`);
      const bid1 = await createBooking(uid1);
      const bid2 = await createBooking(uid2);
      const entityId = 900000 + (ts % 100000); // stable fake entity id

      // Insert first slot with a confirmed entity — must succeed.
      await query(
        `INSERT INTO booking_slots
           (booking_id, slot_type, matched_entity_id, slot_status)
         VALUES ($1, 'activity', $2, 'confirmed')`,
        [bid1, entityId]
      );

      // Insert second slot for a different booking with the SAME entity id and an
      // active status — must fail with a unique constraint violation.
      await expect(
        query(
          `INSERT INTO booking_slots
             (booking_id, slot_type, matched_entity_id, slot_status)
           VALUES ($1, 'activity', $2, 'confirmed')`,
          [bid2, entityId]
        )
      ).rejects.toThrow();
    });

    // Activities and restaurants come from DIFFERENT tables, so their numeric ids
    // overlap by design. The uniqueness guard is scoped per slot_type (2026-07-09
    // fix): activity N and restaurant N must be bookable simultaneously.
    it("allows an activity and a restaurant with the SAME numeric entity id", async () => {
      const ts = Date.now();
      const uid = await createUser(`nova659-crosstype-${ts}`);
      const bid = await createBooking(uid);
      const entityId = 700000 + (ts % 100000);

      await query(
        `INSERT INTO booking_slots
           (booking_id, slot_type, matched_entity_id, slot_status)
         VALUES ($1, 'activity', $2, 'confirmed')`,
        [bid, entityId]
      );

      // Same numeric id, different slot type — must NOT violate the index.
      await expect(
        query(
          `INSERT INTO booking_slots
             (booking_id, slot_type, matched_entity_id, slot_status)
           VALUES ($1, 'restaurant', $2, 'confirmed')`,
          [bid, entityId]
        )
      ).resolves.toBeDefined();
    });

    // A cancelled or refunded slot is exempt from the uniqueness guard so that
    // the same entity can be re-booked after a cancellation.
    it("NOVA-659: cancelled slot does not block re-booking the same entity", async () => {
      const ts = Date.now();
      const uid1 = await createUser(`nova659-cancel1-${ts}`);
      const uid2 = await createUser(`nova659-cancel2-${ts}`);
      const bid1 = await createBooking(uid1);
      const bid2 = await createBooking(uid2);
      const entityId = 800000 + (ts % 100000);

      // First slot: confirmed, then cancelled.
      await query(
        `INSERT INTO booking_slots
           (booking_id, slot_type, matched_entity_id, slot_status)
         VALUES ($1, 'activity', $2, 'cancelled')`,
        [bid1, entityId]
      );

      // Second slot: same entity, active — must succeed because the first is cancelled.
      await expect(
        query(
          `INSERT INTO booking_slots
             (booking_id, slot_type, matched_entity_id, slot_status)
           VALUES ($1, 'activity', $2, 'confirmed')`,
          [bid2, entityId]
        )
      ).resolves.toBeDefined();
    });

    // ── 100% state coverage assertion ─────────────────────────────────────────
    it("all 10 booking statuses appear in BOOKING_STATUSES", () => {
      const expected = [
        "queued", "matching", "awaiting_approval", "approved",
        "contacting", "confirmed", "day_of", "completed",
        "no_availability", "cancelled",
      ] as const;
      expect([...BOOKING_STATUSES].sort()).toEqual([...expected].sort());
    });
  }
);
