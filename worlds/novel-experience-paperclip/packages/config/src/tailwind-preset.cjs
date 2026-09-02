/**
 * Shared Tailwind preset (PRD §9). Maps brand tokens to Tailwind utilities so
 * components use `bg-amber`, `text-ink`, `rounded-novel`, etc. Color values are
 * referenced via CSS vars defined in brand-tokens.css — the single swap point.
 */
/** @type {import('tailwindcss').Config} */
module.exports = {
  theme: {
    extend: {
      colors: {
        // Legacy `amber`/`amber-deep` slots (NOVA-67): retired aliases that now
        // resolve to magenta via brand-tokens.css. Kept only for back-compat —
        // new interactive/primary elements use `magenta`/`magenta-deep` or the
        // `bg-novel-01` gradient, never `amber`.
        amber: "var(--novel-amber)",
        "amber-deep": "var(--novel-amber-deep)",
        gold: "var(--novel-gold)",
        periwinkle: "var(--novel-periwinkle)",
        magenta: "var(--novel-magenta)",
        "magenta-deep": "var(--novel-magenta-deep)",
        ink: "var(--novel-ink)",
        "ink-soft": "var(--novel-ink-soft)",
        cream: "var(--novel-cream)",
        "cream-deep": "var(--novel-cream-deep)",
        tan: "var(--novel-tan)"
      },
      fontFamily: {
        // Consume the brand-token stacks (the single swap point) so the
        // self-hosted Outfit/Inter (NOVA-61) propagate to every utility:
        // font-sans → Inter, font-display/font-marker → Outfit, font-hand → Caveat.
        sans: ["var(--novel-font-sans)"],
        display: ["var(--novel-font-display)"],
        marker: ["var(--novel-font-marker)"],
        hand: ["var(--novel-font-hand)"]
      },
      letterSpacing: {
        display: "var(--novel-font-display-tracking)"
      },
      borderRadius: {
        novel: "var(--novel-radius)",
        "novel-lg": "var(--novel-radius-lg)",
        "novel-panel": "var(--novel-radius-panel)",
        "novel-pill": "var(--novel-radius-pill)"
      },
      boxShadow: {
        // All depth flows from the brand tokens (the single swap point) so the
        // plum-tinted soft shadows stay consistent everywhere.
        novel: "var(--novel-shadow)",
        "novel-lift": "var(--novel-shadow-lift)",
        "novel-long": "var(--novel-shadow-long)",
        "novel-glow": "var(--novel-glow)",
        "novel-glow-hover": "var(--novel-glow-hover)"
      },
      backgroundImage: {
        "novel-01": "var(--novel-gradient-01)",
        "novel-02": "var(--novel-gradient-02)"
      }
    }
  }
};
