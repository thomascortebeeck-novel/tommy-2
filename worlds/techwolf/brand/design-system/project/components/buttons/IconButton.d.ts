import * as React from "react";

export interface IconButtonProps {
  children?: React.ReactNode;
  /** @default "md" */
  size?: "sm" | "md" | "lg";
  /** @default "secondary" */
  variant?: "primary" | "accent" | "secondary" | "ghost";
  /** Circular instead of rounded-square. @default false */
  round?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  onClick?: (e: React.MouseEvent) => void;
  style?: React.CSSProperties;
}

/** Square or circular single-icon control. */
export function IconButton(props: IconButtonProps): JSX.Element;
