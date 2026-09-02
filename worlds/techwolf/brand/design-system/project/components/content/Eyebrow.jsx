import React from "react";

/**
 * TechWolf Eyebrow — the uppercase letterspaced section label used above every
 * heading ("Why TechWolf", "The problems we solve"). Optional leading mint tick.
 */
export function Eyebrow({ children, tick = true, tone = "muted", style = {}, ...rest }) {
  const colors = {
    muted: "var(--tw-text-muted)",
    accent: "var(--tw-mint-600)",
    invert: "var(--tw-slate-300)",
  };
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        fontFamily: "var(--tw-font-sans)",
        fontSize: "var(--tw-text-overline)",
        fontWeight: "var(--tw-weight-semibold)",
        letterSpacing: "var(--tw-tracking-overline)",
        textTransform: "uppercase",
        color: colors[tone] || colors.muted,
        ...style,
      }}
      {...rest}
    >
      {tick && (
        <span style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--tw-mint-500)", boxShadow: "0 0 8px rgba(22,216,176,0.6)" }} />
      )}
      {children}
    </span>
  );
}
