import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';

interface Props {
  startedAt: number;
  durationMs?: number;
  onExpire: () => void;
}

export function Timer({ startedAt, durationMs = 20_000, onExpire }: Props) {
  const [remainingMs, setRemainingMs] = useState(durationMs);
  const expiredRef = useRef(false);
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;

  useEffect(() => {
    expiredRef.current = false;
    let raf = 0;
    const tick = () => {
      const remaining = Math.max(0, durationMs - (Date.now() - startedAt));
      setRemainingMs(remaining);
      if (remaining <= 0) {
        if (!expiredRef.current) {
          expiredRef.current = true;
          onExpireRef.current();
        }
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [startedAt, durationMs]);

  const seconds = Math.ceil(remainingMs / 1000);
  const pct = (remainingMs / durationMs) * 100;
  const danger = remainingMs <= 5_000;
  const warn = remainingMs <= 10_000;

  return (
    <div className="flex flex-col items-center">
      <motion.div
        animate={
          danger
            ? { scale: [1, 1.12, 1] }
            : warn
              ? { scale: [1, 1.05, 1] }
              : { scale: 1 }
        }
        transition={
          danger
            ? { duration: 0.6, repeat: Infinity }
            : warn
              ? { duration: 1.0, repeat: Infinity }
              : { duration: 0 }
        }
        className={`font-display text-3xl font-extrabold tabular-nums leading-none ${
          danger ? 'text-wolf-error' : warn ? 'text-amber-300' : 'text-wolf-cyan'
        }`}
      >
        {seconds}s
      </motion.div>
      <div className="mt-1 h-1 w-16 overflow-hidden rounded-full bg-white/15">
        <div
          className={`h-full transition-[width,background] duration-100 ${
            danger ? 'bg-wolf-error' : warn ? 'bg-amber-300' : 'bg-wolf-cyan'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
