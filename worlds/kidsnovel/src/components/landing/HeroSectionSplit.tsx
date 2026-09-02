/**
 * HeroSectionSplit — split-panel hero with sticky-scroll step transitions.
 *
 * Desktop (>768 px):
 *   Centered max-width container → CSS Grid 1fr 1fr, 56px gap, align-items center.
 *   Text cell: position:relative + minHeight 440 px for absolute step overlays.
 *   Image cell: width 100%, aspect-ratio 4/3, rounded card.
 *
 * Mobile (≤768 px):
 *   Flex-column: text area (fixed height) stacked above image (flex:1).
 *   overflow:hidden on both areas prevents overflow/overlap.
 */
import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Smartphone, Download } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import img2 from '@/assets/hero/video-image-2.png';
import img3 from '@/assets/hero/video-image-3.png';
import img5 from '@/assets/hero/video-image-5.png';

// Intro step lives in HeroIntro — this component handles Steps 1–3 only.
const IMGS      = [img2, img3, img5];
const STEP_COUNT = 3;
const MOBILE_BP  = 768;   // px — matches the desktop/mobile switch
const BLUE       = '#b3d5f6';
const INK        = '#1a1a2e';
const NAV_H      = 80;    // px — height of the sticky header
const MAX_W      = 1200;  // px — max-width of the centered container

// onWatchVideo no longer needed here — intro CTA is in HeroIntro.
// eslint-disable-next-line @typescript-eslint/no-empty-interface
interface Props {}

