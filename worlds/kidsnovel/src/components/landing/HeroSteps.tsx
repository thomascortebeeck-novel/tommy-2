/**
 * HeroSteps — Variant A.
 * 3 steps as a full-viewport horizontal carousel.
 * Background images crossfade per step; content panel slides left/right.
 * Touch swipe + keyboard arrow navigation included.
 */
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import img2 from '@/assets/hero/video-image-2.png';
import img3 from '@/assets/hero/video-image-3.png';
import img5 from '@/assets/hero/video-image-5.png';

const BLUE   = '#b3d5f6';
const YELLOW = '#fbf2a6';
const INK    = '#1a1a2e';
const IMGS   = [img2, img3, img5];
const N      = 3;

interface Step {
  eyebrow: string;
  headline: string;
  highlight: string;
  body: string;
  fields: { label: string; chips?: { text: string; color: 'blue' | 'yellow' | 'lavender' }[]; value?: string }[];
  cta?: boolean;
}

const STEPS: Step[] = [
  {
    eyebrow: 'For every kid',
    headline: 'A story built',
    highlight: 'for your child.',
    body: 'Pick an age, a language, and a theme they love — from zoo adventures to space missions. Every combination creates something new, made only for them.',
    fields: [
      { label: 'Age', chips: [{ text: '2–3', color: 'lavender' }, { text: '4–5', color: 'blue' }, { text: '6–7', color: 'lavender' }, { text: '8–10', color: 'lavender' }] },
      { label: 'Language', chips: [{ text: 'EN', color: 'blue' }, { text: 'FR', color: 'lavender' }, { text: 'NL', color: 'lavender' }, { text: 'ES', color: 'lavender' }, { text: 'DE', color: 'lavender' }] },
      { label: 'Theme', chips: [{ text: '🦁 Zoo adventure', color: 'blue' }, { text: '🚀 Space', color: 'yellow' }, { text: '🏴‍☠️ Pirates', color: 'lavender' }, { text: '🦄 Fantasy', color: 'blue' }] },
    ],
  },
  {
    eyebrow: 'Their own hero story',
    headline: 'Upload a photo.',
    highlight: 'Watch them become the hero.',
    body: "Your child isn't just in the story — they're the star. Upload a photo, name the characters, and the illustrations match their face.",
    fields: [
      { label: 'Hero name', value: 'Julie' },
      { label: 'Art style', chips: [{ text: 'Pixar-like', color: 'blue' }, { text: 'Watercolour', color: 'lavender' }, { text: '2D Storybook', color: 'yellow' }, { text: 'Anime', color: 'lavender' }] },
      { label: 'Setting', chips: [{ text: '🏡 Our home', color: 'blue' }, { text: '🌊 The beach', color: 'yellow' }, { text: '🌌 Outer space', color: 'yellow' }] },
    ],
  },
  {
    eyebrow: 'Every day and night',
    headline: 'Ready tonight.',
    highlight: 'Theirs forever.',
    body: 'Your book is in the app before bedtime. Read it on any device, or order a printed copy to put on the shelf and keep forever.',
    fields: [],
    cta: true,
  },
];

