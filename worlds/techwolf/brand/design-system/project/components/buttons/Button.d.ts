import * as React from "react";

export interface ButtonProps {
  children?: React.ReactNode;
  /** Visual style. @default "primary" */
  variant?: "primary" | "accent" | "secondary" | "ghost";
  /** @default "md" */
  size?: "sm" | "md" | "lg";
  /** Fully-rounded pill shape. @default false */
  pill?: boolean;
  disabled?: boolean;
  iconLeft?: React.ReactNode;
  iconRight?: React.ReactNode;
  /** Renders as an anchor when set. */
  href?: string;
  onClick?: (e: React.MouseEvent) => void;
  style?: React.CSSProperties;
}

/**
 * Primary action control for TechWolf interfaces.
 *
 * @startingPoint section="Buttons" subtitle="Primary, accent, secondary & ghost actions" viewport="700x150"
 */
export function Button(props: ButtonProps): JSX.Element;
