/**
 * BookCoverSwiper — Tinder-style swipeable card stack for the 4 book covers.
 * Mouse and touch drag support. Cards cycle infinitely.
 * Inspired by: https://21st.dev/community/components/easemize/image-swiper
 */
import React, { useState, useRef, useCallback, useEffect } from 'react';
import farmAnimals from '@/assets/story-examples/farm-animals.png';
import friendlyDragon from '@/assets/story-examples/friendly-dragon.png';
import lostTreasure from '@/assets/story-examples/lost-treasure.png';
import grandMatch from '@/assets/story-examples/grand-match.png';

const covers = [
  { src: farmAnimals,    alt: 'Julissa y los Animales de la Granja', style: 'Watercolor',    age: '4-6', language: 'ES' },
  { src: friendlyDragon, alt: 'Thomas en de Vriendelijke Draak',     style: '2D Storybook',  age: '5-7', language: 'NL' },
  { src: lostTreasure,   alt: 'Captain Julissa and the Lost Treasure',style: '3D Cartoon',   age: '5-7', language: 'EN' },
  { src: grandMatch,     alt: 'Jonas et le Grand Match',              style: 'Anime',         age: '6-8', language: 'FR' },
];

const SWIPE_THRESHOLD = 70; // px to trigger a swipe

function getCardSize() {
  if (typeof window === 'undefined') return { w: 280, h: 374 };
  const vw = window.innerWidth;
  if (vw >= 1280) return { w: 400, h: 536 };
  if (vw >= 1024) return { w: 340, h: 456 };
  if (vw >= 768)  return { w: 300, h: 402 };
  return { w: 260, h: 348 };
}

interface DragInfo {
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  active: boolean;
}

