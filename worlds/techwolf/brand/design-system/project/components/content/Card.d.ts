import * as React from "react";

export interface CardProps {
  children?: React.ReactNode;
  /** @default "light" */
  variant?: "light" | "dark" | "aurora" | "glass";
  /** Padding in px (or any CSS length). @default 24 */
  padding?: number | string;
  /** @default "var(--tw-radius-lg)" */
  radius?: string;
  /** Lift + shadow on hover. @default false */
  interactive?: boolean;
  style?: React.CSSProperties;
}

/**
 * Rounded surface — light, dark, aurora-glow or glass.
 *
 * @startingPoint section="Surfaces" subtitle="Light, dark, aurora & glass cards" viewport="700x260"
 */
export function Card(props: CardProps): JSX.Element;
