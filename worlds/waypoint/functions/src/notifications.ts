/**
 * Booking reminder: scheduled job that runs daily and sends a push notification
 * 1 week before a trip if not everything has been booked yet (waypoint overrides).
 * Respects config/notifications.bookingReminderEnabled.
 */

import {onSchedule} from "firebase-functions/v2/scheduler";
import {getFirestore, Timestamp} from "firebase-admin/firestore";
import {getMessaging} from "firebase-admin/messaging";

const db = getFirestore();
const TRIPS = "trips";
const WAYPOINT_OVERRIDES = "waypoint_overrides";
const CONFIG_NOTIFICATIONS = "config/notifications";
const USERS = "users";

/** Read config/notifications.bookingReminderEnabled (default true). */
async function isBookingReminderEnabled(): Promise<boolean> {
  const snap = await db.doc(CONFIG_NOTIFICATIONS).get();
  const data = snap.data();
  if (data == null) return true;
  return (data.bookingReminderEnabled as boolean) !== false;
}

/** Trips with start_date in the window [today+7d 00:00, today+8d 00:00). */
function getSevenDaysFromNowRange(): { start: Timestamp; end: Timestamp } {
  const now = new Date();
  const start = new Date(now);
  start.setUTCDate(start.getUTCDate() + 7);
  start.setUTCHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);
  return {
    start: Timestamp.fromDate(start),
    end: Timestamp.fromDate(end),
  };
}

/** For a trip, count overrides with status set and with status === 'booked'. */
async function getBookingCounts(tripId: string): Promise<{ total: number; booked: number }> {
  const snap = await db.collection(TRIPS).doc(tripId).collection(WAYPOINT_OVERRIDES).get();
  let total = 0;
  let booked = 0;
  for (const doc of snap.docs) {
    const status = doc.data().status;
    if (status != null && String(status).trim() !== "") {
      total += 1;
      if (String(status).trim() === "booked") booked += 1;
    }
  }
  return { total, booked };
}

/** Get FCM tokens for user IDs (owner + member_ids). Tokens from users/{userId}.fcm_token. */
async function getFcmTokensForUserIds(userIds: string[]): Promise<string[]> {
  const tokens: string[] = [];
  const unique = [...new Set(userIds)];
  for (const uid of unique) {
    const userSnap = await db.collection(USERS).doc(uid).get();
    const token = userSnap.data()?.fcm_token;
    if (token && typeof token === "string" && token.length > 0) {
      tokens.push(token);
    }
  }
  return tokens;
}

/**
 * Scheduled function: runs daily at 09:00 UTC.
 * Finds trips starting in 7 days; for each trip with waypoint overrides where not all are booked,
 * sends a push notification to trip members (if booking reminder is enabled in config).
 */
export const sendBookingReminders = onSchedule(
  {
    schedule: "0 9 * * *", // Every day at 09:00 UTC
    region: "us-central1",
    timeZone: "UTC",
  },
  async () => {
    const enabled = await isBookingReminderEnabled();
    if (!enabled) {
      console.log("[bookingReminder] Disabled in config, skipping");
      return;
    }

    const { start, end } = getSevenDaysFromNowRange();
    const tripsSnap = await db
      .collection(TRIPS)
      .where("start_date", ">=", start)
      .where("start_date", "<", end)
      .get();

    if (tripsSnap.empty) {
      console.log("[bookingReminder] No trips starting in 7 days");
      return;
    }

    const messaging = getMessaging();
    let sent = 0;

    for (const tripDoc of tripsSnap.docs) {
      const tripId = tripDoc.id;
      const data = tripDoc.data();
      const title = (data.title as string) || "Your trip";
      const ownerId = data.owner_id as string | undefined;
      const memberIds = (data.member_ids as string[] | undefined) ?? [];
      const userIds = ownerId ? [ownerId, ...memberIds] : [...memberIds];
      if (userIds.length === 0) continue;

      const { total, booked } = await getBookingCounts(tripId);
      if (total === 0 || booked >= total) continue;

      const tokens = await getFcmTokensForUserIds(userIds);
      if (tokens.length === 0) {
        console.log("[bookingReminder] No FCM tokens for trip", tripId);
        continue;
      }

      const message = {
        notification: {
          title: "Booking reminder",
          body: `${title} starts in 1 week. Some waypoints are not yet booked.`,
        },
        data: {
          type: "booking_reminder",
          trip_id: tripId,
        },
        tokens,
      };

      try {
        const response = await messaging.sendEachForMulticast(message);
        if (response.successCount > 0) sent += response.successCount;
        if (response.failureCount > 0) {
          console.warn("[bookingReminder] Partial failure for trip", tripId, response.responses);
        }
      } catch (e) {
        console.error("[bookingReminder] Send failed for trip", tripId, e);
      }
    }

    console.log("[bookingReminder] Done. Trips checked:", tripsSnap.size, "notifications sent:", sent);
  }
);
