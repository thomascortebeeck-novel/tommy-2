import React from "react";

/**
 * TechWolf Card — rounded surface. Variants:
 *  - "light"  : white surface, hairline border, soft shadow
 *  - "dark"   : ink surface, faint white border (use inside .tw-dark or anywhere)
 *  - "aurora" : dark card sitting on a soft aurora glow
 *  - "glass"  : translucent blurred panel (for overlays on imagery)
 */
export function Card({
  children,
  variant = "light",
  padding = 24,
  radius = "var(--tw-radius-lg)",
  interactive = false,
  style = {},
  ...rest
}) {
  const variants = {
    light: {
      background: "var(--tw-surface)",
      border: "1px solid var(--tw-border)",
      boxShadow: "var(--tw-shadow-sm)",
      color: "var(--tw-text)",
    },
    dark: {
      background: "var(--tw-ink-750)",
      border: "1px solid rgba(255,255,255,0.08)",
      boxShadow: "var(--tw-glow-soft)",
      color: "var(--tw-white)",
    },
    aurora: {
      background: "var(--tw-ink-900)",
      backgroundImage: "var(--tw-grad-aurora-dark)",
      border: "1px solid rgba(255,255,255,0.08)",
      boxShadow: "var(--tw-shadow-lg)",
      color: "var(--tw-white)",
    },
    glass: {
      background: "rgba(19,26,39,0.55)",
      border: "1px solid rgba(255,255,255,0.12)",
      backdropFilter: "blur(var(--tw-blur-md))",
      WebkitBackdropFilter: "blur(var(--tw-blur-md))",
      boxShadow: "var(--tw-shadow-md)",
      color: "var(--tw-white)",
    },
  };
  const v = variants[variant] || variants.light;
  return (
    <div
      style={{
        borderRadius: radius,
        padding,
        transition: interactive ? "var(--tw-transition)" : undefined,
        cursor: interactive ? "pointer" : undefined,
        ...v,
        ...style,
      }}
      onMouseEnter={interactive ? (e) => {
        e.currentTarget.style.transform = "translateY(-2px)";
        if (variant === "light") e.currentTarget.style.boxShadow = "var(--tw-shadow-lg)";
      } : undefined}
      onMouseLeave={interactive ? (e) => {
        e.currentTarget.style.transform = "translateY(0)";
        e.currentTarget.style.boxShadow = v.boxShadow;
      } : undefined}
      {...rest}
    >
      {children}
    </div>
  );
}
