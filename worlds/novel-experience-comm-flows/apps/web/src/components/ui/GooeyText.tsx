import { useEffect, useId, useRef, useState } from "react";

interface GooeyTextProps {
  /** The words to cycle through. The first is the static/reduced-motion fallback. */
  words: string[];
  /** Typography + colour for each word (e.g. "text-magenta-deep font-bold"). */
  className?: string;
  /** Seconds of blur-merge between two words. */
  morphTime?: number;
  /** Seconds a word holds crisp before the next morph. */
  cooldownTime?: number;
}

/**
 * Gooey text morphing (DESIGN-TARGET §3) — one word liquefies into the next through
 * an SVG alpha-threshold filter, the classic "metaball" merge. Pure CSS/SVG + a
 * single rAF loop; no animation library.
 *
 * Self-sizing: every word is stacked in one CSS-grid cell, so the box is as wide as
 * the widest word with no JS measurement. Only two words are ever visible at once
 * (the outgoing one blurring away, the incoming one sharpening in); the parent's
 * `url(#goo)` filter thresholds their blurred overlap into a single gooey blob.
 *
 * Accessibility: the animated words are aria-hidden and a visually-hidden span
 * carries stable real text for AT (aria-label is prohibited on generic spans —
 * axe `aria-prohibited-attr`). Under `prefers-reduced-motion: reduce` (and before
 * hydration) it renders the first word statically — no motion, crawlers see text.
 */
export function GooeyText({
  words,
  className = "",
  // Operator 2026-07-07: a 0.9s morph every 1.9s left the headline blurred a
  // third of the time — it read as broken. Quicker merge, longer crisp hold.
  morphTime = 0.6,
  cooldownTime = 3.8,
}: GooeyTextProps) {
  const rawId = useId();
  const filterId = `goo-${rawId.replace(/:/g, "")}`;
  const refs = useRef<(HTMLSpanElement | null)[]>([]);
  // Start "reduced" so the very first paint (and SSR/crawlers) is a static word;
  // the effect flips it on only when motion is actually allowed.
  const [animate, setAnimate] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setAnimate(!mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!animate || words.length < 2) return;
    const els = refs.current;
    let index = 0;
    let morph = 0;
    let cooldown = cooldownTime;
    let last = performance.now();
    let raf = 0;

    const set = (el: HTMLSpanElement | null | undefined, opacity: number, blur: number) => {
      if (!el) return;
      el.style.opacity = String(opacity);
      el.style.filter = `blur(${blur}px)`;
    };

    // fraction 0 → current crisp / next hidden; fraction 1 → next crisp.
    const paint = (fraction: number) => {
      const cur = els[index % words.length];
      const nxt = els[(index + 1) % words.length];
      set(nxt, Math.pow(fraction, 0.4), Math.min(8 / fraction - 8, 100));
      const inv = 1 - fraction;
      set(cur, Math.pow(inv, 0.4), Math.min(8 / inv - 8, 100));
    };

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = (now - last) / 1000;
      last = now;
      cooldown -= dt;
      if (cooldown > 0) {
        paint(0);
        return;
      }
      morph += dt;
      const fraction = Math.min(morph / morphTime, 1);
      paint(fraction);
      if (fraction >= 1) {
        morph = 0;
        cooldown = cooldownTime;
        index = (index + 1) % words.length;
      }
    };

    els.forEach((el, i) => set(el, i === 0 ? 1 : 0, i === 0 ? 0 : 100));
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [animate, words, morphTime, cooldownTime]);

  if (!animate || words.length < 2) {
    return <span className={className}>{words[0]}</span>;
  }

  return (
    <span
      className="relative inline-grid align-baseline"
      style={{ filter: `url(#${filterId})` }}
    >
      <span className="sr-only">{words[0]}</span>
      <svg aria-hidden="true" className="absolute h-0 w-0" focusable="false">
        <defs>
          <filter id={filterId}>
            {/* Alpha threshold: sharpen the blurred overlap into a gooey blob. */}
            <feColorMatrix
              in="SourceGraphic"
              type="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 19 -8"
            />
          </filter>
        </defs>
      </svg>
      {words.map((word, i) => (
        <span
          key={word}
          ref={(el) => {
            refs.current[i] = el;
          }}
          aria-hidden="true"
          className={["col-start-1 row-start-1 whitespace-nowrap", className].join(" ")}
          style={{ opacity: i === 0 ? 1 : 0 }}
        >
          {word}
        </span>
      ))}
    </span>
  );
}
