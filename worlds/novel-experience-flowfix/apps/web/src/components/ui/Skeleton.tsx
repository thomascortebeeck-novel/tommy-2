import React from "react";

type Radius = "sm" | "md" | "lg" | "full";

const radiusClass: Record<Radius, string> = {
  sm: "rounded-md",
  md: "rounded-novel",
  lg: "rounded-novel-lg",
  full: "rounded-novel-pill",
};

interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Corner rounding — match the real element (pill chips/buttons → "full"). */
  radius?: Radius;
}

/**
 * Mystery-styled shimmer placeholder. A cream-deep block with a soft light sweep
 * (the sweep is gated behind `prefers-reduced-motion` in index.css — reduced-motion
 * users get a calm static block). Decorative only, so it's `aria-hidden`; the
 * wrapping loader carries the `role="status"` + label for assistive tech.
 *
 * Always size it (via `className` h-/w- utilities) to the real content it stands in
 * for, so swapping in the loaded UI causes no layout shift (CLS).
 */
export function Skeleton({ radius = "md", className = "", ...props }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      {...props}
      className={["skeleton", radiusClass[radius], className].join(" ")}
    />
  );
}
