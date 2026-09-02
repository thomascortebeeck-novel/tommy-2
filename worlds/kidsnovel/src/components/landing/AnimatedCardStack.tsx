/**
 * AnimatedCardStack — testimonial cards revealed via scroll-wheel when hovered.
 * Normal page scroll is never blocked — wheel hijack only activates on hover.
 * Inspired by: https://21st.dev/community/components/YoucefBnm/animated-cards-stack
 */
import React, { useRef, useEffect, useState, useCallback } from 'react';

interface Testimonial {
  name: string;
  childAge: string;
  review: string;
  rating: number;
  photoUrl: string | null; // Replace with a real photo URL when available
  placeholderGradient: string;
}

const testimonials: Testimonial[] = [
  {
    name: 'Sarah M.',
    childAge: 'Daughter, 5 years',
    review:
      'KidsNovel has transformed bedtime in our house! My daughter loves seeing herself as the main character. The quality is amazing and the personalization is perfect.',
    rating: 5,
    photoUrl: null,
    placeholderGradient: 'linear-gradient(135deg, #b3d5f6 0%, #d4eafc 100%)',
  },
  {
    name: 'Michael R.',
    childAge: 'Son & Daughter, 4 & 7 years',
    review:
      'As a father of two, I was looking for something special to bond with my kids. The stories are engaging and the illustrations are stunning!',
    rating: 5,
    photoUrl: null,
    placeholderGradient: 'linear-gradient(135deg, #fbf2a6 0%, #fdf8dc 100%)',
  },
  {
    name: 'Emma L.',
    childAge: 'Twins, 6 years',
    review:
      "My twins absolutely love their personalized stories! The different art styles mean each story feels unique. We've already created 8 books!",
    rating: 5,
    photoUrl: null,
    placeholderGradient: 'linear-gradient(135deg, #c8f0c8 0%, #e4f8e4 100%)',
  },
];

const CARD_COLORS = [
  'linear-gradient(135deg, rgba(179,213,246,0.25) 0%, rgba(255,255,255,0.92) 100%)',
  'linear-gradient(135deg, rgba(251,242,166,0.35) 0%, rgba(255,255,255,0.92) 100%)',
  'linear-gradient(135deg, rgba(226,221,247,0.30) 0%, rgba(255,255,255,0.92) 100%)',
];

