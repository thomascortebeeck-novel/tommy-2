import React from "react";
import { focusRing, motionSafePress } from "./styles";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "gradient" | "outline";
export type ButtonSize = "sm" | "md" | "lg";
export type ButtonShape = "rounded" | "pill";

type Variant = ButtonVariant;
type Size = ButtonSize;
type Shape = ButtonShape;

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  shape?: Shape;
  loading?: boolean;
}

/**
 * The `primary` CTA carries white display text on the violet→magenta gradient
 * (AA large-text); the other variants render dark `text-ink` on light/warm
 * surfaces. Hover/press use reduced-motion-safe transforms via `motionSafePress`.
 */
const variantClasses: Record<Variant, string> = {
  // The primary CTA — violet→magenta gradient with the coloured glow that warms
  // to magenta and lifts 2px on hover (reference .btn-primary). The shadow swap
  // transitions for everyone; the translate lift is motion-safe gated.
  primary:
    "bg-novel-01 text-white font-semibold shadow-novel-glow transition-shadow hover:shadow-novel-glow-hover motion-safe:hover:-translate-y-0.5",
  secondary:
    "bg-cream-deep text-ink font-semibold border-2 border-periwinkle hover:bg-cream-deep",
  ghost: "bg-transparent text-ink-soft font-medium hover:text-ink hover:bg-cream-deep",
  // Mystery gradient pill — the violet→magenta CTA. Token-driven via `bg-novel-01`.
  gradient:
    "bg-novel-01 text-ink font-semibold shadow-novel hover:shadow-novel-lift",
  // Hairline ghost pill (e.g. the quiz "Back" control).
  outline:
    "bg-transparent text-ink-soft font-semibold border border-cream-deep hover:text-ink hover:bg-cream-deep",
};

// Every size clears a 44px minimum touch target (WCAG 2.5.5 / mobile tap target).
// `md`/`lg` already exceed it from their vertical padding; `sm` needs the explicit
// floor so nav/inline pill CTAs stay comfortably tappable on phones.
const sizeClasses: Record<Size, string> = {
  sm: "px-4 py-2 text-sm min-h-[44px]",
  md: "px-6 py-3 text-base",
  lg: "px-8 py-4 text-lg",
};

/** Pill is fully rounded; rounded uses the brand corner radius (lg at size lg). */
const shapeClasses = (shape: Shape, size: Size): string =>
  shape === "pill"
    ? "rounded-novel-pill"
    : size === "lg"
      ? "rounded-novel-lg"
      : "rounded-novel";

/**
 * The button class string, shared with {@link ButtonLink} so a real anchor can
 * look identical to a `<button>` without nesting one inside the other (an
 * `<a><button>` is a `nested-interactive` WCAG violation — two tab stops, two
 * roles for one control). Callers that need a link-as-button render an `<a>`/
 * `<Link>` with these classes instead of wrapping a `<Button>`.
 */
export function buttonClasses({
  variant = "primary",
  size = "md",
  shape = "rounded",
  disabled = false,
  loading = false,
  className = "",
}: {
  variant?: Variant;
  size?: Size;
  shape?: Shape;
  disabled?: boolean;
  loading?: boolean;
  className?: string;
} = {}): string {
  return [
    "inline-flex items-center justify-center gap-2 select-none",
    focusRing,
    motionSafePress,
    variantClasses[variant],
    sizeClasses[size],
    shapeClasses(shape, size),
    disabled || loading ? "opacity-60 cursor-not-allowed" : "cursor-pointer",
    className,
  ].join(" ");
}

export function Button({
  variant = "primary",
  size = "md",
  shape = "rounded",
  loading = false,
  disabled,
  children,
  className = "",
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      disabled={disabled || loading}
      className={buttonClasses({ variant, size, shape, disabled, loading, className })}
    >
      {loading && (
        <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full motion-safe:animate-spin" />
      )}
      {children}
    </button>
  );
}
