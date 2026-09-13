import React from "react";

/**
 * Brand components (docs/brand/MASCOT-CAS.md).
 *
 * <Logo/>        the `novel?` lockup — operator lettering + Cas as the `?`.
 *                variant="gradient" (default, the brand look) or "ink".
 * <CasMascot/>   the standalone Cas artwork for reveal screens, onboarding,
 *                empty states. 1:1 raster from /brand/cas-mascot.png.
 *
 * Static assets (all under apps/web/public/brand/, sources in docs/brand/):
 *   novel-logo-gradient.svg   full gradient lockup for export/marketing
 *   novel-wordmark.svg        lettering only, fill=currentColor
 *   cas-question.png          the `?` mark (Cas as the dot)
 *   cas-mascot.png            standalone Cas
 *   favicon-16/32/48.png, icon-512.png, apple-touch-icon.png, /favicon.ico
 */

interface LogoProps {
  size?: "sm" | "md" | "lg";
  className?: string;
  /** "gradient" (brand default) renders the lettering in violet→magenta;
   *  "ink" renders it in deep-plum for quiet/duotone contexts. */
  variant?: "gradient" | "ink";
  /** @deprecated NOVA-73 era prop; equals variant="gradient" (now the default). */
  animatedGradient?: boolean;
}

const sizeMap = {
  sm: "text-xl",
  md: "text-2xl",
  lg: "text-4xl",
};

/**
 * "novel" lettering from the operator's brand files (public/brand/
 * Logo-full-*.svg, also extracted to public/brand/novel-wordmark.svg).
 * Inlined so the fill can follow currentColor or the brand gradient.
 * viewBox 43.4×14; the lettering's own `?` is omitted — Cas is the `?`.
 */
const WORDMARK_PATHS = [
  "M9.15697 7.65312V13.7088H7.05238V8.55785C7.05238 7.46921 6.11058 6.76768 4.65264 6.76768C3.1947 6.76768 2.10459 7.48701 2.10459 8.59492V13.7088H0V4.29379H2.10459V6.26934C2.82392 4.82921 4.02527 4.0728 5.55736 4.0728C7.71683 4.0728 9.15697 5.49366 9.15697 7.65461V7.65312Z",
  "M19.9008 8.9583C19.9008 11.5805 17.7651 13.7088 15.1429 13.7088C14.428 13.7088 13.7517 13.5486 13.1436 13.2594C13.0442 13.2224 12.9448 13.169 12.8469 13.1156C12.7787 13.077 12.7105 13.0399 12.6423 12.9865C12.5518 12.9406 12.4673 12.8797 12.3842 12.8115C11.1754 11.9602 10.3923 10.5467 10.3923 8.95681C10.3923 6.3346 12.5281 4.20628 15.1429 4.20628C16.0016 4.20628 16.807 4.43469 17.4996 4.83662C17.507 4.83662 17.5144 4.83662 17.5218 4.84404C17.5367 4.85145 17.5589 4.86628 17.5737 4.8826C18.9649 5.70278 19.8993 7.22449 19.9008 8.95681V8.9583ZM17.286 5.41653C17.2475 5.38539 17.203 5.36314 17.157 5.34089L16.9137 5.21927C16.6023 5.09024 16.2671 5.02943 15.9186 5.02943C15.5166 5.02943 15.1058 5.11397 14.6875 5.28008C13.7517 5.65235 12.9315 6.38948 12.3768 7.36243C11.2437 9.30832 11.5403 11.5894 13.0071 12.5015C13.0294 12.5164 13.0531 12.5327 13.0754 12.5475C13.1747 12.6083 13.2726 12.6543 13.3794 12.6988C14.0409 12.9717 14.8225 12.9569 15.6056 12.638C16.5326 12.2731 17.3542 11.5286 17.9164 10.5631C19.0406 8.60976 18.7529 6.32867 17.286 5.41802V5.41653Z",
  "M20.2732 4.29379H22.489L24.9629 10.6446H25.2773L27.7512 4.29379H30.188L26.6804 13.7103H23.7823L20.2747 4.29379H20.2732Z",
  "M38.2535 9.94163H39.7885C39.3732 12.0877 37.4778 13.7103 35.2071 13.7103C34.51 13.7103 33.844 13.5531 33.2493 13.2713C33.1559 13.2327 33.0609 13.1779 32.9601 13.1304C32.8978 13.0918 32.8266 13.0518 32.7643 13.0058C32.6709 12.9584 32.5923 12.8961 32.5062 12.8338C31.3242 11.9958 30.5559 10.609 30.5559 9.05767C30.5559 6.47996 32.6471 4.39613 35.2085 4.39613C36.0539 4.39613 36.8459 4.62306 37.5193 5.01461C37.5267 5.01461 37.5356 5.01461 37.543 5.02202C37.5593 5.02944 37.5816 5.04575 37.5979 5.06058C38.7726 5.75766 39.6105 6.96347 39.8226 8.37394H32.0925C31.5125 10.0425 31.9041 11.7659 33.1188 12.5253C33.1425 12.5416 33.1663 12.5564 33.19 12.5638C33.2834 12.6261 33.3783 12.6736 33.4881 12.7211C34.1377 12.9865 34.906 12.9717 35.6654 12.6588C36.5745 12.2984 37.3814 11.5701 37.9361 10.6224C38.0621 10.4029 38.1704 10.1686 38.2579 9.94015L38.2535 9.94163ZM32.3016 7.86522H38.5753C38.4967 6.89376 38.0666 6.05578 37.3146 5.5782C37.2909 5.57079 37.2672 5.55447 37.2449 5.53964C37.2212 5.53223 37.2064 5.51591 37.1826 5.5085L36.9483 5.39133C36.6428 5.25784 36.3135 5.20297 35.9694 5.20297C35.5779 5.20297 35.1789 5.28157 34.7636 5.4462C33.847 5.81402 33.0491 6.53484 32.5003 7.49147C32.4291 7.61605 32.3594 7.74212 32.3045 7.86819L32.3016 7.86522Z",
  "M41.2004 0.41684H43.305V13.7103H41.2004V0.41684Z",
];

