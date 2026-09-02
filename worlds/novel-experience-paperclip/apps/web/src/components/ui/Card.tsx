import React from "react";
import { motionSafeLift } from "./styles";

type CardVariant = "plain" | "cream" | "gradient" | "gradient-border";
type Padding = "none" | "sm" | "md" | "lg";

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  padding?: Padding;
  /** Reduced-motion-safe hover lift (for clickable/feature cards). */
  lift?: boolean;
}

const paddingClasses: Record<Padding, string> = {
  none: "",
  sm: "p-4",
  md: "p-6",
  lg: "p-8",
};

const variantClasses: Record<CardVariant, string> = {
  // Big soft long shadow (0 24px 60px -28px) is the Mystery card depth; the `lift`
  // hover swaps to the deeper `shadow-novel-lift` so the progression still reads.
  plain: "bg-white shadow-novel-long",
  cream: "bg-cream shadow-novel-long",
  // Violet→magenta gradient surface (final-CTA / success). `text-ink` keeps AA contrast.
  gradient: "bg-novel-02 text-ink shadow-novel-long",
  // Gradient hairline border around a white card — see inline style below.
  "gradient-border": "bg-white shadow-novel-long",
};

/**
 * The 20px Mystery card surface. All depth/colour comes from brand tokens
 * (`shadow-novel`, `bg-novel-*`), never scattered hex. The `gradient-border`
 * variant's two-layer gradient trick is centralised here so call sites stay clean.
 */
export function Card({
  variant = "plain",
  padding = "md",
  lift = false,
  className = "",
  style,
  children,
  ...props
}: CardProps) {
  const borderStyle: React.CSSProperties | undefined =
    variant === "gradient-border"
      ? {
          background:
            "linear-gradient(white, white) padding-box, var(--novel-gradient-01) border-box",
          border: "2px solid transparent",
        }
      : undefined;

  return (
    <div
      {...props}
      style={{ ...borderStyle, ...style }}
      className={[
        "rounded-novel-lg",
        variantClasses[variant],
        paddingClasses[padding],
        lift ? motionSafeLift : "",
        className,
      ].join(" ")}
    >
      {children}
    </div>
  );
}
