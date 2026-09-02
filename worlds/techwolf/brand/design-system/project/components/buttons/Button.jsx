import React from "react";

/**
 * TechWolf Button — primary action control.
 * Variants: primary (solid ink / solid white on dark), accent (mint), secondary
 * (outline), ghost (text). Sizes sm / md / lg. Optional leading/trailing icon.
 */
export function Button({
  children,
  variant = "primary",
  size = "md",
  pill = false,
  disabled = false,
  iconLeft = null,
  iconRight = null,
  href,
  onClick,
  style = {},
  ...rest
}) {
  const sizes = {
    sm: { height: "var(--tw-control-h-sm)", padding: "0 14px", font: "var(--tw-text-body-sm)", gap: "6px" },
    md: { height: "var(--tw-control-h-md)", padding: "0 20px", font: "var(--tw-text-body)", gap: "8px" },
    lg: { height: "var(--tw-control-h-lg)", padding: "0 26px", font: "var(--tw-text-body-lg)", gap: "10px" },
  };
  const variants = {
    primary: {
      background: "var(--tw-text)",
      color: "var(--tw-bg)",
      border: "1px solid transparent",
    },
    accent: {
      background: "var(--tw-mint-500)",
      color: "var(--tw-ink-900)",
      border: "1px solid transparent",
    },
    secondary: {
      background: "transparent",
      color: "var(--tw-text)",
      border: "1px solid var(--tw-border-strong)",
    },
    ghost: {
      background: "transparent",
      color: "var(--tw-text)",
      border: "1px solid transparent",
    },
  };
  const s = sizes[size] || sizes.md;
  const v = variants[variant] || variants.primary;

  const styleObj = {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: s.gap,
    height: s.height,
    padding: s.padding,
    fontFamily: "var(--tw-font-sans)",
    fontSize: s.font,
    fontWeight: "var(--tw-weight-medium)",
    lineHeight: 1,
    letterSpacing: "-0.005em",
    borderRadius: pill ? "var(--tw-radius-pill)" : "var(--tw-radius-md)",
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.45 : 1,
    transition: "var(--tw-transition)",
    whiteSpace: "nowrap",
    textDecoration: "none",
    ...v,
    ...style,
  };

  const Tag = href ? "a" : "button";
  return (
    <Tag
      href={href}
      onClick={disabled ? undefined : onClick}
      disabled={Tag === "button" ? disabled : undefined}
      style={styleObj}
      onMouseDown={(e) => { if (!disabled) e.currentTarget.style.transform = "scale(0.98)"; }}
      onMouseUp={(e) => { e.currentTarget.style.transform = "scale(1)"; }}
      onMouseLeave={(e) => { e.currentTarget.style.transform = "scale(1)"; e.currentTarget.style.opacity = disabled ? 0.45 : 1; }}
      onMouseEnter={(e) => { if (!disabled) e.currentTarget.style.opacity = 0.88; }}
      {...rest}
    >
      {iconLeft}
      {children}
      {iconRight}
    </Tag>
  );
}
