/**
 * Worker Express app factory (PRD §7.2).
 * All dependencies are injected so tests can run without Postgres or network.
 */
import { createHash, createHmac } from "node:crypto";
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
  assertOutboundAllowed,
  notifyCritical,
} from "@novel/shared";
import {
  startFlow,
  advanceFlow,
  checkSurpriseSafe,
  type FlowButton,
  type FlowEngineDeps,
} from "./flowEngine.js";
import { pickGame, type GameCandidate } from "./gameMatcher.js";
import { PII_RETENTION_DAYS, CONTINGENCY_WINDOW_DAYS } from "@novel/shared";
import {
  assertTransition,
  canTransition,
  type BookingStatus,
} from "@novel/shared";
import {
  startInstant,
  endInstant,
  autoRefundDeadline,
  dueStatusTransition,
  isReminderDue,
  refundDecision,
  refundProviderRef,
  refundableAmount,
  type LedgerEntry,
} from "./dayof/schedule.js";
import { loadDayofOffsets, type DayofOffsets } from "./dayof/offsets.js";
import {
  buildDayofSequence,
  computeAnchors,
  customShapeForLegs,
  orderLegsByConfirmedTime,
  splitFunFacts,
  type DayofAnchors,
  type DayofLegInput,
  type DayofSequenceStep,
} from "./dayof/sequence.js";
import { buildFlowBodyParams } from "./dayof/tokenParams.js";
import {
  resolveFlowSequence,
  renderFlowNodeBody,
  type ResolvedFlowStep,
  type DayofFlowNode,
  type FlowBodyParams,
} from "./dayof/flowSequence.js";
import { DayofPlan } from "@novel/shared";
import { isE2ETestMode, E2E_PARTNER_CONFIRM_TIMEOUT_MS } from "@novel/shared";
import {
  renderTemplate,
  mapsDirectionsUrl,
  type TemplateId,
  type TemplateParams,
} from "./templates.js";
import { haversineKm } from "./matching/geo.js";
import { getForecastCached, getForecastSafe, deriveWeatherHint } from "./matching/weather.js";
import {
  assessContingency,
  pickIndoorAlternative,
  buildContingencyNote,
  type AltActivity,
} from "./matching/contingency.js";
import { filterCandidate } from "./matching/filters.js";
import { isExcludedByHistory, type HistoryRow } from "./matching/exclusion.js";
import { scoreMatch, type RatingAggregate, type MatchScoreBreakdown } from "./matching/match-score.js";
import { loadMatchWeights } from "./matching/match-weights.js";
import { rankCandidatesWithPin } from "./matching/rank.js";
import { deriveRationaleTags } from "./matching/rationale.js";
import type { WorkerMailer } from "./mailer.js";
import { sendPush, type PushTransport, type FcmSend } from "./push-sender.js";

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

// ─── Injectable deps ──────────────────────────────────────────────────────────

export type DbQuery = <T extends Record<string, unknown>>(
  text: string,
  params?: ReadonlyArray<unknown>
) => Promise<{ rows: T[] }>;

export type DbWithTransaction = <R>(fn: (client: DbClient) => Promise<R>) => Promise<R>;

export interface DbClient {
  query<T extends Record<string, unknown>>(
    text: string,
    params?: ReadonlyArray<unknown>
  ): Promise<{ rows: T[] }>;
}

export type FetchImpl = typeof fetch;

export interface WorkerDeps {
  /** Database query function (injectable for tests). */
  dbQuery: DbQuery;
  /** Database transaction helper (injectable for tests). */
  dbWithTransaction: DbWithTransaction;
  /** Worker shared secret from env (injectable for tests). */
  workerSecret: string;
  /** fetch implementation (injectable so tests skip network). */
  fetchImpl?: FetchImpl;
  /** GDPR PII retention window in days (NOVA-22). Defaults to PII_RETENTION_DAYS;
   *  a per-task `retentionDays` overrides it for a single sweep. */
  retentionDays?: number;
  /** NOVA-3865: HMAC-SHA256 secret for partner booking-confirm signed URLs.
   *  When absent, orchestrate falls back to legacy auto-confirm behavior. */
  partnerWebhookSecret?: string;
  /** NOVA-3865: Base URL of the API service (for partner confirm endpoint URL). */
  apiBaseUrl?: string;
  /** J5 (spec D5): how long an unused partner confirm token may sit before the
   *  escalation sweep moves on to the next ranked candidate. Falls back to the
   *  PARTNER_CONFIRM_TIMEOUT_MS env var, then to 24h. */
  partnerConfirmTimeoutMs?: number;
  /** J6 (spec D7): day-of sequence offsets. Falls back to the env-resolved
   *  config (DAYOF_OFFSETS_COMPRESSED=1 → seconds-scale), then prod defaults. */
  dayofOffsets?: DayofOffsets;
  /** NOVA-299: Send a WhatsApp message via the Meta Cloud API.
   *  Optional — when absent the engine logs intent but skips actual delivery
   *  (useful in tests and when WHATSAPP_API_TOKEN is not configured). */
  sendWhatsApp?: (
    toPhone: string,
    body: string,
    buttons?: FlowButton[],
    media?: { url: string; mime: string },
    lang?: "nl" | "en",
    cta?: { displayText: string; url: string }
  ) => Promise<string | null>;
  /** NOVA-310: marketing/transactional email sender for /tasks/dispatch-email.
   *  Optional — when absent the email dispatch sweep is a no-op (worker boots
   *  cleanly without email credentials). Wired via createMailerFromEnv. */
  mailer?: WorkerMailer;
  /** NOVA-310: injectable inter-send throttle sleep (defaults to a real
   *  setTimeout). Only awaited between REAL transport sends — injected so tests
   *  can assert the throttle without waiting. Shared by dispatch-email and
   *  dispatch-push. */
  sleepImpl?: (ms: number) => Promise<void>;
  /** NOVA-313: resolved web-push transport for POST /tasks/dispatch-push
   *  ('fcm' | 'capture' | 'none'). Absent OR 'none' → the push sweep is a no-op
   *  so the worker boots without FCM config. PUSH_TRANSPORT=capture (the ONLY
   *  guard against a real send) is resolved here at boot, mirroring the mailer. */
  pushTransport?: PushTransport;
  /** NOVA-313: injectable raw FCM network sender (mirrors the mailer's real
   *  transport). Tests pass a spy so the sweep never hits FCM AND capture can be
   *  proven to never call it; prod index.ts wires the env-built sender. */
  pushFcmSend?: FcmSend;
}

// ─── Auth middleware ──────────────────────────────────────────────────────────

function workerAuth(secret: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const token = req.headers["x-worker-token"];
    if (token !== secret) {
      res.status(401).json({ error: "unauthorized" });
      return;
    }
    next();
  };
}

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
          await deps.fetchImpl(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: msg }),
          });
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

// ─── loadBookingVenues helper (NOVA-299) ──────────────────────────────────────

/** Loads the matched activity and restaurant names for a booking so the flow
 *  engine's surprise-safety guardrail can check node content. Returns nulls
 *  when a slot type is not present (single-activity or single-restaurant
 *  bookings). */
async function loadBookingVenues(
  bookingId: number,
  dbQuery: DbQuery
): Promise<{ activity_name: string | null; restaurant_name: string | null }> {
  const { rows } = await dbQuery<{
    slot_type: string;
    entity_id: number | null;
    activity_name: string | null;
    restaurant_name: string | null;
  }>(
    `SELECT bs.slot_type, bs.matched_entity_id AS entity_id,
            a.name AS activity_name,
            r.name AS restaurant_name
     FROM booking_slots bs
     LEFT JOIN activities  a ON a.activity_id   = bs.matched_entity_id AND bs.slot_type = 'activity'
     LEFT JOIN restaurants r ON r.restaurant_id = bs.matched_entity_id AND bs.slot_type = 'restaurant'
     WHERE bs.booking_id = $1`,
    [bookingId]
  );
  const venues = { activity_name: null as string | null, restaurant_name: null as string | null };
  for (const row of rows) {
    if (row.slot_type === "activity") venues.activity_name = row.activity_name;
    if (row.slot_type === "restaurant") venues.restaurant_name = row.restaurant_name;
  }
  return venues;
}

// ─── Dispatch handler (NOVA-295) ──────────────────────────────────────────────

export interface DispatchSummary {
  /** whatsapp_messages rows successfully sent this sweep. */
  dispatched: number;
  /** whatsapp_messages rows where the send failed after retries. */
  failed: number;
}

/**
 * Dispatch pending WhatsApp messages whose scheduled_for time has elapsed.
 * Looks up the user's phone via users.phone, calls sendWhatsApp, then
 * records provider_message_id + delivery_status on the row (idempotent via
 * the `AND sent_at IS NULL` guard on the UPDATE).
 *
 * No-op when sendWhatsApp is not configured (returns empty summary) so the
 * worker boots cleanly without WhatsApp credentials.
 */
async function handleDispatch(now: Date, deps: WorkerDeps): Promise<DispatchSummary> {
  const { dbQuery, dbWithTransaction } = deps;
  const summary: DispatchSummary = { dispatched: 0, failed: 0 };

  if (!deps.sendWhatsApp) return summary;

  const { rows: pending } = await dbQuery<{
    id: number;
    booking_id: number;
    user_id: number;
    body: string | null;
    step_key: string | null;
    template_id: string | null;
    to_phone: string;
    first_name: string | null;
    language: string;
    date: string;
    start_time_pref: string | null;
    media_url: string | null;
    media_mime: string | null;
    cta_url: string | null;
  }>(
    `SELECT wm.id, wm.booking_id, wm.user_id, wm.body, wm.step_key, wm.template_id,
            wm.media_url, wm.media_mime, wm.cta_url,
            u.phone AS to_phone, u.first_name,
            b.language, b.date::text AS date, b.start_time_pref
       FROM whatsapp_messages wm
       JOIN users u ON u.user_id = wm.user_id
       JOIN bookings b ON b.booking_id = wm.booking_id
      WHERE wm.sent_at IS NULL
        AND wm.delivery_status = 'pending'
        AND wm.scheduled_for <= $1
        AND u.phone IS NOT NULL
      ORDER BY wm.scheduled_for ASC
      LIMIT 100`,
    [now.toISOString()]
  );

  // Reply-button definitions for the dinner-game offer step.
  const GAME_OFFER_BUTTONS = [
    { id: "game_yes", title_nl: "Ja, doen!", title_en: "Yes, let's!" },
    { id: "game_no",  title_nl: "Nee, bedankt", title_en: "No thanks" },
  ];

  for (const msg of pending) {
    // Template-only rows (body NULL — e.g. the partner-confirm user
    // notifications) render at send time. Before this fallback they were
    // skipped forever: body stayed NULL and nothing ever backfilled it, so
    // "your evening is confirmed" never reached the couple.
    let body = msg.body;
    if (!body && msg.template_id) {
      try {
        body = renderTemplate(msg.template_id as TemplateId, msg.language === "en" ? "en" : "nl", {
          bookingId: msg.booking_id,
          bookingDate: msg.date.slice(0, 10),
          startTime: msg.start_time_pref ?? "20:00",
          userName: msg.first_name ?? undefined,
        });
      } catch {
        body = null; // unknown template id — leave the row pending, skip below
      }
    }
    if (!body) continue;

    // dayof_dinner_game_offer (any leg position — J6 step keys are suffixed
    // per leg) is interactive reply_buttons — pass buttons so the WhatsApp
    // client renders it correctly. All other steps send as plain text.
    const buttons =
      msg.step_key?.startsWith("dayof_dinner_game_offer") ? GAME_OFFER_BUTTONS : undefined;

    const media =
      msg.media_url && msg.media_mime ? { url: msg.media_url, mime: msg.media_mime } : undefined;
    // Phase 5: directions rows carry a Maps deep link — sent as a cta_url
    // interactive message (button label is language-neutral).
    const cta = msg.cta_url ? { displayText: "Open in Google Maps", url: msg.cta_url } : undefined;
    const msgId = await deps.sendWhatsApp(
      msg.to_phone,
      body,
      buttons,
      media,
      msg.language === "en" ? "en" : "nl",
      cta,
    );
    const status = msgId ? "sent" : "failed";

    await dbWithTransaction(async (client) => {
      await client.query(
        `UPDATE whatsapp_messages
            SET sent_at             = NOW(),
                provider_message_id = $1,
                delivery_status     = $2,
                body                = COALESCE(body, $3)
          WHERE id        = $4
            AND sent_at IS NULL`,
        [msgId, status, body, msg.id]
      );
    });

    if (msgId) {
      summary.dispatched++;
    } else {
      summary.failed++;
      const slackUrl = process.env["SLACK_WEBHOOK_URL"];
      if (slackUrl && deps.fetchImpl) {
        try {
          await deps.fetchImpl(slackUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              text: `[worker/dispatch] WA send failed for whatsapp_messages.id=${msg.id} booking=${msg.booking_id} step=${msg.step_key ?? "?"}`,
            }),
          });
        } catch { /* non-fatal */ }
      }
    }
  }

  return summary;
}

// ─── Email dispatch handler (NOVA-310) ────────────────────────────────────────

export interface DispatchEmailSummary {
  /** email_messages rows sent this sweep. */
  sent: number;
  /** rows where the mailer failed (delivery_status='failed', error_message set). */
  failed: number;
  /** rows blocked by an active suppression at dispatch time. */
  suppressed: number;
}

/**
 * Drain the email_messages outbox (spec §4.2). Selects ≤50 pending rows whose
 * scheduled_for has elapsed, ordered by scheduled_for. Per row it RE-CHECKS
 * suppression at dispatch time (spec §3.4): a marketing message is blocked by
 * ANY active suppression (lifted_at IS NULL); a transactional message is blocked
 * ONLY by reason='bounce'. Suppressed rows get delivery_status='suppressed',
 * sent_at=now() and are never sent. Otherwise the row is sent via the mailer
 * with its stored `headers` JSONB (written at enqueue — the per-user unsubscribe
 * token cannot be regenerated here) and stamped sent. A REAL transport is
 * throttled with a 600 ms pause after EVERY send attempt — succeeded OR failed
 * (a failing Resend during an outage/rate-limit must not be hammered
 * back-to-back). Capture/none skip the pause so tests and local runs stay
 * fast; suppressed rows never reach the transport so they are never throttled.
 * All final writes are guarded by `AND sent_at IS NULL` for idempotency.
 *
 * No-op when no mailer is wired (returns an empty summary) so the worker boots
 * without email credentials.
 */
