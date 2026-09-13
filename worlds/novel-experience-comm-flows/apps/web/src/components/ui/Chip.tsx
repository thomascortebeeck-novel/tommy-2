import React from "react";
import { focusRing, motionSafePress } from "./styles";

interface ChipProps {
  children: React.ReactNode;
  /** Optional leading glyph/icon (e.g. a Sparkle). */
  icon?: React.ReactNode;
  /** Selected (toggled-on) visual state. Presence makes the chip interactive. */
  selected?: boolean;
  /** Click handler. Presence makes the chip a `<button aria-pressed>`. */
  onClick?: () => void;
  className?: string;
}

const base =
  "inline-flex items-center gap-1.5 rounded-novel-pill px-4 py-1.5 text-sm";

/**
 * Mystery taste chip. With `onClick`/`selected` it renders an interactive
 * `aria-pressed` toggle: gradient fill + `text-ink` when selected (AA-contrast — no
 * white-on-magenta), hairline cream when not. Without them it's a static info chip
 * (the role {@link Tag} fills). Reduced-motion-safe press via `motionSafePress`.
 */
export function Chip({ children, icon, selected, onClick, className = "" }: ChipProps) {
  const interactive = typeof onClick === "function" || selected !== undefined;

  if (!interactive) {
    return (
      <span
        className={[base, "bg-cream-deep font-medium text-ink-soft", className].join(" ")}
      >
        {icon}
        {children}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={!!selected}
      className={[
        base,
        // Interactive chips are tap targets: 44px minimum (WCAG 2.5.5).
        "min-h-11 border font-semibold",
        focusRing,
        motionSafePress,
        selected
          ? "bg-novel-01 border-transparent text-ink shadow-novel"
          : "border-cream-deep bg-cream text-ink-soft hover:border-magenta hover:text-ink",
        className,
      ].join(" ")}
    >
      {icon}
      {children}
    </button>
  );
}
