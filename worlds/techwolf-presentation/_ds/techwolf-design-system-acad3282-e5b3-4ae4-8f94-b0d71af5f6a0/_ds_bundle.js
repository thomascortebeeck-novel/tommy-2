/* @ds-bundle: {"format":3,"namespace":"TechWolfDesignSystem_acad32","components":[{"name":"TW_ASSETS","sourcePath":"assets/assets.js"},{"name":"Button","sourcePath":"components/buttons/Button.jsx"},{"name":"IconButton","sourcePath":"components/buttons/IconButton.jsx"},{"name":"Card","sourcePath":"components/content/Card.jsx"},{"name":"Eyebrow","sourcePath":"components/content/Eyebrow.jsx"},{"name":"Badge","sourcePath":"components/data/Badge.jsx"},{"name":"LogoTile","sourcePath":"components/data/LogoTile.jsx"},{"name":"Pill","sourcePath":"components/data/Pill.jsx"},{"name":"Stat","sourcePath":"components/data/Stat.jsx"},{"name":"Input","sourcePath":"components/forms/Input.jsx"},{"name":"NavBar","sourcePath":"components/navigation/NavBar.jsx"},{"name":"TextLink","sourcePath":"components/navigation/TextLink.jsx"}],"sourceHashes":{"assets/assets.js":"9db498125695","components/buttons/Button.jsx":"ef85f128b367","components/buttons/IconButton.jsx":"cd61f3179170","components/content/Card.jsx":"6fb26f72f3de","components/content/Eyebrow.jsx":"99114bb04eaf","components/data/Badge.jsx":"9aeb9006e9d9","components/data/LogoTile.jsx":"3f9b616b99be","components/data/Pill.jsx":"711e81f38d39","components/data/Stat.jsx":"f9097d8d71df","components/forms/Input.jsx":"8ca411cbf265","components/navigation/NavBar.jsx":"54b84294204b","components/navigation/TextLink.jsx":"9195c4784f94","ui_kits/website/Footer.jsx":"80f497adcc10","ui_kits/website/Hero.jsx":"cee1d835fc1f","ui_kits/website/Products.jsx":"05178309df29","ui_kits/website/Stories.jsx":"1fb4f35ab205"},"inlinedExternals":[],"unexposedExports":[]} */

