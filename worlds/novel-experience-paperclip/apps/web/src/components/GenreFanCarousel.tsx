import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

interface Genre {
  title: string;
  teaser: string;
}

/** Vibe-scene SVG name per genre, index-aligned with the localized `landing.genres`.
 *  Each is a mystery-safe scene (apps/web/public/vibes/<key>.svg). */
const ART = ["arty", "bold", "water", "night", "play", "calm", "stage"] as const;
const artFor = (key: string) => `url('/vibes/${key}.svg') center / cover no-repeat`;

/**
 * Genre card-fan carousel (brief) — the experience "genres" fanned like a hand of
 * cards: the active one stands upright and forward, the rest splay behind with a
 * tilt. Bring one to the front by clicking it, dragging the deck, the prev/next
 * buttons, or the arrow keys. Mystery-safe: a card names a *vibe*, never a venue.
 *
 * Cards reuse the lane-card visual language (brand-gradient art, faded glyph,
 * legibility scrim, marker title). Pure CSS transforms; under prefers-reduced-motion
 * the swing is instant. Responsive: a tighter fan on mobile and the section clips its
 * edges so the side cards peek rather than trigger a horizontal scrollbar.
 */
export function GenreFanCarousel() {
  const { t } = useTranslation();
  const genres = t("landing.genres", { returnObjects: true }) as Genre[];
  const n = genres.length;

  const [active, setActive] = useState(Math.floor(n / 2));
  const [mobile, setMobile] = useState(false);
  const drag = useRef<{ x: number; moved: boolean } | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 640px)");
    const sync = () => setMobile(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  if (!n) return null;
  const clamp = (i: number) => Math.max(0, Math.min(n - 1, i));
  const go = (i: number) => setActive(clamp(i));
  const step = mobile ? 8 : 12;

  const onPointerDown = (e: React.PointerEvent) => {
    drag.current = { x: e.clientX, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.x;
    if (Math.abs(dx) > 45) {
      go(active + (dx < 0 ? 1 : -1));
      drag.current = null;
    }
  };
  const onPointerUp = () => {
    drag.current = null;
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      go(active - 1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      go(active + 1);
    }
  };

  return (
    <section className="overflow-hidden py-[74px]">
      <div className="max-w-5xl mx-auto px-4">
        <div className="flex flex-col items-center text-center gap-3 mb-8">
          <p className="font-marker text-sm font-bold uppercase tracking-[0.14em] text-magenta-deep">
            {t("landing.genresKicker")}
          </p>
          <h2 className="font-marker text-4xl text-ink">{t("landing.genresTitle")}</h2>
          <p className="font-hand text-xl text-ink-soft max-w-lg leading-relaxed">
            {t("landing.genresSubtitle")}
          </p>
        </div>

        {/* The fanned deck */}
        <div
          role="group"
          aria-roledescription="carousel"
          aria-label={t("landing.genresTitle")}
          tabIndex={0}
          onKeyDown={onKeyDown}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={onPointerUp}
          className="relative mx-auto h-[24rem] sm:h-[29rem] lg:h-[33rem] w-full max-w-4xl touch-pan-y select-none rounded-novel-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle focus-visible:ring-offset-4 focus-visible:ring-offset-cream"
        >
          {genres.map((g, i) => {
            const offset = i - active;
            const abs = Math.abs(offset);
            const hidden = abs > 3;
            const angle = offset * step;
            const lift = offset === 0 ? -12 : abs * 8;
            const scale = offset === 0 ? 1.05 : Math.max(0.82, 1 - abs * 0.06);
            const isActive = offset === 0;
            const art = artFor(ART[i % ART.length] ?? "arty");
            return (
              <button
                type="button"
                key={i}
                tabIndex={isActive ? 0 : -1}
                aria-current={isActive}
                aria-label={g.title}
                onClick={() => (isActive ? undefined : go(i))}
                className="absolute left-1/2 top-2 w-52 sm:w-64 lg:w-80 overflow-hidden rounded-novel-lg text-left shadow-novel-long transition-all duration-500 ease-out will-change-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white"
                style={{
                  aspectRatio: "3 / 4",
                  transformOrigin: "50% 150%",
                  transform: `translateX(-50%) rotate(${angle}deg) translateY(${lift}px) scale(${scale})`,
                  opacity: hidden ? 0 : offset === 0 ? 1 : Math.max(0.4, 1 - abs * 0.2),
                  zIndex: 100 - abs,
                  pointerEvents: hidden ? "none" : "auto",
                  cursor: isActive ? "default" : "pointer",
                }}
              >
                <span
                  className="absolute inset-0 bg-cover bg-center"
                  style={{ background: art }}
                  aria-hidden="true"
                />
                <span
                  aria-hidden="true"
                  className="absolute inset-0"
                  style={{
                    background:
                      "linear-gradient(to top, rgba(36,20,57,0.82), rgba(36,20,57,0.28) 45%, transparent)",
                  }}
                />
                <span className="absolute top-3 left-3 flex items-center gap-1.5 rounded-novel-pill bg-white/85 px-2.5 py-1 backdrop-blur-sm shadow-novel">
                  <span className="font-display font-extrabold text-magenta-deep text-xs leading-none">?</span>
                </span>
                <span className="absolute inset-x-0 bottom-0 flex flex-col gap-1 p-4">
                  <span className="font-marker text-white text-xl leading-tight drop-shadow-sm">
                    {g.title}
                  </span>
                  {isActive && (
                    <span className="font-hand text-sm leading-snug text-white/90">{g.teaser}</span>
                  )}
                </span>
              </button>
            );
          })}
        </div>

        {/* Controls */}
        <div className="mt-6 flex items-center justify-center gap-4">
          <button
            type="button"
            onClick={() => go(active - 1)}
            disabled={active === 0}
            aria-label={t("landing.genresPrev")}
            className="grid h-11 w-11 place-items-center rounded-full border border-cream-deep text-ink-soft transition-colors hover:border-magenta hover:text-ink disabled:opacity-30 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle"
          >
            ‹
          </button>
          <p className="font-hand text-sm text-ink-soft">{t("landing.genresHint")}</p>
          <button
            type="button"
            onClick={() => go(active + 1)}
            disabled={active === n - 1}
            aria-label={t("landing.genresNext")}
            className="grid h-11 w-11 place-items-center rounded-full border border-cream-deep text-ink-soft transition-colors hover:border-magenta hover:text-ink disabled:opacity-30 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle"
          >
            ›
          </button>
        </div>
      </div>
    </section>
  );
}
