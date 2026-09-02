/**
 * HeroStepsScrollContainer — Variant B (A/B comparison).
 * Aceternity-style container scroll animation:
 * - Tilts from rotateX(22°) to flat as it enters the viewport
 * - Inside: full-bleed background image crossfades per step
 * - Step content sits in a frosted-glass bottom panel (bottom-sheet style)
 * - Ghost step counter in top-right corner
 */
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';

import img2 from '@/assets/hero/video-image-2.png';
import img3 from '@/assets/hero/video-image-3.png';
import img5 from '@/assets/hero/video-image-5.png';

const BLUE   = '#b3d5f6';
const YELLOW = '#fbf2a6';
const INK    = '#1a1a2e';
const IMGS   = [img2, img3, img5];
const N      = 3;

interface Field {
  label: string;
  chips?: { text: string; color: 'blue' | 'yellow' | 'lavender' }[];
  value?: string;
}

interface Step {
  eyebrow: string;
  headline: string;
  highlight: string;
  body: string;
  fields: Field[];
  cta?: boolean;
}

const STEPS: Step[] = [
  {
    eyebrow: 'For every kid',
    headline: 'A story built',
    highlight: 'for your child.',
    body: 'Pick an age, a language, and a theme they love. Every combination creates something new, made only for them.',
    fields: [
      { label: 'Age', chips: [{ text: '2–3', color: 'lavender' }, { text: '4–5', color: 'blue' }, { text: '6–7', color: 'lavender' }, { text: '8–10', color: 'lavender' }] },
      { label: 'Language', chips: [{ text: 'EN', color: 'blue' }, { text: 'FR', color: 'lavender' }, { text: 'NL', color: 'lavender' }] },
      { label: 'Theme', chips: [{ text: '🦁 Zoo', color: 'blue' }, { text: '🚀 Space', color: 'yellow' }, { text: '🏴‍☠️ Pirates', color: 'lavender' }] },
    ],
  },
  {
    eyebrow: 'Their own hero story',
    headline: 'Upload a photo.',
    highlight: 'Watch them become the hero.',
    body: "Your child isn't just in the story — they're the star. Upload a photo and the illustrations match their face.",
    fields: [
      { label: 'Hero name', value: 'Julie' },
      { label: 'Art style', chips: [{ text: 'Pixar-like', color: 'blue' }, { text: 'Watercolour', color: 'lavender' }, { text: '2D Storybook', color: 'yellow' }] },
      { label: 'Setting', chips: [{ text: '🏡 Home', color: 'blue' }, { text: '🌊 Beach', color: 'yellow' }, { text: '🌌 Space', color: 'yellow' }] },
    ],
  },
  {
    eyebrow: 'Every day and night',
    headline: 'Ready tonight.',
    highlight: 'Theirs forever.',
    body: 'Your book is in the app before bedtime. Read on any device, or order a printed copy to keep forever.',
    fields: [],
    cta: true,
  },
];

const chipColor = (c: 'blue' | 'yellow' | 'lavender') =>
  ({ background: c === 'blue' ? BLUE : c === 'yellow' ? YELLOW : '#e2ddf7', color: INK });

const UB = (w = 700): React.CSSProperties => ({
  fontFamily: "'Urbanist', system-ui, sans-serif",
  fontWeight: w,
});

const SB: React.CSSProperties = {
  fontFamily: "'Schoolbell', cursive",
  color: BLUE,
  lineHeight: 1.3,
};

