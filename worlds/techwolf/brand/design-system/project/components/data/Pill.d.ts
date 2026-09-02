import * as React from "react";

export interface PillProps {
  /** Plain-tag content (used when label/value omitted). */
  children?: React.ReactNode;
  /** Muted leading label, e.g. "Role". */
  label?: string;
  /** Bold value, e.g. "Financial Analyst". */
  value?: string;
  /** @default "default" */
  tone?: "default" | "solid" | "accent" | "outline";
  iconLeft?: React.ReactNode;
  /** @default "md" */
  size?: "sm" | "md";
  style?: React.CSSProperties;
}

/**
 * Signature TechWolf capsule: muted label + bold value, or a plain tag.
 *
 * @startingPoint section="Data display" subtitle="label+value capsules & tags" viewport="700x150"
 */
export function Pill(props: PillProps): JSX.Element;
