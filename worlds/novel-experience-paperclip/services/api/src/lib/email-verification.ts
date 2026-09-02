/**
 * Branded email verification (NOVA-316).
 *
 * Firebase stays the identity authority: it mints the oobCode and it alone can
 * flip emailVerified. We take over delivery and presentation — the stock
 * Firebase mail is unbranded, sends from firebaseapp.com, and dead-ends on a
 * Firebase-hosted page.
 *
 * Spec: docs/superpowers/specs/2026-07-16-branded-email-verification-design.md
 */
import { scheduleMessage } from "@novel/scheduling";
import { renderMarketingEmail, type MarketingTemplateRow } from "./marketing/email.js";

/** The slice of firebase-admin's Auth this module needs. Narrow on purpose: it
 *  keeps the unit tests free of the Admin SDK. */
export interface VerificationAuth {
  generateEmailVerificationLink(email: string): Promise<string>;
  getUser(uid: string): Promise<{ emailVerified: boolean }>;
}

/**
 * Mint a verification link and rebuild it to point at OUR page.
 *
 * generateEmailVerificationLink returns a URL aimed at Firebase's action
 * handler with the oobCode as a query param. We keep the code and throw the
 * rest away. Doing it here rather than via the Console's "customize action URL"
 * setting keeps the whole flow in code and reviewable.
 */
export async function buildVerificationLink(
  auth: VerificationAuth,
  email: string,
  webBaseUrl: string,
): Promise<{ url: string; oobCode: string }> {
  const firebaseLink = await auth.generateEmailVerificationLink(email);
  const oobCode = new URL(firebaseLink).searchParams.get("oobCode");
  if (!oobCode) {
    throw new Error(
      "Firebase verification link carried no oobCode; refusing to send a dead link",
    );
  }
  const base = webBaseUrl.replace(/\/+$/, "");
  // The code rides along: the caller needs it for the dedupe_key, and
  // re-parsing it out of the URL we just built would duplicate this parse.
  return { url: `${base}/verify-email?oobCode=${encodeURIComponent(oobCode)}`, oobCode };
}

const TEMPLATE_KEY = "email_verification";

export interface VerificationDeps {
  auth: VerificationAuth;
  query: <T>(sql: string, params?: unknown[]) => Promise<{ rows: T[]; rowCount: number | null }>;
  webBaseUrl: string;
}

export interface VerificationUser {
  userId: number;
  uid: string;
  email: string;
  firstName?: string | null;
  lang: "nl" | "en";
}

/**
 * Render the branded verification mail and put it on the queue.
 *
 * The API NEVER sends: only the worker holds RESEND_API_KEY (deploy.yml). This
 * inserts into email_messages; the worker's dispatch-email task picks it up
 * within ~5 min and Resend webhooks record delivery into email_events.
 */
export async function enqueueVerificationEmail(
  deps: VerificationDeps,
  user: VerificationUser,
): Promise<void> {
  const tplResult = await deps.query<MarketingTemplateRow>(
    `SELECT template_key, kind, subject_nl, subject_en, body_md_nl, body_md_en,
            cta_label_nl, cta_label_en, cta_url, utm_campaign
       FROM marketing_templates
      WHERE template_key = $1 AND status = 'active'`,
    [TEMPLATE_KEY],
  );
  const tpl = tplResult.rows[0];
  if (!tpl) {
    throw new Error(
      `marketing_templates row "${TEMPLATE_KEY}" is missing or not active; ` +
        "verification mail cannot render (re-apply schema.sql seed)",
    );
  }

  const { url, oobCode } = await buildVerificationLink(deps.auth, user.email, deps.webBaseUrl);

  // cta_url is a STATIC column; the verify link is per-user. Override it here.
  const rendered = renderMarketingEmail({ ...tpl, cta_url: url }, user.lang, {
    first_name: user.firstName ?? null,
  });

  // dedupe_key includes the oobCode, NOT just the uid: a per-user key would make
  // the resend button silently no-op on the UNIQUE collision. Single-fire of the
  // initial send is guaranteed upstream by GET /me's (xmax = 0) is_new check.
  const { rows: verificationRows } = await deps.query<{ id: number }>(
    `INSERT INTO email_messages
       (user_id, to_email, subject, html, headers, template_key, kind, dedupe_key)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8)
     ON CONFLICT (dedupe_key) DO NOTHING
     RETURNING id`,
    [
      user.userId,
      user.email,
      rendered.subject,
      rendered.html,
      JSON.stringify(rendered.headers),
      TEMPLATE_KEY,
      "transactional",
      `verify:${user.uid}:${oobCode}`,
    ],
  );
  if (verificationRows[0]) {
    // No scheduled_for column here — the schema default is now(), so this
    // must dispatch immediately, not wait for the hourly sweep (a delayed
    // verification link is a real UX regression).
    await scheduleMessage({ channel: "email", messageId: verificationRows[0].id, scheduledFor: new Date() });
  }
}

/**
 * Re-read Firebase and mirror the result into users.email_verified_at.
 *
 * Deliberately takes NO caller-supplied verification claim. The client calling
 * POST /me/email-verified is a signal to go look, never a claim to record — so a
 * forged call from an unverified user writes nothing. This also sidesteps the
 * stale-claim trap: the ID token's email_verified stays cached for up to an hour
 * after the user verifies, so reading the token here would report false.
 *
 * The `email_verified_at IS NULL` guard keeps it idempotent: the FIRST
 * verification's timestamp is the one that sticks.
 */
export async function syncVerificationStatus(
  deps: VerificationDeps,
  uid: string,
): Promise<boolean> {
  const record = await deps.auth.getUser(uid);
  if (!record.emailVerified) return false;

  await deps.query(
    `UPDATE users
        SET email_verified_at = now()
      WHERE firebase_uid = $1 AND email_verified_at IS NULL`,
    [uid],
  );
  return true;
}
