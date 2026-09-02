/**
 * Worker Express app factory (PRD §7.2).
 * All dependencies are injected so tests can run without Postgres or network.
 */
import express, { type Request, type Response, type NextFunction, type Express } from "express";
import { ZodError } from "zod";
import {
  MatchTask,
  OrchestrateTask,
  DayOfTask,
  RetentionTask,
  ContingencyTask,
  FlowTriggerTask,
  FlowAdvanceTask,
  FeedbackCaptureTask,
  DispatchTask,
  EscalateTask,
  RevalidateTask,
  notifyCritical,
  PII_RETENTION_DAYS,
} from "@novel/shared";
import { startFlow, advanceFlow, type FlowEngineDeps } from "./flow-engine.js";
import { fetchWithTimeout, ALERT_TIMEOUT_MS } from "./http.js";

import { workerAuth } from "./deps.js";
import type { WorkerDeps, DbQuery, DbWithTransaction, DbClient, FetchImpl } from "./deps.js";
import { loadBookingVenues } from "./handlers/venues.js";
import { handleDispatch } from "./handlers/dispatch-whatsapp.js";
import { handleDispatchEmail } from "./handlers/dispatch-email.js";
import { handleDispatchPush } from "./handlers/dispatch-push.js";
import { handleRevalidate } from "./handlers/revalidate.js";
import { handleMatch } from "./handlers/match.js";
import { handleFeedbackCapture } from "./handlers/feedback.js";
import { handleOrchestrate } from "./handlers/orchestrate.js";
import { handleEscalate } from "./handlers/escalate.js";
// resolvePartnerConfirmTimeoutMs moved to handlers/escalate.ts; re-exported for
// backward compatibility with the cascade tests that import it from ../app.js.
export { resolvePartnerConfirmTimeoutMs } from "./handlers/escalate.js";
import { handleDayOf } from "./handlers/day-of.js";
import { handleContingency } from "./handlers/contingency.js";
import { handleRetention } from "./handlers/retention.js";

// The shared dependency contract (WorkerDeps + Db* types) and workerAuth/sleep
// now live in ./deps.ts. Re-exported here for backward compatibility with the
// existing `../app.js` importers (tests, flowEngine, tokenParams).
export type { WorkerDeps, DbQuery, DbWithTransaction, DbClient, FetchImpl };

// ─── App factory ─────────────────────────────────────────────────────────────