export const HeroStepsScrollContainer: React.FC = () => {
  const navigate   = useNavigate();
  const sectionRef = useRef<HTMLDivElement>(null);

  const [scrollPct, setScrollPct] = useState(0);
  const [step,      setStep]      = useState(0);
  const [isMobile,  setIsMobile]  = useState(false);
  const [isDark,    setIsDark]    = useState(() => document.documentElement.classList.contains('dark'));

  const touchX = useRef<number | null>(null);

  useEffect(() => {
    const obs = new MutationObserver(() => setIsDark(document.documentElement.classList.contains('dark')));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 900px)');
    setIsMobile(mq.matches);
    const h = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  }, []);

  useEffect(() => {
    const onScroll = () => {
      const el = sectionRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vh   = window.innerHeight;
      const raw  = 1 - (rect.top / (vh * 0.8));
      setScrollPct(Math.max(0, Math.min(1, raw)));
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const go = useCallback((target: number) => {
    setStep(Math.max(0, Math.min(N - 1, target)));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(step + 1);
      if (e.key === 'ArrowLeft')  go(step - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step, go]);

  // Scroll-driven 3D tilt
  const rotateX = 22 * (1 - scrollPct);
  const scale   = 0.80 + 0.20 * scrollPct;
  const opacity = 0.25 + 0.75 * scrollPct;

  const fg     = isDark ? '#fffef2'                : INK;
  const fgMute = isDark ? 'rgba(255,254,242,0.80)' : 'rgba(26,26,46,0.76)';
  const fgSoft = isDark ? 'rgba(255,254,242,0.52)' : 'rgba(26,26,46,0.50)';
  const sectionBg = isDark ? '#08080f' : 'hsl(var(--background))';

  // Glass panel background: dark overlay for legibility over the image
  const glassBg = 'rgba(8, 8, 20, 0.72)';
  const glassBorder = 'rgba(255,255,255,0.12)';
  const fgGlass = '#fffef2';
  const fgGlassMute = 'rgba(255,254,242,0.78)';
  const fgGlassSoft = 'rgba(255,254,242,0.50)';
  const fgGlassThin = 'rgba(255,255,255,0.12)';

  const fieldSt: React.CSSProperties = {
    ...UB(500), fontSize: 12,
    background: 'rgba(255,255,255,0.08)',
    border: '1px solid rgba(255,255,255,0.14)',
    borderRadius: 10, padding: '8px 12px', marginBottom: 6, color: fgGlass,
    backdropFilter: 'blur(4px)',
  };
  const fieldLabelSt: React.CSSProperties = {
    ...UB(600), fontSize: 9, letterSpacing: '0.14em', textTransform: 'uppercase',
    color: fgGlassSoft, display: 'block', marginBottom: 5,
  };

  // Card dimensions
  const cardH = isMobile ? 'min(92vw, 520px)' : 460;
  const cardW = isMobile ? '100%' : '100%';

  // Bottom sheet height: ~52% of card
  const sheetH = isMobile ? '56%' : '52%';

  const renderStep = (s: Step, i: number) => (
    <div key={i} style={{
      position: 'absolute', inset: 0,
      padding: isMobile ? '20px 20px 20px' : '22px 28px 24px',
      boxSizing: 'border-box',
      display: 'flex', flexDirection: 'column',
      opacity: i === step ? 1 : 0,
      transform: i === step
        ? 'translateX(0)'
        : i < step ? 'translateX(-28px)' : 'translateX(28px)',
      transition: 'opacity 0.4s ease, transform 0.4s cubic-bezier(0.34,1.26,0.64,1)',
      pointerEvents: i === step ? 'auto' : 'none',
      zIndex: i === step ? 2 : 1,
    }}>
      {/* Eyebrow */}
      <div style={{ ...UB(600), fontSize: 9, letterSpacing: '0.20em', textTransform: 'uppercase', color: BLUE, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10 }}>
        <span style={{ width: 5, height: 5, borderRadius: '50%', background: BLUE, boxShadow: '0 0 7px rgba(179,213,246,0.9)', display: 'inline-block' }} />
        {s.eyebrow}
      </div>

      {/* Headline */}
      <h3 style={{ ...UB(800), fontSize: isMobile ? 'clamp(18px,5.5vw,26px)' : 'clamp(18px,2.2vw,28px)', lineHeight: 1.08, color: fgGlass, margin: '0 0 8px' }}>
        {s.headline} <span style={{ ...SB, color: BLUE }}>{s.highlight}</span>
      </h3>

      {/* Body */}
      <p style={{ ...UB(400), fontSize: isMobile ? 12 : 13, color: fgGlassMute, lineHeight: 1.58, marginBottom: 10, maxWidth: '36ch' }}>
        {s.body}
      </p>

      {/* Fields */}
      <div style={{ flex: 1, overflow: 'hidden' }}>
        {s.fields.map((f, j) => (
          <div key={j} style={{ ...fieldSt, ...(j === s.fields.length - 1 ? { marginBottom: 0 } : {}) }}>
            <span style={fieldLabelSt}>{f.label}</span>
            {f.value && <span style={{ ...UB(500), color: fgGlass }}>{f.value}</span>}
            {f.chips && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                {f.chips.map((c) => (
                  <span key={c.text} style={{ ...UB(600), fontSize: 10, padding: '3px 8px', borderRadius: 9999, ...chipColor(c.color) }}>
                    {c.text}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}

        {/* CTA — last step */}
        {s.cta && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
            <button
              onClick={() => navigate('/auth/signup')}
              style={{ ...UB(), fontSize: 13, padding: '10px 18px', borderRadius: 10, background: BLUE, color: INK, border: 'none', cursor: 'pointer', boxShadow: '0 6px 18px -4px rgba(179,213,246,.55)' }}>
              Create your first book
            </button>
            <button
              onClick={() => navigate('/auth/signup')}
              style={{ ...UB(), fontSize: 13, padding: '10px 18px', borderRadius: 10, background: 'rgba(255,255,255,0.10)', color: fgGlass, border: '1px solid rgba(255,255,255,0.20)', cursor: 'pointer', backdropFilter: 'blur(6px)' }}>
              See example books
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <section
      ref={sectionRef}
      style={{
        background: sectionBg,
        padding: isMobile ? '60px 16px 80px' : '80px 32px 100px',
        overflow: 'hidden',
      }}
    >
      {/* Section header */}
      <div style={{ textAlign: 'center', marginBottom: isMobile ? 36 : 52, position: 'relative', zIndex: 1 }}>
        <div style={{ ...UB(600), fontSize: 10, letterSpacing: '0.22em', textTransform: 'uppercase', color: BLUE, marginBottom: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <span style={{ width: 6, height: 6, borderRadius: '50%', background: BLUE, display: 'inline-block' }} />
          How it works
        </div>
        <h2 style={{ ...UB(800), fontSize: isMobile ? 'clamp(22px,6.5vw,34px)' : 'clamp(22px,2.8vw,42px)', color: fg, margin: 0, lineHeight: 1.1 }}>
          Three steps.{' '}
          <span style={{ ...SB, color: BLUE }}>A story they'll never forget.</span>
        </h2>
      </div>

      {/* Perspective wrapper */}
      <div style={{
        perspective: '1400px',
        perspectiveOrigin: '50% 8%',
        display: 'flex',
        justifyContent: 'center',
      }}>
        {/* Tilting card */}
        <div
          onTouchStart={e => { touchX.current = e.touches[0].clientX; }}
          onTouchEnd={e => {
            if (touchX.current === null) return;
            const dx = e.changedTouches[0].clientX - touchX.current;
            if (Math.abs(dx) > 44) go(dx < 0 ? step + 1 : step - 1);
            touchX.current = null;
          }}
          style={{
            width: cardW,
            maxWidth: isMobile ? 'min(92vw, 440px)' : 820,
            height: cardH,
            transform: `rotateX(${rotateX}deg) scale(${scale})`,
            opacity,
            transformOrigin: 'center bottom',
            willChange: 'transform, opacity',
            position: 'relative',
            borderRadius: isMobile ? 22 : 28,
            overflow: 'hidden',
            boxShadow: '0 40px 100px -20px rgba(26,26,46,0.50), 0 0 0 1px rgba(255,255,255,0.07)',
          }}
        >
          {/* ── Background images — full card fill, crossfade per step ── */}
          {IMGS.map((src, i) => (
            <div key={i} aria-hidden="true" style={{
              position: 'absolute', inset: 0, zIndex: 0,
              backgroundImage: `url(${src})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center 20%',
              opacity: i === step ? 1 : 0,
              transition: 'opacity 0.9s ease-in-out',
            }} />
          ))}

          {/* ── Top gradient: darkens the top so ghost number is readable ── */}
          <div aria-hidden="true" style={{
            position: 'absolute', inset: 0, zIndex: 1,
            background: 'linear-gradient(180deg, rgba(8,8,20,0.45) 0%, transparent 42%, rgba(8,8,20,0.15) 100%)',
            pointerEvents: 'none',
          }} />

          {/* ── Ghost step counter (top-right) ── */}
          <div aria-hidden="true" style={{
            position: 'absolute', top: 20, right: 24, zIndex: 2,
            ...UB(800), fontSize: isMobile ? 72 : 88, lineHeight: 1,
            color: 'rgba(255,255,255,0.15)',
            fontVariantNumeric: 'tabular-nums',
            letterSpacing: '-0.04em',
            pointerEvents: 'none',
          }}>
            0{step + 1}
          </div>

          {/* ── Frosted-glass bottom sheet ── */}
          <div style={{
            position: 'absolute',
            bottom: 0, left: 0, right: 0,
            height: sheetH,
            zIndex: 3,
            background: glassBg,
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            borderTop: `1px solid ${glassBorder}`,
          }}>
            {STEPS.map((s, i) => renderStep(s, i))}
          </div>

          {/* ── Progress dots (bottom-right corner of sheet) ── */}
          <div style={{
            position: 'absolute', bottom: 18, right: 18, zIndex: 4,
            display: 'flex', gap: 6,
          }}>
            {STEPS.map((_, i) => (
              <button key={i} onClick={() => go(i)}
                style={{
                  width: i === step ? 20 : 6, height: 6, borderRadius: 999, padding: 0, border: 'none', cursor: 'pointer',
                  background: i === step ? BLUE : 'rgba(255,255,255,0.30)',
                  boxShadow: i === step ? '0 0 6px rgba(179,213,246,0.8)' : 'none',
                  transition: 'all 0.3s cubic-bezier(0.34,1.26,0.64,1)',
                }}
              />
            ))}
          </div>

          {/* ── Left/right nav arrows (center of image area) ── */}
          {[{ dir: 'prev', x: 16 }, { dir: 'next', x: -16 }].map(({ dir, x }) => {
            const disabled = dir === 'prev' ? step === 0 : step === N - 1;
            return (
              <button key={dir}
                onClick={() => go(dir === 'prev' ? step - 1 : step + 1)}
                disabled={disabled}
                aria-label={dir === 'prev' ? 'Previous step' : 'Next step'}
                style={{
                  position: 'absolute',
                  top: `calc(50% - ${isMobile ? 0 : 4}%)`,
                  [dir === 'prev' ? 'left' : 'right']: 14,
                  transform: 'translateY(-50%)',
                  zIndex: 4,
                  width: 36, height: 36, borderRadius: '50%', padding: 0,
                  border: '1.5px solid rgba(255,255,255,0.28)',
                  background: 'rgba(0,0,0,0.28)',
                  backdropFilter: 'blur(8px)',
                  cursor: disabled ? 'default' : 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  color: disabled ? 'rgba(255,255,255,0.22)' : '#fff',
                  opacity: disabled ? 0.35 : 1,
                  transition: 'opacity 0.2s, background 0.2s',
                }}
                onMouseEnter={e => { if (!disabled) e.currentTarget.style.background = 'rgba(0,0,0,0.50)'; }}
                onMouseLeave={e => { e.currentTarget.style.background = 'rgba(0,0,0,0.28)'; }}
              >
                {dir === 'prev' ? <ChevronLeft size={15} /> : <ChevronRight size={15} />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Step dots below card */}
      <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginTop: 22 }}>
        {STEPS.map((_, i) => (
          <button key={i} onClick={() => go(i)}
            style={{
              width: i === step ? 24 : 8, height: 8, borderRadius: 999, padding: 0, border: 'none', cursor: 'pointer',
              background: i === step ? BLUE : isDark ? 'rgba(255,255,255,0.22)' : 'rgba(26,26,46,0.18)',
              boxShadow: i === step ? '0 0 8px rgba(179,213,246,0.7)' : 'none',
              transition: 'all 0.35s cubic-bezier(0.34,1.26,0.64,1)',
            }}
          />
        ))}
      </div>

      {/* A/B label */}
      <p style={{
        textAlign: 'center', marginTop: 28,
        ...UB(600), fontSize: 9, letterSpacing: '0.18em', textTransform: 'uppercase',
        color: isDark ? 'rgba(255,255,255,0.20)' : 'rgba(26,26,46,0.22)',
      }}>
        Variant B — container scroll
      </p>
    </section>
  );
};
