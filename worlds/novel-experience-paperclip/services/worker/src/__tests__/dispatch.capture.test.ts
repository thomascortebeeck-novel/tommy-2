/**
 * WhatsApp capture transport tests (J4, spec D6).
 *
 * With sendWhatsApp = createCaptureWhatsAppClient() the dispatch sweep must
 * take its normal success path — sent_at set + delivery_status='sent' on the
 * whatsapp_messages row (whose body already holds the final rendered template)
 * — without any network call. No Postgres, no network: deps are mocked,
 * following the app.test.ts idiom.
 */
import { describe, it, expect, vi } from "vitest";
import request from "supertest";
import { createApp, type WorkerDeps } from "../app.js";
import { createCaptureWhatsAppClient } from "../whatsapp.js";

// ── Mock @novel/db so the module import chain never hits Postgres ────────────
// Stub only the POOL surface — a real getPool() would try to connect. The C1
// repositories are pure (they act on the executor passed in, never the pool),
// so keep the real ones: handlers then exercise the real SQL against the fake
// db injected via WorkerDeps.
vi.mock("@novel/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@novel/db")>()),
  query: vi.fn(),
  withTransaction: vi.fn(),
  closePool: vi.fn(),
}));

const WORKER_SECRET = "test-secret";

const PENDING_ROW = {
  id: 7,
  booking_id: 3,
  user_id: 5,
  body: "Verrassing! Jullie avond begint om 19:00 — rendered template body",
  step_key: "day_of_reveal",
  to_phone: "32495000001",
};

type Captured = { sql: string; params: ReadonlyArray<unknown> };

function makeApp(overrides: Partial<WorkerDeps> = {}) {
  const txQueries: Captured[] = [];
  const dbQuery = vi.fn().mockResolvedValue({ rows: [PENDING_ROW] });
  const dbWithTransaction = vi.fn().mockImplementation(async (fn) => {
    const client = {
      query: vi.fn().mockImplementation(async (sql: string, params: ReadonlyArray<unknown>) => {
        txQueries.push({ sql, params });
        return { rows: [] };
      }),
    };
    return fn(client);
  });
  const fetchImpl = vi.fn();
  const app = createApp({
    dbQuery,
    dbWithTransaction,
    workerSecret: WORKER_SECRET,
    fetchImpl,
    ...overrides,
  });
  return { app, txQueries, fetchImpl };
}

describe("createCaptureWhatsAppClient (unit)", () => {
  it("resolves with a unique synthetic captured:* message id, ignoring buttons", async () => {
    const send = createCaptureWhatsAppClient();
    const id1 = await send("32495000001", "hello");
    const id2 = await send("32495000001", "hello again", [
      { id: "game_yes", title_nl: "Ja, doen!", title_en: "Yes, let's!" },
    ]);
    expect(id1).toMatch(/^captured:/);
    expect(id2).toMatch(/^captured:/);
    expect(id1).not.toBe(id2);
  });
});

describe("POST /tasks/dispatch with capture transport", () => {
  it("marks the row sent: sent_at set, delivery_status='sent', captured provider id", async () => {
    const { app, txQueries, fetchImpl } = makeApp({
      sendWhatsApp: createCaptureWhatsAppClient(),
    });

    const res = await request(app)
      .post("/tasks/dispatch")
      .set("x-worker-token", WORKER_SECRET)
      .send({});

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, dispatched: 1, failed: 0 });

    // The sweep's idempotent UPDATE ran: sent_at = NOW() guarded by sent_at IS NULL.
    expect(txQueries).toHaveLength(1);
    const upd = txQueries[0]!;
    expect(upd.sql).toContain("UPDATE whatsapp_messages");
    expect(upd.sql).toMatch(/sent_at\s+= NOW\(\)/);
    expect(upd.sql).toContain("sent_at IS NULL");
    expect(String(upd.params[0])).toMatch(/^captured:/);
    expect(upd.params[1]).toBe("sent");
    expect(upd.params[2]).toBe(PENDING_ROW.body);
    expect(upd.params[3]).toBe(PENDING_ROW.id);

    // Capture transport never touches the network (and no Slack failure alert).
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("keeps the final rendered body persisted on the row (body is not rewritten)", async () => {
    const bodies: string[] = [];
    const capture = createCaptureWhatsAppClient();
    const { app, txQueries } = makeApp({
      sendWhatsApp: async (toPhone, body, buttons) => {
        bodies.push(body);
        return capture(toPhone, body, buttons);
      },
    });

    await request(app)
      .post("/tasks/dispatch")
      .set("x-worker-token", WORKER_SECRET)
      .send({});

    // The body handed to the transport IS the row's stored rendered body.
    // The sweep UPDATE never REWRITES an existing body — it only backfills a
    // NULL one (template-only rows): body = COALESCE(body, $3).
    expect(bodies).toEqual([PENDING_ROW.body]);
    expect(txQueries[0]!.sql).toContain("COALESCE(body, $3)");
    expect(txQueries[0]!.params[2]).toBe(PENDING_ROW.body);
  });

  it("renders template-only rows (body NULL) at send time and backfills body", async () => {
    // The partner-confirm user notifications enqueue template_id-only rows;
    // before the render fallback they were skipped forever.
    const templateRow = {
      ...PENDING_ROW,
      id: 8,
      body: null,
      template_id: "user_booking_confirmed",
      language: "en",
      date: "2026-08-01",
      start_time_pref: "19:00",
      first_name: "Lotte",
    };
    const bodies: string[] = [];
    const capture = createCaptureWhatsAppClient();
    const { app, txQueries } = makeApp({
      dbQuery: vi.fn().mockResolvedValue({ rows: [templateRow] }) as WorkerDeps["dbQuery"],
      sendWhatsApp: async (toPhone, body, buttons) => {
        bodies.push(body);
        return capture(toPhone, body, buttons);
      },
    });

    const res = await request(app)
      .post("/tasks/dispatch")
      .set("x-worker-token", WORKER_SECRET)
      .send({});

    expect(res.body).toMatchObject({ ok: true, dispatched: 1, failed: 0 });
    expect(bodies).toHaveLength(1);
    // Dates render human-formatted in customer copy (voice guide rule).
    expect(bodies[0]).toContain("Saturday 1 August");
    expect(bodies[0]).toMatch(/confirmed/i);
    // The rendered body is persisted so the Ops console shows real copy.
    expect(txQueries[0]!.params[2]).toBe(bodies[0]);
  });

  it("absent sendWhatsApp stays a no-op sweep (unchanged behavior)", async () => {
    const { app, txQueries, fetchImpl } = makeApp();

    const res = await request(app)
      .post("/tasks/dispatch")
      .set("x-worker-token", WORKER_SECRET)
      .send({});

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, dispatched: 0, failed: 0 });
    expect(txQueries).toHaveLength(0);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
