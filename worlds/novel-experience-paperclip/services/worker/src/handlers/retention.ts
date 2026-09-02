/**
 * GDPR retention sweep (NOVA-22). Anonymizes PII whose retention window has
 * lapsed — UPDATE-only (nulls identifying/free-text fields + stamps
 * anonymized_at), never a row delete (hard rail §24.2).
 */
import type { WorkerDeps } from "../deps.js";
import { pushSubscriptions } from "@novel/db";

export interface RetentionSummary {
  /** bookings whose free-text PII was scrubbed this sweep. */
  bookingsAnonymized: number;
  /** message bodies (whatsapp + partner) cleared for those bookings. */
  messagesAnonymized: number;
  /** review comments cleared for those bookings. */
  reviewsAnonymized: number;
  /** users whose identifying fields were scrubbed this sweep. */
  usersAnonymized: number;
  /** email_messages rows scrubbed for already-anonymized users. */
  emailMessagesAnonymized: number;
  /** conversions rows whose user_id linkage was severed for anonymized users
   *  (the row itself is kept for aggregate campaign reporting — NOVA-311). */
  conversionsAnonymized: number;
  /** push_subscriptions rows whose FCM token was nulled + revoked for anonymized users (NOVA-313). */
  pushSubscriptionsAnonymized: number;
  /** push_messages rows whose title/body/deep_link were scrubbed for anonymized users (NOVA-313). */
  pushMessagesAnonymized: number;
}

/**
 * GDPR retention sweep (NOVA-22). Anonymizes PII whose retention window has
 * lapsed. Everything here is an UPDATE that nulls identifying/free-text fields
 * and stamps `anonymized_at` — there is NO row delete (hard rail §24.2) and the
 * append-only billing_ledger is never touched (financial records are kept under
 * a separate legal-obligation basis; see docs/gdpr-data-map.md).
 *
 * Idempotent: a row with `anonymized_at` set is skipped, so re-runs are no-ops.
 * The cutoff is computed in SQL from `now - retentionDays` so the sweep is
 * deterministic when `asOf` is pinned.
 *
 * Scope of anonymization:
 *   1. Stale bookings → null `notes`, `home_lat`, `home_lng` (free-text/location PII).
 *   2. Messages + reviews on those bookings → null `body` / `comment` (may embed PII).
 *   3. Users with no booking inside the window → null name/email/address/home geo.
 *      Severing these direct identifiers anonymizes the rest of the user's graph
 *      (preferences, dietary flags) since it can no longer be tied to a person.
 *   4. email_messages (marketing queue, NOVA-310) for already-anonymized users →
 *      clear to_email/subject/html/headers (headers holds the rendered
 *      List-Unsubscribe URL, whose token is stateless). email_events carries no
 *      PII beyond provider ids, so it is left alone (see docs/gdpr-data-map.md).
 *   5. conversions (marketing attribution, NOVA-311) for anonymized users →
 *      null `user_id` (sever the linkage) while KEEPING the row so aggregate
 *      campaign reporting survives (see docs/gdpr-data-map.md).
 *   6. push_subscriptions (NOVA-313) for already-anonymized users → null the
 *      fcm_token (a device identifier) + stamp revoked_at (revoke, never delete).
 *   7. push_messages (NOVA-313) for already-anonymized users → scrub the rendered
 *      title/body/deep_link (may embed a first name) to empty. push_messages
 *      carries no other free-text PII (see docs/gdpr-data-map.md).
 */
