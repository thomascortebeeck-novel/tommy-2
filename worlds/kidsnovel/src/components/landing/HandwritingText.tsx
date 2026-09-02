/**
 * HandwritingText — reveals text as if being hand-written using a clip-path sweep
 * + animated pen cursor + SVG squiggle underline.
 * Triggers on IntersectionObserver entry.
 * Inspired by: https://21st.dev/community/components/kokonutd/hand-writing-text
 */
import React, { useRef, useEffect, useState } from 'react';

interface Props {
  text: string;
  /** Font size — CSS value e.g. "clamp(28px,5vw,52px)" */
  fontSize?: string;
  color?: string;
  /** Delay before animation starts (ms) */
  delay?: number;
  className?: string;
}

export const HandwritingText: React.FC<Props> = ({
  text,
  fontSize = 'clamp(28px, 5vw, 48px)',
  color = '#1a1a2e',
  delay = 0,
  className,
}) => {
  const containerRef = useRef<HTMLSpanElement>(null);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setTimeout(() => setStarted(true), delay);
          observer.disconnect();
        }
      },
      { threshold: 0.6 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [delay]);

  const duration = Math.max(1.8, text.length * 0.065); // ~65ms per char

  return (
    <>
      <style>{`
        @keyframes hw-cursor-blink {
          0%, 49% { opacity: 1; }
          50%, 100% { opacity: 0; }
        }
        @keyframes hw-cursor-fade {
          0%, 85% { opacity: 1; }
          100% { opacity: 0; }
        }
        @keyframes hw-underline {
          from { stroke-dashoffset: 350; }
          to   { stroke-dashoffset: 0; }
        }
      `}</style>

      <span
        ref={containerRef}
        className={className}
        style={{ position: 'relative', display: 'inline-block', verticalAlign: 'middle' }}
      >
        {/* ── Text with left-to-right clip reveal ── */}
        <span
          style={{
            display: 'inline-block',
            fontFamily: "'Schoolbell', cursive",
            fontSize,
            color,
            lineHeight: 1.15,
            clipPath: started ? 'inset(0 0% 0 0)' : 'inset(0 100% 0 0)',
            transition: started
              ? `clip-path ${duration}s cubic-bezier(0.4, 0, 0.2, 1) 0s`
              : 'none',
          }}
        >
          {text}
        </span>

        {/* ── Pen cursor that tracks the reveal ── */}
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: '8%',
            bottom: '-4%',
            width: 2.5,
            background: color,
            borderRadius: 2,
            left: started ? '102%' : '0%',
            transition: started
              ? `left ${duration}s cubic-bezier(0.4, 0, 0.2, 1) 0s`
              : 'none',
            animation: started
              ? `hw-cursor-fade ${duration + 0.5}s ease-in forwards ${duration * 0.9}s`
              : 'none',
          }}
        />

        {/* ── SVG squiggle underline that draws in after text ── */}
        <svg
          aria-hidden="true"
          viewBox="0 0 350 12"
          preserveAspectRatio="none"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: -6,
            width: '100%',
            height: 12,
            overflow: 'visible',
          }}
        >
          <path
            d="M0 8 Q44 2, 88 8 Q132 14, 176 8 Q220 2, 264 8 Q308 14, 350 8"
            fill="none"
            stroke={color}
            strokeWidth="2.2"
            strokeLinecap="round"
            opacity="0.35"
            style={{
              strokeDasharray: 350,
              strokeDashoffset: started ? 0 : 350,
              transition: started
                ? `stroke-dashoffset ${duration * 0.55}s ease-out ${duration * 0.75}s`
                : 'none',
            }}
          />
        </svg>
      </span>
    </>
  );
};
