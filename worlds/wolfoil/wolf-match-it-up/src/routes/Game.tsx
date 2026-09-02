import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import { Background } from '../components/Background';
import { TopBar } from '../components/TopBar';
import { Timer } from '../components/Timer';
import { BannerView } from '../components/BannerView';
import { BottleRow } from '../components/BottleRow';
import { isCorrectMatch } from '../lib/matching';
import { ROUND_COUNT, ROUND_DURATION_MS } from '../lib/game';
import { useGame, usePlayer } from '../lib/store';
import { getSession } from '../lib/api';
import { WolfLogo } from '../components/WolfLogo';
import type { BottleId } from '../types';

// How long the correct/wrong verdict overlay stays on top of the banner
// before we advance to the next round.
const FEEDBACK_MS = 500;

export default function Game() {
  const navigate = useNavigate();
  const nickname = usePlayer((s) => s.nickname);
  const banners = useGame((s) => s.banners);
  const roundBottles = useGame((s) => s.roundBottles);
  const currentRound = useGame((s) => s.currentRound);
  const answers = useGame((s) => s.answers);
  const startedAt = useGame((s) => s.startedAt);
  const start = useGame((s) => s.start);
  const answer = useGame((s) => s.answer);
  const back = useGame((s) => s.back);
  const endNow = useGame((s) => s.endNow);
  const setSessionToken = useGame((s) => s.setSessionToken);
  const [dragActive, setDragActive] = useState(false);
  const [feedback, setFeedback] = useState<{ correct: boolean } | null>(null);
  const feedbackTimer = useRef<number | null>(null);

  // Guard: redirect to nickname if missing.
  useEffect(() => {
    if (!nickname) navigate('/nickname', { replace: true });
  }, [nickname, navigate]);

  // Always start a fresh game on mount + fetch a session token.
  useEffect(() => {
    start();
    getSession()
      .then((s) => setSessionToken(s.sessionToken))
      .catch((e) => console.warn('[wolf] getSession failed', e));
    return () => {
      if (feedbackTimer.current) window.clearTimeout(feedbackTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finished = currentRound >= ROUND_COUNT;
  const banner = banners[currentRound];

  useEffect(() => {
    if (!finished || !startedAt) return;
    endNow('completed');
    const t = window.setTimeout(() => navigate('/result'), 280);
    return () => window.clearTimeout(t);
  }, [finished, startedAt, endNow, navigate]);

  const handleExpire = () => {
    endNow('timeout');
    navigate('/result');
  };

  // Intercept the drop: show the correct/wrong overlay for FEEDBACK_MS ms,
  // then commit the answer to the store (which advances the round).
  const handlePick = (bottleId: BottleId) => {
    if (feedback || !banner) return;
    const isCorrect = isCorrectMatch(banner.id, bottleId);
    setFeedback({ correct: isCorrect });
    feedbackTimer.current = window.setTimeout(() => {
      setFeedback(null);
      answer(bottleId);
      feedbackTimer.current = null;
    }, FEEDBACK_MS);
  };

  if (!startedAt) {
    return (
      <Background>
        <div className="flex flex-1 items-center justify-center text-white/60">
          Loading…
        </div>
      </Background>
    );
  }

  return (
    <Background>
      <div className="flex justify-center pt-3">
        <WolfLogo className="h-6 w-auto opacity-70" />
      </div>
      <TopBar
        onBack={currentRound > 0 && !finished && !feedback ? back : undefined}
        round={`${Math.min(currentRound + 1, ROUND_COUNT)}/${ROUND_COUNT}`}
        timer={
          <Timer
            startedAt={startedAt}
            durationMs={ROUND_DURATION_MS}
            onExpire={handleExpire}
          />
        }
      />

      <div className="relative flex flex-1 flex-col">
        <AnimatePresence mode="wait">
          {!finished && banner && (
            <BannerView
              key={banner.id}
              banner={banner}
              dragActive={dragActive}
              flipped={!!feedback}
              flipTone={feedback ? (feedback.correct ? 'ok' : 'ko') : null}
            />
          )}
        </AnimatePresence>

        {!finished && banner && (
          <>
            <p className="mt-1 text-center text-[10px] uppercase tracking-[0.25em] text-white/50">
              Drag a bottle onto the part
            </p>
            <BottleRow
              bottles={roundBottles[currentRound] ?? []}
              selected={answers[currentRound]}
              disabled={!!feedback}
              onPick={handlePick}
              onDragStateChange={setDragActive}
            />
          </>
        )}

        {finished && (
          <div className="flex flex-1 flex-col items-center justify-center px-6 pb-8">
            <div className="font-display text-3xl font-extrabold text-wolf-cyan">
              Locking it in…
            </div>
          </div>
        )}
      </div>
    </Background>
  );
}
