import React from "react";
import { Chip } from "./Chip";

interface TagProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Static info chip. Thin alias over {@link Chip} (non-interactive form) kept for
 * existing call sites; prefer importing `Chip` directly in new code.
 */
export function Tag({ children, className = "" }: TagProps) {
  return <Chip className={className}>{children}</Chip>;
}
