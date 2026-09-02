import { Link } from "react-router-dom";
import type { ReactNode } from "react";

interface LiquidGlassButtonLinkProps {
  to: string;
  children: ReactNode;
  className?: string;
}

/**
 * Liquid-glass CTA (brief #6) — the hero's primary action rendered as a frosted,
 * backdrop-blurred pill. All the glass layers (tint, gloss, specular sweep) live in
 * `.novel-glass-cta` (index.css) and the sweep is prefers-reduced-motion safe. Sized
 * to match a `size="lg" shape="pill"` Button so it aligns with the secondary CTA
 * beside it. The label is z-raised so the gloss + streak stay behind the text.
 */
export function LiquidGlassButtonLink({
  to,
  children,
  className = "",
}: LiquidGlassButtonLinkProps) {
  return (
    <Link
      to={to}
      className={[
        "novel-glass-cta inline-flex items-center justify-center rounded-novel-pill px-8 py-4 text-lg font-semibold",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle focus-visible:ring-offset-2 focus-visible:ring-offset-cream",
        className,
      ].join(" ")}
    >
      <span className="relative z-10">{children}</span>
    </Link>
  );
}
