import * as React from "react";

export interface BadgeProps {
  children?: React.ReactNode;
  /** @default "neutral" */
  tone?: "neutral" | "accent" | "soon" | "success" | "info";
  /** Show a leading status dot. @default false */
  dot?: boolean;
  style?: React.CSSProperties;
}

/** Small status / eyebrow marker (incl. the nav "coming soon" style). */
export function Badge(props: BadgeProps): JSX.Element;
