/**
 * Flows v2 (2026-07-09): POST /tasks/feedback/capture — a bare 1–5 WhatsApp
 * reply answers the sender's oldest open feedback ask, stores it append-only
 * (reviews / experience_review) and chains the next question.
 */
import { describe, it, expect, vi } from "vitest";
import request from "supertest";
import { createApp, type WorkerDeps } from "../app.js";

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
  return { app, reviewInserts, overallInserts, askInserts };
}

const post = (app: ReturnType<typeof createApp>, body: Record<string, unknown>) =>
  request(app).post("/tasks/feedback/capture").set("X-Worker-Token", "test-secret").send(body);

describe("POST /tasks/feedback/capture", () => {
  it("stores an activity rating and chains the restaurant ask", async () => {
    const { app, reviewInserts, askInserts } = makeCaptureApp({
      openAsk: { booking_id: 42, user_id: 7, language: "nl", step_key: "dayof_feedback_activity" },
    });
    const res = await post(app, { fromPhone: "+32470000001", rating: 4 });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, captured: true, bookingId: 42, stepKey: "dayof_feedback_activity" });
    expect(reviewInserts).toEqual([[42, "activity", 4]]);
    // The chain sent exactly the NEXT question: the restaurant ask.
    expect(askInserts).toHaveLength(1);
    expect(askInserts[0]![2]).toBe("dayof_feedback_restaurant");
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
