/* TechWolf website UI kit — Hero + customer logo wall.
   Plain Babel JSX (no imports). Reads DS primitives off the namespace and
   exposes section components on window. */
(function () {
  const DS = window.TechWolfDesignSystem_acad32;
  const { Button, Eyebrow } = DS;
  const A = DS.TW_ASSETS;

  const CONTAINER = { maxWidth: 1200, margin: "0 auto", padding: "0 28px", width: "100%", boxSizing: "border-box" };

  function Hero({ onTalk }) {
    return (
      <section className="tw-dark" style={{ position: "relative", overflow: "hidden", background: "var(--tw-grad-hero)", paddingTop: 96, paddingBottom: 56 }}>
        {/* aurora glow accents */}
        <div style={{ position: "absolute", top: -160, right: -120, width: 520, height: 520, borderRadius: "50%", background: "radial-gradient(circle, rgba(22,216,176,0.18), rgba(10,14,23,0) 65%)", pointerEvents: "none" }} />
        <div style={{ position: "absolute", top: 40, left: -160, width: 460, height: 460, borderRadius: "50%", background: "radial-gradient(circle, rgba(86,103,242,0.20), rgba(10,14,23,0) 65%)", pointerEvents: "none" }} />
        <div style={{ ...CONTAINER, position: "relative" }}>
          <div style={{ maxWidth: 820 }}>
            <Eyebrow tone="accent">The data layer for the AI era of work</Eyebrow>
            <h1 style={{ margin: "20px 0 0", fontFamily: "var(--tw-font-display)", fontWeight: 600, fontSize: 64, lineHeight: 1.04, letterSpacing: "-0.022em", color: "#fff", textWrap: "balance" }}>
              The data layer for the<br />AI era of work
            </h1>
            <p style={{ margin: "24px 0 0", maxWidth: 640, fontSize: 19, lineHeight: 1.5, color: "var(--tw-slate-300)" }}>
              TechWolf helps you drive workforce transformation. We connect three datasets that have never lived together: what your workforce can do, how their work is changing, and where the labour market is heading.
            </p>
            <div style={{ marginTop: 32, display: "flex", gap: 12 }}>
              <Button variant="accent" pill size="lg" onClick={onTalk}>Let's talk</Button>
              <Button variant="secondary" size="lg" href="#product">Discover the product</Button>
            </div>
          </div>
        </div>
        <LogoWall />
      </section>
    );
  }

  function LogoWall() {
    const logos = A.customerLogosWhite.slice(0, 8);
    return (
      <div style={{ ...CONTAINER, marginTop: 64 }}>
        <div style={{ fontSize: 12, letterSpacing: "0.14em", textTransform: "uppercase", color: "var(--tw-slate-400)", marginBottom: 22 }}>
          Trusted by the world's most forward-looking enterprises
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(8, 1fr)", gap: 28, alignItems: "center" }}>
          {logos.map((src, i) => (
            <img key={i} src={src} alt="" style={{ height: 24, width: "auto", maxWidth: "100%", objectFit: "contain", opacity: 0.8, filter: "saturate(0) brightness(1.7)" }} />
          ))}
        </div>
      </div>
    );
  }

  window.Hero = Hero;
  window.LogoWall = LogoWall;
  window.TW_CONTAINER = CONTAINER;
})();
