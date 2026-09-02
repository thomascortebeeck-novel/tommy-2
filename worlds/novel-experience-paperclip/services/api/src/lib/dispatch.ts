/**
 * Worker task dispatcher (PRD §13.3).
 * Fire-and-forget: never fails the caller if worker is down.
 *
 * Cloud Run (prod): the worker is IAM-protected, so every call also carries an
 * OIDC identity token when WORKER_OIDC_AUDIENCE is set (see gcpIdentity.ts).
 * Locally the audience is unset and only x-worker-token is sent.
 */
import { getIdentityToken } from "./gcpIdentity.js";

const OIDC_AUDIENCE = process.env["WORKER_OIDC_AUDIENCE"];

async function workerHeaders(workerSecret: string): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Worker-Token": workerSecret,
  };
  if (OIDC_AUDIENCE) {
    const idToken = await getIdentityToken(OIDC_AUDIENCE);
    if (idToken) headers["Authorization"] = `Bearer ${idToken}`;
  }
  return headers;
}

export type Dispatcher = (task: "match" | "orchestrate" | "escalate", bookingId: number) => void;

export function makeDispatcher(
  workerUrl: string,
  workerSecret: string
): Dispatcher {
  return function dispatch(task, bookingId) {
    const url = `${workerUrl}/tasks/${task}`;
    workerHeaders(workerSecret)
      .then((headers) =>
        fetch(url, {
          method: "POST",
          headers,
          // Defensive Number(): pg BIGINTs arrive as strings and the worker's Zod
          // schemas (rightly) reject them — a stranded `queued` booking otherwise.
          body: JSON.stringify({ bookingId: Number(bookingId) })
        })
      )
      .then(async (res) => {
        // Fire-and-forget still needs visibility: a 401 (secret mismatch) or
        // 500 from the worker would otherwise strand the booking silently.
        if (!res.ok) {
          const body = await res.text().catch(() => "");
          console.error(`[dispatch] ${task} #${bookingId} → ${res.status} ${body.slice(0, 200)}`);
        }
      })
      .catch((err) => {
        console.error(`[dispatch] failed to POST ${url}:`, err);
      });
  };
}

/** Wave 2 (review A5/A6): body for POST /tasks/revalidate — a partner venue
 *  edit or a user profile-restriction edit that may have broken an
 *  already-matched booking's compliance. */
export type RevalidateBody =
  | { trigger: "venue"; entityType: "activity" | "restaurant"; entityId: number }
  | { trigger: "user"; userId: number };

/** Fire-and-forget dispatcher for POST /tasks/revalidate. Mirrors makeDispatcher
 *  (same worker base URL + secret + OIDC headers) but carries the revalidate body
 *  shape instead of a bookingId. Never throws to the caller and never fails the
 *  edit that triggered it — a worker outage only logs. */
export function makeRevalidateDispatcher(
  workerUrl: string,
  workerSecret: string
): (body: RevalidateBody) => void {
  return function dispatchRevalidate(body) {
    const url = `${workerUrl}/tasks/revalidate`;
    workerHeaders(workerSecret)
      .then((headers) =>
        fetch(url, {
          method: "POST",
          headers,
          body: JSON.stringify(body),
        })
      )
      .then(async (res) => {
        if (!res.ok) {
          const text = await res.text().catch(() => "");
          console.error(`[dispatch] revalidate ${body.trigger} → ${res.status} ${text.slice(0, 200)}`);
        }
      })
      .catch((err) => {
        console.error(`[dispatch] failed to POST ${url}:`, err);
      });
  };
}

/** Worker task paths callable through the awaited caller. `flow/*` are the
 *  NOVA-299 flow-engine tasks (start a flow / advance it on an inbound reply);
 *  feedback/capture stores a bare 1–5 reply as post-experience feedback. */
export type WorkerTaskPath = "dayof" | "dispatch" | "flow/trigger" | "flow/advance" | "feedback/capture";

/** Awaited worker sweep caller (admin test tooling — simulate-dayof). Unlike
 *  the fire-and-forget dispatcher above, the admin route reports the worker's
 *  outcome to the operator, so this resolves with status + parsed body. */
export function makeWorkerTaskCaller(workerUrl: string, workerSecret: string) {
  return async function callWorkerTask(
    task: WorkerTaskPath,
    body: Record<string, unknown>
  ): Promise<{ ok: boolean; status: number; body: unknown }> {
    const res = await fetch(`${workerUrl}/tasks/${task}`, {
      method: "POST",
      headers: await workerHeaders(workerSecret),
      body: JSON.stringify(body)
    });
    const parsed = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, body: parsed };
  };
}
