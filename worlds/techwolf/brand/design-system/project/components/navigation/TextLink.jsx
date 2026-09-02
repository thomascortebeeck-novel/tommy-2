import React from "react";

/**
 * TechWolf TextLink — inline link with the brand's understated underline-on-hover
 * and optional trailing arrow ("Discover the product →").
 */
export function TextLink({ children, href = "#", arrow = false, tone = "default", onClick, style = {}, ...rest }) {
  const colors = {
    default: "var(--tw-text)",
    accent: "var(--tw-mint-600)",
    muted: "var(--tw-text-muted)",
  };
  return (
    <a
      href={href}
      onClick={onClick}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        fontFamily: "var(--tw-font-sans)",
        fontSize: "inherit",
        fontWeight: "var(--tw-weight-medium)",
        color: colors[tone] || colors.default,
        textDecoration: "none",
        transition: "var(--tw-transition)",
        ...style,
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.opacity = "0.7";
        const a = e.currentTarget.querySelector("[data-arrow]");
        if (a) a.style.transform = "translateX(3px)";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.opacity = "1";
        const a = e.currentTarget.querySelector("[data-arrow]");
        if (a) a.style.transform = "translateX(0)";
      }}
      {...rest}
    >
      <span style={{ borderBottom: "1px solid currentColor", paddingBottom: 1 }}>{children}</span>
      {arrow && (
        <span data-arrow style={{ transition: "var(--tw-transition)", display: "inline-flex" }} aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
        </span>
      )}
    </a>
  );
}