async function handleDispatchEmail(now: Date, deps: WorkerDeps): Promise<DispatchEmailSummary> {
  const { dbQuery, dbWithTransaction, mailer } = deps;
  const throttle = deps.sleepImpl ?? sleep;
  const summary: DispatchEmailSummary = { sent: 0, failed: 0, suppressed: 0 };

  if (!mailer) return summary;

  const { rows: pending } = await dbQuery<{
    id: number;
    to_email: string;
    subject: string;
    html: string;
    headers: Record<string, string> | null;
    kind: "marketing" | "transactional";
  }>(
    `SELECT id, to_email, subject, html, headers, kind
       FROM email_messages
      WHERE sent_at IS NULL
        AND delivery_status = 'pending'
        AND scheduled_for <= $1
      ORDER BY scheduled_for ASC
      LIMIT 50`,
    [now.toISOString()]
  );

  for (const msg of pending) {
    // Re-check suppression at dispatch time (spec §3.4). Marketing is blocked by
    // any active suppression; transactional only by a bounce.
    const { rows: supp } = await dbQuery<{ reason: string }>(
      `SELECT reason FROM email_suppressions
        WHERE email = lower($1) AND lifted_at IS NULL`,
      [msg.to_email]
    );
    const isSuppressed =
      msg.kind === "transactional"
        ? supp.some((s) => s.reason === "bounce")
        : supp.length > 0;

    if (isSuppressed) {
      await dbWithTransaction(async (client) => {
        await client.query(
          `UPDATE email_messages
              SET delivery_status = 'suppressed',
                  sent_at         = NOW()
            WHERE id = $1
              AND sent_at IS NULL`,
          [msg.id]
        );
      });
      summary.suppressed++;
      continue;
    }

    try {
      const { id } = await mailer.send({
        to: msg.to_email,
        subject: msg.subject,
        html: msg.html,
        ...(msg.headers ? { headers: msg.headers } : {}),
      });
      await dbWithTransaction(async (client) => {
        await client.query(
          `UPDATE email_messages
              SET sent_at             = NOW(),
                  delivery_status     = 'sent',
                  provider_message_id = $1,
                  error_message       = NULL
            WHERE id = $2
              AND sent_at IS NULL`,
          [id, msg.id]
        );
      });
      summary.sent++;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      await dbWithTransaction(async (client) => {
        await client.query(
          `UPDATE email_messages
              SET delivery_status = 'failed',
                  error_message   = $1
            WHERE id = $2
              AND sent_at IS NULL`,
          [errorMessage, msg.id]
        );
      });
      summary.failed++;
      console.error(`[worker/dispatch-email] send failed for email_messages.id=${msg.id}: ${errorMessage}`);
      const slackUrl = process.env["SLACK_WEBHOOK_URL"];
      if (slackUrl && deps.fetchImpl) {
        try {
          await deps.fetchImpl(slackUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              text: `[worker/dispatch-email] send failed for email_messages.id=${msg.id} (${msg.kind}): ${errorMessage}`,
            }),
          });
        } catch { /* non-fatal */ }
      }
    } finally {
      // Throttle REAL transport attempts — success AND failure (a failing
      // Resend during an outage/rate-limit must not be hammered back-to-back).
      // Capture/none skip the pause so tests and local runs stay fast.
      if (mailer.isReal) await throttle(600);
    }
  }

  return summary;
}

// ─── Web-push dispatch handler (NOVA-313) ─────────────────────────────────────

export interface DispatchPushSummary {
  /** push_messages rows sent this sweep. */
  sent: number;
  /** rows where the FCM send failed transiently (delivery_status='failed'). */
  failed: number;
  /** rows blocked by the send-time consent gate (revoked sub / push off). */
  suppressed: number;
  /** rows whose token FCM reported dead (message 'revoked' + subscription revoked). */
  revoked: number;
}

/**
 * Drain the push_messages outbox (spec §7). Selects ≤100 pending rows whose
 * scheduled_for has elapsed, LEFT JOINed to their push_subscription (for the
 * FCM token + revoked_at) and the user's channel prefs (push_enabled). Per row
 * it RE-CHECKS the consent gate at dispatch time: a message whose subscription
 * was revoked (or is missing a token) OR whose user turned push off is NOT sent
 * — it is stamped delivery_status='suppressed' (never reaches the sender).
 *
 * Otherwise the row is sent via sendPush over the resolved transport:
 *   - success        → delivery_status='sent', sent_at, provider_message_id
 *   - invalid token  → message 'revoked' AND the push_subscriptions row is
 *                      revoked (revoked_at stamped — never deleted, §24.2)
 *   - transient error→ delivery_status='failed', error_message (retried next sweep)
 *
 * capture marks rows 'sent' with a `capture:*` provider id WITHOUT calling FCM
 * (the ONLY guard against a real send). A REAL (fcm) transport is throttled with
 * a pause after EVERY send attempt — success OR failure — so a failing FCM is
 * not hammered back-to-back; capture/none skip the pause. Suppressed rows never
 * reach the transport so they are never throttled. All final writes are guarded
 * by `AND sent_at IS NULL` for idempotency (a 'sent' row is never re-sent).
 *
 * No-op when the push transport is unset or 'none' (returns an empty summary) so
 * the worker boots without FCM config.
 */
async function handleDispatchPush(now: Date, deps: WorkerDeps): Promise<DispatchPushSummary> {
  const { dbQuery, dbWithTransaction } = deps;
  const throttle = deps.sleepImpl ?? sleep;
  const summary: DispatchPushSummary = { sent: 0, failed: 0, suppressed: 0, revoked: 0 };

  const transport = deps.pushTransport;
  if (!transport || transport === "none") return summary;
  const isReal = transport === "fcm";

  const { rows: pending } = await dbQuery<{
    id: number;
    title: string;
    body: string;
    deep_link: string | null;
    token: string | null;
    sub_revoked_at: string | null;
    subscription_id: number | null;
    push_enabled: boolean;
  }>(
    `SELECT pm.id, pm.title, pm.body, pm.deep_link,
            ps.fcm_token   AS token,
            ps.revoked_at  AS sub_revoked_at,
            ps.id          AS subscription_id,
            COALESCE(ucp.push_enabled, FALSE) AS push_enabled
       FROM push_messages pm
       LEFT JOIN push_subscriptions ps ON ps.id = pm.subscription_id
       LEFT JOIN user_channel_prefs ucp ON ucp.user_id = pm.user_id
      WHERE pm.sent_at IS NULL
        AND pm.delivery_status = 'pending'
        AND pm.scheduled_for <= $1
      ORDER BY pm.scheduled_for ASC
      LIMIT 100`,
    [now.toISOString()]
  );

  for (const msg of pending) {
    // Send-time consent gate (spec §7): an inactive subscription (revoked or
    // missing a token) OR a user who turned push off blocks the send. Mark
    // 'suppressed' and never reach the transport.
    const active = msg.sub_revoked_at === null && msg.token != null && msg.token !== "";
    const consented = msg.push_enabled === true;
    if (!active || !consented) {
      await dbWithTransaction(async (client) => {
        await client.query(
          `UPDATE push_messages
              SET delivery_status = 'suppressed',
                  sent_at         = NOW()
            WHERE id = $1
              AND sent_at IS NULL`,
          [msg.id]
        );
      });
      summary.suppressed++;
      continue;
    }

    const token = msg.token as string;
    let result;
    try {
      result = await sendPush(
        transport,
        { title: msg.title, body: msg.body, deepLink: msg.deep_link },
        token,
        { fcmSend: deps.pushFcmSend, env: process.env, fetchImpl: deps.fetchImpl }
      );
    } catch (err) {
      // sendPush never throws, but treat an unexpected throw as a transient
      // failure rather than crashing the whole sweep.
      result = { ok: false, error: err instanceof Error ? err.message : String(err) };
    }

    try {
      if (result.ok) {
        await dbWithTransaction(async (client) => {
          await client.query(
            `UPDATE push_messages
                SET sent_at             = NOW(),
                    delivery_status     = 'sent',
                    provider_message_id = $1,
                    error_message       = NULL
              WHERE id = $2
                AND sent_at IS NULL`,
            [result.providerId ?? null, msg.id]
          );
        });
        summary.sent++;
      } else if (result.invalidToken) {
        // Dead token: revoke the message AND the subscription (stamp revoked_at,
        // never delete — §24.2). A subsequent enqueue won't target this sub.
        await dbWithTransaction(async (client) => {
          await client.query(
            `UPDATE push_messages
                SET delivery_status = 'revoked',
                    error_message   = $1
              WHERE id = $2
                AND sent_at IS NULL`,
            ["invalid_token", msg.id]
          );
          if (msg.subscription_id != null) {
            await client.query(
              `UPDATE push_subscriptions
                  SET revoked_at = NOW()
                WHERE id = $1
                  AND revoked_at IS NULL`,
              [msg.subscription_id]
            );
          }
        });
        summary.revoked++;
      } else {
        const errorMessage = result.error ?? "push send failed";
        await dbWithTransaction(async (client) => {
          await client.query(
            `UPDATE push_messages
                SET delivery_status = 'failed',
                    error_message   = $1
              WHERE id = $2
                AND sent_at IS NULL`,
            [errorMessage, msg.id]
          );
        });
        summary.failed++;
        console.error(`[worker/dispatch-push] send failed for push_messages.id=${msg.id}: ${errorMessage}`);
        const slackUrl = process.env["SLACK_WEBHOOK_URL"];
        if (slackUrl && deps.fetchImpl) {
          try {
            await deps.fetchImpl(slackUrl, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                text: `[worker/dispatch-push] send failed for push_messages.id=${msg.id}: ${errorMessage}`,
              }),
            });
          } catch { /* non-fatal */ }
        }
      }
    } finally {
      // Throttle REAL transport attempts — success AND failure (a failing FCM
      // during an outage must not be hammered back-to-back). Capture/none skip
      // the pause so tests and local runs stay fast.
      if (isReal) await throttle(600);
    }
  }

  return summary;
}

// ─── Match handler ────────────────────────────────────────────────────────────

