/* TechWolf website UI kit — final CTA, footer, and "Let's talk" dialog. */
(function () {
  const DS = window.TechWolfDesignSystem_acad32;
  const { Button, Input } = DS;
  const A = DS.TW_ASSETS;
  const CONTAINER = window.TW_CONTAINER;

  function CtaSection({ onTalk }) {
    return (
      <section className="tw-dark" style={{ position: "relative", overflow: "hidden", background: "var(--tw-ink-900)", padding: "110px 0" }}>
        <div style={{ position: "absolute", inset: 0, background: "var(--tw-grad-aurora-dark)", pointerEvents: "none" }} />
        <div style={{ ...CONTAINER, position: "relative", textAlign: "center" }}>
          <h2 style={{ margin: "0 auto", maxWidth: 720, fontFamily: "var(--tw-font-display)", fontWeight: 600, fontSize: 48, lineHeight: 1.06, letterSpacing: "-0.022em", color: "#fff", textWrap: "balance" }}>
            Let's talk skills
          </h2>
          <p style={{ margin: "20px auto 0", maxWidth: 560, fontSize: 18, lineHeight: 1.55, color: "var(--tw-slate-300)" }}>
            Talk to us to explore how TechWolf can help you navigate the AI transformation.
          </p>
          <div style={{ marginTop: 32, display: "flex", gap: 12, justifyContent: "center" }}>
            <Button variant="accent" pill size="lg" onClick={onTalk}>Let's talk</Button>
            <Button variant="secondary" size="lg">Contact us</Button>
          </div>
        </div>
      </section>
    );
  }

  const FOOTER_COLS = [
    { h: "Product", links: ["Product overview", "Skills Intelligence", "Work Intelligence"] },
    { h: "Solutions", links: ["Skill gap analysis", "Strategic workforce planning", "Skill-based hiring", "Internal mobility"] },
    { h: "Resources", links: ["The TechWolf Blog", "Podcasts", "Webinars", "Developer Portal"] },
    { h: "Company", links: ["About", "Working at TechWolf", "Team", "Press", "Contact"] },
  ];

  function SiteFooter() {
    return (
      <footer className="tw-dark" style={{ background: "var(--tw-ink-850)", borderTop: "1px solid rgba(255,255,255,0.08)", padding: "64px 0 32px" }}>
        <div style={{ ...CONTAINER, display: "grid", gridTemplateColumns: "1.4fr repeat(4, 1fr)", gap: 40 }}>
          <div>
            <span style={{ display: "inline-flex", alignItems: "center", fontFamily: "var(--tw-font-display)", fontWeight: 600, fontSize: 19, letterSpacing: "0.14em", textTransform: "uppercase", color: "#fff" }}>
              TECHW<span style={{ width: "0.6em", height: "0.6em", margin: "0 0.05em", borderRadius: "50%", background: "var(--tw-mint-500)", boxShadow: "0 0 0.7em rgba(22,216,176,0.55)" }} />LF
            </span>
            <p style={{ margin: "16px 0 18px", fontSize: 14, lineHeight: 1.55, color: "var(--tw-slate-400)", maxWidth: 260 }}>
              The data layer for the AI era of work.
            </p>
            <div style={{ display: "flex", gap: 8, maxWidth: 280 }}>
              <Input placeholder="Your work email" style={{ background: "rgba(255,255,255,0.04)" }} />
              <Button variant="accent" size="md">Join</Button>
            </div>
          </div>
          {FOOTER_COLS.map((c) => (
            <div key={c.h}>
              <div style={{ fontSize: 12, letterSpacing: "0.1em", textTransform: "uppercase", color: "var(--tw-slate-400)", marginBottom: 14, fontWeight: 600 }}>{c.h}</div>
              <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
                {c.links.map((l) => (
                  <li key={l}><a href="#" style={{ fontSize: 14, color: "var(--tw-slate-300)", textDecoration: "none" }}>{l}</a></li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div style={{ ...CONTAINER, marginTop: 48, paddingTop: 24, borderTop: "1px solid rgba(255,255,255,0.08)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
          <span style={{ fontSize: 13, color: "var(--tw-slate-400)" }}>© 2026 TechWolf. All rights reserved. Skill Engine™ is a registered trademark by TechWolf BV.</span>
          <div style={{ display: "flex", gap: 20 }}>
            <a href="#" style={{ fontSize: 13, color: "var(--tw-slate-400)", textDecoration: "none" }}>Privacy Policy</a>
            <a href="#" style={{ fontSize: 13, color: "var(--tw-slate-400)", textDecoration: "none" }}>Terms of Service</a>
          </div>
        </div>
      </footer>
    );
  }

  function TalkDialog({ open, onClose }) {
    const [sent, setSent] = React.useState(false);
    React.useEffect(() => { if (open) setSent(false); }, [open]);
    if (!open) return null;
    return (
      <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 60, background: "rgba(10,14,23,0.6)", backdropFilter: "blur(6px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
        <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 460, background: "var(--tw-surface)", borderRadius: "var(--tw-radius-xl)", boxShadow: "var(--tw-shadow-xl)", padding: 32, position: "relative" }}>
          <button onClick={onClose} aria-label="Close" style={{ position: "absolute", top: 18, right: 18, width: 32, height: 32, borderRadius: "var(--tw-radius-pill)", border: "1px solid var(--tw-border)", background: "var(--tw-surface)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </button>
          {!sent ? (
            <React.Fragment>
              <h3 style={{ margin: "0 0 6px", fontFamily: "var(--tw-font-display)", fontWeight: 600, fontSize: 24, letterSpacing: "-0.01em" }}>Let's talk skills</h3>
              <p style={{ margin: "0 0 22px", fontSize: 15, color: "var(--tw-text-muted)" }}>Tell us a little about your team and we'll be in touch.</p>
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <Input placeholder="Full name" />
                <Input placeholder="Work email" type="email" />
                <Input placeholder="Company" />
                <Button variant="primary" size="lg" onClick={() => setSent(true)} style={{ width: "100%", marginTop: 4 }}>Request a demo</Button>
              </div>
            </React.Fragment>
          ) : (
            <div style={{ textAlign: "center", padding: "20px 0" }}>
              <div style={{ width: 52, height: 52, margin: "0 auto 16px", borderRadius: "var(--tw-radius-pill)", background: "var(--tw-mint-100)", color: "var(--tw-mint-600)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
              </div>
              <h3 style={{ margin: "0 0 6px", fontFamily: "var(--tw-font-display)", fontWeight: 600, fontSize: 22 }}>Thanks! We'll add you to the list ;)</h3>
              <p style={{ margin: 0, fontSize: 15, color: "var(--tw-text-muted)" }}>The wolf pack will be in touch shortly.</p>
            </div>
          )}
        </div>
      </div>
    );
  }

  window.CtaSection = CtaSection;
  window.SiteFooter = SiteFooter;
  window.TalkDialog = TalkDialog;
})();
