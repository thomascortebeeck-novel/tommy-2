/**
 * AboutUs — founder section. Inspired by dex.camera warm personal sections.
 * Photo: drop your JPG as /public/thomas.jpg — no import needed.
 */
import React, { useRef, useEffect, useState } from 'react';

const BLUE    = '#b3d5f6';
const YELLOW  = '#fbf2a6';
const INK     = '#1a1a2e';
const VANILLA = '#fdf8dc';

export const AboutUs: React.FC = () => {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [photoOk, setPhotoOk] = useState(true);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)');
    setIsMobile(mq.matches);
    const h = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  }, []);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([e]) => { if (e.isIntersecting) setVisible(true); },
      { threshold: 0.2 },
    );
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  return (
    <section
      ref={ref}
      style={{
        padding: 'clamp(60px, 8vw, 100px) clamp(20px, 5vw, 80px)',
        background: VANILLA,
        color: INK,
        overflow: 'hidden',
        position: 'relative',
      }}
    >
      {/* Background blobs — same style as StoriesForEveryOne */}
      <div aria-hidden="true" style={{
        position: 'absolute', top: '-10%', right: '-6%',
        width: 'clamp(280px, 42vw, 540px)', height: 'clamp(280px, 42vw, 540px)',
        borderRadius: '60% 40% 55% 45% / 50% 62% 38% 50%',
        background: 'radial-gradient(ellipse at 40% 40%, rgba(179,213,246,0.32) 0%, rgba(179,213,246,0.08) 55%, transparent 75%)',
        pointerEvents: 'none',
      }} />
      <div aria-hidden="true" style={{
        position: 'absolute', bottom: '-8%', left: '-5%',
        width: 'clamp(240px, 36vw, 460px)', height: 'clamp(240px, 36vw, 460px)',
        borderRadius: '45% 55% 38% 62% / 58% 42% 58% 42%',
        background: 'radial-gradient(ellipse at 55% 55%, rgba(251,242,166,0.50) 0%, rgba(251,242,166,0.12) 55%, transparent 75%)',
        pointerEvents: 'none',
      }} />

      <div style={{
        maxWidth: 1100,
        margin: '0 auto',
        display: 'grid',
        gridTemplateColumns: isMobile ? '1fr' : 'clamp(200px, 32%, 360px) 1fr',
        gap: isMobile ? 32 : 'clamp(40px, 6vw, 80px)',
        alignItems: 'center',
        position: 'relative',
        zIndex: 1,
      }}>

        {/* ── Photo ── */}
        <div style={{
          opacity: visible ? 1 : 0,
          transform: visible ? 'translateX(0) rotate(-2deg)' : 'translateX(-40px) rotate(-2deg)',
          transition: 'opacity 0.7s ease, transform 0.7s ease',
          maxWidth: isMobile ? 240 : undefined,
          margin: isMobile ? '0 auto' : undefined,
          width: '100%',
        }}>
          <div style={{
            borderRadius: 24,
            overflow: 'hidden',
            boxShadow: `0 24px 64px -12px rgba(26,26,46,0.14), 0 0 0 3px ${BLUE}40`,
            aspectRatio: '3/4',
            background: `${BLUE}20`,
          }}>
            {photoOk ? (
              <img
                src="/thomas.png"
                alt="Thomas Cortebeeck — founder of KidsNovel"
                onError={() => setPhotoOk(false)}
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            ) : (
              <div style={{
                width: '100%', height: '100%', minHeight: 300,
                display: 'flex', flexDirection: 'column',
                alignItems: 'center', justifyContent: 'center',
                gap: 10, color: `${BLUE}90`,
                fontFamily: "'Urbanist', system-ui, sans-serif", fontSize: 12,
                background: `linear-gradient(135deg, ${BLUE}15, ${YELLOW}10)`,
                textAlign: 'center', padding: 20,
              }}>
                <span style={{ fontSize: 40 }}>👤</span>
                <span>Drop your photo as<br /><strong>public/thomas.jpg</strong></span>
              </div>
            )}
          </div>
        </div>

        {/* ── Text ── */}
        <div style={{
          opacity: visible ? 1 : 0,
          transform: visible ? 'translateY(0)' : 'translateY(32px)',
          transition: 'opacity 0.7s ease 0.2s, transform 0.7s ease 0.2s',
        }}>
          <div style={{
            fontFamily: "'Urbanist', system-ui, sans-serif",
            fontWeight: 600, fontSize: 11, letterSpacing: '0.22em',
            textTransform: 'uppercase', color: BLUE,
            marginBottom: 20, display: 'flex', alignItems: 'center', gap: 8,
          }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: BLUE, display: 'inline-block' }} />
            About the founder
          </div>

          <h2 style={{
            fontFamily: "'Schoolbell', cursive",
            fontSize: 'clamp(28px, 4vw, 46px)',
            color: INK, lineHeight: 1.15, marginBottom: 20,
          }}>
            why I built this
          </h2>

          <p style={{
            fontFamily: "'Urbanist', system-ui, sans-serif",
            fontSize: 'clamp(14px, 1.6vw, 17px)', lineHeight: 1.72,
            color: 'rgba(26,26,46,0.68)', maxWidth: '52ch', marginBottom: 24,
          }}>
            Hi, I'm Thomas. Every parent I know reads the same stories on repeat.
            Night after night. Never one about their own child. So I built KidsNovel.
            Now kids open a book and find themselves inside it. Watching a child
            light up at that moment never gets old.
          </p>

          <div style={{ marginTop: 28 }}>
            <span style={{ fontFamily: "'Urbanist', system-ui, sans-serif", fontWeight: 700, fontSize: 15, color: INK }}>
              Thomas Cortebeeck
            </span>
            <span style={{ fontFamily: "'Urbanist', system-ui, sans-serif", fontSize: 13, color: 'rgba(26,26,46,0.45)', marginLeft: 10 }}>
              Founder
            </span>
          </div>
        </div>

      </div>
    </section>
  );
};
