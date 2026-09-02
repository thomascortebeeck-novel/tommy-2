import { WRC_RALLIES } from '../lib/wrc';

// Wolf brand ambassador section. Currently: Marcus Grönholm at Rally
// Finland. Hides itself once Finland moves into the 'past' status so the
// section doesn't linger stale.
export function AmbassadorCallout() {
  const finland = WRC_RALLIES.find(
    (r) => r.id === 'finland' && r.ambassador && r.status !== 'past',
  );
  if (!finland) return null;

  return (
    <section className="mt-8 px-5">
      <div className="relative overflow-hidden rounded-2xl border border-wolf-cyan/40 bg-gradient-to-br from-wolf-cyan/10 to-transparent">
        <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-wolf-cyan/20 blur-3xl" />

        <div className="relative flex flex-col gap-4 p-5 sm:flex-row sm:items-start">
          <img
            src="/ambassador-marcus.webp"
            alt="Marcus Grönholm"
            className="h-28 w-28 shrink-0 self-center rounded-2xl object-cover ring-2 ring-wolf-cyan/50 sm:self-start"
          />

          <div className="min-w-0 flex-1 text-center sm:text-left">
            <div className="text-[10px] uppercase tracking-[0.3em] text-wolf-cyan">
              ★ Wolf Brand Ambassador
            </div>
            <h3 className="mt-1.5 font-display text-2xl font-black leading-tight text-white">
              Marcus Grönholm
            </h3>
            <p className="mt-2 text-[13px] leading-relaxed text-white/80">
              Two-time World Rally Champion. 30 rally victories. Meet him at
              the Wolf Power Space during {finland.fullName}.
            </p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-[10px] uppercase tracking-widest text-white/60 sm:justify-start">
              <span className="rounded-full bg-wolf-cyan px-2.5 py-1 font-bold text-wolf-primary">
                {finland.dates}
              </span>
              <span>Round {finland.round} / 14</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
