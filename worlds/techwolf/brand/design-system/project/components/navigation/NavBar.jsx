import React from "react";
import { Button } from "../buttons/Button.jsx";

/**
 * TechWolf NavBar — top marketing navigation: wordmark, center menu, right CTAs.
 * Pass `dark` to use it on a dark hero. Menu items are plain strings or
 * { label, href }.
 */
export function NavBar({
  items = ["Product", "Solutions", "Customer Stories", "Resources", "Company"],
  cta = "Let's talk",
  secondaryCta = "Join community",
  dark = false,
  onCta,
  style = {},
  ...rest
}) {
  const fg = dark ? "var(--tw-white)" : "var(--tw-ink-900)";
  const muted = dark ? "var(--tw-slate-300)" : "var(--tw-text-muted)";
  return (
    <nav
      className={dark ? "tw-dark" : undefined}
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 24,
        height: 68,
        padding: "0 28px",
        background: dark ? "rgba(10,14,23,0.6)" : "rgba(255,255,255,0.7)",
        backdropFilter: "blur(var(--tw-blur-md))",
        WebkitBackdropFilter: "blur(var(--tw-blur-md))",
        borderBottom: `1px solid ${dark ? "rgba(255,255,255,0.08)" : "var(--tw-border)"}`,
        ...style,
      }}
      {...rest}
    >
      {/* Wordmark */}
      <span style={{ display: "inline-flex", alignItems: "center", fontFamily: "var(--tw-font-display)", fontWeight: 600, fontSize: 19, letterSpacing: "0.14em", textTransform: "uppercase", color: fg }}>
        TECHW
        <span style={{ width: "0.6em", height: "0.6em", margin: "0 0.05em", borderRadius: "50%", background: "var(--tw-mint-500)", boxShadow: "0 0 0.7em rgba(22,216,176,0.55)" }} />
        LF
      </span>

      {/* Center menu */}
      <ul style={{ display: "flex", alignItems: "center", gap: 26, listStyle: "none", margin: 0, padding: 0 }}>
        {items.map((it, i) => {
          const label = typeof it === "string" ? it : it.label;
          const href = typeof it === "string" ? "#" : it.href || "#";
          return (
            <li key={i}>
              <a
                href={href}
                style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: "var(--tw-text-body-sm)", fontWeight: 500, color: muted, textDecoration: "none", transition: "var(--tw-transition)" }}
                onMouseEnter={(e) => (e.currentTarget.style.color = fg)}
                onMouseLeave={(e) => (e.currentTarget.style.color = muted)}
              >
                {label}
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.6 }}><path d="M6 9l6 6 6-6"/></svg>
              </a>
            </li>
          );
        })}
      </ul>

      {/* Right CTAs */}
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        {secondaryCta && (
          <a href="#" style={{ fontSize: "var(--tw-text-body-sm)", fontWeight: 500, color: muted, textDecoration: "none" }}>{secondaryCta}</a>
        )}
        <Button variant={dark ? "accent" : "primary"} size="sm" pill onClick={onCta}>{cta}</Button>
      </div>
    </nav>
  );
}
