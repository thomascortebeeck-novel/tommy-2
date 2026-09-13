/**
 * Resolves the identity Cloud Run assigned this instance, via the GCP metadata
 * server — the same trick services/api/src/lib/gcpIdentity.ts uses for
 * identity tokens. Used as the Cloud Tasks HTTP target's oidcToken identity
 * (must match the Scheduler jobs' existing service_account_email so the
 * worker's workerAuth + ingress checks accept it the same way).
 */
const METADATA_EMAIL_URL =
  "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/email";

let cachedEmail: string | null = null;

export async function getRunningServiceAccountEmail(
  fetchImpl: typeof fetch = fetch
): Promise<string | null> {
  if (cachedEmail) return cachedEmail;
  try {
    const res = await fetchImpl(METADATA_EMAIL_URL, {
      headers: { "Metadata-Flavor": "Google" },
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return null;
    cachedEmail = (await res.text()).trim();
    return cachedEmail;
  } catch {
    return null; // no metadata server — local/dev
  }
}

/** Test-only: clears the cache between test cases. */
export function __resetServiceAccountEmailCache(): void {
  cachedEmail = null;
}
