/**
 * HeroStepsScrollPath — Variant C  (dex.camera inspired).
 *
 * Architecture (reverse-engineered from dex.camera):
 * - Thick winding SVG path (strokeWidth ~14% of container width) draws via
 *   stroke-dashoffset as the user scrolls through the section.
 * - A glowing dot rides the path at the current scroll position.
 * - Opening circle (brand YELLOW) scales from 1.5→0 over the first ~18% of scroll,
 *   creating the "circle morphs into path" illusion.
 * - Each step is a FIXED-HEIGHT panel (~500px) with a full-bleed background image
 *   (same hero images used in Variants A/B) and step content in a frosted-glass
 *   bottom overlay — same content layout as the other two variants.
 * - Section height is content-driven (3 panels + header + footer padding).
 *   The SVG path fills the section absolutely, parameterised from measured dims.
 */
import React, {
  useState, useEffect, useRef, useMemo, useCallback,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';

import img2 from '@/assets/hero/video-image-2.png';
import img3 from '@/assets/hero/video-image-3.png';
import img5 from '@/assets/hero/video-image-5.png';

// ── Brand tokens ─────────────────────────────────────────────────────────────
const BLUE   = '#b3d5f6';
const YELLOW = '#fbf2a6';
const INK    = '#1a1a2e';

const UB = (w = 700): React.CSSProperties => ({
  fontFamily: "'Urbanist', system-ui, sans-serif",
  fontWeight: w,
});
// Deeper brand-adjacent blue for text on light backgrounds — the pastel
// logo blue (#b3d5f6) doesn't meet contrast on white/yellow.
const BLUE_TEXT = '#4a7fc1';

const SB: React.CSSProperties = {
  fontFamily: "'Schoolbell', cursive",
  color: BLUE_TEXT,
};

// ── Data ──────────────────────────────────────────────────────────────────────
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
  image: string;
  cta?: boolean;
}

const STEPS: Step[] = [
  {
    eyebrow: 'Made for them',
    headline: 'Goodbye, generic stories.',
    highlight: 'this one knows your child.',
    body: 'Their age, their language, their current obsession: penguins, pirates, the zoo around the corner. Every story fits your child like their favorite pyjamas.',
    image: img2,
    fields: [
      { label: 'Age', chips: [{ text: '2–3', color: 'lavender' }, { text: '4–5', color: 'blue' }, { text: '6–7', color: 'lavender' }, { text: '8–10', color: 'lavender' }] },
      { label: 'Language', chips: [{ text: 'EN', color: 'blue' }, { text: 'FR', color: 'lavender' }, { text: 'NL', color: 'lavender' }] },
      { label: 'Theme', chips: [{ text: '🦁 Zoo', color: 'blue' }, { text: '🚀 Space', color: 'yellow' }, { text: '🏴‍☠️ Pirates', color: 'lavender' }] },
    ],
  },
  {
    eyebrow: 'The star moment',
    headline: '"Wait... that\'s me!"',
    highlight: 'the moment they fall in love with reading.',
    body: 'One photo is all it takes. The illustrations match their real face, so the hero saving the day looks exactly like the kid on your lap. Watch them light up.',
    image: img3,
    fields: [
      { label: 'Hero name', value: 'Julie' },
      { label: 'Art style', chips: [{ text: 'Pixar-like', color: 'blue' }, { text: 'Watercolour', color: 'lavender' }, { text: '2D Storybook', color: 'yellow' }] },
      { label: 'Setting', chips: [{ text: '🏡 Home', color: 'blue' }, { text: '🌊 Beach', color: 'yellow' }, { text: '🌌 Space', color: 'yellow' }] },
    ],
  },
  {
    eyebrow: 'Tonight & forever',
    headline: 'Bedtime emergency? Solved.',
    highlight: 'ready tonight, treasured forever.',
    body: 'Your book is ready before the pyjamas are on. Read it on any device tonight, or print it for the bookshelf, the grandparents, and the years ahead.',
    image: img5,
    fields: [],
    cta: true,
  },
];

