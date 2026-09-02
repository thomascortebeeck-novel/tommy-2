import * as React from "react";

export interface StatProps {
  /** The metric, e.g. "32%" or "250k+". */
  value: React.ReactNode;
  /** Supporting label below. */
  label: React.ReactNode;
  /** @default "md" */
  size?: "sm" | "md" | "lg";
  /** @default "left" */
  align?: "left" | "center";
  /** Render the value in mint. @default false */
  accent?: boolean;
  style?: React.CSSProperties;
}

/** Big metric + label, for customer-story proof blocks. */
export function Stat(props: StatProps): JSX.Element;
