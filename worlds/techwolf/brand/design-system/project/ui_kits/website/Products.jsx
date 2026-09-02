/* TechWolf website UI kit — intelligence intro, product trio, why-TechWolf. */
(function () {
  const DS = window.TechWolfDesignSystem_acad32;
  const { Eyebrow, Card, TextLink } = DS;
  const A = DS.TW_ASSETS;
  const CONTAINER = window.TW_CONTAINER;

  function IntelligenceIntro() {
    return (
      <section style={{ background: "var(--tw-bg)", padding: "96px 0" }}>
        <div style={{ ...CONTAINER, display: "grid", gridTemplateColumns: "1fr 1.15fr", gap: 64, alignItems: "start" }}>
          <div>
            <Eyebrow>The intelligence to act with confidence</Eyebrow>
            <h2 style={{ margin: "18px 0 0", fontFamily: "var(--tw-font-display)", fontWeight: 600, fontSize: 40, lineHeight: 1.08, letterSpacing: "-0.02em", color: "var(--tw-text)" }}>
              The intelligence to act with confidence
            </h2>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <p style={{ margin: 0, fontSize: 18, lineHeight: 1.6, color: "var(--tw-text-muted)" }}>
              AI is rewriting work faster than organisations can adapt. Roles are being redesigned quarter by quarter, skills age in months and org structures are always behind.
            </p>
            <p style={{ margin: 0, fontSize: 18, lineHeight: 1.6, color: "var(--tw-text-muted)" }}>
              To help you drive workforce transformation at scale, we connect <strong style={{ color: "var(--tw-text)", fontWeight: 600 }}>skills intelligence</strong>, <strong style={{ color: "var(--tw-text)", fontWeight: 600 }}>work intelligence</strong> and <strong style={{ color: "var(--tw-text)", fontWeight: 600 }}>market intelligence</strong>. Combined, they give you a decision-making data layer for the AI era.
            </p>
            <div style={{ marginTop: 6 }}><TextLink arrow href="#product">Discover the product</TextLink></div>
          </div>
        </div>
      </section>
    );
  }

  const PRODUCTS = [
    { title: "Skills intelligence", kicker: "Look inward", visual: A.productCards[0], body: "What skills do we have and what skills do we need? Replace static taxonomies with a dynamic, evidence-based view of your talent supply and demand." },
    { title: "Work intelligence", kicker: "Look outward", visual: A.productCards[1], body: "How is work happening, and how is AI changing it? Identify exactly where AI can automate, augment or boost productivity, at task level." },
    { title: "Market intelligence", kicker: "Look forward", visual: A.productCards[2], body: "Where is the labour market heading? See your workforce in the context of the outside world — skills, hiring patterns and AI impact across your industry." },
  ];

  function ProductTrio() {
    return (
      <section id="product" className="tw-dark" style={{ background: "var(--tw-ink-900)", padding: "96px 0", borderTop: "1px solid rgba(255,255,255,0.06)" }}>
        <div style={CONTAINER}>
          <div style={{ maxWidth: 720, marginBottom: 48 }}>
            <Eyebrow tone="accent">One data layer</Eyebrow>
            <h2 style={{ margin: "16px 0 0", fontFamily: "var(--tw-font-display)", fontWeight: 600, fontSize: 40, lineHeight: 1.1, letterSpacing: "-0.02em", color: "#fff" }}>
              Skills, work and market intelligence in one data layer
            </h2>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 20 }}>
            {PRODUCTS.map((p, i) => (
              <Card key={i} variant="dark" padding={0} interactive style={{ overflow: "hidden", display: "flex", flexDirection: "column" }}>
                <div style={{ height: 180, background: "var(--tw-grad-aurora)", overflow: "hidden" }}>
                  <img src={p.visual} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                </div>
                <div style={{ padding: 24 }}>
                  <div style={{ fontSize: 13, color: "var(--tw-mint-400)", fontWeight: 600, marginBottom: 8 }}>{p.kicker}</div>
                  <h3 style={{ margin: "0 0 10px", fontFamily: "var(--tw-font-display)", fontWeight: 600, fontSize: 22, color: "#fff" }}>{p.title}</h3>
                  <p style={{ margin: 0, fontSize: 15, lineHeight: 1.55, color: "var(--tw-slate-300)" }}>{p.body}</p>
                </div>
              </Card>
            ))}
          </div>
        </div>
      </section>
    );
  }

  const REASONS = [
    { title: "Built on your reality", body: "Not generic LLMs. Purpose-built models ingest raw work signals into a high-fidelity picture of jobs, skills, and tasks unique to your organisation." },
    { title: "Scientifically proven AI models", body: "We don't guess. We use the Stanford Human Agency Scale so automation scores are backed by science — defensible, academic-grade data." },
    { title: "Unified skills, work & market intelligence", body: "The only all-in-one solution bridging human potential and business requirements within a single ecosystem." },
    { title: "Intelligence in the flow of work", body: "Brought directly to where work happens — making your SAP and Workday systems smarter without another tool to log into." },
  ];

  function WhyTechWolf() {
    return (
      <section style={{ background: "var(--tw-bg-subtle)", padding: "96px 0" }}>
        <div style={CONTAINER}>
          <div style={{ maxWidth: 720, marginBottom: 48 }}>
            <Eyebrow>Why TechWolf</Eyebrow>
            <h2 style={{ margin: "16px 0 14px", fontFamily: "var(--tw-font-display)", fontWeight: 600, fontSize: 40, lineHeight: 1.1, letterSpacing: "-0.02em", color: "var(--tw-text)" }}>
              Why enterprises choose TechWolf
            </h2>
            <p style={{ margin: 0, fontSize: 18, lineHeight: 1.55, color: "var(--tw-text-muted)" }}>
              Generic AI isn't enough for complex organisations. We provide the world's most advanced inference engine — engineered for the clarity, compliance, and connectivity global enterprises need to transform at scale.
            </p>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
            {REASONS.map((r, i) => (
              <Card key={i} variant="light" interactive style={{ display: "flex", gap: 16, padding: 24 }}>
                <div style={{ flexShrink: 0, width: 40, height: 40, borderRadius: "var(--tw-radius-md)", background: "var(--tw-mint-100)", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--tw-mint-600)" }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
                </div>
                <div>
                  <h3 style={{ margin: "2px 0 8px", fontFamily: "var(--tw-font-display)", fontWeight: 600, fontSize: 19, color: "var(--tw-text)" }}>{r.title}</h3>
                  <p style={{ margin: 0, fontSize: 15, lineHeight: 1.55, color: "var(--tw-text-muted)" }}>{r.body}</p>
                </div>
              </Card>
            ))}
          </div>
        </div>
      </section>
    );
  }

  window.IntelligenceIntro = IntelligenceIntro;
  window.ProductTrio = ProductTrio;
  window.WhyTechWolf = WhyTechWolf;
})();