(() => {

const __ds_ns = (window.TechWolfDesignSystem_acad32 = window.TechWolfDesignSystem_acad32 || {});

const __ds_scope = {};

(__ds_ns.__errors = __ds_ns.__errors || []);

// assets/assets.js
try { (() => {
// TechWolf brand asset URLs (public Webflow CDN).
// See assets/README.md — binaries can't be localised in this environment.
const CDN = "https://cdn.prod.website-files.com/678a30b5f0a91f3580bfdf17";
const CDN2 = "https://cdn.prod.website-files.com/678a30b6f0a91f3580bfe060";
const TW_ASSETS = {
  customerLogosWhite: [`${CDN}/67bd91643a422ee952aa8cde_logo-GSK--white.webp`, `${CDN}/67c1abf957fa8a46ea0a8e7e_logo-booking--white.webp`, `${CDN}/67bd9164c3bfd403dc79c784_logo-UCB--white.svg`, `${CDN}/67c1abf94ad50f29fe48d659_logo-synopsys--white.webp`, `${CDN}/67c1abf9109d8033288a8eb7_logo-kbc--white.webp`, `${CDN}/67bd91643063a7d258ecbc40_logo-IQV--white.webp`, `${CDN}/67c1abf9aefc279b60c10eb9_logo-telenet--white.webp`, `${CDN}/681b77900d3cdcf664553cbc_logo-t-mobile--white.svg`, `${CDN}/681b7790e1d139a9c2f96715_logo-genesys--white.svg`, `${CDN}/681b77915b963d08b6770ca9_f0115282dcea16b0ea02f00437b51be1_logo-atlas-copco--white.svg`, `${CDN}/67c1abf96cae2dfb30fa85a0_logo-garret--white.webp`],
  customerStories: {
    hsbc: `${CDN}/67bd91647473f1b6e5f78a17_logo-hsbc--white.webp`,
    ericsson: `${CDN}/67c1abf9eb8f05097ac31a55_logo-ericsson--white.webp`,
    workday: `${CDN}/1544d65f67a61f33cc8d0225b7bcf7e1_logo-workday_clean--white.svg`
  },
  productCards: [`${CDN}/6a22791f6d36dad59531687b_home-product-card_visual1.webp`, `${CDN}/6a22791fdf24c8780c53e573_home-product-card_visual2.webp`, `${CDN}/6a22791f86f6c5092ff1e19b_home-product-card_visual3.webp`],
  integrated: `${CDN}/6a2026c8f0792ef925417597_cbc897c752f5e830b937ef6bd20e7e98_techwolf-integrated.webp`,
  workIntelligenceIndex: `${CDN}/6a202941305ffd5a7a90d53b_techwolf_work-intelligence-index.webp`,
  productGrid: `${CDN}/697232ab098ae143b458b6a0_product-grid.webp`,
  bgGrid: `${CDN}/6a203e2b29e7e9e1b34a68f7_techwolf_home-bg-grid.webp`,
  ogHome: `${CDN}/67d0677f610e9bb2aea74055_60e4be73c8b3d99d77cdad3da11e787d_OG-home.jpg`,
  team: [`${CDN}/67d0712ff1c0c59d6b1c6dee_photo%20STYN.be%20-%20119%20(1).jpg`, `${CDN}/67d070d4ba483babeabe8b7b_TechWolf_Skitrip_2024_008%20(3).jpg`, `${CDN}/67d07226b5c6c50b884b8367_TW-full%20(1).jpg`, `${CDN}/67bc88a666b9ef3b735335d2_Young%20man%20working%20on%20a%20laptop%20in%20a%20hanging%20chair%2C%20surrounded%20by%20greenery.webp`]
};
if (typeof window !== "undefined") window.TW_ASSETS = TW_ASSETS;
Object.assign(__ds_scope, { TW_ASSETS });
})(); } catch (e) { __ds_ns.__errors.push({ path: "assets/assets.js", error: String((e && e.message) || e) }); }

// components/buttons/Button.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
/**
 * TechWolf Button — primary action control.
 * Variants: primary (solid ink / solid white on dark), accent (mint), secondary
 * (outline), ghost (text). Sizes sm / md / lg. Optional leading/trailing icon.
 */
function Button({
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
    sm: {
      height: "var(--tw-control-h-sm)",
      padding: "0 14px",
      font: "var(--tw-text-body-sm)",
      gap: "6px"
    },
    md: {
      height: "var(--tw-control-h-md)",
      padding: "0 20px",
      font: "var(--tw-text-body)",
      gap: "8px"
    },
    lg: {
      height: "var(--tw-control-h-lg)",
      padding: "0 26px",
      font: "var(--tw-text-body-lg)",
      gap: "10px"
    }
  };
  const variants = {
    primary: {
      background: "var(--tw-text)",
      color: "var(--tw-bg)",
      border: "1px solid transparent"
    },
    accent: {
      background: "var(--tw-mint-500)",
      color: "var(--tw-ink-900)",
      border: "1px solid transparent"
    },
    secondary: {
      background: "transparent",
      color: "var(--tw-text)",
      border: "1px solid var(--tw-border-strong)"
    },
    ghost: {
      background: "transparent",
      color: "var(--tw-text)",
      border: "1px solid transparent"
    }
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
    ...style
  };
  const Tag = href ? "a" : "button";
  return /*#__PURE__*/React.createElement(Tag, _extends({
    href: href,
    onClick: disabled ? undefined : onClick,
    disabled: Tag === "button" ? disabled : undefined,
    style: styleObj,
    onMouseDown: e => {
      if (!disabled) e.currentTarget.style.transform = "scale(0.98)";
    },
    onMouseUp: e => {
      e.currentTarget.style.transform = "scale(1)";
    },
    onMouseLeave: e => {
      e.currentTarget.style.transform = "scale(1)";
      e.currentTarget.style.opacity = disabled ? 0.45 : 1;
    },
    onMouseEnter: e => {
      if (!disabled) e.currentTarget.style.opacity = 0.88;
    }
  }, rest), iconLeft, children, iconRight);
}
Object.assign(__ds_scope, { Button });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/buttons/Button.jsx", error: String((e && e.message) || e) }); }

// components/buttons/IconButton.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
/**
 * TechWolf IconButton — square/circular control holding a single icon.
 * Use for nav controls, close buttons, media controls.
 */
function IconButton({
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
  const dims = {
    sm: 32,
    md: 40,
    lg: 48
  };
  const d = dims[size] || dims.md;
  const variants = {
    primary: {
      background: "var(--tw-text)",
      color: "var(--tw-bg)",
      border: "1px solid transparent"
    },
    accent: {
      background: "var(--tw-mint-500)",
      color: "var(--tw-ink-900)",
      border: "1px solid transparent"
    },
    secondary: {
      background: "var(--tw-surface)",
      color: "var(--tw-text)",
      border: "1px solid var(--tw-border)"
    },
    ghost: {
      background: "transparent",
      color: "var(--tw-text)",
      border: "1px solid transparent"
    }
  };
  const v = variants[variant] || variants.secondary;
  return /*#__PURE__*/React.createElement("button", _extends({
    "aria-label": ariaLabel,
    disabled: disabled,
    onClick: disabled ? undefined : onClick,
    style: {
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
      ...style
    },
    onMouseEnter: e => {
      if (!disabled) e.currentTarget.style.opacity = 0.85;
    },
    onMouseLeave: e => {
      e.currentTarget.style.opacity = disabled ? 0.45 : 1;
    }
  }, rest), children);
}
Object.assign(__ds_scope, { IconButton });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/buttons/IconButton.jsx", error: String((e && e.message) || e) }); }

// components/content/Card.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
/**
 * TechWolf Card — rounded surface. Variants:
 *  - "light"  : white surface, hairline border, soft shadow
 *  - "dark"   : ink surface, faint white border (use inside .tw-dark or anywhere)
 *  - "aurora" : dark card sitting on a soft aurora glow
 *  - "glass"  : translucent blurred panel (for overlays on imagery)
 */
function Card({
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
      color: "var(--tw-text)"
    },
    dark: {
      background: "var(--tw-ink-750)",
      border: "1px solid rgba(255,255,255,0.08)",
      boxShadow: "var(--tw-glow-soft)",
      color: "var(--tw-white)"
    },
    aurora: {
      background: "var(--tw-ink-900)",
      backgroundImage: "var(--tw-grad-aurora-dark)",
      border: "1px solid rgba(255,255,255,0.08)",
      boxShadow: "var(--tw-shadow-lg)",
      color: "var(--tw-white)"
    },
    glass: {
      background: "rgba(19,26,39,0.55)",
      border: "1px solid rgba(255,255,255,0.12)",
      backdropFilter: "blur(var(--tw-blur-md))",
      WebkitBackdropFilter: "blur(var(--tw-blur-md))",
      boxShadow: "var(--tw-shadow-md)",
      color: "var(--tw-white)"
    }
  };
  const v = variants[variant] || variants.light;
  return /*#__PURE__*/React.createElement("div", _extends({
    style: {
      borderRadius: radius,
      padding,
      transition: interactive ? "var(--tw-transition)" : undefined,
      cursor: interactive ? "pointer" : undefined,
      ...v,
      ...style
    },
    onMouseEnter: interactive ? e => {
      e.currentTarget.style.transform = "translateY(-2px)";
      if (variant === "light") e.currentTarget.style.boxShadow = "var(--tw-shadow-lg)";
    } : undefined,
    onMouseLeave: interactive ? e => {
      e.currentTarget.style.transform = "translateY(0)";
      e.currentTarget.style.boxShadow = v.boxShadow;
    } : undefined
  }, rest), children);
}
Object.assign(__ds_scope, { Card });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/content/Card.jsx", error: String((e && e.message) || e) }); }

// components/content/Eyebrow.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
/**
 * TechWolf Eyebrow — the uppercase letterspaced section label used above every
 * heading ("Why TechWolf", "The problems we solve"). Optional leading mint tick.
 */
function Eyebrow({
  children,
  tick = true,
  tone = "muted",
  style = {},
  ...rest
}) {
  const colors = {
    muted: "var(--tw-text-muted)",
    accent: "var(--tw-mint-600)",
    invert: "var(--tw-slate-300)"
  };
  return /*#__PURE__*/React.createElement("span", _extends({
    style: {
      display: "inline-flex",
      alignItems: "center",
      gap: 8,
      fontFamily: "var(--tw-font-sans)",
      fontSize: "var(--tw-text-overline)",
      fontWeight: "var(--tw-weight-semibold)",
      letterSpacing: "var(--tw-tracking-overline)",
      textTransform: "uppercase",
      color: colors[tone] || colors.muted,
      ...style
    }
  }, rest), tick && /*#__PURE__*/React.createElement("span", {
    style: {
      width: 6,
      height: 6,
      borderRadius: "50%",
      background: "var(--tw-mint-500)",
      boxShadow: "0 0 8px rgba(22,216,176,0.6)"
    }
  }), children);
}
Object.assign(__ds_scope, { Eyebrow });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/content/Eyebrow.jsx", error: String((e && e.message) || e) }); }

// components/data/Badge.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
/**
 * TechWolf Badge — small status/eyebrow marker. Includes the "coming soon"
 * style used across the site nav, plus status tones.
 */
function Badge({
  children,
  tone = "neutral",
  dot = false,
  style = {},
  ...rest
}) {
  const tones = {
    neutral: {
      background: "var(--tw-surface-2)",
      color: "var(--tw-text-muted)",
      border: "1px solid var(--tw-border)"
    },
    accent: {
      background: "var(--tw-mint-100)",
      color: "var(--tw-mint-600)",
      border: "1px solid var(--tw-mint-200)"
    },
    soon: {
      background: "transparent",
      color: "var(--tw-text-subtle)",
      border: "1px solid var(--tw-border)"
    },
    success: {
      background: "rgba(22,192,136,0.12)",
      color: "#0E9466",
      border: "1px solid rgba(22,192,136,0.25)"
    },
    info: {
      background: "rgba(79,123,240,0.12)",
      color: "#3A63D6",
      border: "1px solid rgba(79,123,240,0.25)"
    }
  };
  const t = tones[tone] || tones.neutral;
  return /*#__PURE__*/React.createElement("span", _extends({
    style: {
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
      ...style
    }
  }, rest), dot && /*#__PURE__*/React.createElement("span", {
    style: {
      width: 6,
      height: 6,
      borderRadius: "50%",
      background: "currentColor",
      opacity: 0.9
    }
  }), children);
}
Object.assign(__ds_scope, { Badge });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/data/Badge.jsx", error: String((e && e.message) || e) }); }

// components/data/LogoTile.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
/**
 * TechWolf LogoTile — the "T" squircle brand mark. dark/light variants and any size.
 */
function LogoTile({
  size = 48,
  variant = "dark",
  glow = false,
  style = {},
  ...rest
}) {
  const isDark = variant === "dark";
  return /*#__PURE__*/React.createElement("span", _extends({
    style: {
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
      boxShadow: glow ? "0 0 0 1px rgba(255,255,255,0.08), 0 10px 30px -8px rgba(86,103,242,0.5)" : isDark ? "none" : "var(--tw-shadow-md)",
      ...style
    }
  }, rest), "T");
}
Object.assign(__ds_scope, { LogoTile });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/data/LogoTile.jsx", error: String((e && e.message) || e) }); }

// components/data/Pill.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
/**
 * TechWolf Pill — the signature "label + bold value" capsule, also usable as a
 * plain tag. Fully rounded. Adapts to light/dark context.
 *
 *   <Pill label="Role" value="Financial Analyst" />
 *   <Pill>Python</Pill>            // plain tag
 */
function Pill({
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
    sm: {
      padding: "5px 11px",
      font: "var(--tw-text-caption)",
      gap: "6px"
    },
    md: {
      padding: "8px 15px",
      font: "var(--tw-text-body-sm)",
      gap: "8px"
    }
  };
  const s = sizes[size] || sizes.md;
  const tones = {
    default: {
      background: "var(--tw-surface-2)",
      border: "1px solid var(--tw-border)",
      color: "var(--tw-text)"
    },
    solid: {
      background: "var(--tw-ink-700)",
      border: "1px solid rgba(255,255,255,0.08)",
      color: "var(--tw-white)"
    },
    accent: {
      background: "var(--tw-mint-100)",
      border: "1px solid var(--tw-mint-200)",
      color: "var(--tw-mint-600)"
    },
    outline: {
      background: "transparent",
      border: "1px solid var(--tw-border-strong)",
      color: "var(--tw-text)"
    }
  };
  const t = tones[tone] || tones.default;
  const isKV = label != null || value != null;
  return /*#__PURE__*/React.createElement("span", _extends({
    style: {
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
      ...style
    }
  }, rest), iconLeft, isKV ? /*#__PURE__*/React.createElement(React.Fragment, null, label != null && /*#__PURE__*/React.createElement("span", {
    style: {
      color: tone === "solid" ? "var(--tw-slate-300)" : "var(--tw-text-muted)",
      fontWeight: "var(--tw-weight-regular)"
    }
  }, label), value != null && /*#__PURE__*/React.createElement("span", {
    style: {
      fontWeight: "var(--tw-weight-semibold)"
    }
  }, value)) : /*#__PURE__*/React.createElement("span", {
    style: {
      fontWeight: "var(--tw-weight-medium)"
    }
  }, children));
}
Object.assign(__ds_scope, { Pill });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/data/Pill.jsx", error: String((e && e.message) || e) }); }

// components/data/Stat.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
/**
 * TechWolf Stat — a big metric with a label, as used in customer-story proof
 * blocks ("32% time to hire reduced", "250k+ employees mapped").
 */
function Stat({
  value,
  label,
  size = "md",
  align = "left",
  accent = false,
  style = {},
  ...rest
}) {
  const sizes = {
    sm: 28,
    md: 40,
    lg: 56
  };
  const fs = sizes[size] || sizes.md;
  return /*#__PURE__*/React.createElement("div", _extends({
    style: {
      display: "flex",
      flexDirection: "column",
      gap: 6,
      textAlign: align,
      alignItems: align === "center" ? "center" : "flex-start",
      ...style
    }
  }, rest), /*#__PURE__*/React.createElement("span", {
    style: {
      fontFamily: "var(--tw-font-display)",
      fontSize: fs,
      fontWeight: "var(--tw-weight-semibold)",
      letterSpacing: "-0.02em",
      lineHeight: 1,
      color: accent ? "var(--tw-mint-500)" : "var(--tw-text)",
      fontVariantNumeric: "tabular-nums"
    }
  }, value), /*#__PURE__*/React.createElement("span", {
    style: {
      fontFamily: "var(--tw-font-sans)",
      fontSize: "var(--tw-text-body-sm)",
      lineHeight: 1.4,
      color: "var(--tw-text-muted)",
      maxWidth: 220
    }
  }, label));
}
Object.assign(__ds_scope, { Stat });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/data/Stat.jsx", error: String((e && e.message) || e) }); }

// components/forms/Input.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
/**
 * TechWolf Input — text field. Adapts to light/dark context. Supports leading
 * icon, and a "search" affordance like the "Ask TechWolf" field.
 */
function Input({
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
    md: {
      height: "var(--tw-control-h-md)",
      font: "var(--tw-text-body)",
      pad: 14
    },
    lg: {
      height: "var(--tw-control-h-lg)",
      font: "var(--tw-text-body-lg)",
      pad: 18
    }
  };
  const s = sizes[size] || sizes.md;
  const [focused, setFocused] = React.useState(false);
  return /*#__PURE__*/React.createElement("div", {
    style: {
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
      ...style
    }
  }, iconLeft && /*#__PURE__*/React.createElement("span", {
    style: {
      display: "inline-flex",
      color: "var(--tw-text-subtle)"
    }
  }, iconLeft), /*#__PURE__*/React.createElement("input", _extends({
    type: type,
    value: value,
    defaultValue: defaultValue,
    placeholder: placeholder,
    disabled: disabled,
    onChange: onChange,
    onFocus: () => setFocused(true),
    onBlur: () => setFocused(false),
    style: {
      flex: 1,
      minWidth: 0,
      border: "none",
      outline: "none",
      background: "transparent",
      fontFamily: "var(--tw-font-sans)",
      fontSize: s.font,
      color: "var(--tw-text)"
    }
  }, rest)));
}
Object.assign(__ds_scope, { Input });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/forms/Input.jsx", error: String((e && e.message) || e) }); }

// components/navigation/NavBar.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
/**
 * TechWolf NavBar — top marketing navigation: wordmark, center menu, right CTAs.
 * Pass `dark` to use it on a dark hero. Menu items are plain strings or
 * { label, href }.
 */
function NavBar({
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
  return /*#__PURE__*/React.createElement("nav", _extends({
    className: dark ? "tw-dark" : undefined,
    style: {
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
      ...style
    }
  }, rest), /*#__PURE__*/React.createElement("span", {
    style: {
      display: "inline-flex",
      alignItems: "center",
      fontFamily: "var(--tw-font-display)",
      fontWeight: 600,
      fontSize: 19,
      letterSpacing: "0.14em",
      textTransform: "uppercase",
      color: fg
    }
  }, "TECHW", /*#__PURE__*/React.createElement("span", {
    style: {
      width: "0.6em",
      height: "0.6em",
      margin: "0 0.05em",
      borderRadius: "50%",
      background: "var(--tw-mint-500)",
      boxShadow: "0 0 0.7em rgba(22,216,176,0.55)"
    }
  }), "LF"), /*#__PURE__*/React.createElement("ul", {
    style: {
      display: "flex",
      alignItems: "center",
      gap: 26,
      listStyle: "none",
      margin: 0,
      padding: 0
    }
  }, items.map((it, i) => {
    const label = typeof it === "string" ? it : it.label;
    const href = typeof it === "string" ? "#" : it.href || "#";
    return /*#__PURE__*/React.createElement("li", {
      key: i
    }, /*#__PURE__*/React.createElement("a", {
      href: href,
      style: {
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        fontSize: "var(--tw-text-body-sm)",
        fontWeight: 500,
        color: muted,
        textDecoration: "none",
        transition: "var(--tw-transition)"
      },
      onMouseEnter: e => e.currentTarget.style.color = fg,
      onMouseLeave: e => e.currentTarget.style.color = muted
    }, label, /*#__PURE__*/React.createElement("svg", {
      width: "12",
      height: "12",
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "2.2",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      style: {
        opacity: 0.6
      }
    }, /*#__PURE__*/React.createElement("path", {
      d: "M6 9l6 6 6-6"
    }))));
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      display: "flex",
      alignItems: "center",
      gap: 12
    }
  }, secondaryCta && /*#__PURE__*/React.createElement("a", {
    href: "#",
    style: {
      fontSize: "var(--tw-text-body-sm)",
      fontWeight: 500,
      color: muted,
      textDecoration: "none"
    }
  }, secondaryCta), /*#__PURE__*/React.createElement(__ds_scope.Button, {
    variant: dark ? "accent" : "primary",
    size: "sm",
    pill: true,
    onClick: onCta
  }, cta)));
}
Object.assign(__ds_scope, { NavBar });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/navigation/NavBar.jsx", error: String((e && e.message) || e) }); }

// components/navigation/TextLink.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
/**
 * TechWolf TextLink — inline link with the brand's understated underline-on-hover
 * and optional trailing arrow ("Discover the product →").
 */
function TextLink({
  children,
  href = "#",
  arrow = false,
  tone = "default",
  onClick,
  style = {},
  ...rest
}) {
  const colors = {
    default: "var(--tw-text)",
    accent: "var(--tw-mint-600)",
    muted: "var(--tw-text-muted)"
  };
  return /*#__PURE__*/React.createElement("a", _extends({
    href: href,
    onClick: onClick,
    style: {
      display: "inline-flex",
      alignItems: "center",
      gap: 6,
      fontFamily: "var(--tw-font-sans)",
      fontSize: "inherit",
      fontWeight: "var(--tw-weight-medium)",
      color: colors[tone] || colors.default,
      textDecoration: "none",
      transition: "var(--tw-transition)",
      ...style
    },
    onMouseEnter: e => {
      e.currentTarget.style.opacity = "0.7";
      const a = e.currentTarget.querySelector("[data-arrow]");
      if (a) a.style.transform = "translateX(3px)";
    },
    onMouseLeave: e => {
      e.currentTarget.style.opacity = "1";
      const a = e.currentTarget.querySelector("[data-arrow]");
      if (a) a.style.transform = "translateX(0)";
    }
  }, rest), /*#__PURE__*/React.createElement("span", {
    style: {
      borderBottom: "1px solid currentColor",
      paddingBottom: 1
    }
  }, children), arrow && /*#__PURE__*/React.createElement("span", {
    "data-arrow": true,
    style: {
      transition: "var(--tw-transition)",
      display: "inline-flex"
    },
    "aria-hidden": "true"
  }, /*#__PURE__*/React.createElement("svg", {
    width: "16",
    height: "16",
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "2",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("path", {
    d: "M5 12h14M13 6l6 6-6 6"
  }))));
}
Object.assign(__ds_scope, { TextLink });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/navigation/TextLink.jsx", error: String((e && e.message) || e) }); }

// ui_kits/website/Footer.jsx
try { (() => {
/* TechWolf website UI kit — final CTA, footer, and "Let's talk" dialog. */
(function () {
  const DS = window.TechWolfDesignSystem_acad32;
  const {
    Button,
    Input
  } = DS;
  const A = DS.TW_ASSETS;
  const CONTAINER = window.TW_CONTAINER;
  function CtaSection({
    onTalk
  }) {
    return /*#__PURE__*/React.createElement("section", {
      className: "tw-dark",
      style: {
        position: "relative",
        overflow: "hidden",
        background: "var(--tw-ink-900)",
        padding: "110px 0"
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        position: "absolute",
        inset: 0,
        background: "var(--tw-grad-aurora-dark)",
        pointerEvents: "none"
      }
    }), /*#__PURE__*/React.createElement("div", {
      style: {
        ...CONTAINER,
        position: "relative",
        textAlign: "center"
      }
    }, /*#__PURE__*/React.createElement("h2", {
      style: {
        margin: "0 auto",
        maxWidth: 720,
        fontFamily: "var(--tw-font-display)",
        fontWeight: 600,
        fontSize: 48,
        lineHeight: 1.06,
        letterSpacing: "-0.022em",
        color: "#fff",
        textWrap: "balance"
      }
    }, "Let's talk skills"), /*#__PURE__*/React.createElement("p", {
      style: {
        margin: "20px auto 0",
        maxWidth: 560,
        fontSize: 18,
        lineHeight: 1.55,
        color: "var(--tw-slate-300)"
      }
    }, "Talk to us to explore how TechWolf can help you navigate the AI transformation."), /*#__PURE__*/React.createElement("div", {
      style: {
        marginTop: 32,
        display: "flex",
        gap: 12,
        justifyContent: "center"
      }
    }, /*#__PURE__*/React.createElement(Button, {
      variant: "accent",
      pill: true,
      size: "lg",
      onClick: onTalk
    }, "Let's talk"), /*#__PURE__*/React.createElement(Button, {
      variant: "secondary",
      size: "lg"
    }, "Contact us"))));
  }
  const FOOTER_COLS = [{
    h: "Product",
    links: ["Product overview", "Skills Intelligence", "Work Intelligence"]
  }, {
    h: "Solutions",
    links: ["Skill gap analysis", "Strategic workforce planning", "Skill-based hiring", "Internal mobility"]
  }, {
    h: "Resources",
    links: ["The TechWolf Blog", "Podcasts", "Webinars", "Developer Portal"]
  }, {
    h: "Company",
    links: ["About", "Working at TechWolf", "Team", "Press", "Contact"]
  }];
  function SiteFooter() {
    return /*#__PURE__*/React.createElement("footer", {
      className: "tw-dark",
      style: {
        background: "var(--tw-ink-850)",
        borderTop: "1px solid rgba(255,255,255,0.08)",
        padding: "64px 0 32px"
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        ...CONTAINER,
        display: "grid",
        gridTemplateColumns: "1.4fr repeat(4, 1fr)",
        gap: 40
      }
    }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("span", {
      style: {
        display: "inline-flex",
        alignItems: "center",
        fontFamily: "var(--tw-font-display)",
        fontWeight: 600,
        fontSize: 19,
        letterSpacing: "0.14em",
        textTransform: "uppercase",
        color: "#fff"
      }
    }, "TECHW", /*#__PURE__*/React.createElement("span", {
      style: {
        width: "0.6em",
        height: "0.6em",
        margin: "0 0.05em",
        borderRadius: "50%",
        background: "var(--tw-mint-500)",
        boxShadow: "0 0 0.7em rgba(22,216,176,0.55)"
      }
    }), "LF"), /*#__PURE__*/React.createElement("p", {
      style: {
        margin: "16px 0 18px",
        fontSize: 14,
        lineHeight: 1.55,
        color: "var(--tw-slate-400)",
        maxWidth: 260
      }
    }, "The data layer for the AI era of work."), /*#__PURE__*/React.createElement("div", {
      style: {
        display: "flex",
        gap: 8,
        maxWidth: 280
      }
    }, /*#__PURE__*/React.createElement(Input, {
      placeholder: "Your work email",
      style: {
        background: "rgba(255,255,255,0.04)"
      }
    }), /*#__PURE__*/React.createElement(Button, {
      variant: "accent",
      size: "md"
    }, "Join"))), FOOTER_COLS.map(c => /*#__PURE__*/React.createElement("div", {
      key: c.h
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        fontSize: 12,
        letterSpacing: "0.1em",
        textTransform: "uppercase",
        color: "var(--tw-slate-400)",
        marginBottom: 14,
        fontWeight: 600
      }
    }, c.h), /*#__PURE__*/React.createElement("ul", {
      style: {
        listStyle: "none",
        margin: 0,
        padding: 0,
        display: "flex",
        flexDirection: "column",
        gap: 10
      }
    }, c.links.map(l => /*#__PURE__*/React.createElement("li", {
      key: l
    }, /*#__PURE__*/React.createElement("a", {
      href: "#",
      style: {
        fontSize: 14,
        color: "var(--tw-slate-300)",
        textDecoration: "none"
      }
    }, l))))))), /*#__PURE__*/React.createElement("div", {
      style: {
        ...CONTAINER,
        marginTop: 48,
        paddingTop: 24,
        borderTop: "1px solid rgba(255,255,255,0.08)",
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        flexWrap: "wrap",
        gap: 12
      }
    }, /*#__PURE__*/React.createElement("span", {
      style: {
        fontSize: 13,
        color: "var(--tw-slate-400)"
      }
    }, "\xA9 2026 TechWolf. All rights reserved. Skill Engine\u2122 is a registered trademark by TechWolf BV."), /*#__PURE__*/React.createElement("div", {
      style: {
        display: "flex",
        gap: 20
      }
    }, /*#__PURE__*/React.createElement("a", {
      href: "#",
      style: {
        fontSize: 13,
        color: "var(--tw-slate-400)",
        textDecoration: "none"
      }
    }, "Privacy Policy"), /*#__PURE__*/React.createElement("a", {
      href: "#",
      style: {
        fontSize: 13,
        color: "var(--tw-slate-400)",
        textDecoration: "none"
      }
    }, "Terms of Service"))));
  }
  function TalkDialog({
    open,
    onClose
  }) {
    const [sent, setSent] = React.useState(false);
    React.useEffect(() => {
      if (open) setSent(false);
    }, [open]);
    if (!open) return null;
    return /*#__PURE__*/React.createElement("div", {
      onClick: onClose,
      style: {
        position: "fixed",
        inset: 0,
        zIndex: 60,
        background: "rgba(10,14,23,0.6)",
        backdropFilter: "blur(6px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24
      }
    }, /*#__PURE__*/React.createElement("div", {
      onClick: e => e.stopPropagation(),
      style: {
        width: "100%",
        maxWidth: 460,
        background: "var(--tw-surface)",
        borderRadius: "var(--tw-radius-xl)",
        boxShadow: "var(--tw-shadow-xl)",
        padding: 32,
        position: "relative"
      }
    }, /*#__PURE__*/React.createElement("button", {
      onClick: onClose,
      "aria-label": "Close",
      style: {
        position: "absolute",
        top: 18,
        right: 18,
        width: 32,
        height: 32,
        borderRadius: "var(--tw-radius-pill)",
        border: "1px solid var(--tw-border)",
        background: "var(--tw-surface)",
        cursor: "pointer",
        display: "flex",
        alignItems: "center",
        justifyContent: "center"
      }
    }, /*#__PURE__*/React.createElement("svg", {
      width: "16",
      height: "16",
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "2",
      strokeLinecap: "round"
    }, /*#__PURE__*/React.createElement("path", {
      d: "M18 6L6 18M6 6l12 12"
    }))), !sent ? /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("h3", {
      style: {
        margin: "0 0 6px",
        fontFamily: "var(--tw-font-display)",
        fontWeight: 600,
        fontSize: 24,
        letterSpacing: "-0.01em"
      }
    }, "Let's talk skills"), /*#__PURE__*/React.createElement("p", {
      style: {
        margin: "0 0 22px",
        fontSize: 15,
        color: "var(--tw-text-muted)"
      }
    }, "Tell us a little about your team and we'll be in touch."), /*#__PURE__*/React.createElement("div", {
      style: {
        display: "flex",
        flexDirection: "column",
        gap: 12
      }
    }, /*#__PURE__*/React.createElement(Input, {
      placeholder: "Full name"
    }), /*#__PURE__*/React.createElement(Input, {
      placeholder: "Work email",
      type: "email"
    }), /*#__PURE__*/React.createElement(Input, {
      placeholder: "Company"
    }), /*#__PURE__*/React.createElement(Button, {
      variant: "primary",
      size: "lg",
      onClick: () => setSent(true),
      style: {
        width: "100%",
        marginTop: 4
      }
    }, "Request a demo"))) : /*#__PURE__*/React.createElement("div", {
      style: {
        textAlign: "center",
        padding: "20px 0"
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        width: 52,
        height: 52,
        margin: "0 auto 16px",
        borderRadius: "var(--tw-radius-pill)",
        background: "var(--tw-mint-100)",
        color: "var(--tw-mint-600)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center"
      }
    }, /*#__PURE__*/React.createElement("svg", {
      width: "26",
      height: "26",
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "2",
      strokeLinecap: "round",
      strokeLinejoin: "round"
    }, /*#__PURE__*/React.createElement("path", {
      d: "M20 6L9 17l-5-5"
    }))), /*#__PURE__*/React.createElement("h3", {
      style: {
        margin: "0 0 6px",
        fontFamily: "var(--tw-font-display)",
        fontWeight: 600,
        fontSize: 22
      }
    }, "Thanks! We'll add you to the list ;)"), /*#__PURE__*/React.createElement("p", {
      style: {
        margin: 0,
        fontSize: 15,
        color: "var(--tw-text-muted)"
      }
    }, "The wolf pack will be in touch shortly."))));
  }
  window.CtaSection = CtaSection;
  window.SiteFooter = SiteFooter;
  window.TalkDialog = TalkDialog;
})();
})(); } catch (e) { __ds_ns.__errors.push({ path: "ui_kits/website/Footer.jsx", error: String((e && e.message) || e) }); }

