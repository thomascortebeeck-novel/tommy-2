import React from "react";

/**
 * TechWolf Input — text field. Adapts to light/dark context. Supports leading
 * icon, and a "search" affordance like the "Ask TechWolf" field.
 */
export function Input({
  value,
  defaultValue,
  placeholder,
  type = "text",
  size = "md",
  iconLeft = null,
  disabled = false,
  onChange,
  style = {},
  ...rest
}) {
  const sizes = {
    md: { height: "var(--tw-control-h-md)", font: "var(--tw-text-body)", pad: 14 },
    lg: { height: "var(--tw-control-h-lg)", font: "var(--tw-text-body-lg)", pad: 18 },
  };
  const s = sizes[size] || sizes.md;
  const [focused, setFocused] = React.useState(false);
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 10,
        height: s.height,
        padding: `0 ${s.pad}px`,
        width: "100%",
        background: "var(--tw-surface)",
        border: `1px solid ${focused ? "var(--tw-mint-500)" : "var(--tw-border)"}`,
        borderRadius: "var(--tw-radius-md)",
        boxShadow: focused ? "var(--tw-ring)" : "none",
        opacity: disabled ? 0.5 : 1,
        transition: "var(--tw-transition)",
        ...style,
      }}
    >
      {iconLeft && <span style={{ display: "inline-flex", color: "var(--tw-text-subtle)" }}>{iconLeft}</span>}
      <input
        type={type}
        value={value}
        defaultValue={defaultValue}
        placeholder={placeholder}
        disabled={disabled}
        onChange={onChange}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={{
          flex: 1,
          minWidth: 0,
          border: "none",
          outline: "none",
          background: "transparent",
          fontFamily: "var(--tw-font-sans)",
          fontSize: s.font,
          color: "var(--tw-text)",
        }}
        {...rest}
      />
    </div>
  );
}
