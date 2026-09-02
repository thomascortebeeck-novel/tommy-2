/**
 * HeroIntro — above-the-fold hero.
 * Mobile:  full-bleed background image (Dex Camera style) — heroImage fills
 *          100dvh, headline + CTAs float on a bottom gradient overlay.
 * Desktop: text left / BookCoverSwiper right (1fr 1fr grid), unchanged.
 */
import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { BookCoverSwiper } from './BookCoverSwiper';
const heroImage = '/hero_image.png';

const BLUE  = '#b3d5f6';
const INK   = '#1a1a2e';
const NAV_H = 80;

interface Props { onWatchVideo: () => void; }

export const HeroIntro: React.FC<Props> = ({ onWatchVideo }) => {
  const { t }    = useTranslation();
  const navigate = useNavigate();

  const [isMobile, setIsMobile] = useState(false);
  const [isDark,   setIsDark]   = useState(
    () => document.documentElement.classList.contains('dark'),
  );

  useEffect(() => {
    const obs = new MutationObserver(() =>
      setIsDark(document.documentElement.classList.contains('dark')),
    );
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)');
    setIsMobile(mq.matches);
    const h = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  }, []);

  const fg     = isDark ? '#fffef2'               : INK;
  const fgMute = isDark ? 'rgba(255,254,242,.75)' : 'rgba(26,26,46,.72)';
  const fgThin = isDark ? 'rgba(255,254,242,.10)' : 'rgba(26,26,46,.10)';
  const sectionBg = isDark ? '#0c0c18' : 'hsl(var(--background))';

  const UB = (w = 700): React.CSSProperties => ({
    fontFamily: "'Urbanist', system-ui, -apple-system, sans-serif",
    fontWeight: w,
  });

  // ── Headline lines ───────────────────────────────────────────────────────
  // Mobile: 3 lines stacked, white on dark image
  // Desktop: 2 lines, themed colours
  const headlineSzMobile  = 'clamp(30px, 8.5vw, 44px)';
  const headlineSzDesktop = 'clamp(30px, 3.4vw, 54px)';

  const MobileHeadline = () => (
    <div style={{ marginBottom: 22 }}>
      <div style={{ ...UB(900), fontSize: 'clamp(34px,9.6vw,50px)', lineHeight: 1.0, color: INK, letterSpacing: '-0.02em' }}>
        Be the star of
      </div>
      <div style={{ ...UB(900), fontSize: 'clamp(34px,9.6vw,50px)', lineHeight: 1.0, color: INK, letterSpacing: '-0.02em', marginBottom: 10 }}>
        your own story
      </div>
      <div style={{
        fontFamily: "'Schoolbell', cursive",
        fontSize: 'clamp(26px,7.4vw,40px)',
        lineHeight: 1.2,
        color: '#4a7fc1',
      }}>
        together with your little hero
      </div>
    </div>
  );

  const DesktopHeadline = () => (
    <div style={{ marginBottom: 22 }}>
      <div style={{ ...UB(700), fontSize: headlineSzDesktop, lineHeight: 1.06, color: fg }}>
        Be the star of your own story
      </div>
      <div style={{
        fontFamily: "'Schoolbell', cursive",
        fontWeight: 400,
        fontSize: headlineSzDesktop,
        lineHeight: 1.22,
        color: BLUE,
      }}>
        together with your little hero
      </div>
    </div>
  );

  // ── CTA ──────────────────────────────────────────────────────────────────
  const CTAs = ({ light: _light }: { light?: boolean }) => (
    <div>
      <button
        onClick={() => navigate('/auth/signup')}
        onMouseEnter={e => (e.currentTarget.style.transform = 'translateY(-2px)')}
        onMouseLeave={e => (e.currentTarget.style.transform = 'translateY(0)')}
        style={{
          ...UB(),
          fontSize: 15,
          padding: '13px 28px',
          borderRadius: 12,
          background: BLUE,
          color: INK,
          border: 'none',
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          boxShadow: '0 8px 28px -6px rgba(179,213,246,.65)',
          transition: 'transform .2s',
        }}>
        Create your first story
      </button>
    </div>
  );

  // ── Mobile: full-bleed ───────────────────────────────────────────────────
  if (isMobile) {
    return (
      <section
        aria-label="Welcome to KidsNovel"
        style={{
          position: 'relative',
          height: '100dvh',
          overflow: 'hidden',
          background: '#0c0c18',
        }}
      >
        {/* Full-bleed background image */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            backgroundImage: `url(${heroImage})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center 62%',
          }}
        />

        {/* Bottom gradient — warm yellow brand fade, text readable without obscuring the image */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            background: 'linear-gradient(to top, rgba(251,242,166,0.97) 0%, rgba(251,242,166,0.85) 26%, rgba(253,248,220,0.40) 54%, transparent 78%)',
            pointerEvents: 'none',
          }}
        />

        {/* Text + CTA — anchored to bottom */}
        <div
          style={{
            position: 'absolute',
            bottom: 0,
            left: 0,
            right: 0,
            padding: '0 28px 48px',
          }}
        >
          <MobileHeadline />
          <CTAs light />
        </div>
      </section>
    );
  }

  // ── Desktop: 2-column grid ───────────────────────────────────────────────
  return (
    <section
      aria-label="Welcome to KidsNovel"
      style={{
        minHeight: '100dvh',
        background: sectionBg,
        display: 'flex',
        alignItems: 'center',
        overflow: 'hidden',
      }}
    >
      <div style={{
        width: '100%',
        maxWidth: 1200,
        margin: '0 auto',
        padding: `${NAV_H + 32}px 32px 60px`,
        boxSizing: 'border-box',
      }}>
        <div style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 56,
          alignItems: 'center',
        }}>
          {/* Left: text */}
          <div>
            <DesktopHeadline />
            <CTAs />
          </div>

          {/* Right: swipeable book covers */}
          <div>
            <BookCoverSwiper />
          </div>
        </div>
      </div>
    </section>
  );
};
