import { createHash } from 'node:crypto';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';

export const RATE_LIMIT_PER_HOUR = 10;
const ONE_HOUR_MS = 60 * 60 * 1000;

export function hashIp(ip: string, salt: string): string {
  return createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 32);
}

export async function withinLimit(ipHash: string): Promise<boolean> {
  const db = getFirestore();
  const cutoff = Timestamp.fromMillis(Date.now() - ONE_HOUR_MS);
  const snap = await db
    .collection('leaderboard')
    .where('ipHash', '==', ipHash)
    .where('createdAt', '>', cutoff)
    .limit(RATE_LIMIT_PER_HOUR + 1)
    .get();
  return snap.size < RATE_LIMIT_PER_HOUR;
}
