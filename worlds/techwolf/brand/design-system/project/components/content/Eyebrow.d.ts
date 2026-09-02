import * as React from "react";

export interface EyebrowProps {
  children?: React.ReactNode;
  /** Leading mint dot. @default true */
  tick?: boolean;
  /** @default "muted" */
  tone?: "muted" | "accent" | "invert";
  style?: React.CSSProperties;
}

/** Uppercase letterspaced section label (eyebrow). */
export function Eyebrow(props: EyebrowProps): JSX.Element;
