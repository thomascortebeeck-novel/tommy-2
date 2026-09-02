/**
 * NOVA-316 branded email verification — live-Postgres integration tests.
 *
 * Every other email-verification test mocks `query`, so nothing so far has
 * proven the SQL is valid against the real schema — the `dedupe_key` UNIQUE
 * collision behaviour and the `email_verified_at IS NULL` idempotency guard
 * especially. This runs `enqueueVerificationEmail`/`syncVerificationStatus`
 * against a real Postgres instance.
 *
 * Gated by RUN_DB_TESTS=1 (same idiom as conversions.integration.test.ts):
 *
 *   pnpm db:up && pnpm db:seed
 *   RUN_DB_TESTS=1 pnpm -C services/api test -- email-verification.db
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { closePool, getPool, query } from "@novel/db";
import { enqueueVerificationEmail, syncVerificationStatus } from "../lib/email-verification.js";

const RUN_DB_TESTS = process.env["RUN_DB_TESTS"] === "1";

const here = dirname(fileURLToPath(import.meta.url));
const SCHEMA_PATH = resolve(here, "../db/schema.sql");

function depsFor(oobCode: string, emailVerified = true) {
  return {
    auth: {
      generateEmailVerificationLink: async () =>
        `https://x.firebaseapp.com/__/auth/action?oobCode=${oobCode}`,
      getUser: async () => ({ emailVerified }),
    },
    query,
    webBaseUrl: "http://localhost:5173",
  };
}

describe.skipIf(!RUN_DB_TESTS)("email verification against the real schema (NOVA-316)", () => {
  let userId: number;
  const uid = `test-verify-${Date.now()}`;

  beforeAll(async () => {
    if (!process.env["DATABASE_URL"]) {
      process.env["DATABASE_URL"] = "postgres://novel:novel@localhost:5432/novel";
    }
    const ddl = readFileSync(SCHEMA_PATH, "utf8");
    await getPool().query(ddl);

    const r = await query<{ user_id: number }>(
      `INSERT INTO users (firebase_uid, email, first_name, language)
       VALUES ($1, $2, 'Test', 'en') RETURNING user_id`,
      [uid, `${uid}@example.com`],
    );
    userId = Number(r.rows[0]!.user_id); // pg returns BIGINT as string
  }, 30_000);

  afterAll(async () => {
    await closePool();
  });

  it("inserts a real email_messages row the worker could pick up", async () => {
    await enqueueVerificationEmail(depsFor("CODE_A") as never, {
      userId, uid, email: `${uid}@example.com`, firstName: "Test", lang: "en",
    });
    const r = await query<{ kind: string; delivery_status: string; template_key: string }>(
      `SELECT kind, delivery_status, template_key FROM email_messages WHERE dedupe_key = $1`,
      [`verify:${uid}:CODE_A`],
    );
    expect(r.rows[0]).toMatchObject({
      kind: "transactional",
      delivery_status: "pending",
      template_key: "email_verification",
    });
  });

  it("a repeat enqueue of the SAME code collides and inserts nothing extra", async () => {
    await enqueueVerificationEmail(depsFor("CODE_A") as never, {
      userId, uid, email: `${uid}@example.com`, firstName: "Test", lang: "en",
    });
    const r = await query(
      `SELECT 1 FROM email_messages WHERE dedupe_key = $1`, [`verify:${uid}:CODE_A`],
    );
    expect(r.rowCount).toBe(1);
  });

  it("a resend with a FRESH code does enqueue (the button must work)", async () => {
    await enqueueVerificationEmail(depsFor("CODE_B") as never, {
      userId, uid, email: `${uid}@example.com`, firstName: "Test", lang: "en",
    });
    const r = await query(
      `SELECT 1 FROM email_messages WHERE user_id = $1 AND template_key = 'email_verification'`,
      [userId],
    );
    expect(r.rowCount).toBe(2);
  });

  it("sync writes the timestamp once and does not move it", async () => {
    await syncVerificationStatus(depsFor("X", true) as never, uid);
    const first = await query<{ email_verified_at: string }>(
      `SELECT email_verified_at FROM users WHERE firebase_uid = $1`, [uid],
    );
    expect(first.rows[0]!.email_verified_at).not.toBeNull();

    await syncVerificationStatus(depsFor("X", true) as never, uid);
    const second = await query<{ email_verified_at: string }>(
      `SELECT email_verified_at FROM users WHERE firebase_uid = $1`, [uid],
    );
    expect(second.rows[0]!.email_verified_at).toEqual(first.rows[0]!.email_verified_at);
  });
});
