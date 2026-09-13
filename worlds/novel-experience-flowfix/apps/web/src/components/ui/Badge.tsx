import React from "react";

type BadgeTone = "live" | "soon" | "mystery" | "neutral";

interface BadgeProps {
  children: React.ReactNode;
  tone?: BadgeTone;
  icon?: React.ReactNode;
  className?: string;
}

/**
 * Tiny status label (e.g. "Live" / "Coming soon"). Smaller and lighter than a
 * {@link Chip}. All tones render dark `text-ink`/`text-ink-soft` for AA contrast.
 */
const toneClasses: Record<BadgeTone, string> = {
  live: "bg-novel-01 text-ink",
  mystery: "bg-novel-02 text-ink",
  soon: "border border-cream-deep bg-cream text-ink-soft",
  neutral: "bg-cream-deep text-ink-soft",
};

export function Badge({ children, tone = "neutral", icon, className = "" }: BadgeProps) {
  return (
    <span
      className={[
        "inline-flex items-center gap-1 rounded-novel-pill px-2.5 py-0.5 text-xs font-semibold",
        toneClasses[tone],
        className,
      ].join(" ")}
    >
      {icon}
      {children}
    </span>
  );
}
