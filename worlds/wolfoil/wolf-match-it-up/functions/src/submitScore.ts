import { onCall, HttpsError, type CallableRequest } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { randomBytes } from 'node:crypto';
import { decodeToken, encodeToken } from './hmac';
import { isClean } from './profanity';
import { hashIp, withinLimit } from './rateLimit';

const HMAC_SECRET = defineSecret('HMAC_SECRET');
const IP_HASH_SALT = defineSecret('IP_HASH_SALT');

const REGION = 'europe-west1';
const MIN_TIME_MS = 1500;
const MAX_TIME_MS = 22_000;
const ROUND_COUNT = 5;
const SESSION_MAX_AGE_MS = 5 * 60 * 1000;

// Below this many total plays we hide the percentile ("You're in the top X%")
// because a leaderboard of a handful of scores makes the number meaningless.
const MIN_PLAYS_FOR_PERCENTILE = 20;

interface SubmitInput {
  nickname: string;
  correctMatches: number;
  timeMs: number;
  bannerSet: string[];
  sessionToken: string;
  deviceId: string;
}

interface SubmitOutput {
  ok: true;
  entryId: string;
  rank: number;
  totalPlays: number;
  percentile: number | null;
  isBest: boolean;
}

export const getSession = onCall(
  { region: REGION, secrets: [HMAC_SECRET], cors: true },
  async () => {
    const startTimeMs = Date.now();
    const nonce = randomBytes(8).toString('hex');
    const sessionToken = encodeToken({ startTimeMs, nonce }, HMAC_SECRET.value());
    return { sessionToken, startTimeMs };
  },
);

export const submitScore = onCall<SubmitInput>(
  { region: REGION, secrets: [HMAC_SECRET, IP_HASH_SALT], cors: true },
  async (req: CallableRequest<SubmitInput>): Promise<SubmitOutput> => {
    const {
      nickname,
      correctMatches,
      timeMs,
      bannerSet,
      sessionToken,
      deviceId,
    } = req.data ?? ({} as SubmitInput);

    // Shape validation.
    if (
      typeof nickname !== 'string' ||
      typeof correctMatches !== 'number' ||
      typeof timeMs !== 'number' ||
      !Array.isArray(bannerSet) ||
      typeof sessionToken !== 'string' ||
      typeof deviceId !== 'string'
    ) {
      throw new HttpsError('invalid-argument', 'Bad payload shape.');
    }

    if (correctMatches < 0 || correctMatches > ROUND_COUNT) {
      throw new HttpsError('invalid-argument', 'correctMatches out of range.');
    }
    if (timeMs < MIN_TIME_MS || timeMs > MAX_TIME_MS) {
      throw new HttpsError('invalid-argument', 'timeMs out of range.');
    }
    if (bannerSet.length !== ROUND_COUNT) {
      throw new HttpsError('invalid-argument', 'bannerSet length wrong.');
    }
    if (!isClean(nickname)) {
      throw new HttpsError('invalid-argument', 'Nickname not allowed.');
    }
    // deviceId is a client-generated identifier — accept any non-empty, safe-ish
    // string. Firestore doc IDs cannot contain '/' and have a length cap.
    if (
      !/^[A-Za-z0-9_-]{8,64}$/.test(deviceId) &&
      !/^[0-9a-f-]{8,64}$/i.test(deviceId)
    ) {
      throw new HttpsError('invalid-argument', 'deviceId invalid.');
    }

    // HMAC session token check.
    const decoded = decodeToken(sessionToken, HMAC_SECRET.value());
    if (!decoded) {
      throw new HttpsError('permission-denied', 'Invalid session.');
    }
    const sessionAge = Date.now() - decoded.startTimeMs;
    if (sessionAge < 0 || sessionAge > SESSION_MAX_AGE_MS) {
      throw new HttpsError('permission-denied', 'Session expired.');
    }
    if (sessionAge < 800) {
      throw new HttpsError('permission-denied', 'Session too young.');
    }

    // Rate limit.
    const ip = (req.rawRequest?.ip ?? '0.0.0.0').toString();
    const ipHash = hashIp(ip, IP_HASH_SALT.value());
    if (!(await withinLimit(ipHash))) {
      throw new HttpsError('resource-exhausted', 'Slow down — try again later.');
    }

    // Device-based dedup: doc ID = deviceId, so a device only ever has one
    // entry. Merge policy: keep the best score (correctMatches DESC, timeMs
    // ASC) but always take the latest nickname.
    const db = getFirestore();
    const ref = db.collection('leaderboard').doc(deviceId);
    const existing = (await ref.get()).data() as
      | {
          correctMatches: number;
          timeMs: number;
          nickname?: string;
        }
      | undefined;

    const isBest =
      !existing ||
      correctMatches > existing.correctMatches ||
      (correctMatches === existing.correctMatches && timeMs < existing.timeMs);

    const now = Timestamp.now();
    if (isBest) {
      await ref.set(
        {
          nickname: nickname.trim(),
          deviceId,
          correctMatches,
          timeMs,
          bannerSet,
          ipHash,
          updatedAt: now,
          // createdAt is written once and never overwritten (rate limiter
          // reads it as first-seen-at for this device).
          ...(existing ? {} : { createdAt: now }),
        },
        { merge: true },
      );
    } else {
      await ref.update({ nickname: nickname.trim(), updatedAt: now });
    }

    // Use the best-known score for this device to compute the rank so the
    // player's shown position is stable across replays.
    const stored = isBest
      ? { correctMatches, timeMs }
      : { correctMatches: existing!.correctMatches, timeMs: existing!.timeMs };

    // Count of everyone with a strictly better score. Two queries:
    // (a) higher correctMatches, (b) same correctMatches AND lower timeMs.
    const col = db.collection('leaderboard');
    const [totalSnap, betterHigherSnap, betterSameSnap] = await Promise.all([
      col.count().get(),
      col.where('correctMatches', '>', stored.correctMatches).count().get(),
      col
        .where('correctMatches', '==', stored.correctMatches)
        .where('timeMs', '<', stored.timeMs)
        .count().get(),
    ]);

    const totalPlays = totalSnap.data().count;
    const better = betterHigherSnap.data().count + betterSameSnap.data().count;
    const rank = better + 1;
    const percentile =
      totalPlays >= MIN_PLAYS_FOR_PERCENTILE
        ? Math.max(1, Math.ceil((rank / totalPlays) * 100))
        : null;

    return { ok: true as const, entryId: deviceId, rank, totalPlays, percentile, isBest };
  },
);
