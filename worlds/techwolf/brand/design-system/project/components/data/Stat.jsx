import React from "react";

/**
 * TechWolf Stat — a big metric with a label, as used in customer-story proof
 * blocks ("32% time to hire reduced", "250k+ employees mapped").
 */
export function Stat({ value, label, size = "md", align = "left", accent = false, style = {}, ...rest }) {
  const sizes = { sm: 28, md: 40, lg: 56 };
  const fs = sizes[size] || sizes.md;
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 6,
        textAlign: align,
        alignItems: align === "center" ? "center" : "flex-start",
        ...style,
      }}
      {...rest}
    >
      <span
        style={{
          fontFamily: "var(--tw-font-display)",
          fontSize: fs,
          fontWeight: "var(--tw-weight-semibold)",
          letterSpacing: "-0.02em",
          lineHeight: 1,
          color: accent ? "var(--tw-mint-500)" : "var(--tw-text)",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {value}
      </span>
      <span
        style={{
          fontFamily: "var(--tw-font-sans)",
          fontSize: "var(--tw-text-body-sm)",
          lineHeight: 1.4,
          color: "var(--tw-text-muted)",
          maxWidth: 220,
        }}
      >
        {label}
      </span>
    </div>
  );
}
