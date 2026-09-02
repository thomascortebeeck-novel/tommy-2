import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Background } from '../components/Background';
import { WolfLogo } from '../components/WolfLogo';
import { usePlayer } from '../lib/store';

const NICK_RE = /^[A-Za-z0-9 ]{2,20}$/;

export default function Nickname() {
  const navigate = useNavigate();
  const stored = usePlayer((s) => s.nickname);
  const setNickname = usePlayer((s) => s.setNickname);
  const [value, setValue] = useState(stored);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const v = value.trim();
    if (!NICK_RE.test(v)) {
      setError('2–20 letters, numbers or spaces only.');
      return;
    }
    setNickname(v);
    navigate('/how-to-play');
  };

  return (
    <Background>
      <div className="flex h-full flex-col px-6 pb-8 pt-6">
        <div className="flex items-center justify-between">
          <Link to="/" className="text-sm text-white/60 hover:text-white">
            ← Back
          </Link>
          <WolfLogo className="h-7 w-auto opacity-80" />
        </div>

        <div className="mt-12 flex-1">
          <h1 className="font-display text-5xl font-extrabold tracking-tight text-white">
            Who's playing?
          </h1>
          <p className="mt-3 text-base text-white/70">
            Enter your name to claim your spot on the leaderboard.
          </p>

          <form onSubmit={onSubmit} className="mt-10">
            <input
              autoFocus
              maxLength={20}
              className="input-wolf"
              placeholder="e.g. THOMAS"
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                setError(null);
              }}
              spellCheck={false}
              autoComplete="off"
            />
            {error && (
              <p className="mt-2 text-sm text-wolf-error">{error}</p>
            )}
            <button
              type="submit"
              className="btn-primary mt-8"
              disabled={value.trim().length < 2}
            >
              LET'S GO
            </button>
          </form>
        </div>
      </div>
    </Background>
  );
}
