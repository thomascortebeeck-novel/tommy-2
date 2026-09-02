/**
 * Pluggable funnel telemetry emitter (NOVA-252).
 *
 * Design:
 *  - Default sink: console.log (zero config, works in CI and local dev).
 *  - Pluggable: swap to any analytics provider via configure() without
 *    touching emit call-sites. Callers inject their own error handler
 *    (notifySlack on the server, notifyCritical on the client) so the
 *    shared package has no dep on either notifier.
 *  - Never throws: validation failures and sink errors both route to
 *    onError, which itself is wrapped so a bad error handler can't crash
 *    the caller.
 *  - Each call-site gets the singleton `telemetry`; tests get isolated
 *    instances via createTelemetryEmitter().
 */
import { FunnelEvent } from "./events.js";

export type TelemetrySink = (event: FunnelEvent) => void | Promise<void>;
export type TelemetryErrorHandler = (err: unknown, event: FunnelEvent) => void;

export interface TelemetryEmitter {
  configure(opts: { sink?: TelemetrySink; onError?: TelemetryErrorHandler }): void;
  emit(event: FunnelEvent): Promise<void>;
}

function consoleSink(event: FunnelEvent): void {
  // eslint-disable-next-line no-console
  console.log("[telemetry]", event.eventType, JSON.stringify(event));
}

function consoleOnError(err: unknown, event: FunnelEvent): void {
  // eslint-disable-next-line no-console
  console.error("[telemetry] emit failed", { eventType: event.eventType, err });
}

export function createTelemetryEmitter(opts: {
  sink?: TelemetrySink;
  onError?: TelemetryErrorHandler;
} = {}): TelemetryEmitter {
  let sink: TelemetrySink = opts.sink ?? consoleSink;
  let onError: TelemetryErrorHandler = opts.onError ?? consoleOnError;

  function handleError(err: unknown, event: FunnelEvent): void {
    try {
      onError(err, event);
    } catch {
      // onError itself must never propagate — the console.error in consoleOnError
      // is the guaranteed floor even when the caller's handler throws.
    }
  }

  return {
    configure(newOpts) {
      if (newOpts.sink !== undefined) sink = newOpts.sink;
      if (newOpts.onError !== undefined) onError = newOpts.onError;
    },
    async emit(event) {
      const parsed = FunnelEvent.safeParse(event);
      if (!parsed.success) {
        handleError(parsed.error, event);
        return;
      }
      try {
        await sink(parsed.data);
      } catch (err) {
        handleError(err, parsed.data);
      }
    }
  };
}

/** App-wide singleton — configure once at the entry point, emit anywhere. */
export const telemetry = createTelemetryEmitter();
