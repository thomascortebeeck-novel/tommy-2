import { httpsCallable } from 'firebase/functions';
import { fns, isFirebaseConfigured } from './firebase';
import type { BannerId, SubmitScoreResult } from '../types';

export interface SessionResponse {
  sessionToken: string;
  startTimeMs: number;
}

export interface SubmitScorePayload {
  nickname: string;
  correctMatches: number;
  timeMs: number;
  bannerSet: BannerId[];
  sessionToken: string;
  deviceId: string;
}

const stubSession = (): SessionResponse => ({
  sessionToken: `dev-${Math.random().toString(36).slice(2)}`,
  startTimeMs: Date.now(),
});

export async function getSession(): Promise<SessionResponse> {
  if (!isFirebaseConfigured()) return stubSession();
  try {
    const fn = httpsCallable<unknown, SessionResponse>(fns(), 'getSession');
    const r = await fn();
    return r.data;
  } catch (e) {
    console.warn('[wolf] getSession failed, using stub session:', e);
    return stubSession();
  }
}

export async function submitScore(
  payload: SubmitScorePayload,
): Promise<SubmitScoreResult> {
  if (!isFirebaseConfigured() || payload.sessionToken.startsWith('dev-')) {
    console.warn('[wolf] submitScore in stub mode — score not persisted.');
    return {
      ok: true,
      entryId: 'dev-stub',
      rank: 1,
      totalPlays: 1,
      percentile: null,
      isBest: true,
      stub: true,
    };
  }
  const fn = httpsCallable<SubmitScorePayload, SubmitScoreResult>(
    fns(),
    'submitScore',
  );
  const r = await fn(payload);
  return r.data;
}
