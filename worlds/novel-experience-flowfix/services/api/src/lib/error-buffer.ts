/**
 * In-memory ring buffer for server-side runtime errors (NOVA-3860).
 *
 * Deduplicates by signature (route + message prefix), evicts oldest when full.
 * Exposed via GET /internal/errors (localhost-only) so ceo-inspect can ingest
 * errors into the autonomy loop without any paid monitoring service.
 *
 * Lost on restart — intentional; restarts are themselves observable events.
 */

const RING_SIZE = 50;

export interface ErrorEntry {
  sig: string;
  count: number;
  lastMsg: string;
  route: string;
  ts: string;
}

// Map preserves insertion order: oldest entry = first key (O(1) eviction).
const _buffer = new Map<string, ErrorEntry>();

function makeSig(msg: string, route: string): string {
  return `${route}:${msg.slice(0, 80)}`.replace(/\s+/g, " ").trim();
}

export function recordApiError(msg: string, route: string): void {
  const sig = makeSig(msg, route);
  const existing = _buffer.get(sig);
  if (existing) {
    existing.count++;
    existing.lastMsg = msg.slice(0, 500);
    existing.ts = new Date().toISOString();
    return;
  }
  if (_buffer.size >= RING_SIZE) {
    const oldest = _buffer.keys().next().value;
    if (oldest !== undefined) _buffer.delete(oldest);
  }
  _buffer.set(sig, {
    sig,
    count: 1,
    lastMsg: msg.slice(0, 500),
    route,
    ts: new Date().toISOString(),
  });
}

export function getErrorBuffer(): ErrorEntry[] {
  return Array.from(_buffer.values());
}

/** FOR TESTING ONLY. */
export function _clearErrorBuffer(): void {
  _buffer.clear();
}
