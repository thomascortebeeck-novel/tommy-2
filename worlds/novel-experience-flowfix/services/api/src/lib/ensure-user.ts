/**
 * User-row provisioning shared by every endpoint an authenticated user can
 * reach before GET /me has run.
 *
 * Regression (prod onboarding dead end, 2026-07-18): the users row used to be
 * created ONLY by GET /me's upsert, fired once by OnboardingGuard with
 * retry: false and fail-open. When that single call failed (auth token race →
 * 401), the user still completed the whole onboarding quiz — then
 * PATCH /me/phone matched zero rows (number silently lost) and POST /quiz
 * returned 404 user_not_found with no recovery path. A verified Firebase
 * token is the authority that this user exists, so any funnel endpoint may
 * provision the row itself with the same upsert GET /me uses.
 */
import { query } from "@novel/db";
import type { AppDeps } from "../app.js";
import { enqueueTriggeredEmails, enqueueDepsFromApp } from "./marketing/enqueue.js";
import { enqueueVerificationEmail, type VerificationDeps } from "./email-verification.js";
import { getAdminAuth } from "../auth/firebase.js";

/** Minimal query shape satisfied by both the pool `query` and a transaction
 *  client, sidestepping pg's QueryResultRow generic constraint (same adapter
 *  pattern as VerificationDeps.query). */
export type UserQueryFn = <T>(
  sql: string,
  params?: unknown[]
) => Promise<{ rows: T[]; rowCount: number | null }>;

/** Pool-backed UserQueryFn for non-transactional callers (GET /me, /me/phone). */
export const poolQuery: UserQueryFn = <T>(sql: string, params?: unknown[]) =>
  query(sql, params) as unknown as Promise<{ rows: T[]; rowCount: number | null }>;

/** WEB_BASE_URL is where the verify link points (the web app, not the API).
 *  Set on the prod API job in deploy.yml; localhost default for dev. */
export function verificationDeps(): VerificationDeps {
  return {
    auth: getAdminAuth(),
    query: poolQuery,
    webBaseUrl: process.env.WEB_BASE_URL ?? "http://localhost:5173",
  };
}

export interface EnsuredUser {
  userId: number;
  language: string;
  termsAcceptedAt: string | null;
  emailVerifiedAt: string | null;
  /** WhatsApp OTP outcome (2026-07-20) — false until verify-check succeeds. */
  phoneVerified: boolean;
  /** Public avatar URL (POST /me/avatar, spec G3) — null = initials fallback. */
  avatarUrl: string | null;
  /** true only when THIS call created the row — Postgres's (xmax = 0)
   *  insert-vs-update tell on an ON CONFLICT upsert. */
  isNew: boolean;
}

/** Upsert the users row for a verified Firebase identity and return it. */
export async function ensureUserRow(
  q: UserQueryFn,
  claims: { uid: string; email?: string | null; name?: string | null }
): Promise<EnsuredUser> {
  const result = await q<{
    user_id: number;
    language: string;
    terms_accepted_at: string | null;
    email_verified_at: string | null;
    phone_verified: boolean;
    avatar_url: string | null;
    is_new: boolean;
  }>(
    `INSERT INTO users (firebase_uid, email, first_name)
     VALUES ($1, $2, $3)
     ON CONFLICT (firebase_uid) DO UPDATE
       SET email = EXCLUDED.email
     RETURNING user_id, language, terms_accepted_at, email_verified_at, phone_verified, avatar_url, (xmax = 0) AS is_new`,
    [claims.uid, claims.email ?? null, claims.name ?? null]
  );
  const row = result.rows[0];
  if (!row) throw new Error("user upsert returned no row");
  return {
    userId: row.user_id,
    language: row.language,
    termsAcceptedAt: row.terms_accepted_at,
    emailVerifiedAt: row.email_verified_at,
    phoneVerified: row.phone_verified ?? false,
    avatarUrl: row.avatar_url ?? null,
    isNew: row.is_new,
  };
}

/**
 * First-signup side effects: account_created lifecycle mails (Task 6) and the
 * branded verification mail (NOVA-316, skipped for providers that arrive
 * pre-verified). They travel with provisioning so a user whose row was created
 * by the quiz/phone fallback gets the same mails as one created by GET /me.
 *
 * Never throws — each enqueue is wrapped so a mail failure cannot block or
 * fail the calling endpoint. Call AFTER the provisioning statement has
 * committed: the enqueues run on their own pool connections and must be able
 * to see the new user row.
 */
export async function sendNewUserSignupEmails(
  deps: AppDeps,
  user: {
    userId: number;
    uid: string;
    email?: string | null;
    firstName?: string | null;
    language: string;
    emailVerified?: boolean;
  }
): Promise<void> {
  try {
    void enqueueTriggeredEmails(enqueueDepsFromApp(deps), "account_created", {
      userId: user.userId,
    });
  } catch (triggerErr) {
    console.error("[ensure-user] account_created enqueue failed", triggerErr);
  }

  if (user.email && !user.emailVerified) {
    try {
      await enqueueVerificationEmail(verificationDeps(), {
        userId: user.userId,
        uid: user.uid,
        email: user.email,
        firstName: user.firstName ?? null,
        lang: user.language === "nl" ? "nl" : "en",
      });
    } catch (verifyErr) {
      console.error("[ensure-user] verification enqueue failed", verifyErr);
    }
  }
}
