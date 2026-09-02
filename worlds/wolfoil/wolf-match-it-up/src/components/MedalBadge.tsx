import { motion } from 'framer-motion';
import type { Medal } from '../types';

interface Props {
  medal: Medal;
  size?: 'lg' | 'md';
}

const CONFIG = {
  gold: {
    label: 'Gold',
    ring: 'from-yellow-200 via-yellow-400 to-amber-600',
    inner: 'bg-gradient-to-br from-yellow-300 to-amber-500',
    text: 'text-amber-900',
    glow: 'shadow-[0_10px_40px_rgba(251,191,36,0.45)]',
  },
  silver: {
    label: 'Silver',
    ring: 'from-slate-200 via-slate-400 to-slate-500',
    inner: 'bg-gradient-to-br from-slate-200 to-slate-400',
    text: 'text-slate-800',
    glow: 'shadow-[0_10px_40px_rgba(148,163,184,0.4)]',
  },
  bronze: {
    label: 'Bronze',
    ring: 'from-orange-300 via-orange-500 to-orange-700',
    inner: 'bg-gradient-to-br from-orange-300 to-orange-500',
    text: 'text-orange-950',
    glow: 'shadow-[0_10px_40px_rgba(234,88,12,0.4)]',
  },
} as const;

export function MedalBadge({ medal, size = 'lg' }: Props) {
  if (!medal) return null;
  const c = CONFIG[medal];
  const dim = size === 'lg' ? 'h-24 w-24 text-3xl' : 'h-16 w-16 text-xl';

  return (
    <motion.div
      initial={{ scale: 0.4, rotate: -20, opacity: 0 }}
      animate={{ scale: 1, rotate: 0, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 260, damping: 14, delay: 0.1 }}
      className={`relative flex items-center justify-center rounded-full bg-gradient-to-br p-[3px] ${c.ring} ${c.glow} ${dim}`}
    >
      <div
        className={`flex h-full w-full items-center justify-center rounded-full font-display font-black tracking-wider ${c.inner} ${c.text}`}
      >
        {c.label.toUpperCase()}
      </div>
    </motion.div>
  );
}