// ── Path builder — organic, hand-drawn feel (dex.camera pattern) ─────────────
// A drifting centre line with deliberately IRREGULAR bends: uneven vertical
// rhythm, amplitudes that alternate big/small without ever mirroring, one
// single edge-punch instead of a metronomic full-width zigzag, and a full
// circle loop at the end (dex's signature finish).
//
// Desktop: the ribbon weaves around the middle and never crosses the whole
// screen — the widest bulge just clips one edge, once. Mobile: amplitudes
// are exaggerated and happily leave the viewport (off-screen is part of the
// fun on a narrow screen).
function buildPath(w: number, h: number, isMobile: boolean): string {
  const pad = 80;
  const R = Math.min(w * 0.16, 110); // end-circle radius
  const circleTop = h - pad - 2 * R;
  // Mobile pushes every sideways excursion further out from the midline.
  const A = isMobile ? 1.7 : 1;
  const ex = (f: number) => w * (0.5 + (f - 0.5) * A); // amplified x

  // Waypoints the ribbon passes through, with the sideways bulge (bx) each
  // bend takes on the way there and per-bend curve tensions (t1/t2) so no
  // two turnarounds have the same speed. All fractions hand-tuned to feel
  // sketched, not generated: note the uneven y gaps (0.11→0.30→0.38…).
  const bends = [
    { x: 0.56, y: 0.11, bx: 0.76, t1: 0.30, t2: 0.80 }, // quick shallow tuck right, held high
    { x: 0.40, y: 0.30, bx: 0.07, t1: 0.22, t2: 0.62 }, // long lazy sweep out left
    { x: 0.53, y: 0.38, bx: 0.68, t1: 0.48, t2: 0.86 }, // fast flick back — tight turnaround
    { x: 0.44, y: 0.55, bx: 0.15, t1: 0.28, t2: 0.66 }, // mid dive with a left lean
    { x: 0.52, y: 0.63, bx: 0.90, t1: 0.52, t2: 0.82 }, // the one edge-punch right, quickly over
    { x: 0.47, y: 0.79, bx: 0.31, t1: 0.34, t2: 0.70 }, // settling wiggle
  ];

  const parts: string[] = [`M ${ex(0.44)} ${pad}`];
  let prevY = pad / h;
  for (const b of bends) {
    const bulge = ex(b.bx);
    const y1 = h * (prevY + (b.y - prevY) * b.t1);
    const y2 = h * (prevY + (b.y - prevY) * b.t2);
    // Second control eases back toward the waypoint so the bend arrives
    // with a different momentum than it left with.
    const c2x = bulge + (ex(b.x) - bulge) * 0.35;
    parts.push(`C ${bulge} ${y1}, ${c2x} ${y2}, ${ex(b.x)} ${h * b.y}`);
    prevY = b.y;
  }
  // Dive into the circle, off-axis so the loop entry isn't symmetric either
  parts.push(`C ${ex(0.36)} ${h * 0.85}, ${ex(0.55)} ${h * 0.90}, ${w / 2} ${circleTop}`);
  // Full circle loop finish (two half-arcs)
  parts.push(`a ${R} ${R} 0 1 1 0 ${2 * R}`);
  parts.push(`a ${R} ${R} 0 1 1 0 ${-2 * R}`);
  return parts.join(' ');
}

// Progress thresholds: when does each step "activate"
const STEP_ON = [0.12, 0.44, 0.76];

const chipColor = (c: 'blue' | 'yellow' | 'lavender') =>
  ({ background: c === 'blue' ? BLUE : c === 'yellow' ? YELLOW : '#e2ddf7', color: INK });

