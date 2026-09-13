/**
 * GCP OIDC identity tokens for service-to-service calls (Cloud Run).
 *
 * The worker service runs with INGRESS_INTERNAL + IAM (`--no-allow-unauthenticated`),
 * so Cloud Run's front door rejects any request without a valid identity token —
 * BEFORE our app-level x-worker-token check ever runs. On Cloud Run the metadata
 * server mints tokens for the service account; locally there is no metadata
 * server and this module is inert (callers skip the header).
 *
 * Enable by setting WORKER_OIDC_AUDIENCE to the worker's run.app URL.
 */

const METADATA_URL =
  "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity";

interface CachedToken {
  token: string;
  /** Epoch ms when we stop trusting the cached token (5 min before real expiry). */
  freshUntil: number;
}

let cache: CachedToken | null = null;

/** Decode a JWT's exp claim (seconds) without verifying — we only mint our own. */
function tokenExpiryMs(jwt: string): number {
  try {
    const payload = JSON.parse(Buffer.from(jwt.split(".")[1] ?? "", "base64url").toString());
    return typeof payload.exp === "number" ? payload.exp * 1000 : 0;
  } catch {
    return 0;
  }
}

/**
 * Identity token for the given audience, cached until shortly before expiry.
 * Returns null when no metadata server is reachable (local dev) — callers
 * simply omit the Authorization header.
 */
export async function getIdentityToken(
  audience: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  if (cache && cache.freshUntil > Date.now()) return cache.token;
  try {
    const res = await fetchImpl(`${METADATA_URL}?audience=${encodeURIComponent(audience)}`, {
      headers: { "Metadata-Flavor": "Google" },
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return null;
    const token = (await res.text()).trim();
    if (!token) return null;
    cache = { token, freshUntil: tokenExpiryMs(token) - 5 * 60_000 };
    return token;
  } catch {
    return null; // no metadata server — local/dev
  }
}

/** Test seam. */
export function __resetIdentityTokenCache(): void {
  cache = null;
}
