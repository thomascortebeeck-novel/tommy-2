import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Sparkle } from "./ui/Sparkle";

interface Testimonial {
  quote: string;
  author: string;
  role: string;
}

/**
 * Per-testimonial avatar art. Deliberately NOT photos of "customers" — the app is
 * pre-launch, so a gradient monogram is the honest, on-brand choice. `image` is
 * left as a future hook: drop in a real portrait URL and it renders instead.
 */
const AVATARS = [
  { initials: "L&S", art: "linear-gradient(135deg, #7c3aed, #ec4899)", image: "" },
  { initials: "YB", art: "linear-gradient(135deg, #a855f7, #7c3aed)", image: "" },
  { initials: "BT", art: "linear-gradient(135deg, #ec4899, #a855f7)", image: "" },
] as const;

const AUTOPLAY_MS = 6500;

/** Position of avatar `i` in the shuffled stack, relative to the active one. */
function stackStyle(rel: number, reduced: boolean): React.CSSProperties {
  if (reduced) {
    return { opacity: rel === 0 ? 1 : 0, zIndex: rel === 0 ? 30 : 0 };
  }
  if (rel === 0) return { transform: "rotate(0deg) scale(1)", opacity: 1, zIndex: 30 };
  if (rel === 1)
    return { transform: "translateX(11%) rotate(8deg) scale(0.9)", opacity: 0.4, zIndex: 10 };
  return { transform: "translateX(-11%) rotate(-8deg) scale(0.9)", opacity: 0.4, zIndex: 20 };
}

/**
 * Animated testimonials (brief) — the Aceternity "rotating stack" motion: the
 * active portrait sits upright and forward while the others fan behind with a tilt;
 * advancing shuffles the stack and cross-fades the quote. Auto-advances, pausing on
 * hover/focus, with manual prev/next + dots. Under prefers-reduced-motion the stack
 * stops rotating, autoplay is off, and only the active avatar shows — controls still
 * work. Testimonials + avatars stay index-aligned; avatars are brand monograms.
 */
export function AnimatedTestimonials() {
  const { t } = useTranslation();
  const items = t("landing.testimonials", { returnObjects: true }) as Testimonial[];
  const n = items.length;

  const [active, setActive] = useState(0);
  const [reduced, setReduced] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (reduced || paused || n < 2) return;
    const id = setInterval(() => setActive((a) => (a + 1) % n), AUTOPLAY_MS);
    return () => clearInterval(id);
  }, [reduced, paused, n]);

  if (!n) return null;
  const go = (i: number) => setActive((i + n) % n);
  const item = items[active];
  if (!item) return null;

  return (
    <section className="max-w-5xl mx-auto px-4 py-[74px]">
      <div
        className="flex flex-col items-center gap-10 md:flex-row md:gap-14"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocusCapture={() => setPaused(true)}
        onBlurCapture={() => setPaused(false)}
      >
        {/* Avatar stack */}
        <div className="relative h-56 w-56 flex-none sm:h-64 sm:w-64" aria-hidden="true">
          {AVATARS.slice(0, n).map((av, i) => {
            const rel = (i - active + n) % n;
            return (
              <div
                key={i}
                className="absolute inset-0 grid place-items-center overflow-hidden rounded-[2rem] shadow-novel-long transition-all duration-700 ease-out"
                style={{ background: av.art, ...stackStyle(rel, reduced) }}
              >
                {av.image ? (
                  <img src={av.image} alt="" className="h-full w-full object-cover" />
                ) : (
                  <span className="font-marker text-5xl text-white/95 drop-shadow-sm">
                    {av.initials}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Quote + author + controls */}
        <div className="flex flex-1 flex-col items-center text-center md:items-start md:text-left">
          <Sparkle size={28} className="mb-4" />
          <div
            key={active}
            className="motion-safe:animate-[novel-reveal-up_0.5s_ease-out]"
          >
            <blockquote className="font-hand text-2xl leading-snug text-ink md:text-3xl">
              “{item.quote}”
            </blockquote>
            <div className="mt-5">
              <p className="font-marker text-lg text-ink">{item.author}</p>
              <p className="font-sans text-sm text-ink-soft">{item.role}</p>
            </div>
          </div>

          {n > 1 && (
            <div className="mt-8 flex items-center gap-4">
              <button
                type="button"
                onClick={() => go(active - 1)}
                aria-label={t("landing.testimonialsPrev")}
                className="grid h-11 w-11 place-items-center rounded-full border border-cream-deep text-ink-soft transition-colors hover:border-magenta hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle"
              >
                ‹
              </button>
              <ul className="flex items-center gap-2">
                {items.map((_, i) => (
                  <li key={i}>
                    <button
                      type="button"
                      onClick={() => go(i)}
                      aria-label={t("landing.testimonialsGoto", { n: i + 1 })}
                      aria-current={i === active}
                      className="grid h-11 w-6 place-items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle rounded-full"
                    >
                      {/* Visual dot stays small; the button is the 44px tap target. */}
                      <span
                        className={[
                          "h-2 rounded-full transition-all",
                          i === active ? "w-6 bg-magenta" : "w-2 bg-cream-deep hover:bg-periwinkle",
                        ].join(" ")}
                      />
                    </button>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => go(active + 1)}
                aria-label={t("landing.testimonialsNext")}
                className="grid h-11 w-11 place-items-center rounded-full border border-cream-deep text-ink-soft transition-colors hover:border-magenta hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle"
              >
                ›
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
