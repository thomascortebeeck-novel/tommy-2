/**
 * DoodleRibbon — dex.camera-inspired thick curvy SVG path that draws
 * itself as the user scrolls into the section.
 *
 * Technique (directly lifted from dex.camera):
 *  • pathLength="1" normalises length to 0–1
 *  • stroke-dasharray starts "0 1" (invisible) → animates to "1 0" (fully drawn)
 *  • Scroll listener maps section progress → dash value
 *  • One thick gradient-filled ribbon weaving through the section
 */
import React, { useRef, useEffect, useState } from 'react';

const GRADIENT_ID = 'kn-ribbon-grad';

export const DoodleRibbon: React.FC = () => {
  const ref = useRef<HTMLDivElement>(null);
  const [dash, setDash] = useState(0); // 0 = invisible, 1 = fully drawn

  useEffect(() => {
    const onScroll = () => {
      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight;
      // progress: 0 when top of section is at bottom of viewport,
      //           1 when bottom of section is at top of viewport
      const progress = 1 - rect.bottom / (vh + rect.height);
      setDash(Math.max(0, Math.min(1, progress * 1.6))); // *1.6 to complete before section exits
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll(); // check on mount
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const dashArray = `${dash} ${1 - dash}`;

  return (
    <div
      ref={ref}
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        zIndex: 0,
        overflow: 'hidden',
      }}
    >
      <svg
        viewBox="0 0 1200 640"
        preserveAspectRatio="xMidYMid slice"
        width="100%"
        height="100%"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        style={{ position: 'absolute', inset: 0 }}
      >
        <defs>
          <linearGradient id={GRADIENT_ID} x1="0" y1="0" x2="1200" y2="640" gradientUnits="userSpaceOnUse">
            <stop stopColor="#b3d5f6" />          {/* brand BLUE */}
            <stop offset="0.45" stopColor="#fbf2a6" /> {/* brand YELLOW */}
            <stop offset="1" stopColor="#e2ddf7" />    {/* soft purple */}
          </linearGradient>
        </defs>

        {/*
          One continuous flowing S-curve through the section.
          Thick stroke + low opacity = the "wide ribbon" effect from dex.camera.
          pathLength="1" lets us use 0–1 for dasharray.
        */}
        <path
          d="M -80,560 C 150,560 300,480 380,380 C 460,280 400,180 520,120 C 640,60 820,80 980,160 C 1140,240 1220,340 1320,320"
          stroke={`url(#${GRADIENT_ID})`}
          strokeWidth="170"
          strokeLinecap="round"
          pathLength="1"
          strokeDasharray={dashArray}
          strokeDashoffset="0"
          opacity="0.22"
        />

        {/* Thinner accent ribbon — offset timing for depth */}
        <path
          d="M -60,80 C 200,60 400,160 500,260 C 600,360 560,480 700,540 C 840,600 1020,560 1200,480"
          stroke={`url(#${GRADIENT_ID})`}
          strokeWidth="80"
          strokeLinecap="round"
          pathLength="1"
          strokeDasharray={`${Math.max(0, dash - 0.1)} ${Math.min(1, 1.1 - dash)}`}
          strokeDashoffset="0"
          opacity="0.14"
        />
      </svg>
    </div>
  );
};
