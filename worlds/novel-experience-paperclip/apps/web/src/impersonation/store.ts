/**
 * NOVA-314: admin "view as user" client state.
 *
 * A plain module store (not a React context) because the non-React api client
 * (`lib/api.ts`) must read the current target synchronously to attach the
 * `X-Impersonate-User-Id` header. React consumers subscribe via
 * `useImpersonation` (useSyncExternalStore). Persisted to sessionStorage so it
 * survives a reload but dies with the tab; degrades to in-memory when storage
 * is unavailable (SSR/tests).
 */
export type ImpersonationTarget = { userId: number; email: string | null; name: string };

const KEY = "novel.impersonation.target";
const listeners = new Set<() => void>();

function safeStorage(): Storage | null {
  try {
    return typeof sessionStorage !== "undefined" ? sessionStorage : null;
  } catch {
    return null; // storage blocked (privacy mode) — fall back to in-memory
  }
}

function readInitial(): ImpersonationTarget | null {
  const s = safeStorage();
  if (!s) return null;
  try {
    const raw = s.getItem(KEY);
    return raw ? (JSON.parse(raw) as ImpersonationTarget) : null;
  } catch {
    return null;
  }
}

let current: ImpersonationTarget | null = readInitial();

function set(next: ImpersonationTarget | null): void {
  current = next;
  const s = safeStorage();
  if (s) {
    try {
      if (next) s.setItem(KEY, JSON.stringify(next));
      else s.removeItem(KEY);
    } catch {
      /* ignore storage write failures — in-memory value already updated */
    }
  }
  for (const l of listeners) l();
}

export function getImpersonationTarget(): ImpersonationTarget | null {
  return current;
}
export function getImpersonationUserId(): string | null {
  return current ? String(current.userId) : null;
}
export function impersonationHeader(): Record<string, string> {
  const id = getImpersonationUserId();
  return id ? { "X-Impersonate-User-Id": id } : {};
}
export function startViewAs(target: ImpersonationTarget): void {
  set(target);
}
export function exitViewAs(): void {
  set(null);
}
export function subscribeImpersonation(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
export function getSnapshot(): ImpersonationTarget | null {
  return current;
}
