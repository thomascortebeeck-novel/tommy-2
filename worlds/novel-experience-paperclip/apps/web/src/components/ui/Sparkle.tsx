import React from "react";

interface SparkleProps {
  size?: number;
  color?: string;
  className?: string;
}

export function Sparkle({ size = 20, color = "var(--novel-magenta, #ec4899)", className = "" }: SparkleProps) {
  return (
    <span
      aria-hidden="true"
      className={["inline-block select-none", className].join(" ")}
      style={{ fontSize: size, color, lineHeight: 1 }}
    >
      ✦
    </span>
  );
}
