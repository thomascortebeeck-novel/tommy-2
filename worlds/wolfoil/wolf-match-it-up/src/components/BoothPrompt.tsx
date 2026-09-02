import { WRC_RALLIES } from '../lib/wrc';

// Small prompt on the Result screen pointing the player at Wolf Power Space
// stops where they can claim their prize.
export function BoothPrompt() {
  const upcoming = WRC_RALLIES.filter(
    (r) => r.status !== 'past' && r.wolfBooth,
  ).slice(0, 3);

  if (upcoming.length === 0) return null;

  return (
    <div className="rounded-2xl border border-wolf-cyan/40 bg-wolf-cyan/10 p-4">
      <div className="font-display text-base font-bold text-wolf-cyan">
        ★ Play &amp; win at the Wolf Oil stand
      </div>
      <p className="mt-1.5 text-sm leading-snug text-white/80">
        Visit the Wolf Oil stand at the Wolf Power Space to play the game
        live and win a prize. Catch us at any of these WRC rallies:
      </p>
      <div className="mt-3 space-y-1.5">
        {upcoming.map((r) => (
          <div
            key={r.id}
            className="flex items-center justify-between border-b border-white/5 py-1 last:border-b-0"
          >
            <span className="text-sm font-semibold text-white">
              {r.name}
              {r.ambassador && (
                <span className="ml-2 text-xs font-normal uppercase tracking-widest text-wolf-cyan">
                  ★ {r.ambassador.split(' ').pop()}
                </span>
              )}
            </span>
            <span className="text-xs uppercase tracking-widest text-white/50">
              {r.dates}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
