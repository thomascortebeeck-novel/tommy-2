import React from "react";

/**
 * TechWolf Badge — small status/eyebrow marker. Includes the "coming soon"
 * style used across the site nav, plus status tones.
 */
export function Badge({ children, tone = "neutral", dot = false, style = {}, ...rest }) {
  const tones = {
    neutral: { background: "var(--tw-surface-2)", color: "var(--tw-text-muted)", border: "1px solid var(--tw-border)" },
    accent: { background: "var(--tw-mint-100)", color: "var(--tw-mint-600)", border: "1px solid var(--tw-mint-200)" },
    soon: { background: "transparent", color: "var(--tw-text-subtle)", border: "1px solid var(--tw-border)" },
    success: { background: "rgba(22,192,136,0.12)", color: "#0E9466", border: "1px solid rgba(22,192,136,0.25)" },
    info: { background: "rgba(79,123,240,0.12)", color: "#3A63D6", border: "1px solid rgba(79,123,240,0.25)" },
  };
  const t = tones[tone] || tones.neutral;
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "3px 9px",
        borderRadius: "var(--tw-radius-pill)",
        fontFamily: "var(--tw-font-sans)",
        fontSize: "var(--tw-text-overline)",
        fontWeight: "var(--tw-weight-semibold)",
        letterSpacing: "0.04em",
        textTransform: tone === "soon" ? "uppercase" : "none",
        lineHeight: 1.3,
        ...t,
        ...style,
      }}
      {...rest}
    >
      {dot && (
        <span style={{ width: 6, height: 6, borderRadius: "50%", background: "currentColor", opacity: 0.9 }} />
      )}
      {children}
    </span>
  );
}