// ── Main component ────────────────────────────────────────────────────────────
export const HeroStepsScrollPath: React.FC = () => {
  const navigate    = useNavigate();
  const sectionRef  = useRef<HTMLElement>(null);
  const pathRef     = useRef<SVGPathElement>(null);

  const [svgW,     setSvgW]     = useState(390);
  const [sectionH, setSectionH] = useState(2400);
  const [totalLen, setTotalLen] = useState(0);
  const [progress, setProgress] = useState(0);
  const [isMobile, setIsMobile] = useState(false);
  const [isDark,   setIsDark]   = useState(() =>
    document.documentElement.classList.contains('dark'));
  const [cardVisible, setCardVisible] = useState<boolean[]>(STEPS.map(() => false));
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);

  // Dark-mode observer
  useEffect(() => {
    const obs = new MutationObserver(() =>
      setIsDark(document.documentElement.classList.contains('dark')));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  // Scroll-reveal: observe each card
  useEffect(() => {
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach(entry => {
          const idx = cardRefs.current.indexOf(entry.target as HTMLDivElement);
          if (idx !== -1 && entry.isIntersecting) {
            setCardVisible(prev => { const n = [...prev]; n[idx] = true; return n; });
          }
        });
      },
      { threshold: 0.15 },
    );
    cardRefs.current.forEach(el => el && obs.observe(el));
    return () => obs.disconnect();
  }, []);

  // Responsive
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 900px)');
    setIsMobile(mq.matches);
    const h = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  }, []);

  // Measure section
  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setSvgW(el.clientWidth);
      setSectionH(el.clientHeight);
    });
    ro.observe(el);
    setSvgW(el.clientWidth);
    setSectionH(el.clientHeight);
    return () => ro.disconnect();
  }, []);

  // Re-compute path length after dimensions settle
  useEffect(() => {
    requestAnimationFrame(() => {
      if (pathRef.current) setTotalLen(pathRef.current.getTotalLength());
    });
  }, [svgW, sectionH]);

  // Scroll progress — viewport centre relative to section height
  // 0 = viewport centre at section top, 1 = viewport centre at section bottom
  // This keeps the dot roughly aligned with where the user actually is on screen.
  useEffect(() => {
    const onScroll = () => {
      const el = sectionRef.current;
      if (!el) return;
      const rect  = el.getBoundingClientRect();
      const vh    = window.innerHeight;
      const centrePosInSection = vh / 2 - rect.top;
      setProgress(Math.max(0, Math.min(1, centrePosInSection / rect.height)));
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const pathData   = useMemo(() => buildPath(svgW, sectionH, isMobile), [svgW, sectionH, isMobile]);
  const dashOffset = totalLen > 0 ? totalLen * (1 - Math.min(progress, 0.995)) : 99999;

  // Dot position
  const dotPt = useMemo<{ x: number; y: number }>(() => {
    if (!pathRef.current || totalLen === 0) return { x: svgW / 2, y: 100 };
    try {
      const pt = pathRef.current.getPointAtLength(Math.min(progress, 0.995) * totalLen);
      return { x: pt.x, y: pt.y };
    } catch { return { x: svgW / 2, y: 100 }; }
  }, [progress, totalLen, svgW]);

  // Opening circle: scales 1.5→0.6 and fades over first 18% scroll
  const circleProg = Math.min(1, progress / 0.18);
  const circleScale = 1.5 - 0.9 * circleProg;
  const circleOp   = Math.max(0, 1 - circleProg * 1.1);

  // Stroke width: dex.camera uses ~22% of viewBox width (280/1279)
  const strokeW = Math.max(80, svgW * (isMobile ? 0.22 : 0.15));

  const fg     = isDark ? '#fffef2' : INK;
  const sectionBg = isDark ? '#08080f' : '#ffffff';

  // ── Step panel render ───────────────────────────────────────────────────────
  const renderStep = (s: Step, i: number, flip = false) => {
    const isActive = progress >= STEP_ON[i] - 0.04;
    const visible  = cardVisible[i];

    // Card colours — white with soft brand-yellow gradient
    const glassBg  = 'linear-gradient(135deg, #ffffff 0%, #fdf8dc 100%)';
    const fgG      = INK;
    const fgGMute  = 'rgba(26,26,46,0.68)';
    const fgGSoft  = 'rgba(26,26,46,0.42)';
    const fgGThin  = 'rgba(26,26,46,0.08)';
    const fieldSt: React.CSSProperties = {
      ...UB(500), fontSize: 12,
      background: 'rgba(26,26,46,0.05)',
      border: '1px solid rgba(26,26,46,0.10)',
      borderRadius: 10, padding: '8px 13px', marginBottom: 6, color: fgG,
    };

    return (
      <div
        key={i}
        ref={el => { cardRefs.current[i] = el; }}
        style={{
          display: 'flex',
          flexDirection: flip ? 'row-reverse' : 'row',
          width: '100%',
          height: isMobile ? 'min(56vw, 240px)' : 280,
          maxWidth: isMobile ? 'min(92vw, 560px)' : 680,
          margin: '0 auto',
          marginBottom: isMobile ? 64 : 80,
          borderRadius: 20,
          overflow: 'hidden',
          boxShadow: isActive
            ? `0 20px 56px -12px rgba(26,26,46,0.28), 0 0 0 2px ${BLUE}50`
            : '0 8px 28px -6px rgba(26,26,46,0.14)',
          flexShrink: 0,
          background: glassBg,
          // Scroll-reveal
          opacity: visible ? 1 : 0,
          transform: visible
            ? 'translateY(0)'
            : `translateY(40px) translateX(${flip ? '20px' : '-20px'})`,
          transition: 'opacity 0.65s ease, transform 0.65s ease, box-shadow 0.7s ease',
        }}
      >
        {/* ── Left: text content ── */}
        <div style={{
          width: '50%', flexShrink: 0,
          padding: isMobile ? '14px 14px' : '22px 24px',
          display: 'flex', flexDirection: 'column', justifyContent: 'center',
          borderRight: flip ? 'none' : '1px solid rgba(26,26,46,0.07)',
          borderLeft: flip ? '1px solid rgba(26,26,46,0.07)' : 'none',
        }}>
          {/* Headline */}
          <h3 style={{ ...UB(800), fontSize: isMobile ? 'clamp(13px,3.8vw,17px)' : 'clamp(15px,1.6vw,20px)', lineHeight: 1.15, color: fgG, margin: '0 0 6px' }}>
            {s.headline} <span style={SB}>{s.highlight}</span>
          </h3>

          {/* Body */}
          <p style={{ ...UB(400), fontSize: isMobile ? 10 : 11, color: fgGMute, lineHeight: 1.5, marginBottom: 8, maxWidth: '28ch' }}>
            {s.body}
          </p>

          {/* Fields */}
          <div style={{ overflow: 'hidden' }}>
            {s.fields.slice(0, 1).map((f, j) => (
              <div key={j} style={{ ...fieldSt, marginBottom: 0, padding: '6px 10px' }}>
                <span style={{ ...UB(600), fontSize: 7, letterSpacing: '0.13em', textTransform: 'uppercase', color: fgGSoft, display: 'block', marginBottom: 3 }}>
                  {f.label}
                </span>
                {f.value && <span style={{ ...UB(500), fontSize: 11, color: fgG }}>{f.value}</span>}
                {f.chips && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
                    {f.chips.map(c => (
                      <span key={c.text} style={{ ...UB(600), fontSize: 9, padding: '2px 7px', borderRadius: 9999, ...chipColor(c.color) }}>
                        {c.text}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {/* CTA on last step */}
            {s.cta && (
              <button onClick={() => navigate('/auth/signup')} style={{ ...UB(), fontSize: 10, padding: '7px 12px', borderRadius: 8, background: BLUE, color: INK, border: 'none', cursor: 'pointer', marginTop: 8, alignSelf: 'flex-start', boxShadow: '0 4px 12px -3px rgba(179,213,246,.55)' }}>
                Create your first book →
              </button>
            )}
          </div>
        </div>

        {/* ── Right: image ── */}
        <div style={{ width: '50%', flexShrink: 0, position: 'relative', overflow: 'hidden' }}>
          <img
            src={s.image}
            alt=""
            aria-hidden="true"
            style={{
              position: 'absolute', inset: 0, width: '100%', height: '100%',
              objectFit: 'cover', objectPosition: '72% 30%',
              transform: 'scale(1.55)', transformOrigin: '72% 35%',
            }}
          />
        </div>
      </div>
    );
  };

  return (
    <section
      ref={sectionRef}
      style={{ position: 'relative', overflow: 'hidden', background: sectionBg }}
    >
      {/* ── Opening YELLOW circle ── */}
      <div aria-hidden="true" style={{
        position: 'absolute',
        top: '5vh', left: '50%',
        transform: `translateX(-50%) scale(${circleScale})`,
        opacity: circleOp,
        width: 'min(300px, 72vw)', height: 'min(300px, 72vw)',
        borderRadius: '50%',
        background: YELLOW,
        zIndex: 0,
        pointerEvents: 'none',
      }} />

      {/* ── Animated SVG path ── */}
      <svg
        aria-hidden="true"
        style={{
          position: 'absolute', top: 0, left: 0,
          width: '100%', height: '100%',
          pointerEvents: 'none', zIndex: 0,
          overflow: 'visible',
        }}
        viewBox={`0 0 ${svgW} ${sectionH}`}
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="pathGradVC" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={sectionH}>
            <stop offset="0%"   stopColor={YELLOW}   stopOpacity="0.95" />
            <stop offset="50%"  stopColor="#da805a"  stopOpacity="0.85" />
            <stop offset="100%" stopColor={YELLOW}   stopOpacity="0.95" />
          </linearGradient>
        </defs>

        {/* Faint ghost path — always present as a guide rail */}
        <path
          d={pathData}
          stroke={isDark ? 'rgba(251,242,166,0.08)' : 'rgba(251,242,166,0.35)'}
          strokeWidth={strokeW}
          fill="none"
          strokeLinecap="round"
        />

        {/* Animated fill path */}
        <path
          ref={pathRef}
          d={pathData}
          stroke="url(#pathGradVC)"
          strokeWidth={strokeW}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={totalLen || 99999}
          strokeDashoffset={dashOffset}
        />

        {/* Traveling dot */}
        {totalLen > 0 && (
          <g transform={`translate(${dotPt.x},${dotPt.y})`}>
            <circle r={strokeW * 0.32} fill={BLUE} opacity="0.15" />
            <circle r={strokeW * 0.18} fill="white" opacity="0.92" />
            <circle r={strokeW * 0.11} fill={BLUE} />
          </g>
        )}
      </svg>

      {/* ── Content ── */}
      <div style={{ position: 'relative', zIndex: 1 }}>

        {/* Header (sits inside the opening circle) */}
        <div style={{
          minHeight: 'max(26vh, 180px)',
          display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center',
          textAlign: 'center',
          padding: isMobile ? '72px 24px 16px' : '80px 24px 16px',
        }}>
          <h2 style={{ ...UB(800), fontSize: isMobile ? 'clamp(26px,6.5vw,38px)' : 'clamp(28px,3vw,48px)', color: fg, margin: 0, lineHeight: 1.08, textAlign: 'center' }}>
            Start writing{' '}
            <span style={SB}>your story.</span>
          </h2>
        </div>

        {/* Step panels — compact, centred */}
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          padding: isMobile ? '20px 16px 60px' : '24px 32px 80px',
          gap: 0,
        }}>
          {STEPS.map((s, i) => renderStep(s, i, i === 1))}
        </div>
      </div>
    </section>
  );
};
