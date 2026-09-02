import type { ReactNode } from 'react';

interface Props {
  onBack?: () => void;
  round: string;
  timer: ReactNode;
}

export function TopBar({ onBack, round, timer }: Props) {
  return (
    <div className="flex items-start justify-between px-5 pt-5">
      <button
        onClick={onBack}
        disabled={!onBack}
        aria-label="Back"
        className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition active:scale-90 disabled:opacity-30"
      >
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
          <path
            d="M12.5 4L6.5 10L12.5 16"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {timer}

      <div className="rounded-full bg-white/10 px-3 py-1.5 font-display text-base tracking-widest text-white">
        {round}
      </div>
    </div>
  );
}
