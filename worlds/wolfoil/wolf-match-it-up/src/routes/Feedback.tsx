import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { addDoc, collection, Timestamp } from 'firebase/firestore';
import { Background } from '../components/Background';
import { WolfLogo } from '../components/WolfLogo';
import { db, isFirebaseConfigured } from '../lib/firebase';
import { getDeviceId } from '../lib/device';

const STARS = [1, 2, 3, 4, 5] as const;

export default function Feedback() {
  const navigate = useNavigate();
  const [rating, setRating] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const displayed = hover ?? rating ?? 0;

  const submit = async () => {
    if (!rating) return;
    setError(null);
    setSubmitting(true);
    try {
      if (isFirebaseConfigured()) {
        const deviceId = getDeviceId();
        await addDoc(collection(db(), 'feedback'), {
          deviceId,
          leaderboardId: deviceId,
          fun: rating,
          createdAt: Timestamp.now(),
        });
      } else {
        console.info('[wolf] feedback (stub):', rating);
      }
      navigate('/leaderboard');
    } catch (e) {
      console.warn('[wolf] feedback write failed', e);
      setError("Couldn't save your rating. Try again or skip.");
      setSubmitting(false);
    }
  };

  return (
    <Background>
      <div className="flex h-full flex-col px-6 pb-6 pt-6">
        <div className="flex items-center justify-between">
          <Link to="/" className="text-sm text-white/60 hover:text-white">
            ← Home
          </Link>
          <WolfLogo className="h-7 w-auto opacity-80" />
          <button
            onClick={() => navigate('/leaderboard')}
            className="text-sm text-white/60 hover:text-white"
          >
            Skip
          </button>
        </div>

        <div className="flex flex-1 flex-col items-center justify-center gap-8 pb-8">
          <div className="text-center">
            <p className="text-[10px] uppercase tracking-[0.3em] text-wolf-cyan">
              Quick one for us
            </p>
            <h1 className="mt-3 max-w-[300px] font-display text-3xl font-black leading-tight text-white">
              How much fun was the game?
            </h1>
          </div>

          <div
            className="flex gap-2"
            onPointerLeave={() => setHover(null)}
          >
            {STARS.map((n) => {
              const on = n <= displayed;
              return (
                <motion.button
                  key={n}
                  type="button"
                  onPointerEnter={() => setHover(n)}
                  onClick={() => setRating(n)}
                  aria-label={`Rate ${n} out of 5`}
                  whileTap={{ scale: 0.9 }}
                  className="cursor-pointer p-1"
                >
                  <svg
                    width="52" height="52" viewBox="0 0 24 24"
                    fill={on ? 'currentColor' : 'none'}
                    stroke="currentColor" strokeWidth="1.4"
                    strokeLinecap="round" strokeLinejoin="round"
                    className={
                      on
                        ? 'text-wolf-cyan drop-shadow-[0_4px_16px_rgba(0,183,255,0.4)]'
                        : 'text-white/25'
                    }
                  >
                    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                  </svg>
                </motion.button>
              );
            })}
          </div>

          <div className="h-5 text-sm text-white/60">
            {displayed > 0 &&
              ['Not for me', 'Meh', 'Decent', 'Fun!', 'Loved it!'][displayed - 1]}
          </div>

          {error && <p className="text-sm text-wolf-error">{error}</p>}
        </div>

        <div className="flex flex-col gap-2">
          <button
            onClick={submit}
            disabled={!rating || submitting}
            className="btn-primary"
          >
            {submitting ? 'Sending…' : 'SUBMIT'}
          </button>
          <button
            onClick={() => navigate('/leaderboard')}
            className="btn-secondary"
          >
            Skip
          </button>
        </div>
      </div>
    </Background>
  );
}
