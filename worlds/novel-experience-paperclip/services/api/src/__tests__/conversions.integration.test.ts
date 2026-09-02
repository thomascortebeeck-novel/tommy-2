/**
 * NOVA-311 conversions integration tests — attribution → conversions row on the
 * Stripe checkout.session.completed webhook, against real Postgres.
 *
 * Proves what a mocked pool cannot: the real provider_ref UNIQUE + ON CONFLICT
 * DO NOTHING (a duplicate webhook delivery writes exactly one row), the FK-backed
 * columns, and the null-utm / voucher (no booking_id) shapes.
 *
 * Gated by RUN_DB_TESTS=1 (same idiom as marketing-templates.integration):
 *
 *   pnpm db:up && pnpm db:seed
 *   RUN_DB_TESTS=1 pnpm -C services/api test -- conversions
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { closePool, getPool, query } from "@novel/db";
import { createApp, type AppDeps, type StripeEvent } from "../app.js";

const RUN_DB_TESTS = process.env["RUN_DB_TESTS"] === "1";

const here = dirname(fileURLToPath(import.meta.url));
const SCHEMA_PATH = resolve(here, "../db/schema.sql");

// The stubbed webhook verifier returns whatever the current test staged here.
let webhookEvent: StripeEvent | null = null;

function makeApp(): ReturnType<typeof createApp> {
  const deps: AppDeps = {
    verifyToken: async () => ({ uid: "conv-admin" }),
    dispatch: () => {},
    adminUids: [],
    // Signature verification is stubbed — return the staged event verbatim.
    constructWebhookEvent: () => webhookEvent as StripeEvent,
    stripeWebhookSecret: "whsec_test",
  };
  return createApp(deps);
}

function postWebhook(app: ReturnType<typeof createApp>) {
  return request(app)
    .post("/billing/webhook")
    .set("stripe-signature", "sig")
    .set("Content-Type", "application/json")
    .send(Buffer.from("{}"));
}

let seq = 0;
async function createUser(label: string): Promise<number> {
  seq += 1;
  const uid = `conv-int-${label}-${Date.now()}-${seq}`;
  const { rows } = await query<{ user_id: number }>(
    `INSERT INTO users (firebase_uid, email, language)
     VALUES ($1, $2, 'nl') RETURNING user_id`,
    [uid, `${uid}@example.com`],
  );
  return Number(rows[0]!.user_id); // pg returns BIGINT as string
}

function nextFriday(): string {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + 6);
  while (d.getUTCDay() !== 5) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

async function createBooking(userId: number): Promise<number> {
  const { rows } = await query<{ booking_id: number }>(
    `INSERT INTO bookings (user_id, type, group_size, budget_tier, date, language, status)
     VALUES ($1, 'single', 2, 2, $2, 'nl', 'queued') RETURNING booking_id`,
    [userId, nextFriday()],
  );
  return Number(rows[0]!.booking_id); // pg returns BIGINT as string
}

function sessionId(label: string): string {
  seq += 1;
  return `cs_conv_int_${label}_${Date.now()}_${seq}`;
}

describe.skipIf(!RUN_DB_TESTS)("NOVA-311 conversions on payment (real Postgres)", () => {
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

  it("writes exactly one conversions row with the right columns (utm from metadata)", async () => {
    const app = makeApp();
    const userId = await createUser("b1");
    const bookingId = await createBooking(userId);
    const sid = sessionId("b1");

    webhookEvent = {
      type: "checkout.session.completed",
      data: {
        object: {
          id: sid,
          amount_total: 399,
          metadata: {
            bookingId: String(bookingId),
            userId: String(userId),
            utm_source: "newsletter",
            utm_medium: "email",
            utm_campaign: "welcome_int",
          },
        },
      },
    };

    const res = await postWebhook(app);
    expect(res.status).toBe(200);

    const { rows } = await query<{
      booking_id: string | null;
      user_id: string | null;
      goal: string;
      amount_eur: string | null;
      currency: string;
      utm_source: string | null;
      utm_medium: string | null;
      utm_campaign: string | null;
    }>(
      `SELECT booking_id, user_id, goal, amount_eur, currency, utm_source, utm_medium, utm_campaign
       FROM conversions WHERE provider_ref = $1`,
      [sid],
    );
    expect(rows).toHaveLength(1);
    const row = rows[0]!;
    expect(Number(row.booking_id)).toBe(bookingId);
    expect(Number(row.user_id)).toBe(userId);
    expect(row.goal).toBe("purchase");
    expect(row.amount_eur).toBe("3.99");
    expect(row.currency).toBe("EUR");
    expect(row.utm_source).toBe("newsletter");
    expect(row.utm_medium).toBe("email");
    expect(row.utm_campaign).toBe("welcome_int");
  });

  it("a duplicate webhook delivery still yields exactly one conversions row", async () => {
    const app = makeApp();
    const userId = await createUser("dup");
    const bookingId = await createBooking(userId);
    const sid = sessionId("dup");

    webhookEvent = {
      type: "checkout.session.completed",
      data: {
        object: {
          id: sid,
          amount_total: 499,
          metadata: {
            bookingId: String(bookingId),
            userId: String(userId),
            utm_campaign: "dup_int",
          },
        },
      },
    };

    const first = await postWebhook(app);
    const second = await postWebhook(app);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);

    const { rows } = await query(
      `SELECT id FROM conversions WHERE provider_ref = $1`,
      [sid],
    );
    expect(rows).toHaveLength(1);
  });

  it("records a conversions row with null utm when no attribution was captured", async () => {
    const app = makeApp();
    const userId = await createUser("noattr");
    const bookingId = await createBooking(userId);
    const sid = sessionId("noattr");

    webhookEvent = {
      type: "checkout.session.completed",
      data: {
        object: {
          id: sid,
          amount_total: 399,
          metadata: { bookingId: String(bookingId), userId: String(userId) },
        },
      },
    };

    const res = await postWebhook(app);
    expect(res.status).toBe(200);

    const { rows } = await query<{
      utm_source: string | null;
      utm_medium: string | null;
      utm_campaign: string | null;
    }>(
      `SELECT utm_source, utm_medium, utm_campaign FROM conversions WHERE provider_ref = $1`,
      [sid],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.utm_source).toBeNull();
    expect(rows[0]!.utm_medium).toBeNull();
    expect(rows[0]!.utm_campaign).toBeNull();
  });

  it("records a conversions row for a voucher payment (no booking_id, goal 'purchase')", async () => {
    const app = makeApp();
    const buyerId = await createUser("voucher");
    const sid = sessionId("voucher");

    // No voucher row is seeded: the vouchers UPDATE affects 0 rows (so no
    // lifecycle enqueue fires), but the conversion is still recorded — proving
    // the voucher payment path writes a conversions row independent of the flip.
    webhookEvent = {
      type: "checkout.session.completed",
      data: {
        object: {
          id: sid,
          amount_total: 2999,
          metadata: {
            type: "voucher",
            voucherCode: "GIFT-CONV-INT",
            userId: String(buyerId),
            utm_source: "instagram",
            utm_campaign: "gift_int",
          },
        },
      },
    };

    const res = await postWebhook(app);
    expect(res.status).toBe(200);

    const { rows } = await query<{
      booking_id: string | null;
      user_id: string | null;
      goal: string;
      amount_eur: string | null;
      utm_source: string | null;
      utm_campaign: string | null;
    }>(
      `SELECT booking_id, user_id, goal, amount_eur, utm_source, utm_campaign
       FROM conversions WHERE provider_ref = $1`,
      [sid],
    );
    expect(rows).toHaveLength(1);
    const row = rows[0]!;
    expect(row.booking_id).toBeNull();
    expect(Number(row.user_id)).toBe(buyerId);
    expect(row.goal).toBe("purchase");
    expect(row.amount_eur).toBe("29.99");
    expect(row.utm_source).toBe("instagram");
    expect(row.utm_campaign).toBe("gift_int");
  });
});
