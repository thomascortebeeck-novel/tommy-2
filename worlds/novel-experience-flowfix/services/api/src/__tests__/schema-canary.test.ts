import { describe, it, expect, vi } from "vitest";
import { runSchemaCanary, SCHEMA_CANARIES } from "../lib/schema-canary.js";

describe("runSchemaCanary", () => {
  it("passes when every probe succeeds, one zero-row SELECT per table", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const result = await runSchemaCanary(query);
    expect(result).toEqual({ ok: true, missing: [] });
    expect(query).toHaveBeenCalledTimes(Object.keys(SCHEMA_CANARIES).length);
    for (const call of query.mock.calls) {
      expect(call[0]).toMatch(/^SELECT .+ FROM \w+ LIMIT 0$/);
    }
  });

  it("covers the NOVA-316 regression: users.email_verified_at is probed", () => {
    expect(SCHEMA_CANARIES.users).toContain("email_verified_at");
  });

  it("reports each failing table with the db error (missing column names the culprit)", async () => {
    const query = vi.fn().mockImplementation((sql: string) => {
      if (sql.includes("FROM users")) {
        return Promise.reject(new Error('column "email_verified_at" does not exist'));
      }
      return Promise.resolve({ rows: [] });
    });
    const result = await runSchemaCanary(query);
    expect(result.ok).toBe(false);
    expect(result.missing).toHaveLength(1);
    expect(result.missing[0]).toMatch(/^users: .*email_verified_at.*does not exist/);
  });

  it("keeps probing after a failure so ALL drift is reported at once", async () => {
    const query = vi.fn().mockRejectedValue(new Error("boom"));
    const result = await runSchemaCanary(query);
    expect(result.ok).toBe(false);
    expect(result.missing).toHaveLength(Object.keys(SCHEMA_CANARIES).length);
  });
});