function NovelWordmark({ gradientId }: { gradientId?: string }) {
  const fill = gradientId ? `url(#${gradientId})` : "currentColor";
  return (
    <svg
      viewBox="0 0 43.4 14"
      aria-hidden="true"
      focusable="false"
      className="inline-block w-auto"
      style={{ height: "0.72em" }}
    >
      {gradientId ? (
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#7C3AED" />
            <stop offset="1" stopColor="#EC4899" />
          </linearGradient>
        </defs>
      ) : null}
      {WORDMARK_PATHS.map((d, i) => (
        <path key={i} d={d} fill={fill} />
      ))}
    </svg>
  );
}

/**
 * The Cas question mark: the operator's approved artwork — filled gradient
 * hook with Cas the seahorse (crowned, coiled) as the dot. Served 1:1 from
 * /brand/cas-question.png (background-stripped copy of docs/brand/source/).
 */
function CasQuestionMark() {
  return (
    <img
      src="/brand/cas-question.png"
      alt=""
      aria-hidden="true"
      draggable={false}
      className="inline-block w-auto select-none"
      style={{
        height: "0.88em",
        aspectRatio: "609 / 1127",
        transform: "translateY(0.05em)",
        marginLeft: "0.09em",
      }}
    />
  );
}

export function Logo({
  size = "md",
  className = "",
  variant,
  animatedGradient = false,
}: LogoProps) {
  void animatedGradient;
  const resolved = variant ?? "gradient";
  const gid =
    resolved === "gradient"
      ? `novel-wm-g-${React.useId().replace(/[^a-zA-Z0-9]/g, "")}`
      : undefined;

  return (
    <span
      data-testid="logo"
      className={[
        "inline-flex items-end select-none",
        resolved === "ink" ? "text-ink" : "",
        sizeMap[size],
        className,
      ].join(" ")}
    >
      <NovelWordmark gradientId={gid} />
      <CasQuestionMark />
      <span className="sr-only">novel?</span>
    </span>
  );
}

/**
 * Standalone Cas for reveal screens, onboarding, empty states. Sized by the
 * parent via className (e.g. "h-24"); intrinsic ratio prevents layout shift.
 */
export function CasMascot({
  className = "h-24",
  alt = "Cas, het novel? zeepaardje",
}: {
  className?: string;
  alt?: string;
}) {
  return (
    <img
      src="/brand/cas-mascot.png"
      alt={alt}
      draggable={false}
      className={["inline-block w-auto select-none", className].join(" ")}
      style={{ aspectRatio: "591 / 1203" }}
    />
  );
}
