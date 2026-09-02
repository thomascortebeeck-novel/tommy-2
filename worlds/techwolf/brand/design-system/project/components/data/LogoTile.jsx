import React from "react";

/**
 * TechWolf LogoTile — the "T" squircle brand mark. dark/light variants and any size.
 */
export function LogoTile({ size = 48, variant = "dark", glow = false, style = {}, ...rest }) {
  const isDark = variant === "dark";
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        borderRadius: "28%",
        fontFamily: "var(--tw-font-display)",
        fontWeight: "var(--tw-weight-bold)",
        fontSize: size * 0.5,
        lineHeight: 1,
        background: isDark ? "var(--tw-ink-900)" : "var(--tw-white)",
        color: isDark ? "var(--tw-white)" : "var(--tw-ink-900)",
        boxShadow: glow
          ? "0 0 0 1px rgba(255,255,255,0.08), 0 10px 30px -8px rgba(86,103,242,0.5)"
          : isDark ? "none" : "var(--tw-shadow-md)",
        ...style,
      }}
      {...rest}
    >
      T
    </span>
  );
}