export const AnimatedCardStack: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const [hovered, setHovered] = useState(false);
  const n = testimonials.length;

  // Wheel hijack — only when mouse is over the stack
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      if (!hovered) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.deltaY > 20) {
        setActiveIdx(i => Math.min(n - 1, i + 1));
      } else if (e.deltaY < -20) {
        setActiveIdx(i => Math.max(0, i - 1));
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [hovered, n]);

  const goTo = useCallback((idx: number) => {
    setActiveIdx(Math.max(0, Math.min(n - 1, idx)));
  }, [n]);

  return (
    <div className="py-12 px-4 flex flex-col items-center">
      {/* Progress dots */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 28 }}>
        {testimonials.map((_, i) => (
          <button
            key={i}
            onClick={() => goTo(i)}
            aria-label={`Review ${i + 1}`}
            style={{
              width: i === activeIdx ? 24 : 8,
              height: 8,
              borderRadius: 999,
              background: i === activeIdx ? '#1a1a2e' : 'rgba(26,26,46,0.18)',
              border: 'none',
              cursor: 'pointer',
              padding: 0,
              transition: 'all 0.35s ease',
            }}
          />
        ))}
      </div>

      {/* Card stack */}
      <div
        ref={containerRef}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        style={{
          position: 'relative',
          width: 'min(360px, 84vw)',
          height: 'min(400px, 58vh)',
          cursor: hovered ? 'ns-resize' : 'default',
        }}
      >
        {testimonials.map((item, i) => {
          const offset = i - activeIdx;
          const isPast = offset < 0;
          const isActive = offset === 0;

          let transform: string;
          let opacity: number;
          let zIndex: number;

          if (isPast) {
            transform = `translateY(-80px) scale(0.88) rotate(${i % 2 === 0 ? -5 : 5}deg)`;
            opacity = 0;
            zIndex = 1;
          } else if (isActive) {
            transform = 'translateY(0px) scale(1) rotate(0deg)';
            opacity = 1;
            zIndex = 10;
          } else {
            const d = Math.min(offset, 3);
            transform = `translateY(${d * 10}px) scale(${1 - d * 0.05}) rotate(${offset % 2 === 0 ? d * 2 : -d * 2}deg)`;
            opacity = Math.max(0, 1 - d * 0.28);
            zIndex = 10 - d;
          }

          return (
            <div
              key={i}
              onClick={() => isActive && goTo(activeIdx + 1)}
              style={{
                position: 'absolute',
                inset: 0,
                borderRadius: 20,
                overflow: 'hidden',
                background: CARD_COLORS[i % CARD_COLORS.length],
                border: '1px solid rgba(26,26,46,0.07)',
                boxShadow: isActive
                  ? '0 20px 56px -12px rgba(26,26,46,0.16), 0 6px 20px -4px rgba(26,26,46,0.07)'
                  : '0 4px 14px rgba(26,26,46,0.07)',
                transform,
                opacity,
                zIndex,
                transition: 'all 0.50s cubic-bezier(0.34, 1.26, 0.64, 1)',
                backdropFilter: 'blur(8px)',
                WebkitBackdropFilter: 'blur(8px)',
                display: 'flex',
                flexDirection: 'column',
                cursor: isActive ? 'pointer' : 'default',
              }}
            >
              {/* Large photo — top half of card */}
              <div style={{
                width: '100%',
                height: '52%',
                flexShrink: 0,
                position: 'relative',
                overflow: 'hidden',
              }}>
                {item.photoUrl ? (
                  <img
                    src={item.photoUrl}
                    alt={item.name}
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                ) : (
                  /* Placeholder — swap photoUrl to a real image URL per testimonial to replace */
                  <div style={{
                    width: '100%', height: '100%',
                    background: item.placeholderGradient,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}>
                    <svg viewBox="0 0 200 160" fill="none" xmlns="http://www.w3.org/2000/svg"
                      style={{ width: '60%', maxWidth: 160, opacity: 0.55 }}>
                      {/* Parent */}
                      <circle cx="90" cy="44" r="26" fill="rgba(26,26,46,0.22)" />
                      <ellipse cx="90" cy="112" rx="38" ry="28" fill="rgba(26,26,46,0.22)" />
                      {/* Child */}
                      <circle cx="140" cy="58" r="18" fill="rgba(26,26,46,0.18)" />
                      <ellipse cx="140" cy="114" rx="26" ry="20" fill="rgba(26,26,46,0.18)" />
                      {/* Held hands */}
                      <rect x="118" y="100" width="14" height="7" rx="3.5" fill="rgba(26,26,46,0.20)" />
                    </svg>
                  </div>
                )}
              </div>

              {/* Text content */}
              <div style={{ padding: '18px 24px', display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'space-between' }}>
                {/* Stars */}
                <div style={{ display: 'flex', gap: 2, marginBottom: 8 }}>
                  {Array.from({ length: item.rating }).map((_, j) => (
                    <span key={j} style={{ color: '#f59e0b', fontSize: 14 }}>★</span>
                  ))}
                </div>

                {/* Review text */}
                <p style={{
                  fontSize: 13,
                  lineHeight: 1.65,
                  color: 'rgba(26,26,46,0.76)',
                  fontFamily: "'Urbanist', system-ui, sans-serif",
                  fontStyle: 'italic',
                  flex: 1,
                  marginBottom: 14,
                }}>
                  "{item.review}"
                </p>

                {/* Author */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{
                    width: 36, height: 36, borderRadius: '50%',
                    background: 'rgba(26,26,46,0.08)',
                    flexShrink: 0,
                    overflow: 'hidden',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}>
                    {item.photoUrl ? (
                      <img src={item.photoUrl} alt={item.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <svg viewBox="0 0 36 36" fill="none" style={{ width: '100%', height: '100%' }}>
                        <circle cx="18" cy="14" r="7" fill="rgba(26,26,46,0.28)" />
                        <ellipse cx="18" cy="30" rx="11" ry="8" fill="rgba(26,26,46,0.28)" />
                      </svg>
                    )}
                  </div>
                  <div>
                    <p style={{ fontWeight: 700, fontSize: 13, color: '#1a1a2e', fontFamily: "'Urbanist', system-ui, sans-serif", marginBottom: 2 }}>
                      {item.name}
                    </p>
                    <p style={{ fontSize: 11, color: 'rgba(26,26,46,0.48)', fontFamily: "'Urbanist', system-ui, sans-serif" }}>
                      {item.childAge}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Scroll hint */}
      <p style={{
        marginTop: 20,
        fontSize: 11,
        letterSpacing: '0.13em',
        textTransform: 'uppercase',
        color: 'rgba(26,26,46,0.32)',
        fontFamily: "'Urbanist', system-ui, sans-serif",
        fontWeight: 600,
      }}>
        {activeIdx < n - 1 ? 'Scroll over cards for more' : '✓ All reviews'}
      </p>
    </div>
  );
};