export const BookCoverSwiper: React.FC = () => {
  const [topIdx, setTopIdx] = useState(0); // which cover is on top (mod covers.length)
  const [exiting, setExiting] = useState<'left' | 'right' | null>(null);
  const drag = useRef<DragInfo>({ startX: 0, startY: 0, currentX: 0, currentY: 0, active: false });
  const [dragDelta, setDragDelta] = useState({ x: 0, y: 0 });
  const [cardSize, setCardSize] = useState(getCardSize);

  useEffect(() => {
    const onResize = () => setCardSize(getCardSize());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const CARD_W = cardSize.w;
  const CARD_H = cardSize.h;

  const dismiss = useCallback((dir: 'left' | 'right') => {
    if (exiting) return;
    setExiting(dir);
    setTimeout(() => {
      setTopIdx(i => (i + 1) % covers.length);
      setExiting(null);
      setDragDelta({ x: 0, y: 0 });
    }, 380);
  }, [exiting]);

  // ── Mouse handlers ──
  const onMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    drag.current = { startX: e.clientX, startY: e.clientY, currentX: e.clientX, currentY: e.clientY, active: true };
  };

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!drag.current.active) return;
      drag.current.currentX = e.clientX;
      drag.current.currentY = e.clientY;
      setDragDelta({
        x: e.clientX - drag.current.startX,
        y: e.clientY - drag.current.startY,
      });
    };
    const onUp = (e: MouseEvent) => {
      if (!drag.current.active) return;
      drag.current.active = false;
      const dx = e.clientX - drag.current.startX;
      if (Math.abs(dx) >= SWIPE_THRESHOLD) {
        dismiss(dx > 0 ? 'right' : 'left');
      } else {
        setDragDelta({ x: 0, y: 0 });
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [dismiss]);

  // ── Touch handlers ──
  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    drag.current = { startX: t.clientX, startY: t.clientY, currentX: t.clientX, currentY: t.clientY, active: true };
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (!drag.current.active) return;
    const t = e.touches[0];
    drag.current.currentX = t.clientX;
    drag.current.currentY = t.clientY;
    setDragDelta({ x: t.clientX - drag.current.startX, y: t.clientY - drag.current.startY });
  };
  const onTouchEnd = () => {
    if (!drag.current.active) return;
    drag.current.active = false;
    const dx = drag.current.currentX - drag.current.startX;
    if (Math.abs(dx) >= SWIPE_THRESHOLD) {
      dismiss(dx > 0 ? 'right' : 'left');
    } else {
      setDragDelta({ x: 0, y: 0 });
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 20 }}>
      {/* Card stack */}
      <div
        style={{
          position: 'relative',
          width: CARD_W,
          height: CARD_H + Math.round(CARD_H * 0.1), // extra for stack peeking
        }}
      >
        {/* Render in reverse so top card is last (highest z-index) */}
        {[3, 2, 1, 0].map(stackOffset => {
          const cardIdx = (topIdx + stackOffset) % covers.length;
          const cover = covers[cardIdx];
          const isTop = stackOffset === 0;
          const isExiting = isTop && !!exiting;
          const isDragging = isTop && drag.current.active;

          // Stack peek offsets — scale with card size
          const peekY = stackOffset * Math.round(CARD_H * 0.032);
          const peekScale = 1 - stackOffset * 0.045;
          const peekRot = stackOffset % 2 === 0 ? -stackOffset * 1.8 : stackOffset * 1.8;

          // Top card transforms
          const topDx = isExiting
            ? (exiting === 'right' ? 600 : -600)
            : isDragging ? dragDelta.x : 0;
          const topDy = isExiting ? dragDelta.y : isDragging ? dragDelta.y * 0.25 : 0;
          const topRot = isExiting
            ? (exiting === 'right' ? 28 : -28)
            : isDragging ? dragDelta.x * 0.045 : 0;

          const transform = isTop
            ? `translate(${topDx}px, ${topDy}px) rotate(${topRot}deg)`
            : `translateY(${peekY}px) scale(${peekScale}) rotate(${peekRot}deg)`;

          const transition = (isTop && isDragging)
            ? 'none'
            : isExiting
            ? 'transform 0.38s cubic-bezier(0.55, 0, 1, 0.45), opacity 0.35s ease'
            : 'transform 0.38s cubic-bezier(0.34, 1.26, 0.64, 1)';

          // Swipe direction tint
          const tintOpacity = isTop && isDragging
            ? Math.min(0.25, Math.abs(dragDelta.x) / 300)
            : 0;
          const tintColor = dragDelta.x > 0
            ? `rgba(100,220,130,${tintOpacity})`
            : `rgba(255,90,90,${tintOpacity})`;

          return (
            <div
              key={`card-${cardIdx}-${topIdx}`}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: CARD_W,
                height: CARD_H,
                borderRadius: 16,
                overflow: 'hidden',
                boxShadow: isTop
                  ? '0 20px 56px -8px rgba(26,26,46,0.22), 0 8px 20px -4px rgba(26,26,46,0.10)'
                  : `0 ${4 + stackOffset * 3}px ${12 + stackOffset * 8}px rgba(26,26,46,0.10)`,
                transform,
                transition,
                zIndex: 10 - stackOffset,
                opacity: isExiting ? 0 : 1,
                cursor: isTop ? (drag.current.active ? 'grabbing' : 'grab') : 'default',
                userSelect: 'none',
                WebkitUserSelect: 'none',
              }}
              onMouseDown={isTop ? onMouseDown : undefined}
              onTouchStart={isTop ? onTouchStart : undefined}
              onTouchMove={isTop ? onTouchMove : undefined}
              onTouchEnd={isTop ? onTouchEnd : undefined}
            >
              <img
                src={cover.src}
                alt={cover.alt}
                draggable={false}
                style={{ width: '100%', height: '100%', objectFit: 'cover', pointerEvents: 'none' }}
              />

              {/* Swipe tint overlay */}
              {isTop && (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    background: tintColor,
                    transition: drag.current.active ? 'none' : 'background 0.2s',
                    pointerEvents: 'none',
                  }}
                />
              )}

              {/* Badges */}
              <div style={{ position: 'absolute', bottom: 8, left: 8, display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                {[cover.style, cover.age + ' yrs', cover.language].map(label => (
                  <span
                    key={label}
                    style={{
                      background: 'rgba(255,255,255,0.92)',
                      backdropFilter: 'blur(6px)',
                      WebkitBackdropFilter: 'blur(6px)',
                      fontSize: 9,
                      fontWeight: 700,
                      padding: '2px 7px',
                      borderRadius: 999,
                      color: '#1a1a2e',
                      fontFamily: "'Urbanist', system-ui, sans-serif",
                      letterSpacing: '0.04em',
                    }}
                  >
                    {label}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* Dot indicators */}
      <div style={{ display: 'flex', gap: 6 }}>
        {covers.map((_, i) => (
          <div
            key={i}
            style={{
              width: i === topIdx ? 20 : 6,
              height: 6,
              borderRadius: 999,
              background: i === topIdx ? '#1a1a2e' : 'rgba(26,26,46,0.2)',
              transition: 'all 0.3s ease',
            }}
          />
        ))}
      </div>

    </div>
  );
};
