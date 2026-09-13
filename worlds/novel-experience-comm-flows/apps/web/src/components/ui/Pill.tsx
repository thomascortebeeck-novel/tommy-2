import React from "react";
import { Button } from "./Button";

type PillVariant = "gradient" | "outline" | "primary" | "ghost";
type Size = "sm" | "md" | "lg";

interface PillProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: PillVariant;
  size?: Size;
  loading?: boolean;
}

/**
 * The Mystery pill button — a fully-rounded {@link Button} fixed to `shape="pill"`.
 * Defaults to the violet→magenta `gradient` CTA; use `outline` for the hairline ghost
 * pill. Inherits reduced-motion-safe hover/press and the shared focus ring.
 */
export function Pill({ variant = "gradient", ...props }: PillProps) {
  return <Button shape="pill" variant={variant} {...props} />;
}
