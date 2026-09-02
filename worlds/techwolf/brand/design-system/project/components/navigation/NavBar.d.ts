import * as React from "react";

export interface NavItem { label: string; href?: string; }

export interface NavBarProps {
  /** Menu items — strings or { label, href }. */
  items?: (string | NavItem)[];
  /** Primary CTA label. @default "Let's talk" */
  cta?: string;
  /** Secondary text link. @default "Join community" */
  secondaryCta?: string;
  /** Dark/hero styling. @default false */
  dark?: boolean;
  onCta?: () => void;
  style?: React.CSSProperties;
}

/**
 * Top marketing navigation — wordmark, center menu, right CTAs.
 *
 * @startingPoint section="Navigation" subtitle="TechWolf top nav (light & dark)" viewport="1200x68"
 */
export function NavBar(props: NavBarProps): JSX.Element;
