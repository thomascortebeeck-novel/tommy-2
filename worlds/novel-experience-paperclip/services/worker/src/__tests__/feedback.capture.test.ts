/**
 * Flows v2 (2026-07-09): POST /tasks/feedback/capture — a bare 1–5 WhatsApp
 * reply answers the sender's oldest open feedback ask, stores it append-only
 * (reviews / experience_review) and chains the next question.
 */
import { describe, it, expect, vi } from "vitest";
import request from "supertest";
import { createApp, type WorkerDeps } from "../app.js";

// ── Mock @novel/scheduling (Task 7) ────────────────────────────────────────────
vi.mock("@novel/scheduling", () => ({ scheduleMessage: vi.fn() }));

type OpenAsk = {
  booking_id: number;
  user_id: number;
  language: string;
  step_key: string;
};

function makeCaptureApp(opts: {
  openAsk?: OpenAsk;
  /** slot types the booking had (drives the chain's next question). */
  slots?: string[];
  /** slots already answered in `reviews` (the chain skips them). */
  answeredSlots?: string[];
  overallAnswered?: boolean;
}) {
  const { openAsk, slots = ["activity", "restaurant"], answeredSlots = [], overallAnswered = false } = opts;
  const reviewInserts: unknown[][] = [];
  const overallInserts: unknown[][] = [];
  const askInserts: unknown[][] = [];
  const askInsertSqls: string[] = [];
  // Mutable answered-state so the chain sees the rating stored by this call.
  const answered = new Set(answeredSlots);
  let overallDone = overallAnswered;

  const dbQuery = vi.fn().mockImplementation(async (sql: string, params?: unknown[]) => {
    if (sql.includes("wm.step_key IN")) {
      return { rows: openAsk ? [openAsk] : [] };
    }
    if (sql.includes("INSERT INTO reviews")) {
      reviewInserts.push(params ?? []);
      answered.add(params?.[1] as string);
      return { rows: [] };
    }
    if (sql.includes("INSERT INTO experience_review")) {
      overallInserts.push(params ?? []);
      overallDone = true;
      return { rows: [] };
    }
    if (sql.includes("DISTINCT slot_type")) {
      return { rows: slots.map((slot_type) => ({ slot_type })) };
    }
    if (sql.includes("FROM reviews WHERE booking_id")) {
      return { rows: answered.has(params?.[1] as string) ? [{ n: 1 }] : [] };
    }
    if (sql.includes("FROM experience_review WHERE booking_id")) {
      return { rows: overallDone ? [{ n: 1 }] : [] };
    }
    if (sql.includes("INSERT INTO whatsapp_messages")) {
      askInserts.push(params ?? []);
      askInsertSqls.push(sql);
      return { rows: [] };
    }
    if (sql.includes("FROM whatsapp_messages WHERE booking_id")) {
      return { rows: [] }; // next ask not yet sent
    }
    return { rows: [] };
  });

  const app = createApp({
    dbQuery: dbQuery as WorkerDeps["dbQuery"],
    dbWithTransaction: vi.fn() as unknown as WorkerDeps["dbWithTransaction"],
    workerSecret: "test-secret",
    fetchImpl: vi.fn(),
  });
  return { app, reviewInserts, overallInserts, askInserts, askInsertSqls };
}

const post = (app: ReturnType<typeof createApp>, body: Record<string, unknown>) =>
  request(app).post("/tasks/feedback/capture").set("X-Worker-Token", "test-secret").send(body);

