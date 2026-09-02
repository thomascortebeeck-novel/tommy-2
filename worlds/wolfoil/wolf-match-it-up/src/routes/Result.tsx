import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Background } from '../components/Background';
import { WolfLogo } from '../components/WolfLogo';
import { MedalBadge } from '../components/MedalBadge';
import { BoothPrompt } from '../components/BoothPrompt';
import { useGame, usePlayer } from '../lib/store';
import { MATCHES } from '../lib/matching';
import { score } from '../lib/game';
import { submitScore } from '../lib/api';
import { getDeviceId } from '../lib/device';
import { medalFor, type SubmitScoreResult } from '../types';

async function waitForSessionToken(timeoutMs = 4000): Promise<string | null> {
  const existing = useGame.getState().sessionToken;
  if (existing) return existing;
  return new Promise((resolve) => {
    const t = window.setTimeout(() => {
      unsub();
      resolve(useGame.getState().sessionToken);
    }, timeoutMs);
    const unsub = useGame.subscribe((s, prev) => {
      if (s.sessionToken && s.sessionToken !== prev.sessionToken) {
        window.clearTimeout(t);
        unsub();
        resolve(s.sessionToken);
      }
    });
  });
}

export default function Result() {
  const navigate = useNavigate();
  const nickname = usePlayer((s) => s.nickname);
  const banners = useGame((s) => s.banners);
  const answers = useGame((s) => s.answers);
  const startedAt = useGame((s) => s.startedAt);
  const endedAt = useGame((s) => s.endedAt);
  const reset = useGame((s) => s.reset);

  const [state, setState] = useState<'submitting' | 'ready' | 'error'>('submitting');
  const [err, setErr] = useState<string | null>(null);
  const [submitResult, setSubmitResult] = useState<SubmitScoreResult | null>(null);

  useEffect(() => {
    if (!banners.length) navigate('/', { replace: true });
  }, [banners.length, navigate]);

  const result = useMemo(
    () => score(banners, answers, MATCHES),
    [banners, answers],
  );

  const timeMs = startedAt && endedAt ? Math.max(0, endedAt - startedAt) : 0;
  const medal = medalFor(result.correct);

  // Auto-submit on mount.
  useEffect(() => {
    if (!banners.length) return;
    let cancelled = false;
    (async () => {
      try {
        const token = await waitForSessionToken();
        if (!token) {
          if (!cancelled) {
            setErr('Could not reach the leaderboard. Try Play again.');
            setState('error');
          }
          return;
        }
        const r = await submitScore({
          nickname,
          correctMatches: result.correct,
          timeMs,
          bannerSet: banners.map((b) => b.id),
          sessionToken: token,
          deviceId: getDeviceId(),
        });
        if (!cancelled) {
          setSubmitResult(r);
          setState('ready');
        }
      } catch (e) {
        if (!cancelled) {
          setErr(e instanceof Error ? e.message : 'Submit failed.');
          setState('error');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onAgain = () => {
    reset();
    navigate('/game');
  };

  return (
    <Background>
      <div className="flex h-full flex-col px-6 pb-6 pt-6">
        <div className="flex justify-center">
          <WolfLogo className="h-7 w-auto opacity-80" />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto pt-4 scrollbar-hide">
          <div className="text-center text-xs uppercase tracking-[0.3em] text-white/60">
            {nickname || 'Player'}
          </div>

          <div className="mt-4 flex flex-col items-center gap-3">
            {medal && <MedalBadge medal={medal} />}
            {!medal && (
              <div className="rounded-full border border-white/20 bg-white/5 px-4 py-2 text-sm font-semibold uppercase tracking-widest text-white/70">
                Try again
              </div>
            )}
            <motion.div
              initial={{ scale: 0.85, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 220, damping: 18, delay: 0.15 }}
              className="mt-1 font-display text-7xl font-black leading-none text-white"
            >
              {result.correct}/{banners.length}
            </motion.div>
            <div className="font-display text-lg font-bold tracking-widest text-wolf-cyan">
              in {(timeMs / 1000).toFixed(1)}s
            </div>

            {/* Percentile line */}
            <div className="h-6 text-sm text-white/70">
              {state === 'submitting' && <span>Ranking your play…</span>}
              {state === 'ready' && submitResult?.percentile !== null && submitResult && (
                <motion.span
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.35 }}
                >
                  You're in the <span className="font-bold text-wolf-cyan">top {submitResult.percentile}%</span>
                </motion.span>
              )}
              {state === 'ready' && submitResult?.percentile === null && (
                <motion.span
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.35 }}
                  className="text-wolf-cyan"
                >
                  Rank #{submitResult.rank} — be the first crowd!
                </motion.span>
              )}
              {state === 'error' && (
                <span className="text-wolf-error">{err}</span>
              )}
            </div>
          </div>

          {medal && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.55 }}
              className="mt-6"
            >
              <BoothPrompt />
            </motion.div>
          )}

          {/* Per-round breakdown */}
          <div className="mt-6 space-y-1.5">
            {banners.map((b, i) => {
              const ans = answers[i];
              const targetIds = MATCHES[b.id];
              const ok = ans != null && targetIds.includes(ans);
              return (
                <motion.div
                  key={b.id}
                  initial={{ opacity: 0, x: -12 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.6 + 0.05 * i }}
                  className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-3"
                >
                  <img
                    src={b.image}
                    alt=""
                    className="h-10 w-10 rounded-md object-cover"
                  />
                  <div className="flex-1 truncate text-sm font-semibold text-white">
                    {b.label}
                  </div>
                  <span
                    aria-hidden
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                      ok
                        ? 'bg-wolf-teal/20 text-wolf-teal'
                        : 'bg-wolf-error/20 text-wolf-error'
                    }`}
                  >
                    {ok ? '✓' : '✕'}
                  </span>
                </motion.div>
              );
            })}
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-2">
          <button onClick={onAgain} className="btn-primary">
            PLAY AGAIN
          </button>
          <Link to="/leaderboard" className="btn-secondary text-center">
            View leaderboard
          </Link>
          <div className="flex items-center justify-center gap-4 pt-1 text-xs text-white/40">
            <Link to="/" className="hover:text-white/70">
              Home
            </Link>
            <span aria-hidden>·</span>
            <Link to="/feedback" className="hover:text-wolf-cyan">
              Rate this game
            </Link>
          </div>
        </div>
      </div>
    </Background>
  );
}