// ui_kits/website/Hero.jsx
try { (() => {
/* TechWolf website UI kit — Hero + customer logo wall.
   Plain Babel JSX (no imports). Reads DS primitives off the namespace and
   exposes section components on window. */
(function () {
  const DS = window.TechWolfDesignSystem_acad32;
  const {
    Button,
    Eyebrow
  } = DS;
  const A = DS.TW_ASSETS;
  const CONTAINER = {
    maxWidth: 1200,
    margin: "0 auto",
    padding: "0 28px",
    width: "100%",
    boxSizing: "border-box"
  };
  function Hero({
    onTalk
  }) {
    return /*#__PURE__*/React.createElement("section", {
      className: "tw-dark",
      style: {
        position: "relative",
        overflow: "hidden",
        background: "var(--tw-grad-hero)",
        paddingTop: 96,
        paddingBottom: 56
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        position: "absolute",
        top: -160,
        right: -120,
        width: 520,
        height: 520,
        borderRadius: "50%",
        background: "radial-gradient(circle, rgba(22,216,176,0.18), rgba(10,14,23,0) 65%)",
        pointerEvents: "none"
      }
    }), /*#__PURE__*/React.createElement("div", {
      style: {
        position: "absolute",
        top: 40,
        left: -160,
        width: 460,
        height: 460,
        borderRadius: "50%",
        background: "radial-gradient(circle, rgba(86,103,242,0.20), rgba(10,14,23,0) 65%)",
        pointerEvents: "none"
      }
    }), /*#__PURE__*/React.createElement("div", {
      style: {
        ...CONTAINER,
        position: "relative"
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        maxWidth: 820
      }
    }, /*#__PURE__*/React.createElement(Eyebrow, {
      tone: "accent"
    }, "The data layer for the AI era of work"), /*#__PURE__*/React.createElement("h1", {
      style: {
        margin: "20px 0 0",
        fontFamily: "var(--tw-font-display)",
        fontWeight: 600,
        fontSize: 64,
        lineHeight: 1.04,
        letterSpacing: "-0.022em",
        color: "#fff",
        textWrap: "balance"
      }
    }, "The data layer for the", /*#__PURE__*/React.createElement("br", null), "AI era of work"), /*#__PURE__*/React.createElement("p", {
      style: {
        margin: "24px 0 0",
        maxWidth: 640,
        fontSize: 19,
        lineHeight: 1.5,
        color: "var(--tw-slate-300)"
      }
    }, "TechWolf helps you drive workforce transformation. We connect three datasets that have never lived together: what your workforce can do, how their work is changing, and where the labour market is heading."), /*#__PURE__*/React.createElement("div", {
      style: {
        marginTop: 32,
        display: "flex",
        gap: 12
      }
    }, /*#__PURE__*/React.createElement(Button, {
      variant: "accent",
      pill: true,
      size: "lg",
      onClick: onTalk
    }, "Let's talk"), /*#__PURE__*/React.createElement(Button, {
      variant: "secondary",
      size: "lg",
      href: "#product"
    }, "Discover the product")))), /*#__PURE__*/React.createElement(LogoWall, null));
  }
  function LogoWall() {
    const logos = A.customerLogosWhite.slice(0, 8);
    return /*#__PURE__*/React.createElement("div", {
      style: {
        ...CONTAINER,
        marginTop: 64
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        fontSize: 12,
        letterSpacing: "0.14em",
        textTransform: "uppercase",
        color: "var(--tw-slate-400)",
        marginBottom: 22
      }
    }, "Trusted by the world's most forward-looking enterprises"), /*#__PURE__*/React.createElement("div", {
      style: {
        display: "grid",
        gridTemplateColumns: "repeat(8, 1fr)",
        gap: 28,
        alignItems: "center"
      }
    }, logos.map((src, i) => /*#__PURE__*/React.createElement("img", {
      key: i,
      src: src,
      alt: "",
      style: {
        height: 24,
        width: "auto",
        maxWidth: "100%",
        objectFit: "contain",
        opacity: 0.8,
        filter: "saturate(0) brightness(1.7)"
      }
    }))));
  }
  window.Hero = Hero;
  window.LogoWall = LogoWall;
  window.TW_CONTAINER = CONTAINER;
})();
})(); } catch (e) { __ds_ns.__errors.push({ path: "ui_kits/website/Hero.jsx", error: String((e && e.message) || e) }); }

