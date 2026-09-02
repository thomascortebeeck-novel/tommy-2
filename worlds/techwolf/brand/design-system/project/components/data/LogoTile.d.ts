import * as React from "react";

export interface LogoTileProps {
  /** Pixel size of the square. @default 48 */
  size?: number;
  /** @default "dark" */
  variant?: "dark" | "light";
  /** Indigo glow shadow. @default false */
  glow?: boolean;
  style?: React.CSSProperties;
}

/** The "T" squircle brand mark. */
export function LogoTile(props: LogoTileProps): JSX.Element;