describe("POST /tasks/feedback/capture", () => {
  it("stores an activity rating and chains the restaurant ask", async () => {
    const { app, reviewInserts, askInserts, askInsertSqls } = makeCaptureApp({
      openAsk: { booking_id: 42, user_id: 7, language: "nl", step_key: "dayof_feedback_activity" },
    });
    const res = await post(app, { fromPhone: "+32470000001", rating: 4 });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, captured: true, bookingId: 42, stepKey: "dayof_feedback_activity" });
    expect(reviewInserts).toEqual([[42, "activity", 4]]);
    // The chain sent exactly the NEXT question: the restaurant ask.
    expect(askInserts).toHaveLength(1);
    expect(askInserts[0]![2]).toBe("dayof_feedback_restaurant");
    // C2: the ask enqueue is now atomically deduped (dedupe_key UNIQUE +
    // ON CONFLICT) instead of the racy WHERE NOT EXISTS — the natural key
    // encodes the same (step_key, booking_id) identity the old guard used.
    expect(askInsertSqls[0]).toContain("ON CONFLICT (dedupe_key) DO NOTHING");
    expect(askInsertSqls[0]).toContain("'wa:' || $3 || ':' || $1");
    expect(askInsertSqls[0]).not.toContain("NOT EXISTS");
  });

  it("stores the overall rating in experience_review; nothing left to chain", async () => {
    const { app, overallInserts, askInserts } = makeCaptureApp({
      openAsk: { booking_id: 42, user_id: 7, language: "en", step_key: "dayof_feedback_overall" },
      answeredSlots: ["activity", "restaurant"],
    });
    const res = await post(app, { fromPhone: "+32470000001", rating: 5 });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, captured: true });
    expect(overallInserts).toEqual([[42, 7, 5, "en"]]);
    expect(askInserts).toHaveLength(0);
  });

  it("returns captured:false when no feedback ask is open (digit may be a game keyword)", async () => {
    const { app, reviewInserts, overallInserts } = makeCaptureApp({});
    const res = await post(app, { fromPhone: "+32470000001", rating: 3 });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, captured: false });
    expect(reviewInserts).toHaveLength(0);
    expect(overallInserts).toHaveLength(0);
  });

  it("rejects out-of-range ratings", async () => {
    const { app } = makeCaptureApp({});
    expect((await post(app, { fromPhone: "+32470000001", rating: 0 })).status).toBe(422);
    expect((await post(app, { fromPhone: "+32470000001", rating: 6 })).status).toBe(422);
  });
});

describe("scheduleMessage wiring — enqueueFeedbackAsks", () => {
  it("schedules the chained feedback ask immediately after insert", async () => {
    const { scheduleMessage } = await import("@novel/scheduling");

    // Same scenario as "stores an activity rating and chains the restaurant
    // ask" above (the chain's enqueueFeedbackAsks call inserts the next
    // question via deps.dbQuery), but with a local dbQuery mock — copied
    // from makeCaptureApp's idiom — so the whatsapp_messages INSERT
    // returns an id (the shared factory returns { rows: [] }, which is
    // fine for its own askInserts-array assertions but leaves
    // scheduleMessage's rows[0] guard false here).
    const openAsk: OpenAsk = { booking_id: 42, user_id: 7, language: "nl", step_key: "dayof_feedback_activity" };
    const slots = ["activity", "restaurant"];
    const answered = new Set<string>();

    const dbQuery = vi.fn().mockImplementation(async (sql: string, params?: unknown[]) => {
      if (sql.includes("wm.step_key IN")) return { rows: [openAsk] };
      if (sql.includes("INSERT INTO reviews")) {
        answered.add(params?.[1] as string);
        return { rows: [] };
      }
      if (sql.includes("INSERT INTO experience_review")) return { rows: [] };
      if (sql.includes("DISTINCT slot_type")) return { rows: slots.map((slot_type) => ({ slot_type })) };
      if (sql.includes("FROM reviews WHERE booking_id")) {
        return { rows: answered.has(params?.[1] as string) ? [{ n: 1 }] : [] };
      }
      if (sql.includes("FROM experience_review WHERE booking_id")) return { rows: [] };
      if (sql.includes("INSERT INTO whatsapp_messages")) return { rows: [{ id: 777 }] };
      if (sql.includes("FROM whatsapp_messages WHERE booking_id")) return { rows: [] };
      return { rows: [] };
    });

    const app = createApp({
      dbQuery: dbQuery as WorkerDeps["dbQuery"],
      dbWithTransaction: vi.fn() as unknown as WorkerDeps["dbWithTransaction"],
      workerSecret: "test-secret",
      fetchImpl: vi.fn(),
    });

    const res = await post(app, { fromPhone: "+32470000001", rating: 4 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, captured: true, bookingId: 42, stepKey: "dayof_feedback_activity" });

    expect(scheduleMessage).toHaveBeenCalledWith(
      expect.objectContaining({ channel: "whatsapp", messageId: 777 })
    );
  });
});