async function handleMatch(bookingId: number, deps: WorkerDeps): Promise<void> {
  const { dbQuery, dbWithTransaction, fetchImpl } = deps;

  // Load booking
  const { rows: bookingRows } = await dbQuery<{
    booking_id: number;
    user_id: number;
    type: string;
    group_size: number;
    budget_tier: number;
    date: string;
    home_lat: number | null;
    home_lng: number | null;
    max_distance_km: number | null;
    travel_mode: "car" | "public" | "walk" | null;
    status: string;
    accessibility_needs: string[];
    language: string;
    occasion: string | null;
  }>(
    `SELECT booking_id, user_id, type, group_size, budget_tier, date::text AS date,
            home_lat, home_lng, max_distance_km, travel_mode,
            status, accessibility_needs, language, occasion
     FROM bookings WHERE booking_id = $1`,
    [bookingId]
  );
  const booking = bookingRows[0];
  if (!booking) throw new Error(`Booking ${bookingId} not found`);

  // NOVA-19: the booking occasion nudges matching toward fitting vibes.
  const occasion: string | null = booking.occasion ?? null;
  // NOVA-19: config-driven match weights (env-tunable; defaults = locked §6.2).
  const matchWeights = loadMatchWeights();

  // NOVA-10: aggregate venue/experience ratings feed the matching nudge. Keyed
  // by `${slot_type}:${entity_id}`; absent in older DBs → empty map → no bonus.
  const ratingByEntity = new Map<string, RatingAggregate>();
  try {
    const { rows: ratingRows } = await dbQuery<{
      slot_type: string;
      entity_id: number;
      review_count: number | string;
      avg_rating: number | string;
    }>(
      `SELECT slot_type, entity_id, review_count, avg_rating FROM entity_rating_aggregate`,
      []
    );
    for (const r of ratingRows) {
      ratingByEntity.set(`${r.slot_type}:${r.entity_id}`, {
        avgRating: Number(r.avg_rating),
        reviewCount: Number(r.review_count),
      });
    }
  } catch {
    // non-fatal: proceed without rating nudge (e.g. pre-NOVA-10 schema).
  }

  // Advance status: queued → matching (if queued), then matching → …
  await dbWithTransaction(async (client) => {
    const { rows: lockRows } = await client.query<{ status: string }>(
      `SELECT status FROM bookings WHERE booking_id = $1 FOR UPDATE`,
      [bookingId]
    );
    const currentStatus = lockRows[0]?.status as BookingStatus | undefined;
    if (!currentStatus) throw new Error(`Booking ${bookingId} not found`);

    if (currentStatus === "queued") {
      assertTransition("queued", "matching");
      await client.query(
        `UPDATE bookings SET status = 'matching' WHERE booking_id = $1`,
        [bookingId]
      );
    }
  });

  // Load slots (preferred_entity_id: J2 detail-page pick, pinned when eligible)
  const { rows: slotRows } = await dbQuery<{
    slot_id: number;
    slot_type: "activity" | "restaurant";
    chosen_category: string | null;
    preferred_entity_id: number | null;
  }>(
    `SELECT slot_id, slot_type, chosen_category, preferred_entity_id
     FROM booking_slots WHERE booking_id = $1`,
    [bookingId]
  );

  // Load user taste profile
  const { rows: tasteRows } = await dbQuery<{
    axis_active_calm: number;
    axis_handson_spectator: number;
    axis_novelty_comfort: number;
    axis_heady_sensory: number;
    axis_lively_intimate: number;
    category_vector: Record<string, number>;
  }>(
    `SELECT axis_active_calm, axis_handson_spectator, axis_novelty_comfort,
            axis_heady_sensory, axis_lively_intimate, category_vector
     FROM user_taste_profile WHERE user_id = $1`,
    [booking.user_id]
  );
  const taste = tasteRows[0];
  const userAxes: Record<string, number> = taste
    ? {
        active_calm: taste.axis_active_calm,
        handson_spectator: taste.axis_handson_spectator,
        novelty_comfort: taste.axis_novelty_comfort,
        heady_sensory: taste.axis_heady_sensory,
        lively_intimate: taste.axis_lively_intimate,
      }
    : {};
  const userCategoryVector: Record<string, number> =
    (taste?.category_vector as Record<string, number> | null) ?? {};

  // Load user cuisine blocklist
  const { rows: blockRows } = await dbQuery<{ food_type: string }>(
    `SELECT food_type FROM user_cuisine_blocklist WHERE user_id = $1`,
    [booking.user_id]
  );
  const cuisineBlocklist = blockRows.map((r) => r.food_type);

  // Load user experience history (last HISTORY_WINDOW_DAYS)
  const { rows: historyRows } = await dbQuery<{
    entity_id: number;
    entity_type: "activity" | "restaurant";
    done_at: string;
  }>(
    `SELECT entity_id, entity_type, done_at FROM user_experience_history
     WHERE user_id = $1 AND done_at >= now() - interval '90 days'`,
    [booking.user_id]
  );
  const history: HistoryRow[] = historyRows.map((r) => ({
    entity_id: r.entity_id,
    entity_type: r.entity_type,
    done_at: new Date(r.done_at),
  }));

  const homeLat = booking.home_lat ?? 51.2194;
  const homeLng = booking.home_lng ?? 4.4025;
  const maxDistanceKm = booking.max_distance_km ?? undefined;

  // Get weather forecast for date if needed
  let forecast = undefined;
  if (slotRows.some((s) => s.slot_type === "activity")) {
    try {
      // Cached so a re-match or a same-evening day-of sweep reuses the forecast.
      forecast = await getForecastCached(booking.date, homeLat, homeLng, {
        fetchImpl: fetchImpl ?? fetch,
      });
    } catch {
      // non-fatal: proceed without weather filtering
    }
  }

  // Process each slot
  const allCandidateInserts: Array<{
    slotId: number;
    slotType: "activity" | "restaurant";
    entityId: number;
    score: number;
    rank: number;
    breakdown: MatchScoreBreakdown & { rationaleTag?: string[]; pinned?: boolean };
  }> = [];

  for (const slot of slotRows) {
    const chosenCategory = slot.chosen_category;

    if (slot.slot_type === "activity") {
      // Load activity candidates
      const { rows: acts } = await dbQuery<{
        activity_id: number;
        partner_id: number;
        lat: number;
        lng: number;
        price_tier: number;
        capacity_min: number;
        capacity_max: number;
        indoor_outdoor: "indoor" | "outdoor";
        weather_sensitive: boolean;
        accessibility_flags: string[];
        axis_scores: Record<string, number>;
        category_vector: Record<string, number>;
        theme_tags: string[] | null;
        partner_created_at: string;
      }>(
        `SELECT a.activity_id, a.partner_id, a.lat, a.lng, a.price_tier,
                a.capacity_min, a.capacity_max, a.indoor_outdoor, a.weather_sensitive,
                a.accessibility_flags, a.axis_scores, a.category_vector, a.theme_tags,
                p.created_at AS partner_created_at
         FROM activities a
         JOIN partners p ON p.partner_id = a.partner_id`,
        []
      );

      // Load category weights if chosenCategory is set
      const categoryWeightMap = new Map<number, number>();
      if (chosenCategory) {
        const { rows: catRows } = await dbQuery<{ activity_id: number; weight: number }>(
          `SELECT activity_id, weight FROM activity_has_category WHERE category = $1`,
          [chosenCategory]
        );
        for (const r of catRows) {
          categoryWeightMap.set(r.activity_id, r.weight);
        }
      }

      const scored = [];
      const actBreakdowns = new Map<number, MatchScoreBreakdown>();
      for (const act of acts) {
        // Exclusion check
        if (isExcludedByHistory(act.activity_id, "activity", history)) continue;

        const filterResult = filterCandidate(
          {
            entityId: act.activity_id,
            slotType: "activity",
            lat: act.lat,
            lng: act.lng,
            priceTier: act.price_tier,
            capacityMin: act.capacity_min,
            capacityMax: act.capacity_max,
            weatherSensitive: act.weather_sensitive,
            indoorOutdoor: act.indoor_outdoor,
            accessibilityFlags: act.accessibility_flags ?? [],
          },
          {
            homeLat,
            homeLng,
            maxDistanceKm,
            budgetTier: booking.budget_tier,
            accessibilityNeeds: booking.accessibility_needs ?? [],
            groupSize: booking.group_size,
            travelMode: booking.travel_mode ?? "car",
            forecast,
            cuisineBlocklist,
          }
        );
        if (!filterResult.pass) continue;

        // Operator rule (2026-07-08): a picked category is a HARD constraint —
        // only activities carrying that category may match. NULL ("surprise
        // me") keeps the full pool; the weight still shapes ranking within it.
        if (chosenCategory && !categoryWeightMap.has(act.activity_id)) continue;

        const distKm = haversineKm({ lat: homeLat, lng: homeLng }, { lat: act.lat, lng: act.lng });
        const fullBreakdown = scoreMatch(
          {
            userCategoryVector,
            entityCategoryVector: (act.category_vector as Record<string, number>) ?? {},
            userAxes,
            entityAxes: (act.axis_scores as Record<string, number>) ?? {},
            distanceKm: distKm,
            maxDistanceKm: maxDistanceKm ?? 50,
            categoryWeight: chosenCategory ? (categoryWeightMap.get(act.activity_id) ?? null) : null,
            partnerCreatedAt: new Date(act.partner_created_at),
            occasion,
            entityThemeTags: act.theme_tags,
            rating: ratingByEntity.get(`activity:${act.activity_id}`),
            isOutdoor: act.indoor_outdoor === "outdoor",
            forecastPoor: forecast ? (forecast.poor || forecast.cold) : false,
          },
          matchWeights
        );
        actBreakdowns.set(act.activity_id, fullBreakdown);
        scored.push({ entityId: act.activity_id, slotType: "activity" as const, score: fullBreakdown.total });
      }

      // J2 (spec D2): an eligible preferred entity is pinned at rank 1 with its
      // real score (breakdown.pinned=true); ineligible → normal ranking.
      const { ranked, pinnedEntityId } = rankCandidatesWithPin(scored, slot.preferred_entity_id);
      for (const r of ranked) {
        const breakdown = actBreakdowns.get(r.entityId)!;
        const rationaleTag = r.rank === 1
          ? deriveRationaleTags({
              score: breakdown,
              dietaryRestrictions: cuisineBlocklist,
              forecastChecked: forecast !== undefined,
              forecastPoor: forecast?.poor ?? false,
            })
          : [];
        allCandidateInserts.push({ slotId: slot.slot_id, slotType: "activity", entityId: r.entityId, score: r.score, rank: r.rank, breakdown: { ...breakdown, rationaleTag, ...(r.entityId === pinnedEntityId ? { pinned: true } : {}) } });
      }
    } else {
      // restaurant slot
      const { rows: rests } = await dbQuery<{
        restaurant_id: number;
        partner_id: number;
        lat: number;
        lng: number;
        price_tier: number;
        capacity_max: number;
        axis_active_calm: number;
        axis_handson_spectator: number;
        axis_novelty_comfort: number;
        axis_heady_sensory: number;
        axis_lively_intimate: number;
        accessibility_flags: string[];
        theme_tags: string[] | null;
        partner_created_at: string;
      }>(
        `SELECT r.restaurant_id, r.partner_id, r.lat, r.lng, r.price_tier,
                r.capacity_max, r.axis_active_calm, r.axis_handson_spectator,
                r.axis_novelty_comfort, r.axis_heady_sensory, r.axis_lively_intimate,
                r.accessibility_flags, r.theme_tags, p.created_at AS partner_created_at
         FROM restaurants r
         JOIN partners p ON p.partner_id = r.partner_id`,
        []
      );

      // Load food types per restaurant
      const { rows: ftRows } = await dbQuery<{ restaurant_id: number; food_type: string }>(
        `SELECT restaurant_id, food_type FROM restaurant_has_food_type`,
        []
      );
      const foodTypeMap = new Map<number, string[]>();
      for (const ft of ftRows) {
        const arr = foodTypeMap.get(ft.restaurant_id) ?? [];
        arr.push(ft.food_type);
        foodTypeMap.set(ft.restaurant_id, arr);
      }

      const scored = [];
      const restBreakdowns = new Map<number, MatchScoreBreakdown>();
      for (const rest of rests) {
        if (isExcludedByHistory(rest.restaurant_id, "restaurant", history)) continue;

        const foodTypes = foodTypeMap.get(rest.restaurant_id) ?? [];
        const filterResult = filterCandidate(
          {
            entityId: rest.restaurant_id,
            slotType: "restaurant",
            lat: rest.lat,
            lng: rest.lng,
            priceTier: rest.price_tier,
            capacityMax: rest.capacity_max,
            accessibilityFlags: rest.accessibility_flags ?? [],
            foodTypes,
          },
          {
            homeLat,
            homeLng,
            maxDistanceKm,
            budgetTier: booking.budget_tier,
            accessibilityNeeds: booking.accessibility_needs ?? [],
            groupSize: booking.group_size,
            travelMode: booking.travel_mode ?? "car",
            forecast,
            cuisineBlocklist,
          }
        );
        if (!filterResult.pass) continue;

        // Operator rule (2026-07-08): a picked cuisine is a HARD constraint —
        // only restaurants serving that food type may match. NULL = full pool.
        if (chosenCategory && !foodTypes.includes(chosenCategory)) continue;

        const distKm = haversineKm({ lat: homeLat, lng: homeLng }, { lat: rest.lat, lng: rest.lng });
        // Full 5-axis alignment (2026-07-08): restaurants carry the same five
        // taste-quiz axes as activities. Legacy rows default the new three to 0
        // (neutral) — identical scores to the old 2-axis behaviour.
        const entityAxes: Record<string, number> = {
          active_calm: rest.axis_active_calm,
          handson_spectator: rest.axis_handson_spectator,
          novelty_comfort: rest.axis_novelty_comfort,
          heady_sensory: rest.axis_heady_sensory,
          lively_intimate: rest.axis_lively_intimate,
        };
        const fullBreakdown = scoreMatch(
          {
            userCategoryVector,
            entityCategoryVector: {},
            userAxes,
            entityAxes,
            distanceKm: distKm,
            maxDistanceKm: maxDistanceKm ?? 50,
            // Per-slot cuisine pick (chosen_category = a food type such as
            // "italian"); full §6.2 category weight when the restaurant serves
            // it, neutral otherwise. NULL = "surprise me" — no nudge.
            categoryWeight: chosenCategory
              ? (foodTypes.includes(chosenCategory) ? 1 : null)
              : null,
            partnerCreatedAt: new Date(rest.partner_created_at),
            occasion,
            entityThemeTags: rest.theme_tags,
            rating: ratingByEntity.get(`restaurant:${rest.restaurant_id}`),
            forecastPoor: forecast ? (forecast.poor || forecast.cold) : false,
          },
          matchWeights
        );
        restBreakdowns.set(rest.restaurant_id, fullBreakdown);
        scored.push({ entityId: rest.restaurant_id, slotType: "restaurant" as const, score: fullBreakdown.total });
      }

      // J2 (spec D2): same pin rule as the activity branch.
      const { ranked, pinnedEntityId } = rankCandidatesWithPin(scored, slot.preferred_entity_id);
      for (const r of ranked) {
        const breakdown = restBreakdowns.get(r.entityId)!;
        const rationaleTag = r.rank === 1
          ? deriveRationaleTags({
              score: breakdown,
              dietaryRestrictions: cuisineBlocklist,
              forecastChecked: forecast !== undefined,
              forecastPoor: forecast?.poor ?? false,
            })
          : [];
        allCandidateInserts.push({ slotId: slot.slot_id, slotType: "restaurant", entityId: r.entityId, score: r.score, rank: r.rank, breakdown: { ...breakdown, rationaleTag, ...(r.entityId === pinnedEntityId ? { pinned: true } : {}) } });
      }
    }
  }

  // Persist candidates + advance status in one transaction.
  await dbWithTransaction(async (client) => {
    // No DELETE (hard rail §24.2). Match is idempotent: if candidates already
    // exist for this booking (a retry), skip insertion rather than re-writing.
    const { rows: existing } = await client.query<{ count: string }>(
      `SELECT count(*)::int AS count FROM match_candidates WHERE booking_id = $1`,
      [bookingId]
    );
    const alreadyPersisted = Number(existing[0]?.count ?? 0) > 0;

    if (!alreadyPersisted) {
      for (const c of allCandidateInserts) {
        await client.query(
          `INSERT INTO match_candidates (booking_id, slot_type, entity_id, score, rank, breakdown)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [bookingId, c.slotType, c.entityId, c.score, c.rank, JSON.stringify(c.breakdown)]
        );
      }
    }

    // Determine next status
    const { rows: lockRows } = await client.query<{ status: string }>(
      `SELECT status FROM bookings WHERE booking_id = $1 FOR UPDATE`,
      [bookingId]
    );
    const currentStatus = lockRows[0]?.status as BookingStatus | undefined;
    if (!currentStatus) throw new Error(`Booking ${bookingId} not found`);

    const nextStatus: BookingStatus =
      allCandidateInserts.length > 0 ? "awaiting_approval" : "no_availability";
    assertTransition(currentStatus as BookingStatus, nextStatus);
    await client.query(
      `UPDATE bookings SET status = $1 WHERE booking_id = $2`,
      [nextStatus, bookingId]
    );
  });
  // NOVA-655: persist weather hint so the booking status UI can surface it.
  // Non-fatal — schema may not have the column on older instances.
  const weatherHint = deriveWeatherHint(forecast ?? null);
  try {
    await dbQuery(
      `UPDATE bookings SET weather_hint = $1 WHERE booking_id = $2`,
      [weatherHint, bookingId]
    );
  } catch {
    // non-fatal
  }
}

// ─── Orchestrate handler ──────────────────────────────────────────────────────

// NOVA-3865: build a 72-hour HMAC-SHA256 partner confirm token (stateless).
function makePartnerToken(
  bookingId: number,
  partnerId: number | null,
  secret: string,
): { token: string; expiresAt: Date; tokenHash: string } {
  const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);
  const claimsJson = JSON.stringify({
    b: bookingId,
    p: partnerId,
    e: Math.floor(expiresAt.getTime() / 1000),
  });
  const claimsB64 = Buffer.from(claimsJson).toString("base64url");
  const sig = createHmac("sha256", secret).update(claimsB64).digest("hex");
  const token = `${claimsB64}.${sig}`;
  const tokenHash = createHash("sha256").update(token).digest("hex");
  return { token, expiresAt, tokenHash };
}

// NOVA-3865: fire-and-forget Slack alert using the injected fetchImpl.
async function notifyPartnerSlack(
  message: string,
  deps: WorkerDeps,
): Promise<void> {
  const url = process.env["SLACK_WEBHOOK_URL"];
  console.error(`[worker/orchestrate] ${message}`);
  if (!url || !deps.fetchImpl) return;
  try {
    await deps.fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: `[worker/orchestrate] ${message}` }),
    });
  } catch {
    // non-fatal
  }
}

/** Options for handleOrchestrate.
 *  `slotTypes` (J5) restricts partner contact to the given slot types so the
 *  escalation sweep can re-contact only the slot whose candidate was exhausted
 *  without duplicating outreach to the other slot's partner. Absent → all. */
interface OrchestrateOpts {
  slotTypes?: ReadonlyArray<"activity" | "restaurant">;
}

async function handleOrchestrate(
  bookingId: number,
  deps: WorkerDeps,
  opts: OrchestrateOpts = {},
): Promise<void> {
  const { dbQuery, dbWithTransaction } = deps;
  const hasPartnerFlow = !!deps.partnerWebhookSecret;
  const wantsSlot = (t: "activity" | "restaurant"): boolean =>
    !opts.slotTypes || opts.slotTypes.includes(t);

  // Collected inside the transaction; sent afterwards so DB is committed first.
  const pendingPartnerSends: Array<{ pmId: number; phone: string; body: string }> = [];
  // Set inside the transaction when the legacy path auto-confirms the booking.
  let legacyConfirmed = false;

  // Load booking (+ the couple's first name for the approved notification)
  const { rows: bookingRows } = await dbQuery<{
    booking_id: number;
    user_id: number;
    date: string;
    start_time_pref: string | null;
    group_size: number;
    language: string;
    status: string;
    first_name: string | null;
  }>(
    `SELECT b.booking_id, b.user_id, b.date::text AS date, b.start_time_pref,
            b.group_size, b.language, b.status, u.first_name
     FROM bookings b
     JOIN users u ON u.user_id = b.user_id
     WHERE b.booking_id = $1`,
    [bookingId]
  );
  const booking = bookingRows[0];
  if (!booking) throw new Error(`Booking ${bookingId} not found`);

  // Load top candidates per slot
  const { rows: candidates } = await dbQuery<{
    id: number;
    slot_type: "activity" | "restaurant";
    entity_id: number;
    score: number;
    rank: number;
  }>(
    `SELECT id, slot_type, entity_id, score, rank
     FROM match_candidates
     WHERE booking_id = $1 AND excluded_reason IS NULL
     ORDER BY slot_type, rank ASC`,
    [bookingId]
  );

  // Load slot info
  const { rows: slotRows } = await dbQuery<{
    slot_id: number;
    slot_type: "activity" | "restaurant";
  }>(
    `SELECT slot_id, slot_type FROM booking_slots WHERE booking_id = $1`,
    [bookingId]
  );

  // Resolve entity names and partner info for top candidates
  const topActivity = candidates.find((c) => c.slot_type === "activity");
  const topRestaurant = candidates.find((c) => c.slot_type === "restaurant");

  let activityName = "activiteit";
  let restaurantName = "restaurant";
  let activityPartnerId: number | null = null;
  let restaurantPartnerId: number | null = null;
  let activitySlotId: number | null = null;
  let restaurantSlotId: number | null = null;
  let activityWebhookUrl: string | null = null;
  let restaurantWebhookUrl: string | null = null;

  if (topActivity) {
    const { rows } = await dbQuery<{ name: string; partner_id: number }>(
      `SELECT name, partner_id FROM activities WHERE activity_id = $1`,
      [topActivity.entity_id]
    );
    activityName = rows[0]?.name ?? "activiteit";
    activityPartnerId = rows[0]?.partner_id ?? null;
    activitySlotId = slotRows.find((s) => s.slot_type === "activity")?.slot_id ?? null;
  }

  if (topRestaurant) {
    const { rows } = await dbQuery<{ name: string; partner_id: number }>(
      `SELECT name, partner_id FROM restaurants WHERE restaurant_id = $1`,
      [topRestaurant.entity_id]
    );
    restaurantName = rows[0]?.name ?? "restaurant";
    restaurantPartnerId = rows[0]?.partner_id ?? null;
    restaurantSlotId = slotRows.find((s) => s.slot_type === "restaurant")?.slot_id ?? null;
  }

  // NOVA-3865: load partner webhook_urls (needed only when partner flow is active).
  if (hasPartnerFlow) {
    const partnerIds = [activityPartnerId, restaurantPartnerId].filter(
      (id): id is number => id !== null
    );
    if (partnerIds.length > 0) {
      const { rows: pRows } = await dbQuery<{ partner_id: number; webhook_url: string | null }>(
        `SELECT partner_id, webhook_url FROM partners WHERE partner_id = ANY($1)`,
        [partnerIds]
      );
      const webhookByPartner = new Map(pRows.map((r) => [r.partner_id, r.webhook_url ?? null]));
      if (activityPartnerId !== null) activityWebhookUrl = webhookByPartner.get(activityPartnerId) ?? null;
      if (restaurantPartnerId !== null) restaurantWebhookUrl = webhookByPartner.get(restaurantPartnerId) ?? null;
    }
  }

  const language = (booking.language ?? "nl") as "nl" | "en";
  const startTime = booking.start_time_pref ?? "20:00";

  // Common template params
  const templateParams: TemplateParams = {
    bookingId,
    bookingDate: booking.date,
    groupSize: booking.group_size,
    startTime,
    activityName,
    restaurantName,
  };

  // Partner contacts list (deduped by partner_id)
  const partnerContacts: Array<{
    partnerId: number;
    slotId: number | null;
    webhookUrl: string | null;
  }> = [];
  if (activityPartnerId !== null && wantsSlot("activity")) {
    partnerContacts.push({
      partnerId: activityPartnerId,
      slotId: activitySlotId,
      webhookUrl: activityWebhookUrl,
    });
  }
  if (
    restaurantPartnerId !== null &&
    wantsSlot("restaurant") &&
    !partnerContacts.some((c) => c.partnerId === restaurantPartnerId)
  ) {
    partnerContacts.push({
      partnerId: restaurantPartnerId,
      slotId: restaurantSlotId,
      webhookUrl: restaurantWebhookUrl,
    });
  }

  // Tokens generated outside the transaction (stateless — no DB read needed).
  const tokensByPartner = new Map<number, { token: string; expiresAt: Date; tokenHash: string }>();
  if (hasPartnerFlow) {
    for (const { partnerId } of partnerContacts) {
      tokensByPartner.set(
        partnerId,
        makePartnerToken(bookingId, partnerId, deps.partnerWebhookSecret!)
      );
    }
  }

  await dbWithTransaction(async (client) => {
    // Lock and validate booking state.
    const { rows: lockRows } = await client.query<{ status: string }>(
      `SELECT status FROM bookings WHERE booking_id = $1 FOR UPDATE`,
      [bookingId]
    );
    const currentStatus = lockRows[0]?.status as BookingStatus | undefined;
    if (!currentStatus) throw new Error(`Booking ${bookingId} not found`);

    // Only operate on approved or contacting. Anything else (e.g. confirmed, called
    // from the legacy send-confirmation admin route) is a silent no-op for backward compat.
    if (currentStatus !== "approved" && currentStatus !== "contacting") return;

    if (currentStatus === "approved") {
      assertTransition("approved", "contacting");
      await client.query(
        `UPDATE bookings SET status = 'contacting' WHERE booking_id = $1`,
        [bookingId]
      );

      // Operator-approved (2026-07-08): the moment an admin approves, tell the
      // couple planning is underway. Template-only (policy allowlist row
      // booking_approved/whatsapp); the step_key guard makes re-runs of
      // orchestrate idempotent — exactly one message per booking.
      assertOutboundAllowed({
        trigger: "booking_approved",
        channel: "whatsapp",
        templateId: "user_booking_approved",
      });
      const approvedBody = renderTemplate("user_booking_approved", language, {
        ...templateParams,
        userName: booking.first_name ?? undefined,
      });
      await client.query(
        `INSERT INTO whatsapp_messages
           (booking_id, user_id, step_key, body, template_id, scheduled_for)
         SELECT $1, $2, 'booking_approved', $3, 'user_booking_approved', now()
         WHERE NOT EXISTS (
           SELECT 1 FROM whatsapp_messages
           WHERE booking_id = $1 AND step_key = 'booking_approved'
         )`,
        [bookingId, booking.user_id, approvedBody]
      );
    }

    for (const { partnerId, slotId } of partnerContacts) {
      // Load partner name + WhatsApp phone (NOVA-295)
      const { rows: pRows } = await client.query<{ company_name: string; whatsapp: string | null }>(
        `SELECT company_name, whatsapp FROM partners WHERE partner_id = $1`,
        [partnerId]
      );
      const pName = pRows[0]?.company_name ?? "partner";
      const pPhone = pRows[0]?.whatsapp ?? null;
      const pParams = { ...templateParams, partnerName: pName };

      // Send WhatsApp outreach (template-only, assertOutboundAllowed guards hard rail §15)
      assertOutboundAllowed({ trigger: "partner_outreach", channel: "whatsapp", templateId: "partner_outreach_whatsapp" });
      const waBody = renderTemplate("partner_outreach_whatsapp", language, pParams);
      const { rows: waRows } = await client.query<{ id: number }>(
        `INSERT INTO partner_messages
           (booking_id, slot_id, partner_id, direction, channel, body, template_id)
         VALUES ($1, $2, $3, 'outbound', 'whatsapp', $4, 'partner_outreach_whatsapp')
         RETURNING id`,
        [bookingId, slotId, partnerId, waBody]
      );
      const waMessageDbId = waRows[0]?.id;
      if (waMessageDbId && pPhone) {
        pendingPartnerSends.push({ pmId: waMessageDbId, phone: pPhone, body: waBody });
      }

      // Log email backup (logged only — no actual sending per hard rail §24.2)
      assertOutboundAllowed({ trigger: "partner_outreach", channel: "email", templateId: "partner_outreach_email" });
      const emailBody = renderTemplate("partner_outreach_email", language, pParams);
      await client.query(
        `INSERT INTO partner_messages
           (booking_id, slot_id, partner_id, direction, channel, body, template_id)
         VALUES ($1, $2, $3, 'outbound', 'email', $4, 'partner_outreach_email')`,
        [bookingId, slotId, partnerId, emailBody]
      );

      // NOVA-3865: store confirm token (idempotent — ON CONFLICT DO NOTHING).
      if (hasPartnerFlow) {
        const tok = tokensByPartner.get(partnerId)!;
        await client.query(
          `INSERT INTO partner_confirm_tokens
             (booking_id, partner_id, token_hash, expires_at)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (token_hash) DO NOTHING`,
          [bookingId, partnerId, tok.tokenHash, tok.expiresAt.toISOString()]
        );
      }
    }

    if (!hasPartnerFlow) {
      // Legacy mode (no partner webhook secret): auto-confirm as before.
      assertOutboundAllowed({ trigger: "day_of_reveal", channel: "whatsapp", templateId: "user_dayof_whatsapp" });
      const dayOfBody = renderTemplate("user_dayof_whatsapp", language, templateParams);
      const scheduledFor = `${booking.date} ${startTime}:00+02`;
      await client.query(
        `INSERT INTO whatsapp_messages
           (booking_id, user_id, step_key, body, template_id, scheduled_for)
         VALUES ($1, $2, 'day_of_reveal', $3, 'user_dayof_whatsapp', $4)`,
        [bookingId, booking.user_id, dayOfBody, scheduledFor]
      );

      assertTransition("contacting", "confirmed");
      await client.query(
        `UPDATE bookings SET status = 'confirmed' WHERE booking_id = $1`,
        [bookingId]
      );
      legacyConfirmed = true;
    }
  });

  // Legacy auto-confirm reached `confirmed` inside this call — start the
  // admin-authored booking_confirmed flows (couple challenge etc.) directly.
  // The partner-webhook path starts them via the API on the final accept;
  // without a partner secret there is no webhook, so the worker owns it.
  // Idempotent: whatsapp_flow_state is UNIQUE per (booking, flow).
  if (legacyConfirmed) {
    await startBookingConfirmedFlows(bookingId, booking.user_id, language, deps);
  }

  // NOVA-295: send partner WhatsApp messages now that the DB transaction is committed.
  // Keeps the Graph API call outside the transaction so a slow network doesn't hold locks.
  if (deps.sendWhatsApp && pendingPartnerSends.length > 0) {
    for (const send of pendingPartnerSends) {
      const msgId = await deps.sendWhatsApp(send.phone, send.body, undefined);
      const status = msgId ? "sent" : "failed";
      await deps.dbQuery(
        `UPDATE partner_messages
            SET provider_message_id = $1,
                delivery_status     = $2
          WHERE id = $3`,
        [msgId, status, send.pmId]
      );
      if (!msgId) {
        await notifyPartnerSlack(
          `Partner WA send failed for booking #${bookingId} partner_messages.id #${send.pmId} — manual follow-up needed`,
          deps
        );
      }
    }
  }

  // NOVA-3865: after the transaction, POST signed URLs to partner webhooks (or Slack fallback).
  if (hasPartnerFlow && deps.fetchImpl) {
    const apiBase = deps.apiBaseUrl ?? "http://localhost:8080";
    const confirmEndpoint = `${apiBase}/partner/confirm`;

    for (const { partnerId, webhookUrl } of partnerContacts) {
      const tok = tokensByPartner.get(partnerId)!;
      const payload = {
        booking_id: bookingId,
        token: tok.token,
        confirm_endpoint: confirmEndpoint,
        accept_instructions: `POST ${confirmEndpoint} with {"token":"<token>","action":"partner_accept"}`,
        decline_instructions: `POST ${confirmEndpoint} with {"token":"<token>","action":"partner_decline"}`,
        expires_at: tok.expiresAt.toISOString(),
      };

      if (webhookUrl) {
        try {
          const resp = await deps.fetchImpl(webhookUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          if (!resp.ok) {
            await notifyPartnerSlack(
              `Partner webhook POST failed (status ${resp.status}) for booking #${bookingId} partner #${partnerId} — manual confirm needed`,
              deps
            );
          }
        } catch (err) {
          await notifyPartnerSlack(
            `Partner webhook POST threw for booking #${bookingId} partner #${partnerId}: ${String(err)} — manual confirm needed`,
            deps
          );
        }
      } else {
        // No webhook URL: Slack alert so admin can manually forward the confirm link.
        await notifyPartnerSlack(
          `Booking #${bookingId} partner #${partnerId} has no webhook_url — send confirm token manually: ${tok.token.slice(0, 20)}… (expires ${tok.expiresAt.toISOString()})`,
          deps
        );
      }
    }
  }
}

/** The ordered post-experience feedback chain (NOVA-10). Asked ONE AT A TIME:
 *  the next question only goes out once the previous one is answered, so a
 *  bare "4" reply is never ambiguous (flows v2, 2026-07-09). */
const FEEDBACK_ASKS = [
  { slot: "activity", trigger: "dayof_feedback_activity", templateId: "user_feedback_activity" as TemplateId, stepKey: "dayof_feedback_activity" },
  { slot: "restaurant", trigger: "dayof_feedback_restaurant", templateId: "user_feedback_restaurant" as TemplateId, stepKey: "dayof_feedback_restaurant" },
  { slot: null, trigger: "dayof_feedback_overall", templateId: "user_feedback_overall" as TemplateId, stepKey: "dayof_feedback_overall" },
] as const;

/** Whether a feedback ask has a stored answer: activity/restaurant land in
 *  `reviews` (booking_id, slot_type), overall in `experience_review`. */
async function feedbackAskAnswered(
  bookingId: number,
  slot: "activity" | "restaurant" | null,
  deps: WorkerDeps,
): Promise<boolean> {
  const { rows } = slot
    ? await deps.dbQuery<{ n: number }>(
        `SELECT 1 AS n FROM reviews WHERE booking_id = $1 AND slot_type = $2 LIMIT 1`,
        [bookingId, slot],
      )
    : await deps.dbQuery<{ n: number }>(
        `SELECT 1 AS n FROM experience_review WHERE booking_id = $1 LIMIT 1`,
        [bookingId],
      );
  return rows.length > 0;
}

/** Enqueue the NEXT open post-experience feedback ask for a finished evening:
 *  activity / restaurant only when that slot existed, overall always; one at a
 *  time in that order. Re-entrant + idempotent: already-sent-but-unanswered →
 *  do nothing (waiting on the reply); answered → move to the next question. */
async function enqueueFeedbackAsks(
  b: { booking_id: number; user_id: number; language: string },
  deps: WorkerDeps,
): Promise<void> {
  const { rows: slots } = await deps.dbQuery<{ slot_type: string }>(
    `SELECT DISTINCT slot_type FROM booking_slots WHERE booking_id = $1`,
    [b.booking_id]
  );
  const had = new Set(slots.map((s) => s.slot_type));
  const lang = (b.language === "en" ? "en" : "nl") as "nl" | "en";

  for (const ask of FEEDBACK_ASKS) {
    if (ask.slot && !had.has(ask.slot)) continue;

    if (await feedbackAskAnswered(b.booking_id, ask.slot, deps)) continue;

    const { rows: sent } = await deps.dbQuery<{ n: number }>(
      `SELECT 1 AS n FROM whatsapp_messages WHERE booking_id = $1 AND step_key = $2 LIMIT 1`,
      [b.booking_id, ask.stepKey],
    );
    if (sent.length > 0) return; // pending answer — the chain waits here

    assertOutboundAllowed({ trigger: ask.trigger, channel: "whatsapp", templateId: ask.templateId });
    const body = renderTemplate(ask.templateId, lang, { bookingId: b.booking_id });
    await deps.dbQuery(
      `INSERT INTO whatsapp_messages
         (booking_id, user_id, step_key, body, template_id, scheduled_for)
       SELECT $1, $2, $3, $4, $5, now()
        WHERE NOT EXISTS (
          SELECT 1 FROM whatsapp_messages WHERE booking_id = $1 AND step_key = $3
        )`,
      [b.booking_id, b.user_id, ask.stepKey, body, ask.templateId]
    );
    return; // one question at a time
  }
}

export interface FeedbackCaptureResult {
  captured: boolean;
  bookingId?: number;
  stepKey?: string;
}

/** Capture a bare 1–5 WhatsApp reply as the answer to the couple's OLDEST
 *  open feedback ask (sent, unanswered, within 72h), store it in
 *  reviews / experience_review (append-only, idempotent) and send the next
 *  question in the chain. Returns captured:false when nothing is open — the
 *  webhook then treats the digit as a possible flow keyword instead. */
async function handleFeedbackCapture(
  fromPhone: string,
  rating: number,
  deps: WorkerDeps,
): Promise<FeedbackCaptureResult> {
  const { rows: open } = await deps.dbQuery<{
    booking_id: number;
    user_id: number;
    language: string;
    step_key: string;
  }>(
    `SELECT wm.booking_id, b.user_id, b.language, wm.step_key
       FROM whatsapp_messages wm
       JOIN bookings b ON b.booking_id = wm.booking_id
       JOIN users u ON u.user_id = b.user_id
      WHERE u.phone = $1
        AND wm.step_key IN ('dayof_feedback_activity','dayof_feedback_restaurant','dayof_feedback_overall')
        AND wm.sent_at IS NOT NULL
        AND wm.sent_at > now() - interval '72 hours'
        AND CASE wm.step_key
              WHEN 'dayof_feedback_activity' THEN NOT EXISTS (
                SELECT 1 FROM reviews r WHERE r.booking_id = wm.booking_id AND r.slot_type = 'activity')
              WHEN 'dayof_feedback_restaurant' THEN NOT EXISTS (
                SELECT 1 FROM reviews r WHERE r.booking_id = wm.booking_id AND r.slot_type = 'restaurant')
              ELSE NOT EXISTS (
                SELECT 1 FROM experience_review er WHERE er.booking_id = wm.booking_id)
            END
      ORDER BY wm.sent_at ASC
      LIMIT 1`,
    [fromPhone],
  );
  const ask = open[0];
  if (!ask) return { captured: false };

  const bookingId = Number(ask.booking_id);
  if (ask.step_key === "dayof_feedback_overall") {
    await deps.dbQuery(
      `INSERT INTO experience_review (booking_id, user_id, rating, language)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (booking_id) DO NOTHING`,
      [bookingId, Number(ask.user_id), rating, ask.language === "en" ? "en" : "nl"],
    );
  } else {
    const slot = ask.step_key === "dayof_feedback_activity" ? "activity" : "restaurant";
    await deps.dbQuery(
      `INSERT INTO reviews (booking_id, slot_type, overall_score)
       SELECT $1, $2, $3
        WHERE NOT EXISTS (
          SELECT 1 FROM reviews WHERE booking_id = $1 AND slot_type = $2
        )`,
      [bookingId, slot, rating],
    );
  }

  // Chain: send the next open question (if any).
  await enqueueFeedbackAsks(
    { booking_id: bookingId, user_id: Number(ask.user_id), language: ask.language },
    deps,
  );

  return { captured: true, bookingId, stepKey: ask.step_key };
}

/** Start every active `booking_confirmed` flow for a just-confirmed booking.
 *  Used by the legacy auto-confirm path (no partner webhook secret); the
 *  partner-accept path starts flows via the API's startConfirmedFlows. */
async function startBookingConfirmedFlows(
  bookingId: number,
  userId: number,
  lang: "nl" | "en",
  deps: WorkerDeps,
): Promise<void> {
  const { rows: flows } = await deps.dbQuery<{ id: string }>(
    `SELECT id FROM whatsapp_flows WHERE trigger = 'booking_confirmed' AND active = true`,
    []
  );
  if (flows.length === 0) return;

  const { rows: users } = await deps.dbQuery<{ phone: string | null }>(
    `SELECT phone FROM users WHERE user_id = $1`,
    [userId]
  );
  const phone = users[0]?.phone;
  if (!phone) return;

  assertOutboundAllowed({
    trigger: "flow_booking_confirmed",
    channel: "whatsapp",
    templateId: "whatsapp_flow_node",
  });

  const venues = await loadBookingVenues(bookingId, deps.dbQuery);
  const flowDeps: FlowEngineDeps = {
    dbQuery: deps.dbQuery,
    dbWithTransaction: deps.dbWithTransaction,
    sendWhatsApp: deps.sendWhatsApp ?? (() => Promise.resolve(null)),
  };
  for (const f of flows) {
    await startFlow(flowDeps, { bookingId, flowId: f.id, toPhone: phone, lang, venues });
  }
}

// ─── Escalation sweep handler (J5, spec D5) ───────────────────────────────────

export interface EscalateSummary {
  /** contacting bookings inspected this sweep. */
  processed: number;
  /** bookings escalated to their next ranked candidate (new token + outreach). */
  escalated: number;
  /** bookings that ran out of candidates → moved to no_availability. */
  exhausted: number;
}

const DEFAULT_PARTNER_CONFIRM_TIMEOUT_MS = 24 * 60 * 60 * 1000; // 24h

/** Effective partner-confirm timeout, in cascade order (J5 + J7 spec D8):
 *  injected dep → explicit PARTNER_CONFIRM_TIMEOUT_MS env → 30s when
 *  E2E_TEST_MODE=1 → 24h prod default. Exported for the cascade tests. */
export function resolvePartnerConfirmTimeoutMs(
  deps: Pick<WorkerDeps, "partnerConfirmTimeoutMs">,
): number {
  if (deps.partnerConfirmTimeoutMs !== undefined) return deps.partnerConfirmTimeoutMs;
  const env = Number(process.env["PARTNER_CONFIRM_TIMEOUT_MS"] ?? "");
  if (Number.isFinite(env) && env > 0) return env;
  if (isE2ETestMode()) return E2E_PARTNER_CONFIRM_TIMEOUT_MS;
  return DEFAULT_PARTNER_CONFIRM_TIMEOUT_MS;
}

/**
 * Partner-confirm escalation sweep (J5, spec D5). For every booking in
 * `contacting` (optionally scoped to `onlyBookingId`, as the API's
 * partner-decline path does):
 *
 *   1. If its newest unused confirm token is older than the timeout, the token
 *      is invalidated (used_at stamped, action left NULL) and the contacted
 *      candidate — the current top-ranked non-excluded candidate belonging to
 *      that token's partner — is marked `excluded_reason='timeout'`.
 *   2. Every slot whose top eligible candidate lacks a live (unused) token is
 *      re-contacted through the orchestrate machinery (token mint + templated
 *      partner outreach — never duplicated template logic).
 *   3. When any slot has no eligible candidates left, the booking transitions
 *      contacting → no_availability (assertTransition) and the user
 *      notification is enqueued the same way the decline path does (append-only
 *      whatsapp_messages row, idempotent via step_key).
 *
 * Idempotent: a fresh unused token means the slot is covered and skipped, so
 * repeated runs (any `asOf`) are no-ops until the next timeout actually lapses.
 */
async function handleEscalate(
  now: Date,
  deps: WorkerDeps,
  onlyBookingId?: number,
): Promise<EscalateSummary> {
  const { dbQuery, dbWithTransaction } = deps;
  const summary: EscalateSummary = { processed: 0, escalated: 0, exhausted: 0 };

  // Legacy mode (no partner webhook secret): orchestrate auto-confirms and no
  // tokens exist — there is nothing to escalate.
  if (!deps.partnerWebhookSecret) return summary;

  const timeoutMs = resolvePartnerConfirmTimeoutMs(deps);

  const { rows: bookings } = await dbQuery<{
    booking_id: number;
    user_id: number;
    date: string;
    start_time_pref: string | null;
  }>(
    `SELECT booking_id, user_id, date::text AS date, start_time_pref
       FROM bookings
      WHERE status = 'contacting'
        AND ($1::bigint IS NULL OR booking_id = $1::bigint)`,
    [onlyBookingId ?? null]
  );

  for (const b of bookings) {
    summary.processed++;

    // Newest unused confirm token for this booking (spec D5 keys the timeout
    // on it; a decline consumes its token so tok is absent on that path).
    const { rows: tokRows } = await dbQuery<{
      id: number;
      partner_id: number | null;
      created_at: string;
    }>(
      `SELECT id, partner_id, created_at
         FROM partner_confirm_tokens
        WHERE booking_id = $1 AND used_at IS NULL
        ORDER BY created_at DESC
        LIMIT 1`,
      [b.booking_id]
    );
    const tok = tokRows[0];

    if (tok && now.getTime() - new Date(tok.created_at).getTime() >= timeoutMs) {
      // Timed out: invalidate the token (single-use rail — the partner can no
      // longer accept a booking we are escalating away from) and exhaust the
      // candidate that partner was contacted about.
      await dbWithTransaction(async (client) => {
        await client.query(
          `UPDATE partner_confirm_tokens SET used_at = $1
            WHERE id = $2 AND used_at IS NULL`,
          [now.toISOString(), tok.id]
        );
        await client.query(
          `UPDATE match_candidates SET excluded_reason = 'timeout'
            WHERE id IN (
              SELECT mc.id
                FROM match_candidates mc
                LEFT JOIN activities  a ON mc.slot_type = 'activity'   AND a.activity_id   = mc.entity_id
                LEFT JOIN restaurants r ON mc.slot_type = 'restaurant' AND r.restaurant_id = mc.entity_id
               WHERE mc.booking_id = $1
                 AND mc.excluded_reason IS NULL
                 AND COALESCE(a.partner_id, r.partner_id) = $2
                 AND mc.rank = (
                   SELECT min(mc2.rank) FROM match_candidates mc2
                    WHERE mc2.booking_id = mc.booking_id
                      AND mc2.slot_type = mc.slot_type
                      AND mc2.excluded_reason IS NULL
                 )
            )`,
          [b.booking_id, tok.partner_id]
        );
      });
    }

    // Re-evaluate the booking's slots: per slot, the top eligible candidate
    // (NULL entity_id → exhausted) and whether that candidate's partner still
    // holds a live token (no live token → outreach needed). Slots already
    // confirmed by a partner accept (J8 partial accept, spec D5) are settled:
    // they must never be re-contacted and can never exhaust the booking.
    const { rows: slotStates } = await dbQuery<{
      slot_type: "activity" | "restaurant";
      entity_id: number | null;
      partner_id: number | null;
      has_unused_token: boolean;
    }>(
      `SELECT st.slot_type,
              top.entity_id,
              top.partner_id,
              EXISTS (
                SELECT 1 FROM partner_confirm_tokens t
                 WHERE t.booking_id = $1
                   AND t.partner_id = top.partner_id
                   AND t.used_at IS NULL
              ) AS has_unused_token
         FROM (SELECT DISTINCT mc.slot_type
                 FROM match_candidates mc
                WHERE mc.booking_id = $1
                  AND NOT EXISTS (
                    SELECT 1 FROM booking_slots bs
                     WHERE bs.booking_id = $1
                       AND bs.slot_type = mc.slot_type
                       AND bs.slot_status = 'confirmed'
                  )) st
         LEFT JOIN LATERAL (
           SELECT mc.entity_id, COALESCE(a.partner_id, r.partner_id) AS partner_id
             FROM match_candidates mc
             LEFT JOIN activities  a ON mc.slot_type = 'activity'   AND a.activity_id   = mc.entity_id
             LEFT JOIN restaurants r ON mc.slot_type = 'restaurant' AND r.restaurant_id = mc.entity_id
            WHERE mc.booking_id = $1 AND mc.slot_type = st.slot_type
              AND mc.excluded_reason IS NULL
              -- Skip entities already attached to ANOTHER active booking:
              -- the booking_slots_active_entity_uniq backstop (NOVA-659)
              -- would reject the re-point with a 23505 and 500 the sweep.
              AND NOT EXISTS (
                SELECT 1 FROM booking_slots held
                 WHERE held.matched_entity_id = mc.entity_id
                   AND held.booking_id <> $1
                   AND held.slot_status NOT IN ('cancelled', 'refunded')
              )
            ORDER BY mc.rank ASC
            LIMIT 1
         ) top ON true`,
      [b.booking_id]
    );

    const anySlotExhausted = slotStates.some((s) => s.entity_id === null);
    const needySlots = slotStates.filter((s) => s.entity_id !== null && !s.has_unused_token);

    if (anySlotExhausted) {
      // No candidates remain for at least one slot → the evening cannot be
      // arranged. contacting → no_availability + user notification, enqueued
      // the same way the decline path does (hard rail §24.2: append-only,
      // never sent directly; idempotent via step_key).
      await dbWithTransaction(async (client) => {
        const { rows: lockRows } = await client.query<{ status: string }>(
          `SELECT status FROM bookings WHERE booking_id = $1 FOR UPDATE`,
          [b.booking_id]
        );
        const status = lockRows[0]?.status as BookingStatus | undefined;
        if (status !== "contacting") return;
        assertTransition("contacting", "no_availability");
        await client.query(
          `UPDATE bookings SET status = 'no_availability' WHERE booking_id = $1`,
          [b.booking_id]
        );

        assertOutboundAllowed({
          trigger: "booking_declined",
          channel: "whatsapp",
          templateId: "user_booking_declined",
        });
        const { rows: existing } = await client.query<{ count: string }>(
          `SELECT count(*)::int AS count FROM whatsapp_messages
            WHERE booking_id = $1 AND step_key = 'booking_no_availability'`,
          [b.booking_id]
        );
        if (Number(existing[0]?.count ?? 0) === 0) {
          const startTime = b.start_time_pref ?? "20:00";
          await client.query(
            `INSERT INTO whatsapp_messages
               (booking_id, user_id, step_key, template_id, scheduled_for)
             VALUES ($1, $2, 'booking_no_availability', 'user_booking_declined', $3::timestamptz)`,
            [b.booking_id, b.user_id, `${b.date} ${startTime}:00+02`]
          );
        }
      });
      summary.exhausted++;
      await notifyPartnerSlack(
        `Booking #${b.booking_id} exhausted all ranked candidates — moved to no_availability`,
        deps
      );
      continue;
    }

    if (needySlots.length === 0) continue; // every slot covered by a live token — no-op

    // Point the slots at their new top candidate, then reuse the orchestrate
    // machinery (token mint + templated partner outreach) for those slots only.
    await dbWithTransaction(async (client) => {
      for (const s of needySlots) {
        await client.query(
          `UPDATE booking_slots
              SET matched_entity_id = $1
            WHERE booking_id = $2 AND slot_type = $3 AND slot_status <> 'confirmed'`,
          [s.entity_id, b.booking_id, s.slot_type]
        );
      }
    });
    await handleOrchestrate(b.booking_id, deps, {
      slotTypes: needySlots.map((s) => s.slot_type),
    });
    summary.escalated++;
    await notifyPartnerSlack(
      `Booking #${b.booking_id} escalated to next candidate for slot(s): ${needySlots
        .map((s) => s.slot_type)
        .join(", ")}`,
      deps
    );
  }

  return summary;
}

// ─── Day-of sweep handler (NOVA-11) ───────────────────────────────────────────

export interface DayOfSummary {
  /** Bookings inspected this sweep. */
  processed: number;
  /** confirmed → day_of advances. */
  started: number;
  /** day_of → completed advances. */
  completed: number;
  /** day-of reminders logged. */
  reminders: number;
  /** refund ledger rows newly appended. */
  refunds: number;
  /** day-of sequence WhatsApp messages newly enqueued (steps 1-3, idempotent). */
  sequenceMessages: number;
  /** flows v2: day-of flow nodes newly materialised (idempotent). */
  flowMessages: number;
  /** flows v2: nodes blocked by the surprise-safety guardrail this sweep. */
  guardrailBlocked: number;
  /** flows v2: game slots resolved to a started game this sweep. */
  gameSlotsStarted: number;
  /** flows v2: game slots resolved to a skip (no candidate / no phone). */
  gameSlotsSkipped: number;
}

/**
 * Scheduled day-of sweep. For every booking near `now`:
 *   1. drives the locked timeline `confirmed → day_of → completed` on its
 *      Fri/Sat-evening timers (PRD §FR-DAYOF-1/2);
 *   2. logs the pre-start reminder once (idempotent);
 *   3. auto-refunds the service fee — appending a UNIQUE `provider_ref` ledger
 *      row so re-runs are idempotent — when nothing is confirmed 24h before the
 *      date (no-show, PRD §FR-BILL-4) or the booking was cancelled. Each booking
 *      is processed under its own row lock + transaction.
 */
async function handleDayOf(now: Date, deps: WorkerDeps): Promise<DayOfSummary> {
  const { dbQuery, dbWithTransaction } = deps;
  const summary: DayOfSummary = { processed: 0, started: 0, completed: 0, reminders: 0, refunds: 0, sequenceMessages: 0, flowMessages: 0, guardrailBlocked: 0, gameSlotsStarted: 0, gameSlotsSkipped: 0 };
  // J6 (spec D7): every scheduled_for gap comes from ONE config object so test
  // mode can compress the timeline (DAYOF_OFFSETS_COMPRESSED=1 → seconds-scale).
  const offsets = deps.dayofOffsets ?? loadDayofOffsets();

  // Bound the scan to bookings whose timers/deadlines are in play around `now`
  // and that are not already in a terminal state irrelevant to the sweep.
  const { rows: due } = await dbQuery<{
    booking_id: number;
    user_id: number;
    date: string;
    start_time_pref: string | null;
    status: string;
    language: string;
    dayof_plan: unknown;
    theme_id: number | null;
    occasion: string | null;
    group_size: number | null;
    weather_hint: string | null;
    home_lat: number | null;
    home_lng: number | null;
    travel_mode: "car" | "public" | "walk" | "bike" | null;
    theme_name: string | null;
    first_name: string | null;
    phone: string | null;
  }>(
    `SELECT b.booking_id, b.user_id, b.date::text AS date, b.start_time_pref,
            b.status, b.language, b.dayof_plan, b.theme_id,
            b.occasion, b.group_size, b.weather_hint,
            b.home_lat, b.home_lng, b.travel_mode, t.name AS theme_name,
            u.first_name, u.phone
       FROM bookings b
       JOIN users u ON u.user_id = b.user_id
       LEFT JOIN themed_experiences t ON t.theme_id = b.theme_id
      WHERE b.status IN ('queued','matching','awaiting_approval','approved',
                       'contacting','confirmed','day_of','cancelled')
        AND b.date >= ($1::timestamptz::date - 3)
        AND b.date <= ($1::timestamptz::date + 1)`,
    [now.toISOString()]
  );

  // UTC calendar date used for same-day sequence scheduling comparisons.
  const today = now.toISOString().slice(0, 10);

  for (const b of due) {
    summary.processed++;
    const start = startInstant(b.date, b.start_time_pref);
    const end = endInstant(b.date, b.start_time_pref);
    const deadline = autoRefundDeadline(b.date, b.start_time_pref);

    // Post-experience feedback asks (NOVA-10; operator 2026-07-08 — feedback
    // now carries 15% of matching, so the asks MUST actually go out). Once
    // the evening has ended, enqueue the 1–5 quick-reply asks: activity /
    // restaurant only when that slot existed, overall always. step_key
    // guards make re-sweeps idempotent.
    if (now >= end && (b.status === "day_of" || b.status === "completed")) {
      await enqueueFeedbackAsks(b, deps);
    }

    // ── Pre-load sequence data on booking day (read-only, outside transaction) ──
    // Loaded only for today's bookings to avoid unnecessary queries on stale rows.
    let whatsappEnabled = false;
    let seqSteps: DayofSequenceStep[] = [];
    let flowSteps: ResolvedFlowStep[] = [];
    let dayofFlow: { id: string; family_id: string; reveal_time: string | null } | null = null;
    let orderedLegs: DayofLegInput[] = [];
    let dayofAnchors: DayofAnchors | null = null;
    const dueGameSlots: ResolvedFlowStep[] = [];
    let seqParams: TemplateParams = {
      bookingId: b.booking_id,
      bookingDate: b.date,
      startTime: b.start_time_pref ?? "20:00",
    };

    if (b.date === today) {
      type SeqSlotRow = {
        slot_type: string;
        confirmed_time: string | null;
        name: string | null;
        address: string | null;
        duration_min: number | null;
        fun_fact: string | null;
        matched_entity_id: number | string | null;
        description_nl: string | null;
        description_en: string | null;
        lat: number | null;
        lng: number | null;
      };
      const [{ rows: seqSlotRows }, { rows: prefRows }] = await Promise.all([
        dbQuery<SeqSlotRow>(
          `SELECT bs.slot_type, bs.confirmed_time, bs.matched_entity_id,
                  CASE WHEN bs.slot_type = 'activity' THEN a.name ELSE r.name END AS name,
                  CASE WHEN bs.slot_type = 'activity' THEN a.address ELSE r.address END AS address,
                  a.duration_min,
                  CASE WHEN bs.slot_type = 'activity' THEN a.fun_fact ELSE r.fun_fact END AS fun_fact,
                  CASE WHEN bs.slot_type = 'activity' THEN a.description_nl ELSE r.description_nl END AS description_nl,
                  CASE WHEN bs.slot_type = 'activity' THEN a.description_en ELSE r.description_en END AS description_en,
                  CASE WHEN bs.slot_type = 'activity' THEN a.lat ELSE r.lat END AS lat,
                  CASE WHEN bs.slot_type = 'activity' THEN a.lng ELSE r.lng END AS lng
             FROM booking_slots bs
             LEFT JOIN activities a
               ON a.activity_id = bs.matched_entity_id AND bs.slot_type = 'activity'
             LEFT JOIN restaurants r
               ON r.restaurant_id = bs.matched_entity_id AND bs.slot_type = 'restaurant'
            WHERE bs.booking_id = $1 AND bs.matched_entity_id IS NOT NULL`,
          [b.booking_id],
        ),
        dbQuery<{ whatsapp_enabled: boolean }>(
          `SELECT whatsapp_enabled FROM user_channel_prefs WHERE user_id = $1`,
          [b.user_id],
        ),
      ]);

      whatsappEnabled = prefRows[0]?.whatsapp_enabled === true;

      const actRow = seqSlotRows.find((r) => r.slot_type === "activity");
      const restRow = seqSlotRows.find((r) => r.slot_type === "restaurant");

      // Booking-level base params (leg-specific params come from the builder).
      seqParams = {
        ...seqParams,
        activityName: actRow?.name ?? undefined,
        restaurantName: restRow?.name ?? undefined,
        activityAddress: actRow?.address ?? undefined,
        restaurantAddress: restRow?.address ?? undefined,
      };

      // J6 (spec D7): legs ordered by confirmed_time — restaurant-first and
      // activity-first both sequence naturally. The admin-editable dayof_plan
      // (JSONB, validated against the shared Zod schema) varies the number of
      // fun-fact interstitials per leg and where the game offer lands; an
      // invalid/absent plan falls back to the default (1 fact before leg 1,
      // game offer after leg 1).
      const legs: DayofLegInput[] = seqSlotRows
        .filter((r): r is SeqSlotRow & { slot_type: "activity" | "restaurant" } =>
          r.slot_type === "activity" || r.slot_type === "restaurant")
        .map((r) => ({
          slotType: r.slot_type,
          name: r.name,
          address: r.address,
          funFact: r.fun_fact,
          confirmedTime: r.confirmed_time ? new Date(r.confirmed_time) : null,
          durationMin: r.duration_min,
          entityId: r.matched_entity_id === null ? null : Number(r.matched_entity_id),
          descriptionNl: r.description_nl,
          descriptionEn: r.description_en,
          lat: r.lat,
          lng: r.lng,
        }));
      const parsedPlan = DayofPlan.safeParse(b.dayof_plan);
      seqSteps = buildDayofSequence({
        date: b.date,
        startTimePref: b.start_time_pref,
        legs,
        plan: parsedPlan.success ? parsedPlan.data : null,
        offsets,
      });

      // ── Flows v2: an active admin-authored day-of flow supersedes the
      // legacy hardcoded builder. Themed bookings prefer their theme's flow;
      // everything falls back to the single active custom template; no flow
      // at all → legacy path (never a silent evening).
      // Custom templates are split by booking shape (2026-07-11): compute the
      // shape from the ordered legs and pick the matching custom template
      // (strict — no fallback). Themed bookings prefer their theme flow.
      const shapeLegs = orderLegsByConfirmedTime(legs, startInstant(b.date, b.start_time_pref));
      const customShape = customShapeForLegs(shapeLegs);
      const { rows: flowRows } = await dbQuery<{ id: string; family_id: string; reveal_time: string | null }>(
        `SELECT id, family_id, reveal_time FROM whatsapp_flows
          WHERE active AND (
                (kind = 'dayof_theme' AND theme_id = $1)
             OR (kind = 'dayof_custom' AND custom_shape = $2))
          ORDER BY (kind = 'dayof_theme') DESC
          LIMIT 1`,
        [b.theme_id, customShape],
      );
      if (flowRows[0]) {
        dayofFlow = flowRows[0];
        const { rows: nodeRows } = await dbQuery<Record<string, unknown>>(
          `SELECT n.id, n.step_order, n.type, n.segment, n.offset_min, n.content_nl, n.content_en,
                  n.buttons, n.next_rules, n.slot_mode, n.pinned_flow_family_id, n.directions_target,
                  n.media_spoiler_safe, m.url AS media_url, m.mime AS media_mime
             FROM whatsapp_flow_nodes n
             LEFT JOIN media_assets m ON m.id = n.media_asset_id
            WHERE n.flow_id = $1
            ORDER BY n.step_order ASC`,
          [dayofFlow.id],
        );
        flowSteps = resolveFlowSequence({
          date: b.date,
          startTimePref: b.start_time_pref,
          legs,
          nodes: nodeRows as unknown as DayofFlowNode[],
          offsets,
          travelMode: b.travel_mode,
          revealTime: dayofFlow.reveal_time,
        });
        orderedLegs = orderLegsByConfirmedTime(legs, startInstant(b.date, b.start_time_pref));
        if (orderedLegs.length > 0) {
          dayofAnchors = computeAnchors(
            orderedLegs, b.date, b.start_time_pref, offsets, b.travel_mode, dayofFlow.reveal_time,
          );
        }
      }
    }

    await dbWithTransaction(async (client) => {
      const { rows: lockRows } = await client.query<{ status: string }>(
        `SELECT status FROM bookings WHERE booking_id = $1 FOR UPDATE`,
        [b.booking_id]
      );
      const status = lockRows[0]?.status as BookingStatus | undefined;
      if (!status) return;

      // (1) timeline transition (confirmed → day_of → completed)
      const next = dueStatusTransition(now, status, start, end);
      if (next) {
        assertTransition(status, next);
        await client.query(`UPDATE bookings SET status = $1 WHERE booking_id = $2`, [
          next,
          b.booking_id,
        ]);
        if (next === "day_of") summary.started++;
        if (next === "completed") summary.completed++;
      }

      // (2) pre-start reminder — logged once, never sent (hard rail §24.2).
      if (isReminderDue(now, status, start)) {
        const { rows: existing } = await client.query<{ count: string }>(
          `SELECT count(*)::int AS count FROM whatsapp_messages
            WHERE booking_id = $1 AND step_key = 'day_of_reminder'`,
          [b.booking_id]
        );
        if (Number(existing[0]?.count ?? 0) === 0) {
          assertOutboundAllowed({ trigger: "day_of_reminder", channel: "whatsapp", templateId: "user_dayof_reminder" });
          await client.query(
            `INSERT INTO whatsapp_messages (booking_id, user_id, step_key, template_id, scheduled_for)
             VALUES ($1, $2, 'day_of_reminder', 'user_dayof_reminder', $3)`,
            [b.booking_id, b.user_id, start.toISOString()]
          );
          summary.reminders++;
        }
      }

      // (3) auto-refund (no-show / cancellation). Append-only + idempotent.
      const decision = refundDecision(now, status, deadline);
      if (decision) {
        const { rows: ledger } = await client.query<LedgerEntry>(
          `SELECT type, amount_eur FROM billing_ledger WHERE booking_id = $1`,
          [b.booking_id]
        );
        const amount = refundableAmount(ledger);
        if (amount > 0) {
          // UNIQUE provider_ref → ON CONFLICT no-op makes re-runs idempotent.
          const { rows: inserted } = await client.query<{ id: number }>(
            `INSERT INTO billing_ledger (user_id, booking_id, type, amount_eur, provider_ref)
             VALUES ($1, $2, 'refund', $3, $4)
             ON CONFLICT (provider_ref) DO NOTHING
             RETURNING id`,
            [b.user_id, b.booking_id, amount, refundProviderRef(b.booking_id)]
          );
          if (inserted.length > 0) summary.refunds++;
        }
        // Cancel only when still legal (pre-confirmed states); already-cancelled
        // bookings just get the refund row.
        if (decision.shouldCancel && canTransition(status, "cancelled")) {
          assertTransition(status, "cancelled");
          await client.query(`UPDATE bookings SET status = 'cancelled' WHERE booking_id = $1`, [
            b.booking_id,
          ]);
        }
      }

      // (4) Day-of WhatsApp sequence — enqueue the plan-derived steps on the
      // booking day (J6, spec D7): a directions/handover message per leg in
      // confirmed_time order, plus capped fun-fact interstitials and the game
      // offer per the booking's dayof_plan. Respects whatsapp_enabled channel
      // pref; idempotent via step_key check; governed by assertOutboundAllowed
      // (template-only, hard rail §24.2).
      if (whatsappEnabled && b.date === today && (status === "confirmed" || status === "day_of")) {
        const lang = ((b.language ?? "nl") as "nl" | "en");

        // One query for the booking's already-materialised step keys instead of
        // one existence check per node/step per sweep (idx_wa_messages_booking_step).
        const { rows: stepRows } = await client.query<{ step_key: string }>(
          `SELECT step_key FROM whatsapp_messages WHERE booking_id = $1`,
          [b.booking_id],
        );
        const existingSteps = new Set(stepRows.map((r) => r.step_key));

        if (dayofFlow && flowSteps.length > 0) {
          // ── Flows v2 path: materialise the admin-authored day-of flow. ──
          const venues = {
            activity_name: (seqParams.activityName as string | undefined) ?? null,
            restaurant_name: (seqParams.restaurantName as string | undefined) ?? null,
          };
          // Per-leg fun-fact lines, consumed in node order.
          const factLines = orderedLegs.map((l) => splitFunFacts(l.funFact, 3));
          const factUsed = orderedLegs.map(() => 0);

          for (const step of flowSteps) {
            const node = step.node;
            // Game slots resolve AFTER this transaction commits (lazy, at
            // their anchored time); delay/branch nodes drive routing only —
            // neither materialises a message here.
            if (node.type === "game_slot") {
              if (now >= step.scheduledFor) dueGameSlots.push(step);
              continue;
            }
            if (node.type === "delay" || node.type === "branch") continue;

            const content = lang === "nl" ? node.content_nl : node.content_en;
            if (!content) continue;

            const stepKey = `flow:${dayofFlow.family_id}:${node.id}`;
            if (existingSteps.has(stepKey)) continue;

            const legIdx = step.legIndex ?? 0;
            const leg = orderedLegs[legIdx];
            let funFact: string | undefined;
            if (content.includes("{{fun_fact")) {
              funFact = leg ? factLines[legIdx]?.[factUsed[legIdx] ?? 0] : undefined;
              factUsed[legIdx] = (factUsed[legIdx] ?? 0) + 1;
              // A fact block with no facts left for its leg is skipped whole
              // (legacy parity) — never a message with an empty middle.
              if (!funFact) continue;
            }
            const params: FlowBodyParams = buildFlowBodyParams({
              lang,
              firstName: b.first_name,
              date: b.date,
              startTimePref: b.start_time_pref,
              occasion: b.occasion,
              groupSize: b.group_size,
              weatherHint: b.weather_hint,
              themeName: b.theme_name,
              orderedLegs,
              homeLat: b.home_lat,
              homeLng: b.home_lng,
              travelMode: b.travel_mode,
              legIndex: legIdx,
              funFact,
              anchors: dayofAnchors,
            });
            const body = renderFlowNodeBody(content, params).trim();
            if (!body) continue; // e.g. a fact block with no facts left

            // Surprise-safety: a node scheduled before a venue's reveal must
            // not name it. Blocked nodes are skipped, never crash the sweep.
            const leaked = checkSurpriseSafe(body, venues, step.revealStepAt);
            if (leaked) {
              summary.guardrailBlocked++;
              continue;
            }

            // Phase 5: directions nodes resolve their Maps deep link at
            // materialise time — the dispatch sweep turns cta_url rows into
            // interactive cta_url sends. A target the booking shape doesn't
            // have (second venue on a 1-leg evening) skips the node whole.
            let ctaUrl: string | null = null;
            if (node.type === "directions") {
              const targetLeg =
                node.directions_target === "first_venue"
                  ? orderedLegs[0]
                  : node.directions_target === "second_venue"
                    ? orderedLegs[1]
                    : leg;
              ctaUrl = targetLeg?.address ? mapsDirectionsUrl(targetLeg.address) : null;
              if (!ctaUrl) continue;
            }

            // Media rides along as-is: every day-of segment anchors AT or
            // after the morning reveal (revealStepAt >= 1), so the pre-reveal
            // media spoiler gate only exists on the flow-engine path
            // (confirmation-time games start at reveal_step 0).
            const mediaUrl = node.media_url ?? null;
            const mediaMime = node.media_mime ?? null;

            assertOutboundAllowed({ trigger: "dayof_flow", channel: "whatsapp", templateId: "whatsapp_flow_node" });
            await client.query(
              `INSERT INTO whatsapp_messages (booking_id, user_id, step_key, body, template_id, scheduled_for, media_url, media_mime, cta_url)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
              [b.booking_id, b.user_id, stepKey, body, "whatsapp_flow_node", step.scheduledFor.toISOString(), mediaUrl, mediaMime, ctaUrl],
            );
            existingSteps.add(stepKey);
            summary.flowMessages++;
          }
        } else {
          for (const step of seqSteps) {
            if (existingSteps.has(step.stepKey)) continue;

            assertOutboundAllowed({ trigger: step.trigger, channel: "whatsapp", templateId: step.templateId });
            const body = renderTemplate(step.templateId, lang, { ...seqParams, ...step.params });
            await client.query(
              `INSERT INTO whatsapp_messages (booking_id, user_id, step_key, body, template_id, scheduled_for)
               VALUES ($1, $2, $3, $4, $5, $6)`,
              [b.booking_id, b.user_id, step.stepKey, body, step.templateId, step.scheduledFor.toISOString()],
            );
            existingSteps.add(step.stepKey);
            summary.sequenceMessages++;
          }
        }
      }
    });

    // Flows v2: resolve due game slots AFTER the transaction commits —
    // startFlow sends immediately, so nothing may go out for a rolled-back
    // sweep. Idempotent via game_slot_picks UNIQUE (booking_id, node_id).
    if (dueGameSlots.length > 0 && whatsappEnabled) {
      try {
        const r = await resolveGameSlots(b, dueGameSlots, orderedLegs, deps);
        summary.gameSlotsStarted += r.started;
        summary.gameSlotsSkipped += r.skipped;
      } catch (err) {
        // A matcher failure never crashes the sweep (spec §9 error stance).
        await notifyCritical("critical", `[dayof] game slot resolution failed: ${String(err)}`, {
          service: "worker",
          bookingId: b.booking_id,
        });
      }
    }
  }

  return summary;
}

/** Map a day-of segment to the game timing-tag taxonomy (game_profiles). */
function slotTimingTag(
  segment: string | null,
  legs: ReadonlyArray<DayofLegInput>,
  legIndex: number | null,
): string {
  switch (segment) {
    case "during_activity":
    case "during_restaurant":
    case "between":
      return segment;
    case "wrap_up":
      return "after_last";
    case "during_first_leg":
    case "during_second_leg": {
      const slotType = legIndex !== null ? legs[legIndex]?.slotType : undefined;
      return slotType === "restaurant" ? "during_restaurant" : "during_activity";
    }
    default:
      return "before_first"; // reveal / before_first / unknown
  }
}

/** Flows v2 (spec §4): resolve each due matched/pinned game slot for a booking
 *  — run the matcher, start the winning game flow, and record the pick (or the
 *  skip reason) in game_slot_picks. Exactly once per (booking, node). */
async function resolveGameSlots(
  b: { booking_id: number; user_id: number; language: string; phone: string | null },
  slots: ReadonlyArray<ResolvedFlowStep>,
  orderedLegs: ReadonlyArray<DayofLegInput>,
  deps: WorkerDeps,
): Promise<{ started: number; skipped: number }> {
  const { dbQuery } = deps;
  const lang = (b.language === "en" ? "en" : "nl") as "nl" | "en";
  let started = 0;
  let skipped = 0;

  const recordPick = async (nodeId: string, family: string | null, reason: string | null) => {
    await dbQuery(
      `INSERT INTO game_slot_picks (booking_id, node_id, picked_family, skipped_reason)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (booking_id, node_id) DO NOTHING`,
      [b.booking_id, nodeId, family, reason],
    );
  };

  // Booking-level context, loaded once.
  const { rows: pickRows } = await dbQuery<{ node_id: string; picked_family: string | null; game_type: string | null }>(
    `SELECT p.node_id, p.picked_family, gp.game_type
       FROM game_slot_picks p
       LEFT JOIN whatsapp_flows f ON f.family_id = p.picked_family AND f.active
       LEFT JOIN game_profiles gp ON gp.flow_id = f.id
      WHERE p.booking_id = $1`,
    [b.booking_id],
  );
  const resolvedNodes = new Set(pickRows.map((r) => r.node_id));
  const pickedFamilies = new Set(pickRows.map((r) => r.picked_family).filter((f): f is string => f !== null));
  const pickedTypes = new Set(pickRows.map((r) => r.game_type).filter((t): t is string => t !== null));

  const due = slots.filter((s) => !resolvedNodes.has(s.node.id));
  if (due.length === 0) return { started, skipped };

  if (!b.phone) {
    for (const s of due) await recordPick(s.node.id, null, "no_phone");
    return { started, skipped: skipped + due.length };
  }

  const { rows: tasteRows } = await dbQuery<Record<string, number>>(
    `SELECT axis_active_calm, axis_handson_spectator, axis_novelty_comfort,
            axis_heady_sensory, axis_lively_intimate
       FROM user_taste_profile WHERE user_id = $1`,
    [b.user_id],
  );
  const t = tasteRows[0];
  const userAxes: Record<string, number> = t
    ? {
        active_calm: Number(t["axis_active_calm"] ?? 0),
        handson_spectator: Number(t["axis_handson_spectator"] ?? 0),
        novelty_comfort: Number(t["axis_novelty_comfort"] ?? 0),
        heady_sensory: Number(t["axis_heady_sensory"] ?? 0),
        lively_intimate: Number(t["axis_lively_intimate"] ?? 0),
      }
    : {};

  const { rows: playedRows } = await dbQuery<{ family_id: string }>(
    `SELECT DISTINCT f.family_id
       FROM whatsapp_flow_state ws
       JOIN whatsapp_flows f ON f.id = ws.flow_id
       JOIN bookings bb ON bb.booking_id = ws.booking_id
      WHERE bb.user_id = $1`,
    [b.user_id],
  );
  const playedFamilies = new Set(playedRows.map((r) => r.family_id));

  // Candidates: the newest active version per game family, with its profile,
  // family-level engagement aggregates and inherited evening ratings. Only
  // games whose first nodes carry content in the booking's language qualify.
  const { rows: candRows } = await dbQuery<Record<string, unknown>>(
    `SELECT f.id AS flow_id, f.family_id,
            gp.axis_active_calm, gp.axis_handson_spectator, gp.axis_novelty_comfort,
            gp.axis_heady_sensory, gp.axis_lively_intimate,
            gp.timing_tags, gp.priority, gp.game_type,
            gp.attached_activity_id, gp.attached_restaurant_id,
            COALESCE(agg.offered, 0)   AS offered,
            COALESCE(agg.accepted, 0)  AS accepted,
            COALESCE(agg.completed, 0) AS completed,
            COALESCE(agg.offered, 0)   AS total_plays,
            COALESCE(r.rating_count, 0) AS rating_count,
            r.rating_mean
       FROM whatsapp_flows f
       JOIN game_profiles gp ON gp.flow_id = f.id
       LEFT JOIN LATERAL (
         SELECT count(*)::int AS offered,
                count(*) FILTER (WHERE ws.accepted)::int AS accepted,
                count(*) FILTER (WHERE ws.status = 'completed')::int AS completed
           FROM whatsapp_flow_state ws
           JOIN whatsapp_flows fv ON fv.id = ws.flow_id
          WHERE fv.family_id = f.family_id
       ) agg ON true
       LEFT JOIN LATERAL (
         SELECT count(er.review_id)::int AS rating_count,
                avg(er.rating)::float    AS rating_mean
           FROM whatsapp_flow_state ws
           JOIN whatsapp_flows fv ON fv.id = ws.flow_id
           JOIN experience_review er ON er.booking_id = ws.booking_id
          WHERE fv.family_id = f.family_id
       ) r ON true
      WHERE f.kind = 'game' AND f.active
        AND f.id = (SELECT f2.id FROM whatsapp_flows f2
                     WHERE f2.family_id = f.family_id AND f2.active
                     ORDER BY f2.created_at DESC LIMIT 1)
        AND EXISTS (SELECT 1 FROM whatsapp_flow_nodes n
                     WHERE n.flow_id = f.id
                       AND (CASE WHEN $1 = 'nl' THEN n.content_nl ELSE n.content_en END) IS NOT NULL)`,
    [lang],
  );
  const candidates: GameCandidate[] = candRows.map((r) => ({
    family_id: String(r["family_id"]),
    flow_id: String(r["flow_id"]),
    axes: {
      active_calm: Number(r["axis_active_calm"] ?? 0),
      handson_spectator: Number(r["axis_handson_spectator"] ?? 0),
      novelty_comfort: Number(r["axis_novelty_comfort"] ?? 0),
      heady_sensory: Number(r["axis_heady_sensory"] ?? 0),
      lively_intimate: Number(r["axis_lively_intimate"] ?? 0),
    },
    timing_tags: (r["timing_tags"] as string[] | null) ?? [],
    priority: Number(r["priority"] ?? 5),
    game_type: String(r["game_type"] ?? "quiz"),
    attached_activity_id: r["attached_activity_id"] === null ? null : Number(r["attached_activity_id"]),
    attached_restaurant_id: r["attached_restaurant_id"] === null ? null : Number(r["attached_restaurant_id"]),
    offered: Number(r["offered"] ?? 0),
    accepted: Number(r["accepted"] ?? 0),
    completed: Number(r["completed"] ?? 0),
    rating_count: Number(r["rating_count"] ?? 0),
    rating_mean: r["rating_mean"] === null || r["rating_mean"] === undefined ? null : Number(r["rating_mean"]),
    total_plays: Number(r["total_plays"] ?? 0),
  }));

  const venues = await loadBookingVenues(b.booking_id, dbQuery);
  const flowDeps: FlowEngineDeps = {
    dbQuery: deps.dbQuery,
    dbWithTransaction: deps.dbWithTransaction,
    sendWhatsApp: deps.sendWhatsApp ?? (() => Promise.resolve(null)),
  };

  for (const slot of due) {
    const legIndex = slot.legIndex;
    const leg = legIndex !== null ? orderedLegs[legIndex] : undefined;
    const legVenue = {
      activityId: leg?.slotType === "activity" ? (leg.entityId ?? null) : null,
      restaurantId: leg?.slotType === "restaurant" ? (leg.entityId ?? null) : null,
    };

    let picked: { flow_id: string; family_id: string } | null = null;
    if (slot.node.slot_mode === "pinned" && slot.node.pinned_flow_family_id) {
      // Admin's explicit choice (themed flows): newest active version wins;
      // the never-played filter is intentionally skipped.
      const { rows } = await dbQuery<{ id: string; family_id: string }>(
        `SELECT id, family_id FROM whatsapp_flows
          WHERE family_id = $1 AND active AND kind = 'game'
          ORDER BY created_at DESC LIMIT 1`,
        [slot.node.pinned_flow_family_id],
      );
      picked = rows[0] ? { flow_id: rows[0].id, family_id: rows[0].family_id } : null;
    } else {
      const result = pickGame({
        userAxes,
        candidates,
        segmentTag: slotTimingTag(slot.node.segment, orderedLegs, legIndex),
        playedFamilies,
        pickedThisEvening: { families: pickedFamilies, types: pickedTypes },
        legVenue,
      });
      picked = result.pick ? { flow_id: result.pick.flow_id, family_id: result.pick.family_id } : null;
      if (result.pick) pickedTypes.add(result.pick.game_type);
    }

    if (!picked) {
      await recordPick(slot.node.id, null, "no_candidate");
      skipped++;
      continue;
    }

    assertOutboundAllowed({ trigger: "flow_game_start", channel: "whatsapp", templateId: "whatsapp_flow_node" });
    await startFlow(flowDeps, {
      bookingId: b.booking_id,
      flowId: picked.flow_id,
      toPhone: b.phone,
      lang,
      venues,
    });
    await recordPick(slot.node.id, picked.family_id, null);
    pickedFamilies.add(picked.family_id);
    started++;
  }

  return { started, skipped };
}

// ─── Weather-contingency sweep handler (NOVA-17) ──────────────────────────────

export interface ContingencySummary {
  /** confirmed/day-of bookings (with an outdoor weather-sensitive match) inspected. */
  processed: number;
  /** bookings flagged at weather risk (a contingency row was newly recorded). */
  flagged: number;
  /** of those flagged, how many got an indoor alternative recommendation. */
  recommended: number;
  /** bookings skipped because the weather provider was unavailable. */
  degraded: number;
}

/**
 * Day-of weather-contingency sweep (NOVA-17). For every confirmed/day-of booking
 * whose date is within `CONTINGENCY_WINDOW_DAYS` of `now`:
 *   1. tags its matched activity indoor/outdoor;
 *   2. for an outdoor + weather_sensitive match, re-checks the live forecast for
 *      that evening (cached; null when the provider is down → counted `degraded`
 *      and skipped — graceful degradation);
 *   3. if poor weather is forecast, prefers an indoor alternative from the
 *      booking's ranked candidates and records ONE `booking_contingency` row for
 *      admin review (UNIQUE booking_id + ON CONFLICT → idempotent re-runs).
 *
 * The locked state machine is never touched and nobody is auto-contacted: the
 * sweep surfaces the risk + recommendation for the admin to action.
 */
async function handleContingency(now: Date, deps: WorkerDeps): Promise<ContingencySummary> {
  const { dbQuery, dbWithTransaction, fetchImpl } = deps;
  const summary: ContingencySummary = { processed: 0, flagged: 0, recommended: 0, degraded: 0 };

  // Confirmed/day-of bookings whose evening is inside the look-ahead window, with
  // their matched activity slot + that activity's env flags + location joined in.
  const { rows: due } = await dbQuery<{
    booking_id: number;
    date: string;
    slot_id: number;
    matched_entity_id: number;
    indoor_outdoor: "indoor" | "outdoor" | null;
    weather_sensitive: boolean;
    lat: number;
    lng: number;
    home_lat: number | null;
    home_lng: number | null;
  }>(
    `SELECT b.booking_id, b.date::text AS date, bs.slot_id, bs.matched_entity_id,
            a.indoor_outdoor, a.weather_sensitive, a.lat, a.lng,
            b.home_lat, b.home_lng
       FROM bookings b
       JOIN booking_slots bs
         ON bs.booking_id = b.booking_id AND bs.slot_type = 'activity'
        AND bs.matched_entity_id IS NOT NULL
       JOIN activities a ON a.activity_id = bs.matched_entity_id
      WHERE b.status IN ('confirmed','day_of')
        AND b.date >= ($1::timestamptz::date)
        AND b.date <= ($1::timestamptz::date + $2::int)`,
    [now.toISOString(), CONTINGENCY_WINDOW_DAYS]
  );

  for (const row of due) {
    // Only outdoor + weather-sensitive matches can be at risk — skip the rest
    // without spending a forecast lookup.
    const env = row.indoor_outdoor === "outdoor" ? "outdoor" : "indoor";
    if (env !== "outdoor" || !row.weather_sensitive) continue;

    summary.processed++;

    const lat = row.lat ?? row.home_lat ?? 51.2194;
    const lng = row.lng ?? row.home_lng ?? 4.4025;
    const forecast = await getForecastSafe(row.date, lat, lng, {
      fetchImpl: fetchImpl ?? fetch,
    });
    if (!forecast) {
      // Provider unavailable → degrade gracefully, don't flag on missing data.
      summary.degraded++;
      continue;
    }

    const assessment = assessContingency(
      { indoorOutdoor: row.indoor_outdoor, weatherSensitive: row.weather_sensitive },
      forecast
    );
    if (!assessment.atRisk) continue;

    // Prefer an indoor alternative from the booking's already-ranked candidates.
    const { rows: altRows } = await dbQuery<{
      entity_id: number;
      rank: number;
      indoor_outdoor: "indoor" | "outdoor" | null;
      weather_sensitive: boolean;
    }>(
      `SELECT mc.entity_id, mc.rank, a.indoor_outdoor, a.weather_sensitive
         FROM match_candidates mc
         JOIN activities a ON a.activity_id = mc.entity_id
        WHERE mc.booking_id = $1 AND mc.slot_type = 'activity'
        ORDER BY mc.rank ASC`,
      [row.booking_id]
    );
    const alternatives: AltActivity[] = altRows.map((a) => ({
      entityId: a.entity_id,
      rank: a.rank,
      indoorOutdoor: a.indoor_outdoor,
      weatherSensitive: a.weather_sensitive,
    }));
    const recommended = pickIndoorAlternative(row.matched_entity_id, alternatives);
    const note = buildContingencyNote(forecast, recommended);

    // Record ONE contingency row per booking for admin review. UNIQUE booking_id
    // + ON CONFLICT DO NOTHING makes the sweep idempotent across re-runs.
    await dbWithTransaction(async (client) => {
      const { rows: inserted } = await client.query<{ id: number }>(
        `INSERT INTO booking_contingency
           (booking_id, slot_id, matched_entity_id, recommended_entity_id,
            rain_probability, windspeed, status, note)
         VALUES ($1, $2, $3, $4, $5, $6, 'needs_review', $7)
         ON CONFLICT (booking_id) DO NOTHING
         RETURNING id`,
        [
          row.booking_id,
          row.slot_id,
          row.matched_entity_id,
          recommended?.entityId ?? null,
          Math.round(forecast.rainProbabilityMax),
          forecast.windspeedMax,
          note,
        ]
      );
      if (inserted.length > 0) {
        summary.flagged++;
        if (recommended) summary.recommended++;
      }
    });
  }

  return summary;
}

// ─── Retention sweep handler (NOVA-22, GDPR) ──────────────────────────────────

export interface RetentionSummary {
  /** bookings whose free-text PII was scrubbed this sweep. */
  bookingsAnonymized: number;
  /** message bodies (whatsapp + partner) cleared for those bookings. */
  messagesAnonymized: number;
  /** review comments cleared for those bookings. */
  reviewsAnonymized: number;
  /** users whose identifying fields were scrubbed this sweep. */
  usersAnonymized: number;
  /** email_messages rows scrubbed for already-anonymized users. */
  emailMessagesAnonymized: number;
  /** conversions rows whose user_id linkage was severed for anonymized users
   *  (the row itself is kept for aggregate campaign reporting — NOVA-311). */
  conversionsAnonymized: number;
  /** push_subscriptions rows whose FCM token was nulled + revoked for anonymized users (NOVA-313). */
  pushSubscriptionsAnonymized: number;
  /** push_messages rows whose title/body/deep_link were scrubbed for anonymized users (NOVA-313). */
  pushMessagesAnonymized: number;
}

/**
 * GDPR retention sweep (NOVA-22). Anonymizes PII whose retention window has
 * lapsed. Everything here is an UPDATE that nulls identifying/free-text fields
 * and stamps `anonymized_at` — there is NO row delete (hard rail §24.2) and the
 * append-only billing_ledger is never touched (financial records are kept under
 * a separate legal-obligation basis; see docs/gdpr-data-map.md).
 *
 * Idempotent: a row with `anonymized_at` set is skipped, so re-runs are no-ops.
 * The cutoff is computed in SQL from `now - retentionDays` so the sweep is
 * deterministic when `asOf` is pinned.
 *
 * Scope of anonymization:
 *   1. Stale bookings → null `notes`, `home_lat`, `home_lng` (free-text/location PII).
 *   2. Messages + reviews on those bookings → null `body` / `comment` (may embed PII).
 *   3. Users with no booking inside the window → null name/email/address/home geo.
 *      Severing these direct identifiers anonymizes the rest of the user's graph
 *      (preferences, dietary flags) since it can no longer be tied to a person.
 *   4. email_messages (marketing queue, NOVA-310) for already-anonymized users →
 *      clear to_email/subject/html/headers (headers holds the rendered
 *      List-Unsubscribe URL, whose token is stateless). email_events carries no
 *      PII beyond provider ids, so it is left alone (see docs/gdpr-data-map.md).
 *   5. conversions (marketing attribution, NOVA-311) for anonymized users →
 *      null `user_id` (sever the linkage) while KEEPING the row so aggregate
 *      campaign reporting survives (see docs/gdpr-data-map.md).
 *   6. push_subscriptions (NOVA-313) for already-anonymized users → null the
 *      fcm_token (a device identifier) + stamp revoked_at (revoke, never delete).
 *   7. push_messages (NOVA-313) for already-anonymized users → scrub the rendered
 *      title/body/deep_link (may embed a first name) to empty. push_messages
 *      carries no other free-text PII (see docs/gdpr-data-map.md).
 */
async function handleRetention(
  now: Date,
  retentionDays: number,
  deps: WorkerDeps
): Promise<RetentionSummary> {
  const { dbWithTransaction } = deps;
  const summary: RetentionSummary = {
    bookingsAnonymized: 0,
    messagesAnonymized: 0,
    reviewsAnonymized: 0,
    usersAnonymized: 0,
    emailMessagesAnonymized: 0,
    conversionsAnonymized: 0,
    pushSubscriptionsAnonymized: 0,
    pushMessagesAnonymized: 0,
  };
  const asOf = now.toISOString();

  await dbWithTransaction(async (client) => {
    // (1) Stale bookings: scrub free-text + precise-location PII in place.
    const { rows: scrubbed } = await client.query<{ booking_id: number }>(
      `UPDATE bookings
          SET notes = NULL, home_lat = NULL, home_lng = NULL, anonymized_at = now()
        WHERE anonymized_at IS NULL
          AND date < ($1::timestamptz::date - make_interval(days => $2))
        RETURNING booking_id`,
      [asOf, retentionDays]
    );
    summary.bookingsAnonymized = scrubbed.length;
    const bookingIds = scrubbed.map((r) => r.booking_id);

    if (bookingIds.length > 0) {
      // (2) Clear message bodies + review comments for the scrubbed bookings.
      const { rows: wa } = await client.query<{ id: number }>(
        `UPDATE whatsapp_messages SET body = NULL
          WHERE booking_id = ANY($1) AND body IS NOT NULL RETURNING id`,
        [bookingIds]
      );
      const { rows: pm } = await client.query<{ id: number }>(
        `UPDATE partner_messages SET body = NULL
          WHERE booking_id = ANY($1) AND body IS NOT NULL RETURNING id`,
        [bookingIds]
      );
      summary.messagesAnonymized = wa.length + pm.length;

      const { rows: rv } = await client.query<{ review_id: number }>(
        `UPDATE experience_review SET comment = NULL
          WHERE booking_id = ANY($1) AND comment IS NOT NULL RETURNING review_id`,
        [bookingIds]
      );
      summary.reviewsAnonymized = rv.length;
    }

    // (3) Users whose every booking is outside the window (and who have at least
    // one booking) — scrub direct identifiers. firebase_uid is retained as the
    // opaque auth/join key (see data map); it is not used to identify the person.
    const { rows: users } = await client.query<{ user_id: number }>(
      `UPDATE users u
          SET first_name = NULL, last_name = NULL, email = NULL,
              home_address = NULL, home_lat = NULL, home_lng = NULL,
              anonymized_at = now()
        WHERE u.anonymized_at IS NULL
          AND EXISTS (SELECT 1 FROM bookings b WHERE b.user_id = u.user_id)
          AND NOT EXISTS (
            SELECT 1 FROM bookings b
             WHERE b.user_id = u.user_id
               AND b.date >= ($1::timestamptz::date - make_interval(days => $2))
          )
        RETURNING user_id`,
      [asOf, retentionDays]
    );
    summary.usersAnonymized = users.length;

    // (4) email_messages queue rows for already-anonymized users — scrub the
    // marketing PII (address + rendered content + headers). Independent of this
    // sweep's freshly-scrubbed bookings: it catches any queue row still carrying
    // PII for a user anonymized_at is already set on. `headers` holds the
    // rendered List-Unsubscribe URL whose token is stateless (stays valid after
    // anonymization) — clearing it revokes the per-user unsubscribe link.
    // Idempotent via the `to_email <> ''` guard (once scrubbed the row no longer
    // matches, so re-runs are no-ops even though headers is also cleared here).
    const { rows: emailMsgs } = await client.query<{ id: number }>(
      `UPDATE email_messages
          SET to_email = '', subject = '', html = '', headers = '{}'::jsonb
        WHERE user_id IN (SELECT user_id FROM users WHERE anonymized_at IS NOT NULL)
          AND to_email <> ''
        RETURNING id`,
      []
    );
    summary.emailMessagesAnonymized = emailMsgs.length;

    // (5) conversions (marketing attribution, NOVA-311) — sever the user_id FK
    // linkage for anonymized users while KEEPING the row. Conversions are
    // first-party purchase records; the aggregate campaign report (counts +
    // value by utm_campaign) must survive anonymization, so we null the linkage
    // rather than delete the row (hard rail §24.2). Catches users anonymized in
    // step 3 above (same transaction) and any previously anonymized user.
    // Idempotent via the `user_id IS NOT NULL` guard: once nulled the row no
    // longer matches, so re-runs are no-ops.
    const { rows: convs } = await client.query<{ id: number }>(
      `UPDATE conversions
          SET user_id = NULL
        WHERE user_id IS NOT NULL
          AND user_id IN (SELECT user_id FROM users WHERE anonymized_at IS NOT NULL)
        RETURNING id`,
      []
    );
    summary.conversionsAnonymized = convs.length;

    // (6) push_subscriptions (NOVA-313) for already-anonymized users — null the
    // FCM device token (a device identifier) and stamp revoked_at (revoke, never
    // delete — §24.2). Mirrors the email_messages scrub (§4): scoped to
    // already-anonymized users, independent of this sweep's freshly-scrubbed
    // bookings. Idempotent via the `fcm_token IS NOT NULL` guard — once nulled
    // the row no longer matches, so re-runs are no-ops. COALESCE preserves an
    // earlier (invalid-token) revocation timestamp when one is already set.
    const { rows: pushSubs } = await client.query<{ id: number }>(
      `UPDATE push_subscriptions
          SET fcm_token = NULL, revoked_at = COALESCE(revoked_at, now())
        WHERE user_id IN (SELECT user_id FROM users WHERE anonymized_at IS NOT NULL)
          AND fcm_token IS NOT NULL
        RETURNING id`,
      []
    );
    summary.pushSubscriptionsAnonymized = pushSubs.length;

    // (7) push_messages (NOVA-313) queue rows for already-anonymized users —
    // scrub the rendered PII (title/body/deep_link may embed a first name) to
    // empty. Idempotent via the `title <> ''` guard (title is NOT NULL and
    // always populated at enqueue) — once scrubbed the row no longer matches.
    const { rows: pushMsgs } = await client.query<{ id: number }>(
      `UPDATE push_messages
          SET title = '', body = '', deep_link = ''
        WHERE user_id IN (SELECT user_id FROM users WHERE anonymized_at IS NOT NULL)
          AND title <> ''
        RETURNING id`,
      []
    );
    summary.pushMessagesAnonymized = pushMsgs.length;
  });

  return summary;
}
