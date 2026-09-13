import React from "react";

/**
 * Shared 24×24 line icons in the hand-drawn spirit (round caps, 2px stroke).
 * THE canonical activity/restaurant/theme glyphs — used by the discovery
 * ThemeCard, the booking form's slot cards and mode picker, and anywhere else
 * a slot kind needs a visual. One source so the icons match across the site.
 */

type IconProps = { className?: string };

/** Activity — a ticket. */
export function TicketIcon({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 9a2 2 0 0 0 0 6v3h16v-3a2 2 0 0 0 0-6V6H4z" />
      <path d="M12 6v2.5M12 11v2M12 15.5V18" />
    </svg>
  );
}

/** Restaurant — fork & knife. */
export function ForkIcon({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 3v7a2 2 0 0 0 2 2v9M5 3v5M9 3v5" />
      <path d="M17 3q-3 6 0 10v8" />
    </svg>
  );
}

/** Theme evening — a spark. */
export function SparkIcon({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z" />
    </svg>
  );
}

/** The icon for a booking slot kind. */
export function SlotKindIcon({ kind, className }: { kind: "activity" | "restaurant"; className?: string }) {
  return kind === "activity" ? <TicketIcon className={className} /> : <ForkIcon className={className} />;
}