export const HeroSectionSplit: React.FC<Props> = () => {
  const { t }    = useTranslation();
  const navigate = useNavigate();

  const containerRef = useRef<HTMLDivElement>(null);
  const [step,     setStep]     = useState(0);
  const [isMobile, setIsMobile] = useState(false);
  const [isDark,   setIsDark]   = useState(
    () => document.documentElement.classList.contains('dark'),
  );

  // Dark-mode detection
  useEffect(() => {
    const obs = new MutationObserver(() =>
      setIsDark(document.documentElement.classList.contains('dark')),
    );
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  // Responsive breakpoint
  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${MOBILE_BP}px)`);
    setIsMobile(mq.matches);
    const h = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  }, []);

  // Sticky-scroll → step index
  useEffect(() => {
    const onScroll = () => {
      const el = containerRef.current;
      if (!el) return;
      const top        = el.getBoundingClientRect().top + window.scrollY;
      const scrolled   = Math.max(0, window.scrollY - top);
      const scrollable = el.offsetHeight - window.innerHeight;
      const progress   = scrollable > 0 ? Math.min(1, scrolled / scrollable) : 0;
      setStep(Math.min(STEP_COUNT - 1, Math.floor(progress * STEP_COUNT)));
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // ── Colour tokens ────────────────────────────────────────────────────────
  const fg      = isDark ? '#fffef2'               : INK;
  const fgMute  = isDark ? 'rgba(255,254,242,.75)' : 'rgba(26,26,46,.72)';
  const fgSoft  = isDark ? 'rgba(255,254,242,.50)' : 'rgba(26,26,46,.48)';
  const fgThin  = isDark ? 'rgba(255,254,242,.10)' : 'rgba(26,26,46,.10)';
  const glassHi = isDark ? 'rgba(255,254,242,.05)' : 'rgba(26,26,46,.03)';
  const sectionBg = isDark ? '#0c0c18' : 'hsl(var(--background))';
  const pageBg    = isDark ? INK        : 'hsl(var(--background))';

  // ── Style helpers ────────────────────────────────────────────────────────
  const UB = (w = 700): React.CSSProperties => ({
    fontFamily: "'Urbanist', system-ui, -apple-system, sans-serif",
    fontWeight: w,
  });
  const SB: React.CSSProperties = {
    fontFamily: "'Schoolbell', cursive",
    fontWeight: 400,
    color: BLUE,
    lineHeight: 1.35,
    display: 'inline-block',
    paddingBottom: '0.25em',
  };
  const eyebrowSt: React.CSSProperties = {
    ...UB(600),
    fontSize: 11,
    letterSpacing: '0.22em',
    textTransform: 'uppercase',
    color: BLUE,
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  };
  const dot: React.CSSProperties = {
    width: 7, height: 7, borderRadius: '50%',
    background: BLUE,
    boxShadow: '0 0 12px rgba(179,213,246,.8)',
    flexShrink: 0,
    display: 'inline-block',
  };
  const h1St: React.CSSProperties = {
    ...UB(),
    fontSize: isMobile ? 'clamp(24px, 6.5vw, 36px)' : 'clamp(28px, 2.8vw, 44px)',
    lineHeight: 1.1,
    color: fg,
    margin: '0 0 12px',
  };
  const h2St: React.CSSProperties = {
    ...UB(),
    fontSize: isMobile ? 'clamp(20px, 5.5vw, 30px)' : 'clamp(24px, 2.4vw, 38px)',
    lineHeight: 1.1,
    color: fg,
    margin: '0 0 10px',
  };
  const ledeSt: React.CSSProperties = {
    ...UB(400),
    fontSize: isMobile ? 13 : 15,
    color: fgMute,
    maxWidth: '60ch',
    marginBottom: isMobile ? 14 : 18,
    lineHeight: 1.6,
  };
  const btnPrimary: React.CSSProperties = {
    ...UB(),
    fontSize: 14,
    padding: '10px 18px',
    borderRadius: 12,
    background: BLUE,
    color: INK,
    border: 'none',
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    boxShadow: '0 8px 24px -6px rgba(179,213,246,.55)',
    transition: 'transform .2s',
    flexShrink: 0,
  };
  const btnGhost: React.CSSProperties = {
    ...UB(),
    fontSize: 14,
    padding: '10px 18px',
    borderRadius: 12,
    background: 'transparent',
    color: fg,
    border: `1.5px solid ${fgThin}`,
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    transition: 'background .2s, border-color .2s',
    flexShrink: 0,
  };
  const fieldSt: React.CSSProperties = {
    ...UB(500),
    fontSize: 13,
    display: 'block',
    background: glassHi,
    border: `1px solid ${fgThin}`,
    borderRadius: 10,
    padding: '9px 12px',
    marginBottom: 7,
    color: fg,
    boxSizing: 'border-box',
  };
  const chipSt = (c: 'blue' | 'yellow' | 'lavender'): React.CSSProperties => ({
    ...UB(600),
    fontSize: 12,
    padding: '4px 10px',
    borderRadius: 9999,
    background: c === 'blue' ? BLUE : c === 'yellow' ? '#fbf2a6' : '#e2ddf7',
    color: INK,
  });
  const fieldLabel: React.CSSProperties = {
    ...UB(600),
    fontSize: 10,
    letterSpacing: '0.12em',
    textTransform: 'uppercase',
    color: fgSoft,
    display: 'block',
    marginBottom: 6,
  };

  // ── Step overlay — fills text cell; pure opacity+translateY transition ───
  // No paddingTop here — the container handles nav clearance above the grid.
  const stepVis = (s: number): React.CSSProperties => ({
    position: 'absolute',
    inset: 0,
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'flex-start',
    overflow: 'hidden',
    opacity: s === step ? 1 : 0,
    transform: s === step ? 'translateY(0)' : s < step ? 'translateY(-20px)' : 'translateY(20px)',
    transition: 'opacity 0.5s ease, transform 0.5s ease',
    pointerEvents: s === step ? 'auto' : 'none',
  });

  const imgShadow = isDark
    ? '0 20px 60px rgba(0,0,0,.50), 0 4px 16px rgba(0,0,0,.25)'
    : '0 20px 60px rgba(26,26,46,.12), 0 4px 16px rgba(26,26,46,.06)';

  const outerH = isMobile
    ? `${STEP_COUNT * 60 + 100}vh`
    : `${(STEP_COUNT + 1) * 100}vh`;

  // ── ALT text per image (aligned with IMGS = [img2, img3, img5]) ──────────
  const imgAlts = [
    'Storybook characters created from a family photo',
    'Choosing language, age and theme for a children\'s story',
    'Completed personalised children\'s storybook open on a spread',
  ];

  return (
    <div ref={containerRef} style={{ height: outerH, background: pageBg }}>

      {/* ── Sticky viewport scene ───────────────────────────────────── */}
      <section
        aria-label="Hero"
        style={{
          position: 'sticky',
          top: 0,
          width: '100%',
          height: '100dvh',
          overflow: 'hidden',
          background: sectionBg,
          // Desktop: flex so we can vertically centre the grid.
          // Mobile: flex-column so text sits above image.
          display: 'flex',
          flexDirection: isMobile ? 'column' : 'row',
          alignItems: isMobile ? 'stretch' : 'center',
        }}
      >

        {/* ══════════════════════════════════════════════════════════
            DESKTOP — centered max-width container → 2-col grid
            MOBILE  — full-width column container (no centering div)
        ═══════════════════════════════════════════════════════════ */}
        {isMobile ? (
          /* ── MOBILE LAYOUT ───────────────────────────────────── */
          <>
            {/* Text area — fixed height, clips overflowing step content */}
            <div style={{
              position: 'relative',
              flexShrink: 0,
              // Height must fit the tallest step including nav clearance.
              // 16dvh + ~260px of content = safe at all phone sizes.
              height: 'clamp(310px, 54dvh, 400px)',
              width: '100%',
              overflow: 'hidden',
              paddingTop: `max(${NAV_H + 8}px, 16dvh)`,
              paddingLeft: 24,
              paddingRight: 24,
              boxSizing: 'border-box',
            }}>
              {/* Steps 0–3 */}
              <div style={{ position: 'absolute', inset: 0, paddingTop: `max(${NAV_H + 8}px, 16dvh)`, paddingLeft: 24, paddingRight: 24, boxSizing: 'border-box' }}>
                {renderSteps()}
              </div>
            </div>

            {/* Image area — fills remaining viewport space */}
            <div style={{
              flex: 1,
              position: 'relative',
              overflow: 'hidden',
              borderRadius: '16px 16px 0 0',
              marginTop: 0,
              maxWidth: '100%',
              boxSizing: 'border-box',
              boxShadow: '0 -8px 32px rgba(26,26,46,.08)',
            }}>
              {renderImages()}
            </div>
          </>
        ) : (
          /* ── DESKTOP LAYOUT ──────────────────────────────────── */
          <div style={{
            width: '100%',
            maxWidth: MAX_W,
            margin: '0 auto',
            // Horizontal padding keeps content off viewport edges.
            // Top padding clears the sticky nav bar.
            padding: `${NAV_H}px 32px 0`,
            boxSizing: 'border-box',
          }}>
            {/* Equal two-column grid */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 56,
              alignItems: 'center',
            }}>

              {/* ── Text cell ─────────────────────────────────── */}
              {/* minHeight ensures the cell is tall enough for the longest
                  step's content; absolute step overlays fill it. */}
              <div style={{
                position: 'relative',
                minHeight: 440,
                overflow: 'hidden',
              }}>
                {renderSteps()}
              </div>

              {/* ── Image cell ────────────────────────────────── */}
              {/* aspect-ratio drives the height from the column width.
                  No explicit height needed — the grid handles alignment. */}
              <div style={{
                position: 'relative',
                width: '100%',
                aspectRatio: '4 / 3',
                maxHeight: 'calc(100dvh - 180px)', // safety cap on tall viewports
                borderRadius: 16,
                overflow: 'hidden',
                boxShadow: imgShadow,
                boxSizing: 'border-box',
              }}>
                {renderImages()}
              </div>

            </div>
          </div>
        )}

        {/* ── Scroll hint (step 0 only) ────────────────────────────── */}
        <div style={{
          position: 'absolute',
          bottom: 24,
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 4,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 6,
          ...UB(600),
          fontSize: 10,
          letterSpacing: '0.22em',
          textTransform: 'uppercase',
          color: fgSoft,
          pointerEvents: 'none',
          opacity: step === 0 ? 1 : 0,
          transition: 'opacity 0.4s',
        }}>
          Scroll
          <span style={{ width: 1, height: 24, background: fgSoft, animation: 'scrollPulse 1.8s ease-in-out infinite' }} />
        </div>

        {/* ── Step progress dots ───────────────────────────────────── */}
        <div style={{
          position: 'absolute',
          right: 16,
          top: '50%',
          transform: 'translateY(-50%)',
          zIndex: 4,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          pointerEvents: 'none',
        }}>
          {IMGS.map((_, i) => (
            <div key={i} style={{
              width: 5,
              height: 5,
              borderRadius: '50%',
              transition: 'background .3s, transform .3s, box-shadow .3s',
              background: i === step ? BLUE : fgThin,
              transform: i === step ? 'scale(1.7)' : 'scale(1)',
              boxShadow: i === step ? '0 0 8px rgba(179,213,246,.7)' : 'none',
            }} />
          ))}
        </div>

      </section>

      <style>{`@keyframes blink { 50% { opacity: 0; } }`}</style>
    </div>
  );

  // ── Helpers extracted to keep JSX readable ───────────────────────────────

  function renderImages() {
    return IMGS.map((src, i) => (
      <img
        key={i}
        src={src}
        alt={imgAlts[i]}
        loading={i === 0 ? 'eager' : 'lazy'}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          objectPosition: 'center',
          opacity: i === step ? 1 : 0,
          transition: 'opacity 1s ease-in-out',
          willChange: 'opacity',
        }}
      />
    ));
  }

  function renderSteps() {
    return (
      <>
        {/* Step 0 (= Step 1 in UX) — Create Characters */}
        <div style={stepVis(0)}>
          <div style={eyebrowSt}><span style={dot} />Step 1 · Create your characters</div>
          <h2 style={h2St}>Upload a photo. <span style={SB}>Watch them transform.</span></h2>
          <p style={ledeSt}>Upload a photo, pick an art style you love and watch your family become storybook characters.</p>
          <div style={fieldSt}>
            <span style={fieldLabel}>Hero 1</span>
            <span>Julie, age 7</span>
          </div>
          <div style={fieldSt}>
            <span style={fieldLabel}>Hero 2</span>
            <span>Thomas, age 7</span>
            <span style={{ display: 'inline-block', width: 2, height: 14, background: BLUE, verticalAlign: 'text-bottom', marginLeft: 2, animation: 'blink 1s steps(1) infinite' }} />
          </div>
          <div style={{ ...fieldSt, marginBottom: 0 }}>
            <span style={fieldLabel}>Art style</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {(['3D Cartoon', 'Watercolour', 'Storybook'] as const).map((label, i) =>
                <span key={label} style={chipSt((['blue', 'lavender', 'yellow'] as const)[i])}>{label}</span>
              )}
            </div>
          </div>
        </div>

        {/* Step 1 (= Step 2 in UX) — Shape the Story */}
        <div style={stepVis(1)}>
          <div style={eyebrowSt}><span style={dot} />Step 2 · Shape the story</div>
          <h2 style={h2St}>Pick a language. <span style={SB}>Set the stage.</span></h2>
          <p style={ledeSt}>Pick the language, set the reading age and decide how the story unfolds.</p>
          <div style={fieldSt}>
            <span style={fieldLabel}>Language</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {(['EN', 'FR', 'NL', 'ES', 'DE'] as const).map((lang, i) =>
                <span key={lang} style={chipSt(i === 0 ? 'blue' : 'lavender')}>{lang}</span>
              )}
            </div>
          </div>
          <div style={fieldSt}>
            <span style={fieldLabel}>Reading age</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {(['Age 4', 'Age 6', 'Age 8'] as const).map((age, i) =>
                <span key={age} style={chipSt(i === 1 ? 'yellow' : 'lavender')}>{age}</span>
              )}
            </div>
          </div>
          <div style={{ ...fieldSt, marginBottom: 0 }}>
            <span style={fieldLabel}>Theme & interests</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {(['🦁 Zoo adventure', '🚀 Space', '🏴‍☠️ Pirates'] as const).map((theme, i) =>
                <span key={theme} style={chipSt((['blue', 'yellow', 'lavender'] as const)[i])}>{theme}</span>
              )}
            </div>
          </div>
        </div>

        {/* Step 2 (= Step 3 in UX) — Watch it come alive + CTA */}
        <div style={stepVis(2)}>
          <div style={eyebrowSt}><span style={dot} />Step 3 · Watch it come alive</div>
          <h2 style={h2St}>Best day ever. <span style={SB}>Start theirs.</span></h2>
          <p style={{ ...ledeSt, marginBottom: 12 }}>Your story lands in the app and your inbox — ready to read or keep forever as a PDF.</p>
          <div style={{ background: glassHi, border: `1px solid ${fgThin}`, borderRadius: 12, padding: '10px 12px', marginBottom: 14 }}>
            <div style={{ display: 'flex', gap: 8 }}>
              <div style={{ flex: 1, background: BLUE, borderRadius: 9, padding: '9px 11px', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Smartphone style={{ width: 15, height: 15, color: INK, flexShrink: 0 }} />
                <div>
                  <span style={{ ...UB(), fontSize: 12, color: INK, display: 'block' }}>Read in app</span>
                  <span style={{ ...UB(400), fontSize: 10, color: 'rgba(26,26,46,.60)', display: 'block' }}>Any device</span>
                </div>
              </div>
              <div style={{ flex: 1, background: glassHi, border: `1px solid ${fgThin}`, borderRadius: 9, padding: '9px 11px', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Download style={{ width: 15, height: 15, color: BLUE, flexShrink: 0 }} />
                <div>
                  <span style={{ ...UB(), fontSize: 12, color: fg, display: 'block' }}>Download PDF</span>
                  <span style={{ ...UB(400), fontSize: 10, color: fgSoft, display: 'block' }}>Keep forever</span>
                </div>
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              style={btnPrimary}
              onClick={() => navigate('/auth/signup')}
              onMouseEnter={e => (e.currentTarget.style.transform = 'translateY(-2px)')}
              onMouseLeave={e => (e.currentTarget.style.transform = 'translateY(0)')}>
              {t('landing.hero.cta')}
            </button>
            <button style={btnGhost} onClick={() => navigate('/auth/signup')}>
              See example books
            </button>
          </div>
        </div>
      </>
    );
  }
};
