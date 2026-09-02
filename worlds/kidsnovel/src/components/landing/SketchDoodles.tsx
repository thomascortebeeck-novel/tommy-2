/**
 * SketchDoodles — dex.camera-inspired hand-drawn SVG paths that
 * animate in (draw themselves) when the section scrolls into view.
 * Absolute-positioned overlay; pointer-events: none.
 */
import React, { useRef, useEffect, useState } from 'react';

interface DoodlePath {
  d: string;
  len: number;          // approximate stroke length for dasharray
  color: string;
  width: number;
  delay: number;        // ms before animation starts
  duration: number;     // ms for draw animation
  style?: React.CSSProperties;
}

const BLUE   = 'rgba(179,213,246,';
const YELLOW = 'rgba(251,242,166,';
const PURPLE = 'rgba(226,221,247,';

const DOODLES: DoodlePath[] = [
  // ── Open book (centre-right area) ──
  {
    d: 'M820,170 Q860,155 900,170 L900,270 Q860,255 820,270 Z M820,170 Q780,155 740,170 L740,270 Q780,255 820,270 Z M820,170 L820,270',
    len: 500, color: `${BLUE}0.22)`, width: 2.2, delay: 0, duration: 1400,
  },
  // ── Star (top-left) ──
  {
    d: 'M130,110 L142,145 L178,145 L150,166 L160,201 L130,180 L100,201 L110,166 L82,145 L118,145 Z',
    len: 340, color: `${YELLOW}0.28)`, width: 2, delay: 200, duration: 1100,
  },
  // ── Wavy squiggle (bottom-centre) ──
  {
    d: 'M300,480 C340,460 380,500 420,480 C460,460 500,500 540,480 C580,460 620,500 660,480 C700,460 740,500 780,480 C820,460 860,500 900,480',
    len: 680, color: `${BLUE}0.18)`, width: 2, delay: 350, duration: 1500,
  },
  // ── Spiral (bottom-left) ──
  {
    d: 'M170,430 C200,410 230,420 225,450 C220,480 190,490 165,475 C140,460 130,430 145,405 C160,380 195,370 225,385 C255,400 265,435 250,460 C235,485 200,495 170,478',
    len: 520, color: `${PURPLE}0.24)`, width: 2.2, delay: 500, duration: 1300,
  },
  // ── Sparkle / asterisk (top-right) ──
  {
    d: 'M1020,90 L1020,130 M1000,100 L1040,120 M1040,100 L1000,120',
    len: 110, color: `${YELLOW}0.30)`, width: 2.5, delay: 100, duration: 700,
  },
  // ── Small dotted star (mid-left) ──
  {
    d: 'M85,310 L90,325 L105,325 L93,333 L98,348 L85,340 L72,348 L77,333 L65,325 L80,325 Z',
    len: 190, color: `${PURPLE}0.22)`, width: 1.8, delay: 600, duration: 950,
  },
  // ── Pencil zigzag (top-centre) ──
  {
    d: 'M480,55 L510,85 L540,55 L570,85 L600,55 L630,85 L660,55',
    len: 260, color: `${BLUE}0.20)`, width: 2, delay: 250, duration: 1100,
  },
  // ── Heart (right side) ──
  {
    d: 'M1060,310 C1060,295 1045,285 1035,295 C1025,285 1010,295 1010,310 C1010,325 1035,345 1035,345 C1035,345 1060,325 1060,310 Z',
    len: 200, color: `${YELLOW}0.24)`, width: 2, delay: 450, duration: 950,
  },
];

export const SketchDoodles: React.FC = () => {
  const ref = useRef<SVGSVGElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([e]) => { if (e.isIntersecting) setVisible(true); },
      { threshold: 0.15 },
    );
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  return (
    <svg
      ref={ref}
      viewBox="0 0 1200 540"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        zIndex: 0,
      }}
    >
      {DOODLES.map((d, i) => (
        <path
          key={i}
          d={d.d}
          fill="none"
          stroke={d.color}
          strokeWidth={d.width}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={d.len}
          strokeDashoffset={visible ? 0 : d.len}
          style={{
            transition: visible
              ? `stroke-dashoffset ${d.duration}ms cubic-bezier(0.4,0,0.2,1) ${d.delay}ms`
              : 'none',
            ...d.style,
          }}
        />
      ))}
    </svg>
  );
};
