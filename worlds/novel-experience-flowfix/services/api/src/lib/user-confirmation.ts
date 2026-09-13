/**
 * J5 (spec D5): user booking-confirmation email delivery.
 *
 * Shared by POST /admin/bookings/:id/send-confirmation (manual admin fallback)
 * and the partner-accept path of POST /partner/confirm (automatic on the
 * contacting → confirmed transition).
 *
 * Template-only (renderUserConfirmed), governed by assertOutboundAllowed, and
 * transport-respecting via the mailer: with MAIL_TRANSPORT=capture the render
 * lands in email_outbox (append-only) and no real email ever leaves the system
 * (hard rail §24.2). Real sends remain admin-configured (RESEND_API_KEY).
 *
 * Idempotent: skips when an email_outbox row for this booking + template
 * already exists, so the auto path and the manual admin button never
 * double-deliver.
 */
import { query } from "@novel/db";
import { assertOutboundAllowed } from "@novel/shared";
import { sendEmail } from "./mailer.js";
import { renderUserConfirmed } from "./marketing/email-templates.js";

export const USER_CONFIRMED_TEMPLATE_ID = "user_booking_confirmed_email";

/**
 * Renders + delivers the user confirmation email for a booking.
 * Returns true when a delivery was attempted, false when skipped
 * (already delivered per email_outbox, or the user has no email address).
 */
export async function deliverUserConfirmedEmail(bookingId: number): Promise<boolean> {
  // Idempotency guard (J5): email_outbox is the capture-transport sink; a row
  // here means this confirmation was already rendered + delivered once.
  const { rows: delivered } = await query<{ count: number }>(
    `SELECT count(*)::int AS count FROM email_outbox
      WHERE booking_id = $1 AND template_id = $2`,
    [bookingId, USER_CONFIRMED_TEMPLATE_ID],
  );
  if (Number(delivered[0]?.count ?? 0) > 0) return false;

  const { rows } = await query<{
    email: string | null;
    first_name: string | null;
    language: string;
    date: string;
  }>(
    `SELECT u.email, u.first_name, b.language, b.date
     FROM bookings b
     JOIN users u ON u.user_id = b.user_id
     WHERE b.booking_id = $1`,
    [bookingId],
  );

  const row = rows[0];
  if (!row?.email) return false;

  assertOutboundAllowed({
    trigger: "booking_confirmed",
    channel: "email",
    templateId: USER_CONFIRMED_TEMPLATE_ID,
  });

  const lang = (row.language === "en" ? "en" : "nl") as "nl" | "en";
  const content = renderUserConfirmed({
    lang,
    firstName: row.first_name,
    bookingDate: row.date,
  });

  await sendEmail({
    to: row.email,
    ...content,
    bookingId,
    templateId: USER_CONFIRMED_TEMPLATE_ID,
  });
  return true;
}
