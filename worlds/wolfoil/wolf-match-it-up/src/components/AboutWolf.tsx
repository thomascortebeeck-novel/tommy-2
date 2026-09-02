export function AboutWolf() {
  return (
    <section className="mt-10 px-6">
      <h2 className="font-display text-2xl font-black tracking-tight text-white">
        About Wolf
      </h2>
      {/* TODO(wolf-asset): replace this placeholder blurb with Wolf's official
          150–250-word About Wolf copy once received. */}
      <p className="mt-3 text-sm leading-relaxed text-white/70">
        Wolf Lubricants formulates high-performance oils and fluids for engines
        that live at the edge. As an official partner of the FIA World Rally
        Championship, we bring the same precision that keeps rally cars on the
        stages to every bottle on the shelf. The Wolf Power Space travels with
        the WRC circus — stop by at the events flagged above to meet the team,
        try the game live, and see what the drivers put in their machines.
      </p>
      <a
        href="https://www.wolflubes.com"
        target="_blank"
        rel="noopener noreferrer"
        className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-wolf-cyan hover:underline"
      >
        wolflubes.com →
      </a>
    </section>
  );
}
