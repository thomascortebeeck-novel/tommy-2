import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, type PanInfo } from 'framer-motion';
import { Background } from '../components/Background';
import { WolfLogo } from '../components/WolfLogo';

interface Slide {
  key: string;
  title: string;
  body: string;
  art: string;
  artAspect: 'portrait' | 'landscape';
}

const SLIDES: Slide[] = [
  {
    key: 'spot',
    title: 'Spot the car part.',
    body: 'A car part flashes up on screen. Eyes on it.',
    art: '/parts/04_engine.png',
    artAspect: 'portrait',
  },
  {
    key: 'match',
    title: 'Match the right Wolf product.',
    body: 'Every part has a matching Wolf product — drag it into place.',
    art: '/bottles/wolf_officialtech_5w30_ms_sfe.png',
    artAspect: 'landscape',
  },
  {
    key: 'clock',
    title: 'Beat the clock.',
    body: 'Speed gets you far. Precision gets you first.',
    art: '/parts/03_brake_disc.png',
    artAspect: 'portrait',
  },
];

export default function HowToPlay() {
  const navigate = useNavigate();
  const [idx, setIdx] = useState(0);
  const trackRef = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);

  useEffect(() => {
    if (!trackRef.current) return;
    const el = trackRef.current;
    const update = () => setW(el.offsetWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const onDragEnd = (_: unknown, info: PanInfo) => {
    const swipe = info.offset.x;
    const velocity = info.velocity.x;
    const threshold = w / 4;
    if ((swipe < -threshold || velocity < -400) && idx < SLIDES.length - 1) {
      setIdx(idx + 1);
    } else if ((swipe > threshold || velocity > 400) && idx > 0) {
      setIdx(idx - 1);
    }
  };

  const isLast = idx === SLIDES.length - 1;
  const onNext = () => (isLast ? navigate('/game') : setIdx(idx + 1));

  return (
    <Background>
      <div className="flex h-full flex-col px-6 pb-6 pt-6">
        {/* Top bar */}
        <div className="flex items-center justify-between">
          <Link to="/nickname" className="text-sm text-white/60 hover:text-white">
            ← Back
          </Link>
          <WolfLogo className="h-7 w-auto opacity-80" />
          <button
            onClick={() => navigate('/game')}
            className="text-sm text-white/60 hover:text-white"
          >
            Skip
          </button>
        </div>

        <h1 className="mt-3 font-display text-4xl font-extrabold tracking-tight text-white">
          How to play
        </h1>

        {/* Slider viewport */}
        <div
          ref={trackRef}
          className="relative mt-6 min-h-0 flex-1 overflow-hidden"
        >
          <motion.div
            className="flex h-full"
            drag="x"
            dragConstraints={{
              left: -(SLIDES.length - 1) * w,
              right: 0,
            }}
            dragElastic={0.15}
            dragMomentum={false}
            animate={{ x: -idx * w }}
            transition={{ type: 'spring', stiffness: 260, damping: 30 }}
            onDragEnd={onDragEnd}
            style={{ touchAction: 'pan-y' }}
          >
            {SLIDES.map((s, i) => (
              <div
                key={s.key}
                className="flex h-full shrink-0 flex-col items-center px-1"
                style={{ width: w || '100%' }}
              >
                <div className="mb-3 mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-wolf-cyan font-display text-lg font-black text-wolf-primary">
                  {i + 1}
                </div>
                <div className="mb-4 flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-white/5 p-3">
                  <img
                    src={s.art}
                    alt=""
                    className={
                      s.artAspect === 'portrait'
                        ? 'h-full max-h-full w-auto object-contain'
                        : 'max-h-full w-auto object-contain'
                    }
                    draggable={false}
                  />
                </div>
                <div className="shrink-0 text-center font-display text-3xl font-extrabold leading-tight text-white">
                  {s.title}
                </div>
                <p className="mt-2 shrink-0 max-w-[300px] text-center text-sm leading-relaxed text-white/70">
                  {s.body}
                </p>
              </div>
            ))}
          </motion.div>
        </div>

        {/* Dots */}
        <div className="mt-4 flex justify-center gap-2">
          {SLIDES.map((_, i) => (
            <button
              key={i}
              onClick={() => setIdx(i)}
              aria-label={`Go to step ${i + 1}`}
              className={`h-2 rounded-full transition-all ${
                i === idx ? 'w-8 bg-wolf-cyan' : 'w-2 bg-white/25'
              }`}
            />
          ))}
        </div>

        <button onClick={onNext} className="btn-primary mt-4">
          {isLast ? "LET'S GO" : 'NEXT'}
        </button>
      </div>
    </Background>
  );
}
