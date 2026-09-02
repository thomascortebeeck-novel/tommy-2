/**
 * ScrollExpandVideo — video section that starts compact (padded, rounded corners)
 * and expands to full-width as the user scrolls into it.
 * Inspired by: https://21st.dev/community/components/arunachalam0606/scroll-expansion-hero
 */
import React, { useRef, useEffect, useState } from 'react';
import { Play } from 'lucide-react';

interface Props {
  onPlay: () => void;
  title: string;
  subtitle: string;
}

export const ScrollExpandVideo: React.FC<Props> = ({ onPlay, title, subtitle }) => {
  const sectionRef = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState(0); // 0 → 1

  useEffect(() => {
    const update = () => {
      if (!sectionRef.current) return;
      const rect = sectionRef.current.getBoundingClientRect();
      const vh = window.innerHeight;
      // 0 = section top just entered viewport bottom
      // 1 = section center hits viewport center
      const raw = (vh - rect.top) / (vh * 0.85);
      setProgress(Math.max(0, Math.min(1, raw)));
    };
    window.addEventListener('scroll', update, { passive: true });
    update();
    return () => window.removeEventListener('scroll', update);
  }, []);

  const ease = progress < 0.5
    ? 2 * progress * progress
    : 1 - Math.pow(-2 * progress + 2, 2) / 2; // easeInOutQuad

  // Width: 58% → 100%
  const widthPct = 58 + 42 * ease;
  // Border radius: 24px → 0px
  const br = Math.round(24 * (1 - ease));
  // Shadow depth grows
  const shadowY = Math.round(12 + 36 * ease);
  const shadowSpread = Math.round(32 + 80 * ease);
  const shadowOpacity = (0.08 + 0.12 * ease).toFixed(2);
  const shadow = `0 ${shadowY}px ${shadowSpread}px rgba(26,26,46,${shadowOpacity})`;

  return (
    <div ref={sectionRef} className="py-20 px-4">
      {/* Header */}
      <div className="text-center max-w-2xl mx-auto mb-12 space-y-3">
        <h2 className="text-4xl font-bold">{title}</h2>
        <p className="text-xl text-muted-foreground">{subtitle}</p>
      </div>

      {/* Expanding container */}
      <div
        style={{
          margin: '0 auto',
          width: `${widthPct}%`,
          maxWidth: 1280,
          borderRadius: br,
          overflow: 'hidden',
          boxShadow: shadow,
          aspectRatio: '16 / 9',
          background:
            'linear-gradient(135deg, rgba(179,213,246,0.40) 0%, rgba(226,221,247,0.35) 50%, rgba(251,242,166,0.30) 100%)',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
          transition: 'none',
        }}
        onClick={onPlay}
        role="button"
        aria-label="Play video"
      >
        {/* Play button */}
        <button
          onClick={onPlay}
          aria-label="Watch video"
          style={{
            width: 88,
            height: 88,
            borderRadius: '50%',
            background: 'rgba(255,255,255,0.92)',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
            border: 'none',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 8px 40px rgba(26,26,46,0.18)',
            transition: 'transform 0.2s, box-shadow 0.2s',
            zIndex: 2,
          }}
          onMouseEnter={e => {
            e.currentTarget.style.transform = 'scale(1.1)';
            e.currentTarget.style.boxShadow = '0 12px 56px rgba(26,26,46,0.26)';
          }}
          onMouseLeave={e => {
            e.currentTarget.style.transform = 'scale(1)';
            e.currentTarget.style.boxShadow = '0 8px 40px rgba(26,26,46,0.18)';
          }}
        >
          <Play style={{ width: 34, height: 34, color: '#1a1a2e', marginLeft: 4 }} />
        </button>

        {/* "Scroll to expand" hint — fades out as expanded */}
        <div
          style={{
            position: 'absolute',
            bottom: 20,
            left: '50%',
            transform: 'translateX(-50%)',
            fontSize: 11,
            letterSpacing: '0.14em',
            textTransform: 'uppercase',
            color: 'rgba(26,26,46,0.5)',
            fontFamily: "'Urbanist', system-ui, sans-serif",
            fontWeight: 600,
            opacity: Math.max(0, 1 - ease * 3),
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
          }}
        >
          ↓ Scroll to expand
        </div>
      </div>
    </div>
  );
};
