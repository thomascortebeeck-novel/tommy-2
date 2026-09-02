import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  type DocumentData,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { Background } from '../components/Background';
import { WolfLogo } from '../components/WolfLogo';
import { db, isFirebaseConfigured } from '../lib/firebase';
import type { LeaderboardEntry } from '../types';

export default function Leaderboard() {
  const location = useLocation();
  const highlightId = (location.state as { highlightId?: string } | null)?.highlightId;
  const [rows, setRows] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isFirebaseConfigured()) {
      setError('Backend not configured.');
      setLoading(false);
      return;
    }
    const q = query(
      collection(db(), 'leaderboard'),
      orderBy('correctMatches', 'desc'),
      orderBy('timeMs', 'asc'),
      limit(50),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const next: LeaderboardEntry[] = snap.docs.map(
          (d: QueryDocumentSnapshot<DocumentData>) => {
            const data = d.data();
            return {
              id: d.id,
              nickname: String(data.nickname ?? ''),
              correctMatches: Number(data.correctMatches ?? 0),
              timeMs: Number(data.timeMs ?? 0),
              bannerSet: Array.isArray(data.bannerSet) ? data.bannerSet : [],
              createdAt:
                typeof data.createdAt?.toMillis === 'function'
                  ? data.createdAt.toMillis()
                  : Number(data.createdAt ?? 0),
            };
          },
        );
        setRows(next);
        setError(null);
        setLoading(false);
      },
      (err) => {
        console.warn('[wolf] leaderboard snapshot error', err);
        setError('Could not load leaderboard.');
        setLoading(false);
      },
    );
    return unsub;
  }, []);

  return (
    <Background>
      <div className="flex h-full flex-col px-6 pb-8 pt-6">
        <div className="flex items-center justify-between">
          <Link to="/" className="text-sm text-white/60 hover:text-white">
            ← Home
          </Link>
          <WolfLogo className="h-7 w-auto opacity-80" />
        </div>

        <h1 className="mt-4 font-display text-5xl font-extrabold tracking-tight text-white">
          Leaderboard
        </h1>
        <p className="mt-1 text-sm text-white/60">
          Top 50 — most correct, fastest first.
        </p>

        <div className="mt-6 flex-1 space-y-1.5 overflow-y-auto">
          {loading && (
            <div className="py-8 text-center text-white/50">Loading…</div>
          )}
          {!loading && error && (
            <div className="rounded-lg border border-wolf-error/40 bg-wolf-error/10 px-3 py-3 text-center text-sm text-wolf-error">
              {error}
            </div>
          )}
          {!loading && !error && rows.length === 0 && (
            <div className="py-12 text-center text-white/60">
              No scores yet — be the first.
            </div>
          )}
          {rows.map((r, i) => {
            const isMe = r.id === highlightId;
            return (
              <div
                key={r.id ?? i}
                className={`flex items-center gap-3 rounded-xl px-3 py-3 ${
                  isMe
                    ? 'border-2 border-wolf-cyan bg-wolf-cyan/10'
                    : 'border border-white/10 bg-white/5'
                }`}
              >
                <div className="w-7 font-display text-xl text-white/70">
                  {i + 1}
                </div>
                <div className="flex-1 truncate text-base font-semibold text-white">
                  {r.nickname.toUpperCase()}
                </div>
                <div className="font-display text-lg font-bold text-white">
                  {r.correctMatches}/5
                </div>
                <div className="font-display text-sm text-white/60 tabular-nums">
                  {(r.timeMs / 1000).toFixed(1)}s
                </div>
              </div>
            );
          })}
        </div>

        <Link to="/nickname" className="btn-primary mt-4">
          PLAY
        </Link>
      </div>
    </Background>
  );
}