// ui_kits/website/Products.jsx
try { (() => {
/* TechWolf website UI kit — intelligence intro, product trio, why-TechWolf. */
(function () {
  const DS = window.TechWolfDesignSystem_acad32;
  const {
    Eyebrow,
    Card,
    TextLink
  } = DS;
  const A = DS.TW_ASSETS;
  const CONTAINER = window.TW_CONTAINER;
  function IntelligenceIntro() {
    return /*#__PURE__*/React.createElement("section", {
      style: {
        background: "var(--tw-bg)",
        padding: "96px 0"
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        ...CONTAINER,
        display: "grid",
        gridTemplateColumns: "1fr 1.15fr",
        gap: 64,
        alignItems: "start"
      }
    }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement(Eyebrow, null, "The intelligence to act with confidence"), /*#__PURE__*/React.createElement("h2", {
      style: {
        margin: "18px 0 0",
        fontFamily: "var(--tw-font-display)",
        fontWeight: 600,
        fontSize: 40,
        lineHeight: 1.08,
        letterSpacing: "-0.02em",
        color: "var(--tw-text)"
      }
    }, "The intelligence to act with confidence")), /*#__PURE__*/React.createElement("div", {
      style: {
        display: "flex",
        flexDirection: "column",
        gap: 18
      }
    }, /*#__PURE__*/React.createElement("p", {
      style: {
        margin: 0,
        fontSize: 18,
        lineHeight: 1.6,
        color: "var(--tw-text-muted)"
      }
    }, "AI is rewriting work faster than organisations can adapt. Roles are being redesigned quarter by quarter, skills age in months and org structures are always behind."), /*#__PURE__*/React.createElement("p", {
      style: {
        margin: 0,
        fontSize: 18,
        lineHeight: 1.6,
        color: "var(--tw-text-muted)"
      }
    }, "To help you drive workforce transformation at scale, we connect ", /*#__PURE__*/React.createElement("strong", {
      style: {
        color: "var(--tw-text)",
        fontWeight: 600
      }
    }, "skills intelligence"), ", ", /*#__PURE__*/React.createElement("strong", {
      style: {
        color: "var(--tw-text)",
        fontWeight: 600
      }
    }, "work intelligence"), " and ", /*#__PURE__*/React.createElement("strong", {
      style: {
        color: "var(--tw-text)",
        fontWeight: 600
      }
    }, "market intelligence"), ". Combined, they give you a decision-making data layer for the AI era."), /*#__PURE__*/React.createElement("div", {
      style: {
        marginTop: 6
      }
    }, /*#__PURE__*/React.createElement(TextLink, {
      arrow: true,
      href: "#product"
    }, "Discover the product")))));
  }
  const PRODUCTS = [{
    title: "Skills intelligence",
    kicker: "Look inward",
    visual: A.productCards[0],
    body: "What skills do we have and what skills do we need? Replace static taxonomies with a dynamic, evidence-based view of your talent supply and demand."
  }, {
    title: "Work intelligence",
    kicker: "Look outward",
    visual: A.productCards[1],
    body: "How is work happening, and how is AI changing it? Identify exactly where AI can automate, augment or boost productivity, at task level."
  }, {
    title: "Market intelligence",
    kicker: "Look forward",
    visual: A.productCards[2],
    body: "Where is the labour market heading? See your workforce in the context of the outside world — skills, hiring patterns and AI impact across your industry."
  }];
  function ProductTrio() {
    return /*#__PURE__*/React.createElement("section", {
      id: "product",
      className: "tw-dark",
      style: {
        background: "var(--tw-ink-900)",
        padding: "96px 0",
        borderTop: "1px solid rgba(255,255,255,0.06)"
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: CONTAINER
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        maxWidth: 720,
        marginBottom: 48
      }
    }, /*#__PURE__*/React.createElement(Eyebrow, {
      tone: "accent"
    }, "One data layer"), /*#__PURE__*/React.createElement("h2", {
      style: {
        margin: "16px 0 0",
        fontFamily: "var(--tw-font-display)",
        fontWeight: 600,
        fontSize: 40,
        lineHeight: 1.1,
        letterSpacing: "-0.02em",
        color: "#fff"
      }
    }, "Skills, work and market intelligence in one data layer")), /*#__PURE__*/React.createElement("div", {
      style: {
        display: "grid",
        gridTemplateColumns: "repeat(3, 1fr)",
        gap: 20
      }
    }, PRODUCTS.map((p, i) => /*#__PURE__*/React.createElement(Card, {
      key: i,
      variant: "dark",
      padding: 0,
      interactive: true,
      style: {
        overflow: "hidden",
        display: "flex",
        flexDirection: "column"
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        height: 180,
        background: "var(--tw-grad-aurora)",
        overflow: "hidden"
      }
    }, /*#__PURE__*/React.createElement("img", {
      src: p.visual,
      alt: "",
      style: {
        width: "100%",
        height: "100%",
        objectFit: "cover"
      }
    })), /*#__PURE__*/React.createElement("div", {
      style: {
        padding: 24
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        fontSize: 13,
        color: "var(--tw-mint-400)",
        fontWeight: 600,
        marginBottom: 8
      }
    }, p.kicker), /*#__PURE__*/React.createElement("h3", {
      style: {
        margin: "0 0 10px",
        fontFamily: "var(--tw-font-display)",
        fontWeight: 600,
        fontSize: 22,
        color: "#fff"
      }
    }, p.title), /*#__PURE__*/React.createElement("p", {
      style: {
        margin: 0,
        fontSize: 15,
        lineHeight: 1.55,
        color: "var(--tw-slate-300)"
      }
    }, p.body)))))));
  }
  const REASONS = [{
    title: "Built on your reality",
    body: "Not generic LLMs. Purpose-built models ingest raw work signals into a high-fidelity picture of jobs, skills, and tasks unique to your organisation."
  }, {
    title: "Scientifically proven AI models",
    body: "We don't guess. We use the Stanford Human Agency Scale so automation scores are backed by science — defensible, academic-grade data."
  }, {
    title: "Unified skills, work & market intelligence",
    body: "The only all-in-one solution bridging human potential and business requirements within a single ecosystem."
  }, {
    title: "Intelligence in the flow of work",
    body: "Brought directly to where work happens — making your SAP and Workday systems smarter without another tool to log into."
  }];
  function WhyTechWolf() {
    return /*#__PURE__*/React.createElement("section", {
      style: {
        background: "var(--tw-bg-subtle)",
        padding: "96px 0"
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: CONTAINER
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        maxWidth: 720,
        marginBottom: 48
      }
    }, /*#__PURE__*/React.createElement(Eyebrow, null, "Why TechWolf"), /*#__PURE__*/React.createElement("h2", {
      style: {
        margin: "16px 0 14px",
        fontFamily: "var(--tw-font-display)",
        fontWeight: 600,
        fontSize: 40,
        lineHeight: 1.1,
        letterSpacing: "-0.02em",
        color: "var(--tw-text)"
      }
    }, "Why enterprises choose TechWolf"), /*#__PURE__*/React.createElement("p", {
      style: {
        margin: 0,
        fontSize: 18,
        lineHeight: 1.55,
        color: "var(--tw-text-muted)"
      }
    }, "Generic AI isn't enough for complex organisations. We provide the world's most advanced inference engine \u2014 engineered for the clarity, compliance, and connectivity global enterprises need to transform at scale.")), /*#__PURE__*/React.createElement("div", {
      style: {
        display: "grid",
        gridTemplateColumns: "1fr 1fr",
        gap: 16
      }
    }, REASONS.map((r, i) => /*#__PURE__*/React.createElement(Card, {
      key: i,
      variant: "light",
      interactive: true,
      style: {
        display: "flex",
        gap: 16,
        padding: 24
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        flexShrink: 0,
        width: 40,
        height: 40,
        borderRadius: "var(--tw-radius-md)",
        background: "var(--tw-mint-100)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: "var(--tw-mint-600)"
      }
    }, /*#__PURE__*/React.createElement("svg", {
      width: "20",
      height: "20",
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "2",
      strokeLinecap: "round",
      strokeLinejoin: "round"
    }, /*#__PURE__*/React.createElement("path", {
      d: "M20 6L9 17l-5-5"
    }))), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("h3", {
      style: {
        margin: "2px 0 8px",
        fontFamily: "var(--tw-font-display)",
        fontWeight: 600,
        fontSize: 19,
        color: "var(--tw-text)"
      }
    }, r.title), /*#__PURE__*/React.createElement("p", {
      style: {
        margin: 0,
        fontSize: 15,
        lineHeight: 1.55,
        color: "var(--tw-text-muted)"
      }
    }, r.body)))))));
  }
  window.IntelligenceIntro = IntelligenceIntro;
  window.ProductTrio = ProductTrio;
  window.WhyTechWolf = WhyTechWolf;
})();
})(); } catch (e) { __ds_ns.__errors.push({ path: "ui_kits/website/Products.jsx", error: String((e && e.message) || e) }); }