export function createApp(deps: WorkerDeps): Express {
  const app = express();
  app.use(express.json());

  // Health check — no auth
  app.get("/healthz", (_req: Request, res: Response) => {
    res.json({ ok: true, service: "worker" });
  });

  // All task routes require the shared secret
  const auth = workerAuth(deps.workerSecret);

  // POST /tasks/match
  app.post("/tasks/match", auth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = MatchTask.safeParse(req.body);
      if (!parsed.success) {
        res.status(422).json({ error: "validation", issues: parsed.error.issues });
        return;
      }
      const { bookingId } = parsed.data;

      await handleMatch(bookingId, deps);
      res.json({ ok: true, bookingId });
    } catch (err) {
      next(err);
    }
  });

  // POST /tasks/revalidate — Wave 2 (review A5/A6): re-check already-matched,
  // future, still-honorable bookings after a venue edit (trigger:"venue") or a
  // profile-restriction edit (trigger:"user"). Non-compliant (booking, slot)
  // pairs are flagged into booking_compliance_flags (fire-once per open
  // conflict) + a Slack warning. Never mutates booking state; never re-matches.
  app.post("/tasks/revalidate", auth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = RevalidateTask.safeParse(req.body);
      if (!parsed.success) {
        res.status(422).json({ error: "validation", issues: parsed.error.issues });
        return;
      }
      const summary = await handleRevalidate(parsed.data, deps);
      res.json({ ok: true, ...summary });
    } catch (err) {
      next(err);
    }
  });

  // POST /tasks/orchestrate
  app.post("/tasks/orchestrate", auth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = OrchestrateTask.safeParse(req.body);
      if (!parsed.success) {
        res.status(422).json({ error: "validation", issues: parsed.error.issues });
        return;
      }
      const { bookingId } = parsed.data;

      await handleOrchestrate(bookingId, deps);
      res.json({ ok: true, bookingId });
    } catch (err) {
      next(err);
    }
  });

  // POST /tasks/dayof — NOVA-11 scheduled sweep: drives day-of transitions
  // (confirmed → day_of → completed) on Fri/Sat-evening timers and emits
  // append-only auto-refunds for unconfirmed/cancelled bookings.
  app.post("/tasks/dayof", auth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = DayOfTask.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(422).json({ error: "validation", issues: parsed.error.issues });
        return;
      }
      const now = parsed.data.asOf ? new Date(parsed.data.asOf) : new Date();
      const summary = await handleDayOf(now, deps);
      res.json({ ok: true, ...summary });
    } catch (err) {
      next(err);
    }
  });

  // POST /tasks/escalate — J5 (spec D5): partner-confirm escalation sweep.
  // For each booking in `contacting`: when its newest unused confirm token has
  // timed out (PARTNER_CONFIRM_TIMEOUT_MS, default 24h) the current candidate
  // is marked exhausted and the next ranked candidate is contacted (reusing the
  // orchestrate machinery — token mint + templated outreach). When no eligible
  // candidates remain the booking transitions contacting → no_availability and
  // the user notification is enqueued. Idempotent: a fresh unused token means
  // the booking is skipped on re-runs. `asOf` pins "now" like /tasks/dayof.
  app.post("/tasks/escalate", auth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = EscalateTask.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(422).json({ error: "validation", issues: parsed.error.issues });
        return;
      }
      const now = parsed.data.asOf ? new Date(parsed.data.asOf) : new Date();
      const summary = await handleEscalate(now, deps, parsed.data.bookingId);
      res.json({ ok: true, ...summary });
    } catch (err) {
      next(err);
    }
  });

  // POST /tasks/contingency — NOVA-17 weather-aware day-of contingency sweep:
  // re-checks confirmed/day-of bookings whose matched activity is outdoor +
  // weather_sensitive against the live forecast, prefers an indoor alternative
  // from the ranked candidates, and records a note for admin review. No state
  // change, no auto-contact (hard rails §15/§24.2). Degrades when weather is down.
  app.post("/tasks/contingency", auth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = ContingencyTask.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(422).json({ error: "validation", issues: parsed.error.issues });
        return;
      }
      const now = parsed.data.asOf ? new Date(parsed.data.asOf) : new Date();
      const summary = await handleContingency(now, deps);
      res.json({ ok: true, ...summary });
    } catch (err) {
      next(err);
    }
  });

  // POST /tasks/retention — NOVA-22 GDPR retention sweep: anonymizes booking/quiz
  // free-text PII and identifying user fields past the retention window. Pure
  // UPDATE — never a row delete (hard rail §24.2). Idempotent via anonymized_at.
  app.post("/tasks/retention", auth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = RetentionTask.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(422).json({ error: "validation", issues: parsed.error.issues });
        return;
      }
      const now = parsed.data.asOf ? new Date(parsed.data.asOf) : new Date();
      const retentionDays =
        parsed.data.retentionDays ?? deps.retentionDays ?? PII_RETENTION_DAYS;
      const summary = await handleRetention(now, retentionDays, deps);
      res.json({ ok: true, retentionDays, ...summary });
    } catch (err) {
      next(err);
    }
  });

  // ── NOVA-299: Flow engine routes ──────────────────────────────────────────

  function makeFlowDeps(): FlowEngineDeps {
    const sendFn = deps.sendWhatsApp ?? (() => Promise.resolve(null));
    return {
      dbQuery: deps.dbQuery,
      dbWithTransaction: deps.dbWithTransaction,
      sendWhatsApp: sendFn,
      notifySlack: async (msg) => {
        const url = process.env["SLACK_WEBHOOK_URL"];
        if (!url || !deps.fetchImpl) { console.error(msg); return; }
        try {
          await fetchWithTimeout(
            url,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ text: msg }),
            },
            ALERT_TIMEOUT_MS,
            deps.fetchImpl,
          );
        } catch { /* non-fatal */ }
      },
    };
  }

  // POST /tasks/flow/trigger — start a flow for a booking (booking_confirmed etc.)
  app.post("/tasks/flow/trigger", auth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = FlowTriggerTask.safeParse(req.body);
      if (!parsed.success) {
        res.status(422).json({ error: "validation", issues: parsed.error.issues });
        return;
      }
      const { bookingId, flowId, toPhone, lang } = parsed.data;

      // Load venue names for surprise-safety guardrail.
      const venues = await loadBookingVenues(bookingId, deps.dbQuery);
      const result = await startFlow(makeFlowDeps(), {
        bookingId,
        flowId,
        toPhone,
        lang,
        venues,
      });

      res.json({ ok: true, bookingId, flowId, started: result !== null, stateId: result?.stateId ?? null });
    } catch (err) {
      next(err);
    }
  });

  // POST /tasks/flow/advance — advance flow state on inbound message
  app.post("/tasks/flow/advance", auth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = FlowAdvanceTask.safeParse(req.body);
      if (!parsed.success) {
        res.status(422).json({ error: "validation", issues: parsed.error.issues });
        return;
      }
      const { bookingId, toPhone, lang, flowId, inboundButtonId, inboundKeyword } = parsed.data;

      const venues = await loadBookingVenues(bookingId, deps.dbQuery);
      const result = await advanceFlow(makeFlowDeps(), {
        bookingId,
        toPhone,
        lang,
        venues,
        flowId: flowId ?? null,
        inboundButtonId: inboundButtonId ?? null,
        inboundKeyword: inboundKeyword ?? null,
      });

      res.json({ ok: true, bookingId, ...result });
    } catch (err) {
      next(err);
    }
  });

  // POST /tasks/feedback/capture — flows v2: a bare 1–5 inbound reply answers
  // the sender's oldest open feedback ask; storing it chains the next question.
  app.post("/tasks/feedback/capture", auth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = FeedbackCaptureTask.safeParse(req.body);
      if (!parsed.success) {
        res.status(422).json({ error: "validation", issues: parsed.error.issues });
        return;
      }
      const result = await handleFeedbackCapture(parsed.data.fromPhone, parsed.data.rating, deps);
      res.json({ ok: true, ...result });
    } catch (err) {
      next(err);
    }
  });

  // POST /tasks/dispatch — NOVA-295: send pending whatsapp_messages whose
  // scheduled_for has elapsed, record provider_message_id + delivery_status.
  app.post("/tasks/dispatch", auth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = DispatchTask.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(422).json({ error: "validation", issues: parsed.error.issues });
        return;
      }
      const now = parsed.data.asOf ? new Date(parsed.data.asOf) : new Date();
      const summary = await handleDispatch(now, deps);
      res.json({ ok: true, ...summary });
    } catch (err) {
      next(err);
    }
  });

  // POST /tasks/dispatch-email — NOVA-310: drain the email_messages outbox.
  // Selects pending due rows, re-checks suppression per row (spec §3.4), sends
  // via the injected mailer with the row's stored headers, and stamps the row
  // (idempotent `WHERE id=$x AND sent_at IS NULL`). Reuses DispatchTask's asOf
  // body param (UTC Z) — same shape as /tasks/dispatch.
  app.post("/tasks/dispatch-email", auth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = DispatchTask.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(422).json({ error: "validation", issues: parsed.error.issues });
        return;
      }
      const now = parsed.data.asOf ? new Date(parsed.data.asOf) : new Date();
      const summary = await handleDispatchEmail(now, deps);
      res.json({ ok: true, ...summary });
    } catch (err) {
      next(err);
    }
  });

  // POST /tasks/dispatch-push — NOVA-313: drain the push_messages outbox.
  // Selects pending due rows joined to an ACTIVE push_subscription for the token
  // AND the user's push_enabled flag (send-time consent gate), sends via FCM
  // HTTP v1 (or the capture rail), and stamps the row (idempotent `WHERE id=$x
  // AND sent_at IS NULL`). Reuses DispatchTask's asOf body param — same shape as
  // /tasks/dispatch-email.
  app.post("/tasks/dispatch-push", auth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = DispatchTask.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(422).json({ error: "validation", issues: parsed.error.issues });
        return;
      }
      const now = parsed.data.asOf ? new Date(parsed.data.asOf) : new Date();
      const summary = await handleDispatchPush(now, deps);
      res.json({ ok: true, ...summary });
    } catch (err) {
      next(err);
    }
  });

  // Error handler
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      res.status(422).json({ error: "validation", issues: err.issues });
      return;
    }
    // Alert 5xx only — 4xx (ZodError/auth) already returned above.
    void notifyCritical("critical", err instanceof Error ? err.message : "internal_server_error", {
      service: "worker",
      env: process.env["NODE_ENV"] ?? "unknown",
      route: `${req.method} ${req.path}`,
      requestId: (req.headers["x-request-id"] as string | undefined) ?? undefined,
    });
    console.error("[worker] unhandled error:", err);
    res.status(500).json({ error: "internal_server_error" });
  });

  return app;
}

// Task handlers live under ./handlers/*; createApp above wires them to routes.
