import React from "react";

/**
 * TechWolf Pill — the signature "label + bold value" capsule, also usable as a
 * plain tag. Fully rounded. Adapts to light/dark context.
 *
 *   <Pill label="Role" value="Financial Analyst" />
 *   <Pill>Python</Pill>            // plain tag
 */
export function Pill({
  children,
  label,
  value,
  tone = "default",
  iconLeft = null,
  size = "md",
  style = {},
  ...rest
}) {
  const sizes = {
    sm: { padding: "5px 11px", font: "var(--tw-text-caption)", gap: "6px" },
    md: { padding: "8px 15px", font: "var(--tw-text-body-sm)", gap: "8px" },
  };
  const s = sizes[size] || sizes.md;
  const tones = {
    default: { background: "var(--tw-surface-2)", border: "1px solid var(--tw-border)", color: "var(--tw-text)" },
    solid: { background: "var(--tw-ink-700)", border: "1px solid rgba(255,255,255,0.08)", color: "var(--tw-white)" },
    accent: { background: "var(--tw-mint-100)", border: "1px solid var(--tw-mint-200)", color: "var(--tw-mint-600)" },
    outline: { background: "transparent", border: "1px solid var(--tw-border-strong)", color: "var(--tw-text)" },
  };
  const t = tones[tone] || tones.default;
  const isKV = label != null || value != null;
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: s.gap,
        padding: s.padding,
        borderRadius: "var(--tw-radius-pill)",
        fontFamily: "var(--tw-font-sans)",
        fontSize: s.font,
        lineHeight: 1,
        whiteSpace: "nowrap",
        ...t,
        ...style,
      }}
      {...rest}
    >
      {iconLeft}
      {isKV ? (
        <>
          {label != null && (
            <span style={{ color: tone === "solid" ? "var(--tw-slate-300)" : "var(--tw-text-muted)", fontWeight: "var(--tw-weight-regular)" }}>
              {label}
            </span>
          )}
          {value != null && <span style={{ fontWeight: "var(--tw-weight-semibold)" }}>{value}</span>}
        </>
      ) : (
        <span style={{ fontWeight: "var(--tw-weight-medium)" }}>{children}</span>
      )}
    </span>
  );
}