// ui_kits/website/Stories.jsx
try { (() => {
/* TechWolf website UI kit — customer stories (tabbed), integrations, Ask TechWolf. */
(function () {
  const DS = window.TechWolfDesignSystem_acad32;
  const {
    Eyebrow,
    Card,
    Stat,
    Pill,
    Button,
    Input,
    TextLink,
    LogoTile
  } = DS;
  const A = DS.TW_ASSETS;
  const CONTAINER = window.TW_CONTAINER;
  const CDN = "https://cdn.prod.website-files.com/678a30b5f0a91f3580bfdf17";
  const STORIES = [{
    key: "hsbc",
    name: "HSBC",
    logo: A.customerStories.hsbc,
    thumb: CDN + "/6980773228747c66dc254b38_HSBC.webp",
    quote: "Moved from fragmented talent data to a skills intelligence system that now powers strategic workforce planning, internal mobility, and data-driven talent decisions across the bank.",
    stats: [["5", "months to build enterprise-wide skills intelligence"], ["250k+", "employees mapped into one unified taxonomy"], ["30k+", "technology employees with granular skill profiles"]]
  }, {
    key: "ericsson",
    name: "Ericsson",
    logo: A.customerStories.ericsson,
    thumb: CDN + "/6a27ebdde0fe844c653e679b_ericcson-thumbnail.webp",
    quote: "TechWolf gave us visibility into our workforce we simply didn't have before. We can now see where our skills are, where they need to be, and what it will take to get there.",
    stats: [["100k+", "employees with personalised skills signatures"], ["75%+", "employees upskilled in critical skills"], ["Enterprise-wide", "executive insights for leaders"]]
  }, {
    key: "workday",
    name: "Workday",
    logo: A.customerStories.workday,
    thumb: CDN + "/6a27ec28439a6142216f60a2_workday-thumbnail.webp",
    quote: "Workday's skills-based hiring approach improved performance and time to productivity from day one.",
    stats: [["15%", "faster time-to-hire with TechWolf"], ["39%", "fewer new hires performing below expectations"], ["14%", "faster time to first deal for AEs"]]
  }];
  function CustomerStories() {
    const [active, setActive] = React.useState(0);
    const s = STORIES[active];
    return /*#__PURE__*/React.createElement("section", {
      id: "stories",
      style: {
        background: "var(--tw-bg)",
        padding: "96px 0"
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: CONTAINER
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        maxWidth: 720,
        marginBottom: 36
      }
    }, /*#__PURE__*/React.createElement(Eyebrow, null, "Customer stories"), /*#__PURE__*/React.createElement("h2", {
      style: {
        margin: "16px 0 0",
        fontFamily: "var(--tw-font-display)",
        fontWeight: 600,
        fontSize: 40,
        lineHeight: 1.1,
        letterSpacing: "-0.02em",
        color: "var(--tw-text)"
      }
    }, "The most forward-looking F500 companies already use TechWolf")), /*#__PURE__*/React.createElement("div", {
      style: {
        display: "flex",
        gap: 8,
        marginBottom: 24
      }
    }, STORIES.map((st, i) => /*#__PURE__*/React.createElement("button", {
      key: st.key,
      onClick: () => setActive(i),
      style: {
        padding: "9px 18px",
        borderRadius: "var(--tw-radius-pill)",
        cursor: "pointer",
        fontFamily: "var(--tw-font-sans)",
        fontSize: 14,
        fontWeight: 500,
        border: "1px solid " + (i === active ? "transparent" : "var(--tw-border)"),
        background: i === active ? "var(--tw-ink-900)" : "transparent",
        color: i === active ? "#fff" : "var(--tw-text-muted)",
        transition: "var(--tw-transition)"
      }
    }, st.name))), /*#__PURE__*/React.createElement(Card, {
      variant: "aurora",
      padding: 0,
      style: {
        overflow: "hidden",
        display: "grid",
        gridTemplateColumns: "1.1fr 0.9fr"
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        padding: 40,
        display: "flex",
        flexDirection: "column"
      }
    }, /*#__PURE__*/React.createElement("img", {
      src: s.logo,
      alt: s.name,
      style: {
        height: 30,
        width: "auto",
        maxWidth: 150,
        objectFit: "contain",
        filter: "saturate(0) brightness(1.7)",
        alignSelf: "flex-start"
      }
    }), /*#__PURE__*/React.createElement("p", {
      style: {
        margin: "24px 0 28px",
        fontSize: 21,
        lineHeight: 1.45,
        color: "#fff",
        fontWeight: 500,
        letterSpacing: "-0.01em",
        textWrap: "balance"
      }
    }, "\"", s.quote, "\""), /*#__PURE__*/React.createElement("div", {
      style: {
        display: "flex",
        gap: 28,
        marginTop: "auto"
      }
    }, s.stats.map(([v, l], i) => /*#__PURE__*/React.createElement(Stat, {
      key: i,
      value: v,
      label: l,
      accent: i === 0
    }))), /*#__PURE__*/React.createElement("div", {
      style: {
        marginTop: 28
      }
    }, /*#__PURE__*/React.createElement(Button, {
      variant: "accent",
      pill: true
    }, "Read story"))), /*#__PURE__*/React.createElement("div", {
      style: {
        position: "relative",
        minHeight: 380,
        background: "var(--tw-ink-800)"
      }
    }, /*#__PURE__*/React.createElement("img", {
      src: s.thumb,
      alt: "",
      style: {
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        objectFit: "cover"
      }
    })))));
  }
  const PARTNERS = ["SAP", "Workday", "Visier", "Microsoft", "Slack", "ServiceNow"];
  function Integrations() {
    return /*#__PURE__*/React.createElement("section", {
      className: "tw-dark",
      style: {
        background: "var(--tw-ink-900)",
        padding: "96px 0",
        borderTop: "1px solid rgba(255,255,255,0.06)"
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        ...CONTAINER,
        display: "grid",
        gridTemplateColumns: "1fr 1fr",
        gap: 64,
        alignItems: "center"
      }
    }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement(Eyebrow, {
      tone: "accent"
    }, "Where the data lives"), /*#__PURE__*/React.createElement("h2", {
      style: {
        margin: "16px 0 14px",
        fontFamily: "var(--tw-font-display)",
        fontWeight: 600,
        fontSize: 40,
        lineHeight: 1.1,
        letterSpacing: "-0.02em",
        color: "#fff"
      }
    }, "Integrated in your HR tech and agent stack"), /*#__PURE__*/React.createElement("p", {
      style: {
        margin: "0 0 24px",
        fontSize: 18,
        lineHeight: 1.55,
        color: "var(--tw-slate-300)"
      }
    }, "You don't need another app. TechWolf data comes to life in your existing tech stack, or wherever you use your agents."), /*#__PURE__*/React.createElement(TextLink, {
      tone: "accent",
      arrow: true
    }, "Discover our integration approach")), /*#__PURE__*/React.createElement("div", {
      style: {
        position: "relative",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        minHeight: 320
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        position: "absolute",
        inset: 0,
        background: "var(--tw-grad-aurora-dark)",
        borderRadius: "var(--tw-radius-2xl)"
      }
    }), /*#__PURE__*/React.createElement("div", {
      style: {
        position: "relative",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 28
      }
    }, /*#__PURE__*/React.createElement(LogoTile, {
      size: 72,
      variant: "light",
      glow: true
    }), /*#__PURE__*/React.createElement("div", {
      style: {
        display: "flex",
        flexWrap: "wrap",
        gap: 12,
        justifyContent: "center",
        maxWidth: 360
      }
    }, PARTNERS.map(p => /*#__PURE__*/React.createElement("span", {
      key: p,
      style: {
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "10px 16px",
        borderRadius: "var(--tw-radius-pill)",
        background: "rgba(255,255,255,0.06)",
        border: "1px solid rgba(255,255,255,0.12)",
        color: "#fff",
        fontSize: 14,
        fontWeight: 600,
        backdropFilter: "blur(8px)"
      }
    }, p)))))));
  }
  function AskTechWolf() {
    const [q, setQ] = React.useState("");
    const [asked, setAsked] = React.useState(null);
    const ask = () => {
      if (q.trim()) setAsked(q.trim());
    };
    return /*#__PURE__*/React.createElement("section", {
      style: {
        background: "var(--tw-bg-subtle)",
        padding: "96px 0"
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        ...CONTAINER,
        maxWidth: 880
      }
    }, /*#__PURE__*/React.createElement(Card, {
      variant: "light",
      padding: 36,
      style: {
        boxShadow: "var(--tw-shadow-lg)"
      }
    }, /*#__PURE__*/React.createElement(Eyebrow, null, "Work Intelligence Index"), /*#__PURE__*/React.createElement("h2", {
      style: {
        margin: "14px 0 6px",
        fontFamily: "var(--tw-font-display)",
        fontWeight: 600,
        fontSize: 30,
        letterSpacing: "-0.02em"
      }
    }, /*#__PURE__*/React.createElement("span", {
      className: "tw-text-gradient"
    }, "Ask TechWolf")), /*#__PURE__*/React.createElement("p", {
      style: {
        margin: "0 0 20px",
        fontSize: 16,
        color: "var(--tw-text-muted)"
      }
    }, "Powered by 2 billion public vacancies. Ask about your workforce, job roles or skills."), /*#__PURE__*/React.createElement("div", {
      style: {
        display: "flex",
        gap: 10
      }
    }, /*#__PURE__*/React.createElement(Input, {
      size: "lg",
      value: q,
      onChange: e => setQ(e.target.value),
      placeholder: "Which tasks in Financial Analyst are prone to automation?",
      iconLeft: /*#__PURE__*/React.createElement("svg", {
        width: "18",
        height: "18",
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: "2",
        strokeLinecap: "round"
      }, /*#__PURE__*/React.createElement("circle", {
        cx: "11",
        cy: "11",
        r: "7"
      }), /*#__PURE__*/React.createElement("path", {
        d: "M21 21l-4.3-4.3"
      }))
    }), /*#__PURE__*/React.createElement(Button, {
      variant: "primary",
      size: "lg",
      onClick: ask
    }, "Ask")), asked && /*#__PURE__*/React.createElement("div", {
      style: {
        marginTop: 20,
        padding: 20,
        borderRadius: "var(--tw-radius-md)",
        background: "var(--tw-surface-2)",
        border: "1px solid var(--tw-border)"
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        fontSize: 13,
        color: "var(--tw-text-subtle)",
        marginBottom: 10
      }
    }, "Signal for \"", asked, "\""), /*#__PURE__*/React.createElement("div", {
      style: {
        display: "flex",
        flexWrap: "wrap",
        gap: 8
      }
    }, /*#__PURE__*/React.createElement(Pill, {
      label: "Automate",
      value: "Data Collection"
    }), /*#__PURE__*/React.createElement(Pill, {
      label: "Automate",
      value: "Report Generation"
    }), /*#__PURE__*/React.createElement(Pill, {
      label: "Augment",
      value: "Spreadsheet Modeling",
      tone: "accent"
    }), /*#__PURE__*/React.createElement(Pill, {
      label: "Humanize",
      value: "Strategic Advisory",
      tone: "outline"
    }))))));
  }
  window.CustomerStories = CustomerStories;
  window.Integrations = Integrations;
  window.AskTechWolf = AskTechWolf;
})();
})(); } catch (e) { __ds_ns.__errors.push({ path: "ui_kits/website/Stories.jsx", error: String((e && e.message) || e) }); }

__ds_ns.TW_ASSETS = __ds_scope.TW_ASSETS;

__ds_ns.Button = __ds_scope.Button;

__ds_ns.IconButton = __ds_scope.IconButton;

__ds_ns.Card = __ds_scope.Card;

__ds_ns.Eyebrow = __ds_scope.Eyebrow;

__ds_ns.Badge = __ds_scope.Badge;

__ds_ns.LogoTile = __ds_scope.LogoTile;

__ds_ns.Pill = __ds_scope.Pill;

__ds_ns.Stat = __ds_scope.Stat;

__ds_ns.Input = __ds_scope.Input;

__ds_ns.NavBar = __ds_scope.NavBar;

__ds_ns.TextLink = __ds_scope.TextLink;

})();
