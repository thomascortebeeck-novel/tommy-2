import * as React from "react";

export interface InputProps {
  value?: string;
  defaultValue?: string;
  placeholder?: string;
  /** @default "text" */
  type?: string;
  /** @default "md" */
  size?: "md" | "lg";
  iconLeft?: React.ReactNode;
  disabled?: boolean;
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  style?: React.CSSProperties;
}

/** Text field with mint focus ring; adapts to light/dark context. */
export function Input(props: InputProps): JSX.Element;
