import * as React from "react";

export interface TextLinkProps {
  children?: React.ReactNode;
  href?: string;
  /** Trailing animated arrow. @default false */
  arrow?: boolean;
  /** @default "default" */
  tone?: "default" | "accent" | "muted";
  onClick?: (e: React.MouseEvent) => void;
  style?: React.CSSProperties;
}

/** Inline link with underline + optional trailing arrow. */
export function TextLink(props: TextLinkProps): JSX.Element;
