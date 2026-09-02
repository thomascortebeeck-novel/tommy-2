/**
 * Repository unit tests (review C1 phase 1).
 *
 * Run against a FAKE executor that records (text, params) and returns canned
 * rows — no live Postgres, so these stay in the offline `pnpm verify` gate.
 * They assert the parameter mapping and the returned domain shape; whether the
 * SQL is valid against the real schema is covered by the api integration suite
 * (RUN_DB_TESTS=1) and the /readyz schema canary.
 */
import { describe, it, expect } from "vitest";
import type { Executor } from "../../executor.js";
import * as pushSubscriptions from "../../repositories/push-subscriptions.js";

interface Call {
  text: string;
  params: ReadonlyArray<unknown>;
}

/** Records every call and replays queued results in order. */
function fakeDb(results: Array<{ rows?: unknown[]; rowCount?: number }> = []) {
  const calls: Call[] = [];
  let i = 0;
  const db: Executor = {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    query: async (text: string, params: ReadonlyArray<unknown> = []): Promise<any> => {
      calls.push({ text, params });
      const r = results[i++] ?? {};
      const rows = r.rows ?? [];
      return { rows, rowCount: r.rowCount ?? rows.length };
    },
  };
  /** Nth recorded call, asserting it happened (keeps assertions non-optional). */
  const call = (i = 0): Call => {
    const c = calls[i];
    if (!c) throw new Error(`expected a query at index ${i}, got ${calls.length} call(s)`);
    return c;
  };
  return { db, calls, call };
}

/** Collapse whitespace so assertions don't depend on SQL indentation. */
const sql = (s: string) => s.replace(/\s+/g, " ").trim();

describe("pushSubscriptions repository", () => {
  describe("listActiveIds", () => {
    it("returns only the ids, filtered to active rows and ordered", async () => {
      const { db, calls, call } = fakeDb([{ rows: [{ id: 7 }, { id: 9 }] }]);

      const ids = await pushSubscriptions.listActiveIds(db, 42);

      expect(ids).toEqual([7, 9]);
      expect(calls).toHaveLength(1);
      expect(sql(call().text)).toContain("WHERE user_id = $1 AND revoked_at IS NULL ORDER BY id");
      expect(call().params).toEqual([42]);
    });

    it("returns an empty array when the user has no active device", async () => {
      const { db } = fakeDb([{ rows: [] }]);
      expect(await pushSubscriptions.listActiveIds(db, 1)).toEqual([]);
    });
  });

  describe("hasActive", () => {
    it("is true when a row comes back", async () => {
      const { db, call } = fakeDb([{ rows: [{ "?column?": 1 }] }]);
      expect(await pushSubscriptions.hasActive(db, 42)).toBe(true);
      expect(call().params).toEqual([42]);
    });

    it("is false when no row comes back", async () => {
      const { db } = fakeDb([{ rows: [], rowCount: 0 }]);
      expect(await pushSubscriptions.hasActive(db, 42)).toBe(false);
    });

    // The worker's injected executors return { rows } with NO rowCount. A
    // rowCount-based check would read as "no active devices" there and silently
    // flip push_enabled off, so emptiness must come from rows.length.
    it("works on an executor that omits rowCount entirely", async () => {
      const rowCountless: Executor = {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        query: async (): Promise<any> => ({ rows: [{ "?column?": 1 }] }),
      };
      expect(await pushSubscriptions.hasActive(rowCountless, 42)).toBe(true);
    });
  });

  describe("upsert", () => {
    it("passes user, token and user-agent, and un-revokes on conflict", async () => {
      const { db, call } = fakeDb();

      await pushSubscriptions.upsert(db, {
        userId: 42,
        fcmToken: "tok-1",
        userAgent: "Firefox",
      });

      expect(call().params).toEqual([42, "tok-1", "Firefox"]);
      const text = sql(call().text);
      expect(text).toContain("ON CONFLICT (fcm_token) DO UPDATE");
      // A re-subscribe must clear a previous revocation, else the device stays dark.
      expect(text).toContain("revoked_at = NULL");
    });

    it("defaults a missing user-agent to null (not undefined)", async () => {
      const { db, call } = fakeDb();
      await pushSubscriptions.upsert(db, { userId: 42, fcmToken: "tok-1" });
      expect(call().params).toEqual([42, "tok-1", null]);
    });
  });

  describe("revoke paths", () => {
    it("revokeByToken scopes to the user AND the token", async () => {
      const { db, call } = fakeDb();
      await pushSubscriptions.revokeByToken(db, 42, "tok-1");
      expect(call().params).toEqual([42, "tok-1"]);
      expect(sql(call().text)).toContain("WHERE user_id = $1 AND fcm_token = $2 AND revoked_at IS NULL");
    });

    it("revokeAllForUser scopes to the user only", async () => {
      const { db, call } = fakeDb();
      await pushSubscriptions.revokeAllForUser(db, 42);
      expect(call().params).toEqual([42]);
      expect(sql(call().text)).toContain("WHERE user_id = $1 AND revoked_at IS NULL");
    });

    it("revokeById guards on revoked_at IS NULL so a redelivered task cannot overwrite the timestamp", async () => {
      const { db, call } = fakeDb();
      await pushSubscriptions.revokeById(db, 7);
      expect(call().params).toEqual([7]);
      expect(sql(call().text)).toContain("WHERE id = $1 AND revoked_at IS NULL");
    });
  });

  describe("anonymizeForAnonymizedUsers", () => {
    it("returns the scrubbed ids", async () => {
      const { db, call } = fakeDb([{ rows: [{ id: 3 }, { id: 4 }] }]);

      expect(await pushSubscriptions.anonymizeForAnonymizedUsers(db)).toEqual([3, 4]);

      const text = sql(call().text);
      expect(text).toContain("SET fcm_token = NULL");
      // Idempotency guard: once nulled the row no longer matches, so re-runs no-op.
      expect(text).toContain("AND fcm_token IS NOT NULL");
      // Preserves an earlier invalid-token revocation timestamp.
      expect(text).toContain("COALESCE(revoked_at, now())");
    });
  });
});
