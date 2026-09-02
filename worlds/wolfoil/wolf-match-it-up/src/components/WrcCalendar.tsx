import { WRC_RALLIES, type Rally } from '../lib/wrc';

function RallyRow({ r }: { r: Rally }) {
  const isPast = r.status === 'past';
  const wolf = r.wolfBooth;

  return (
    <div
      className={`flex items-center gap-3 rounded-xl border px-3 py-3 transition ${
        isPast
          ? 'border-white/5 bg-white/[0.03] opacity-40'
          : wolf
            ? 'border-wolf-cyan/60 bg-wolf-cyan/10'
            : 'border-white/10 bg-white/[0.04]'
      }`}
    >
      <div
        className={`flex h-10 w-6 shrink-0 items-center justify-center font-display text-lg font-black ${
          isPast
            ? 'text-white/40'
            : wolf
              ? 'text-wolf-cyan'
              : 'text-white/60'
        }`}
        aria-hidden
      >
        {r.round}
      </div>
      <div className="min-w-0 flex-1">
        <div className={`truncate text-base font-semibold ${isPast ? 'text-white/60' : 'text-white'}`}>
          {r.name}
        </div>
        <div className={`text-[11px] uppercase tracking-widest ${isPast ? 'text-white/30' : 'text-white/50'}`}>
          {r.dates}
        </div>
      </div>
      {wolf && (
        <span
          className={`shrink-0 text-2xl leading-none ${
            isPast ? 'text-white/40' : 'text-wolf-cyan'
          }`}
          aria-label="Wolf Power Space present"
          title="Wolf Power Space present"
        >
          ★
        </span>
      )}
    </div>
  );
}

export function WrcCalendar() {
  const upcoming = WRC_RALLIES.filter((r) => r.status !== 'past');
  const past = WRC_RALLIES.filter((r) => r.status === 'past');

  return (
    <section className="mt-10 px-6">
      <div className="flex items-baseline justify-between">
        <h2 className="font-display text-2xl font-black tracking-tight text-white">
          WRC 2026
        </h2>
        <span className="text-[10px] uppercase tracking-[0.3em] text-wolf-cyan">
          ★ Match It Up on-site
        </span>
      </div>
      <div className="mt-4 space-y-2">
        {upcoming.map((r) => (
          <RallyRow key={r.id} r={r} />
        ))}
        {past.length > 0 && (
          <div className="flex items-center gap-3 pt-4 pb-1">
            <div className="h-px flex-1 bg-white/10" />
            <span className="text-[10px] uppercase tracking-[0.3em] text-white/40">
              Past rallies
            </span>
            <div className="h-px flex-1 bg-white/10" />
          </div>
        )}
        {past.map((r) => (
          <RallyRow key={r.id} r={r} />
        ))}
      </div>
    </section>
  );
}
