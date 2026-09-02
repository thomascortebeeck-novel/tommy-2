import { motion } from 'framer-motion';
import type { Banner } from '../types';

interface Props {
  banner: Banner;
  dragActive?: boolean;
  flipped?: boolean;
  flipTone?: 'ok' | 'ko' | null;
}

export function BannerView({
  banner,
  dragActive = false,
  flipped = false,
  flipTone = null,
}: Props) {
  const showOk = flipped && flipTone === 'ok';
  const showKo = flipped && flipTone === 'ko';

  return (
    <motion.div
      key={banner.id}
      id="banner-drop-zone"
      initial={{ x: 80, opacity: 0, scale: 0.96 }}
      animate={{
        x: 0,
        opacity: 1,
        scale: dragActive ? 1.02 : 1,
        boxShadow: dragActive
          ? '0 0 0 3px rgba(0,183,255,0.85), 0 25px 50px -12px rgba(0,0,0,0.4)'
          : '0 25px 50px -12px rgba(0,0,0,0.4)',
      }}
      exit={{ x: -80, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 220, damping: 24 }}
      className="relative mx-auto mt-2 aspect-[3/4] max-h-[52dvh] w-auto max-w-[340px] md:max-w-[420px]"
      style={{ perspective: 1400 }}
    >
      <motion.div
        className="absolute inset-0 rounded-3xl border border-white/10 bg-wolf-dark shadow-2xl shadow-black/40"
        style={{ transformStyle: 'preserve-3d' }}
        animate={{ rotateY: flipped ? 180 : 0 }}
        transition={{ duration: 0.5, ease: [0.6, 0.05, 0.28, 1] }}
      >
        {/* FRONT ─ image + prompt, name hidden so the player must identify the part */}
        <div
          className="absolute inset-0 overflow-hidden rounded-3xl"
          style={{ backfaceVisibility: 'hidden' }}
        >
          <img
            src={banner.image}
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
            draggable={false}
          />
          <div className="absolute inset-x-0 top-0 flex justify-center pt-4">
            <div className="rounded-full bg-black/40 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.3em] text-wolf-cyan backdrop-blur-sm">
              What does it need?
            </div>
          </div>
        </div>

        {/* BACK ─ Wolf-styled reveal card (name at bottom) tinted by the verdict */}
        <div
          className="absolute inset-0 flex flex-col overflow-hidden rounded-3xl"
          style={{
            backfaceVisibility: 'hidden',
            transform: 'rotateY(180deg)',
          }}
        >
          {/* Verdict tint ─ full-surface teal or red overlay under the name */}
          <div
            className={`absolute inset-0 bg-[radial-gradient(circle_at_50%_35%,rgba(255,255,255,0.12),transparent_60%)] ${
              showOk
                ? 'bg-wolf-teal'
                : showKo
                  ? 'bg-wolf-error'
                  : 'bg-wolf-dark'
            }`}
          />

          {/* Big verdict icon (top third) */}
          <div className="relative flex flex-1 items-center justify-center">
            {showOk && (
              <motion.svg
                width="112" height="112" viewBox="0 0 24 24" fill="none"
                stroke="white" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"
                className="drop-shadow-[0_6px_18px_rgba(0,0,0,0.35)]"
                initial={{ scale: 0, rotate: -12 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 320, damping: 15, delay: 0.15 }}
              >
                <motion.polyline
                  points="4 12.5 10 18 20 6"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.3, delay: 0.28 }}
                />
              </motion.svg>
            )}
            {showKo && (
              <motion.svg
                width="112" height="112" viewBox="0 0 24 24" fill="none"
                stroke="white" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"
                className="drop-shadow-[0_6px_18px_rgba(0,0,0,0.35)]"
                initial={{ scale: 0, rotate: 15 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 320, damping: 15, delay: 0.15 }}
              >
                <motion.line
                  x1="6" y1="6" x2="18" y2="18"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.22, delay: 0.28 }}
                />
                <motion.line
                  x1="18" y1="6" x2="6" y2="18"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.22, delay: 0.4 }}
                />
              </motion.svg>
            )}
          </div>

          {/* Name at the bottom, matching the PDF back-card layout */}
          <div className="relative px-6 pb-8">
            <div className="text-center font-display text-4xl font-black leading-[1.05] tracking-tight text-white [text-wrap:balance]">
              {banner.label.toUpperCase()}
            </div>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
