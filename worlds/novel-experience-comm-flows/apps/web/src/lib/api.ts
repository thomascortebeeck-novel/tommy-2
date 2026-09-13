import { auth } from "./firebase";
import { IS_E2E, e2eApiUid } from "./e2e";

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3000";

async function getIdToken(): Promise<string | null> {
  // E2E seam (J8, spec D8/D9): in VITE_E2E builds there is no real Firebase
  // session — send the deterministic test bearer the api accepts ONLY under
  // E2E_TEST_MODE=1 (`requireAuth` bypass, hard-refused in production). The
  // uid is overridable per run via window.__E2E_UID__ (fresh journey users).
  // Mocked specs stub fetch via page.route and simply ignore this header.
  if (IS_E2E) return `e2e-uid:${e2eApiUid()}`;
  const user = auth?.currentUser;
  if (!user) return null;
  return user.getIdToken();
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = await getIdToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`API ${res.status}: ${body}`);
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body: unknown) =>
    request<T>(path, { method: "POST", body: JSON.stringify(body) }),
  patch: <T>(path: string, body: unknown) =>
    request<T>(path, { method: "PATCH", body: JSON.stringify(body) }),
  delete: <T>(path: string, body?: unknown) =>
    request<T>(path, {
      method: "DELETE",
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  /** Raw binary upload (flows v2 media): body goes out as-is with its mime. */
  postRaw: <T>(path: string, body: Blob | ArrayBuffer, contentType: string) =>
    request<T>(path, { method: "POST", body, headers: { "Content-Type": contentType } }),
};