export async function handleRetention(
  now: Date,
  retentionDays: number,
  deps: WorkerDeps
): Promise<RetentionSummary> {
  const { dbWithTransaction } = deps;
  const summary: RetentionSummary = {
    bookingsAnonymized: 0,
    messagesAnonymized: 0,
    reviewsAnonymized: 0,
    usersAnonymized: 0,
    emailMessagesAnonymized: 0,
    conversionsAnonymized: 0,
    pushSubscriptionsAnonymized: 0,
    pushMessagesAnonymized: 0,
  };
  const asOf = now.toISOString();

  await dbWithTransaction(async (client) => {
    // (1) Stale bookings: scrub free-text + precise-location PII in place.
    const { rows: scrubbed } = await client.query<{ booking_id: number }>(
      `UPDATE bookings
          SET notes = NULL, home_lat = NULL, home_lng = NULL, anonymized_at = now()
        WHERE anonymized_at IS NULL
          AND date < ($1::timestamptz::date - make_interval(days => $2))
        RETURNING booking_id`,
      [asOf, retentionDays]
    );
    summary.bookingsAnonymized = scrubbed.length;
    const bookingIds = scrubbed.map((r) => r.booking_id);

    if (bookingIds.length > 0) {
      // (2) Clear message bodies + review comments for the scrubbed bookings.
      const { rows: wa } = await client.query<{ id: number }>(
        `UPDATE whatsapp_messages SET body = NULL
          WHERE booking_id = ANY($1) AND body IS NOT NULL RETURNING id`,
        [bookingIds]
      );
      const { rows: pm } = await client.query<{ id: number }>(
        `UPDATE partner_messages SET body = NULL
          WHERE booking_id = ANY($1) AND body IS NOT NULL RETURNING id`,
        [bookingIds]
      );
      summary.messagesAnonymized = wa.length + pm.length;

      const { rows: rv } = await client.query<{ review_id: number }>(
        `UPDATE experience_review SET comment = NULL
          WHERE booking_id = ANY($1) AND comment IS NOT NULL RETURNING review_id`,
        [bookingIds]
      );
      summary.reviewsAnonymized = rv.length;
    }

    // (3) Users whose every booking is outside the window (and who have at least
    // one booking) — scrub direct identifiers. firebase_uid is retained as the
    // opaque auth/join key (see data map); it is not used to identify the person.
    const { rows: users } = await client.query<{ user_id: number }>(
      `UPDATE users u
          SET first_name = NULL, last_name = NULL, email = NULL,
              home_address = NULL, home_lat = NULL, home_lng = NULL,
              anonymized_at = now()
        WHERE u.anonymized_at IS NULL
          AND EXISTS (SELECT 1 FROM bookings b WHERE b.user_id = u.user_id)
          AND NOT EXISTS (
            SELECT 1 FROM bookings b
             WHERE b.user_id = u.user_id
               AND b.date >= ($1::timestamptz::date - make_interval(days => $2))
          )
        RETURNING user_id`,
      [asOf, retentionDays]
    );
    summary.usersAnonymized = users.length;

    // (4) email_messages queue rows for already-anonymized users — scrub the
    // marketing PII (address + rendered content + headers). Independent of this
    // sweep's freshly-scrubbed bookings: it catches any queue row still carrying
    // PII for a user anonymized_at is already set on. `headers` holds the
    // rendered List-Unsubscribe URL whose token is stateless (stays valid after
    // anonymization) — clearing it revokes the per-user unsubscribe link.
    // Idempotent via the `to_email <> ''` guard (once scrubbed the row no longer
    // matches, so re-runs are no-ops even though headers is also cleared here).
    const { rows: emailMsgs } = await client.query<{ id: number }>(
      `UPDATE email_messages
          SET to_email = '', subject = '', html = '', headers = '{}'::jsonb
        WHERE user_id IN (SELECT user_id FROM users WHERE anonymized_at IS NOT NULL)
          AND to_email <> ''
        RETURNING id`,
      []
    );
    summary.emailMessagesAnonymized = emailMsgs.length;

    // (5) conversions (marketing attribution, NOVA-311) — sever the user_id FK
    // linkage for anonymized users while KEEPING the row. Conversions are
    // first-party purchase records; the aggregate campaign report (counts +
    // value by utm_campaign) must survive anonymization, so we null the linkage
    // rather than delete the row (hard rail §24.2). Catches users anonymized in
    // step 3 above (same transaction) and any previously anonymized user.
    // Idempotent via the `user_id IS NOT NULL` guard: once nulled the row no
    // longer matches, so re-runs are no-ops.
    const { rows: convs } = await client.query<{ id: number }>(
      `UPDATE conversions
          SET user_id = NULL
        WHERE user_id IS NOT NULL
          AND user_id IN (SELECT user_id FROM users WHERE anonymized_at IS NOT NULL)
        RETURNING id`,
      []
    );
    summary.conversionsAnonymized = convs.length;

    // (6) push_subscriptions (NOVA-313) for already-anonymized users — null the
    // FCM device token (a device identifier) and stamp revoked_at (revoke, never
    // delete — §24.2). Mirrors the email_messages scrub (§4): scoped to
    // already-anonymized users, independent of this sweep's freshly-scrubbed
    // bookings. Idempotency + COALESCE semantics live with the SQL in the
    // repository (@novel/db pushSubscriptions).
    const pushSubs = await pushSubscriptions.anonymizeForAnonymizedUsers(client);
    summary.pushSubscriptionsAnonymized = pushSubs.length;

    // (7) push_messages (NOVA-313) queue rows for already-anonymized users —
    // scrub the rendered PII (title/body/deep_link may embed a first name) to
    // empty. Idempotent via the `title <> ''` guard (title is NOT NULL and
    // always populated at enqueue) — once scrubbed the row no longer matches.
    const { rows: pushMsgs } = await client.query<{ id: number }>(
      `UPDATE push_messages
          SET title = '', body = '', deep_link = ''
        WHERE user_id IN (SELECT user_id FROM users WHERE anonymized_at IS NOT NULL)
          AND title <> ''
        RETURNING id`,
      []
    );
    summary.pushMessagesAnonymized = pushMsgs.length;
  });

  return summary;
}
