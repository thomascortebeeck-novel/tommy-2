/**
 * Rate limiting & abuse protection (NOVA-14).
 *
 * In-memory fixed-window counters keyed by source-IP and authenticated user,
 * plus a request-body size cap. Spam from one origin (per-IP) and resource
 * abuse by one account (per-user) are throttled independently; whichever trips
 * first returns a structured 429 with a `Retry-After` header. Throttle events
 * are logged for monitoring. No external store/dependency — the API runs as a
 * single process here, and the window resets cheaply on its own.
 *
 * The clock and throttle sink are injectable so tests stay deterministic.
 */
import type { RequestHandler, Response } from "express";
import type { AuthRequest } from "./middleware.js";

export interface RateLimitRule {
  /** Window length in milliseconds. */
  windowMs: number;
  /** Max requests permitted per key within one window. */
  max: number;
}

export interface RateLimitConfig {
  /** Per source-IP limit — blunts spam from a single origin. */
  perIp: RateLimitRule;
  /** Per authenticated user limit — blunts resource abuse by one account. */
  perUser: RateLimitRule;
  /** Reject request bodies larger than this many bytes with a 413. */
  maxBodyBytes: number;
}

export interface ThrottleEvent {
  /** Route label, e.g. "quiz" | "booking". */
  scope: string;
  /** Which limit tripped. */
  limit: "ip" | "user";
  /** The throttled key (ip address or uid). */
  key: string;
  ip: string;
  uid?: string;
  retryAfterSec: number;
}

export interface RateLimiterOptions {
  scope: string;
  config: RateLimitConfig;
  /** Injectable clock for deterministic tests (defaults to Date.now). */
  now?: () => number;
  /** Injectable monitoring sink (defaults to a structured console.warn). */
  onThrottle?: (event: ThrottleEvent) => void;
}

/** Sensible production defaults. Generous enough for real paced use; tight
 *  enough that a tight scripted loop trips quickly. */
export const DEFAULT_QUIZ_LIMITS: RateLimitConfig = {
  perIp: { windowMs: 60_000, max: 60 },
  perUser: { windowMs: 60_000, max: 20 },
  maxBodyBytes: 16 * 1024
};

export const DEFAULT_BOOKING_LIMITS: RateLimitConfig = {
  perIp: { windowMs: 60_000, max: 30 },
  perUser: { windowMs: 60_000, max: 10 },
  maxBodyBytes: 16 * 1024
};

/** NOVA-63 waitlist capture. This route is public (anonymous landing visitors),
 *  so the per-IP window is the real gate — keep it tight against scripted spam.
 *  The body is tiny (email + city + locale) → a small size cap. */
export const DEFAULT_WAITLIST_LIMITS: RateLimitConfig = {
  perIp: { windowMs: 60_000, max: 20 },
  perUser: { windowMs: 60_000, max: 20 },
  maxBodyBytes: 4 * 1024
};

interface Counter {
  count: number;
  resetAt: number;
}

interface HitResult {
  ok: boolean;
  retryAfterMs: number;
}

/** Advance the fixed-window counter for `key`; reset it once the window lapses. */
function hit(store: Map<string, Counter>, key: string, rule: RateLimitRule, now: number): HitResult {
  const existing = store.get(key);
  if (!existing || now >= existing.resetAt) {
    store.set(key, { count: 1, resetAt: now + rule.windowMs });
    return { ok: true, retryAfterMs: 0 };
  }
  if (existing.count >= rule.max) {
    return { ok: false, retryAfterMs: existing.resetAt - now };
  }
  existing.count += 1;
  return { ok: true, retryAfterMs: 0 };
}

function defaultOnThrottle(event: ThrottleEvent): void {
  // Single structured line so a log drain can alert on throttle spikes.
  console.warn(`[api] throttle ${JSON.stringify(event)}`);
}

function reject(
  res: Response,
  event: ThrottleEvent,
  onThrottle: (event: ThrottleEvent) => void
): void {
  onThrottle(event);
  res.setHeader("Retry-After", String(event.retryAfterSec));
  res.status(429).json({
    error: "rate_limited",
    scope: event.scope,
    limit: event.limit,
    retryAfterSec: event.retryAfterSec
  });
}

/**
 * Build a per-route rate-limit middleware. Each limiter owns its own counter
 * stores, so a quiz burst never throttles bookings and vice-versa. Place it
 * AFTER `requireAuth` so the per-user limit can see the resolved uid.
 */
export function createRateLimiter(opts: RateLimiterOptions): RequestHandler {
  const now = opts.now ?? (() => Date.now());
  const onThrottle = opts.onThrottle ?? defaultOnThrottle;
  const ipStore = new Map<string, Counter>();
  const userStore = new Map<string, Counter>();

  return (req, res, next) => {
    const t = now();
    const ip = req.ip ?? req.socket?.remoteAddress ?? "unknown";
    const uid = (req as AuthRequest).uid;

    // Per-IP first: an unauthenticated flood is caught before any user work.
    const ipResult = hit(ipStore, ip, opts.config.perIp, t);
    if (!ipResult.ok) {
      reject(
        res,
        { scope: opts.scope, limit: "ip", key: ip, ip, uid, retryAfterSec: secs(ipResult.retryAfterMs) },
        onThrottle
      );
      return;
    }

    if (uid) {
      const userResult = hit(userStore, uid, opts.config.perUser, t);
      if (!userResult.ok) {
        reject(
          res,
          { scope: opts.scope, limit: "user", key: uid, ip, uid, retryAfterSec: secs(userResult.retryAfterMs) },
          onThrottle
        );
        return;
      }
    }

    next();
  };
}

function secs(ms: number): number {
  return Math.max(1, Math.ceil(ms / 1000));
}

/**
 * Reject oversized payloads with a structured 413 before the handler runs.
 * Checks the declared Content-Length first (cheap), then falls back to the
 * actual parsed-body size so a spoofed/absent header can't bypass the cap.
 */
export function capRequestSize(maxBytes: number): RequestHandler {
  return (req, res, next) => {
    const header = req.headers["content-length"];
    const declared = header ? Number.parseInt(header, 10) : Number.NaN;
    if (!Number.isNaN(declared) && declared > maxBytes) {
      res.status(413).json({ error: "payload_too_large", maxBytes });
      return;
    }
    if (req.body !== undefined && req.body !== null) {
      const size = Buffer.byteLength(JSON.stringify(req.body));
      if (size > maxBytes) {
        res.status(413).json({ error: "payload_too_large", maxBytes });
        return;
      }
    }
    next();
  };
}