export const HeroSteps: React.FC = () => {
  const navigate  = useNavigate();
  const { t }     = useTranslation();

  const [step,     setStep]     = useState(0);
  const [isMobile, setIsMobile] = useState(false);
  const [isDark,   setIsDark]   = useState(() => document.documentElement.classList.contains('dark'));

  // Touch swipe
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

  // ── Style tokens ────────────────────────────────────────────────────────
  const fg     = isDark ? '#fffef2'                : INK;
  const fgMute = isDark ? 'rgba(255,254,242,0.75)' : 'rgba(26,26,46,0.72)';
  const fgSoft = isDark ? 'rgba(255,254,242,0.50)' : 'rgba(26,26,46,0.48)';
  const fgThin = isDark ? 'rgba(255,254,242,0.12)' : 'rgba(26,26,46,0.12)';
  const glassHi = isDark ? 'rgba(255,254,242,0.06)' : 'rgba(26,26,46,0.04)';

  const desktopGradH = isDark
    ? 'linear-gradient(90deg,rgba(12,12,24,.96) 0%,rgba(12,12,24,.90) 26%,rgba(12,12,24,.65) 50%,rgba(12,12,24,.22) 70%,rgba(12,12,24,0) 100%)'
    : 'linear-gradient(90deg,rgba(255,254,242,1.0) 0%,rgba(255,254,242,.98) 28%,rgba(255,254,242,.78) 52%,rgba(255,254,242,.25) 72%,rgba(255,254,242,0) 100%)';
  const desktopGradV = isDark
    ? 'linear-gradient(180deg,rgba(12,12,24,.70) 0%,rgba(12,12,24,0) 22%),linear-gradient(0deg,rgba(12,12,24,.55) 0%,rgba(12,12,24,0) 25%)'
    : 'linear-gradient(180deg,rgba(255,254,242,.85) 0%,rgba(255,254,242,0) 22%),linear-gradient(0deg,rgba(255,254,242,.60) 0%,rgba(255,254,242,0) 25%)';
  const mobileGrad = isDark
    ? 'linear-gradient(to bottom,rgba(12,12,24,1) 0%,rgba(12,12,24,.6) 25%,rgba(12,12,24,.2) 60%,transparent 100%)'
    : 'linear-gradient(to bottom,hsl(var(--background)) 0%,hsl(var(--background)/.6) 25%,hsl(var(--background)/.2) 60%,transparent 100%)';

  const UB = (w = 700): React.CSSProperties => ({ fontFamily: "'Urbanist', system-ui, sans-serif", fontWeight: w });
  const SB: React.CSSProperties = { fontFamily: "'Schoolbell', cursive", color: BLUE, lineHeight: 1.35 };

  const chipColor = (c: 'blue' | 'yellow' | 'lavender') =>
    ({ background: c === 'blue' ? BLUE : c === 'yellow' ? YELLOW : '#e2ddf7', color: INK });

  const fieldSt: React.CSSProperties = {
    ...UB(500), fontSize: 14,
    background: glassHi, border: `1px solid ${fgThin}`,
    borderRadius: 12, padding: '11px 15px', marginBottom: 8, color: fg,
    backdropFilter: 'blur(6px)',
  };
  const fieldLabel: React.CSSProperties = {
    ...UB(600), fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase',
    color: fgSoft, display: 'block', marginBottom: 7,
  };

  // ── Render a single step's text content ─────────────────────────────────
  const renderStepContent = (s: Step, i: number) => (
    <div
      key={i}
      style={{
        position: 'absolute', inset: 0,
        display: 'flex', alignItems: 'flex-start',
        paddingTop: isMobile ? 'max(88px, 20dvh)' : '15dvh',
        paddingLeft: isMobile ? 24 : 'clamp(28px, 6vw, 88px)',
        paddingRight: isMobile ? 24 : 0,
        boxSizing: 'border-box',
        opacity: i === step ? 1 : 0,
        transform: i === step
          ? 'translateX(0px)'
          : i < step
          ? 'translateX(-48px)'
          : 'translateX(48px)',
        transition: 'opacity 0.45s ease, transform 0.45s cubic-bezier(0.34, 1.26, 0.64, 1)',
        pointerEvents: i === step ? 'auto' : 'none',
        zIndex: i === step ? 2 : 1,
      }}
    >
      <div style={{ maxWidth: isMobile ? '100%' : 500, width: '100%' }}>
        {/* Eyebrow */}
        <div style={{ ...UB(600), fontSize: 11, letterSpacing: '0.22em', textTransform: 'uppercase', color: BLUE, display: 'flex', alignItems: 'center', gap: 8, marginBottom: 18 }}>
          <span style={{ width: 7, height: 7, borderRadius: '50%', background: BLUE, boxShadow: '0 0 12px rgba(179,213,246,0.8)', display: 'inline-block' }} />
          {s.eyebrow}
        </div>

        {/* Headline */}
        <h2 style={{ ...UB(), fontSize: isMobile ? 'clamp(26px, 7vw, 38px)' : 'clamp(28px, 3vw, 48px)', lineHeight: 1.08, color: fg, margin: '0 0 4px' }}>
          {s.headline} <span style={SB}>{s.highlight}</span>
        </h2>

        {/* Body */}
        <p style={{ ...UB(400), fontSize: isMobile ? 14 : 17, color: fgMute, maxWidth: 420, marginBottom: 20, lineHeight: 1.6 }}>
          {s.body}
        </p>

        {/* Fields */}
        {s.fields.map((f, j) => (
          <div key={j} style={{ ...fieldSt, ...(j === s.fields.length - 1 ? { marginBottom: 0 } : {}) }}>
            <span style={fieldLabel}>{f.label}</span>
            {f.value && <span style={{ ...UB(500) }}>{f.value}</span>}
            {f.chips && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {f.chips.map((c) => (
                  <span key={c.text} style={{ ...UB(600), fontSize: 12, padding: '4px 11px', borderRadius: 9999, ...chipColor(c.color) }}>
                    {c.text}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}

        {/* CTA (last step) */}
        {s.cta && (
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 20 }}>
            <button
              onClick={() => navigate('/auth/signup')}
              onMouseEnter={e => (e.currentTarget.style.transform = 'translateY(-2px)')}
              onMouseLeave={e => (e.currentTarget.style.transform = 'translateY(0)')}
              style={{ ...UB(), fontSize: 14, padding: '12px 22px', borderRadius: 12, background: BLUE, color: INK, border: 'none', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8, boxShadow: '0 8px 24px -6px rgba(179,213,246,.55)', transition: 'transform .2s' }}>
              Create your first book
            </button>
            <button
              onClick={() => navigate('/auth/signup')}
              style={{ ...UB(), fontSize: 14, padding: '12px 22px', borderRadius: 12, background: 'transparent', color: fg, border: `1px solid ${fgThin}`, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              See example books
            </button>
          </div>
        )}
      </div>
    </div>
  );

  // ── Nav arrow button ─────────────────────────────────────────────────────
  const NavBtn = ({ dir }: { dir: 'prev' | 'next' }) => {
    const disabled = dir === 'prev' ? step === 0 : step === N - 1;
    return (
      <button
        onClick={() => go(dir === 'prev' ? step - 1 : step + 1)}
        disabled={disabled}
        aria-label={dir === 'prev' ? 'Previous step' : 'Next step'}
        style={{
          position: 'absolute',
          top: '50%',
          [dir === 'prev' ? 'left' : 'right']: isMobile ? 12 : 24,
          transform: 'translateY(-50%)',
          zIndex: 10,
          width: 44, height: 44,
          borderRadius: '50%',
          background: disabled ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.18)',
          backdropFilter: 'blur(8px)',
          border: '1px solid rgba(255,255,255,0.22)',
          cursor: disabled ? 'default' : 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: disabled ? 'rgba(255,255,255,0.25)' : '#fff',
          transition: 'background 0.2s, opacity 0.2s',
          opacity: disabled ? 0.35 : 1,
        }}
      >
        {dir === 'prev' ? <ChevronLeft size={20} /> : <ChevronRight size={20} />}
      </button>
    );
  };

  return (
    <div
      style={{ position: 'relative', height: '100dvh', overflow: 'hidden', background: isDark ? '#0c0c18' : 'hsl(var(--background))' }}
      onTouchStart={e => { touchX.current = e.touches[0].clientX; }}
      onTouchEnd={e => {
        if (touchX.current === null) return;
        const dx = e.changedTouches[0].clientX - touchX.current;
        if (Math.abs(dx) > 50) go(dx < 0 ? step + 1 : step - 1);
        touchX.current = null;
      }}
    >
      {/* Background images — crossfade */}
      {IMGS.map((src, i) => (
        <div key={i} aria-hidden="true" style={{
          position: 'absolute', inset: 0, zIndex: 0,
          backgroundImage: `url(${src})`,
          backgroundSize: isMobile ? '100% auto' : 'cover',
          backgroundPosition: isMobile ? 'center bottom' : 'center center',
          backgroundRepeat: 'no-repeat',
          opacity: i === step ? 1 : 0,
          transition: 'opacity 0.9s ease-in-out',
        }} />
      ))}

      {/* Gradient overlays */}
      {isMobile ? (
        <div aria-hidden="true" style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 'calc(100vw * 9 / 16)', zIndex: 1, background: mobileGrad, pointerEvents: 'none' }} />
      ) : (
        <>
          <div aria-hidden="true" style={{ position: 'absolute', inset: 0, zIndex: 1, background: desktopGradH, pointerEvents: 'none' }} />
          <div aria-hidden="true" style={{ position: 'absolute', inset: 0, zIndex: 1, background: desktopGradV, pointerEvents: 'none' }} />
        </>
      )}

      {/* Radial glow */}
      <div aria-hidden="true" style={{ position: 'absolute', top: -160, left: -160, width: 600, height: 600, zIndex: 0, background: 'radial-gradient(circle,rgba(179,213,246,0.18) 0%,rgba(179,213,246,0) 65%)', pointerEvents: 'none' }} />

      {/* Step content panels */}
      <div style={{ position: 'absolute', inset: 0, zIndex: 3 }}>
        {STEPS.map((s, i) => renderStepContent(s, i))}
      </div>

      {/* Nav arrows */}
      <div style={{ zIndex: 10, position: 'absolute', inset: 0, pointerEvents: 'none' }}>
        <div style={{ pointerEvents: 'auto' }}>
          <NavBtn dir="prev" />
          <NavBtn dir="next" />
        </div>
      </div>

      {/* Progress dots */}
      <div style={{
        position: 'absolute', bottom: 32, left: '50%', transform: 'translateX(-50%)',
        zIndex: 10, display: 'flex', gap: 10,
      }}>
        {STEPS.map((_, i) => (
          <button
            key={i}
            onClick={() => go(i)}
            aria-label={`Go to step ${i + 1}`}
            style={{
              width: i === step ? 28 : 8, height: 8, borderRadius: 999, padding: 0, border: 'none', cursor: 'pointer',
              background: i === step ? BLUE : 'rgba(255,255,255,0.35)',
              boxShadow: i === step ? '0 0 8px rgba(179,213,246,0.7)' : 'none',
              transition: 'all 0.35s cubic-bezier(0.34, 1.26, 0.64, 1)',
            }}
          />
        ))}
      </div>

      {/* Scroll / swipe hint */}
      <p style={{
        position: 'absolute', bottom: 32, right: isMobile ? 16 : 32, zIndex: 10,
        ...{ fontFamily: "'Urbanist', system-ui, sans-serif", fontWeight: 600 },
        fontSize: 10, letterSpacing: '0.18em', textTransform: 'uppercase',
        color: 'rgba(255,255,255,0.32)', pointerEvents: 'none',
        opacity: step === N - 1 ? 0 : 1, transition: 'opacity 0.4s',
      }}>
        {isMobile ? 'Swipe →' : 'Press →'}
      </p>
    </div>
  );
};
