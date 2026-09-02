import React from "react";

/**
 * TechWolf IconButton — square/circular control holding a single icon.
 * Use for nav controls, close buttons, media controls.
 */
export function IconButton({
  children,
  size = "md",
  variant = "secondary",
  round = false,
  disabled = false,
  ariaLabel,
  onClick,
  style = {},
  ...rest
}) {
  const dims = { sm: 32, md: 40, lg: 48 };
  const d = dims[size] || dims.md;
  const variants = {
    primary: { background: "var(--tw-text)", color: "var(--tw-bg)", border: "1px solid transparent" },
    accent: { background: "var(--tw-mint-500)", color: "var(--tw-ink-900)", border: "1px solid transparent" },
    secondary: { background: "var(--tw-surface)", color: "var(--tw-text)", border: "1px solid var(--tw-border)" },
    ghost: { background: "transparent", color: "var(--tw-text)", border: "1px solid transparent" },
  };
  const v = variants[variant] || variants.secondary;
  return (
    <button
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={disabled ? undefined : onClick}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: d,
        height: d,
        borderRadius: round ? "var(--tw-radius-pill)" : "var(--tw-radius-md)",
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.45 : 1,
        transition: "var(--tw-transition)",
        ...v,
        ...style,
      }}
      onMouseEnter={(e) => { if (!disabled) e.currentTarget.style.opacity = 0.85; }}
      onMouseLeave={(e) => { e.currentTarget.style.opacity = disabled ? 0.45 : 1; }}
      {...rest}
    >
      {children}
    </button>
  );
}
