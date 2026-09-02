/* TechWolf website UI kit — customer stories (tabbed), integrations, Ask TechWolf. */
(function () {
  const DS = window.TechWolfDesignSystem_acad32;
  const { Eyebrow, Card, Stat, Pill, Button, Input, TextLink, LogoTile } = DS;
  const A = DS.TW_ASSETS;
  const CONTAINER = window.TW_CONTAINER;
  const CDN = "https://cdn.prod.website-files.com/678a30b5f0a91f3580bfdf17";

  const STORIES = [
    {
      key: "hsbc", name: "HSBC", logo: A.customerStories.hsbc,
      thumb: CDN + "/6980773228747c66dc254b38_HSBC.webp",
      quote: "Moved from fragmented talent data to a skills intelligence system that now powers strategic workforce planning, internal mobility, and data-driven talent decisions across the bank.",
      stats: [["5", "months to build enterprise-wide skills intelligence"], ["250k+", "employees mapped into one unified taxonomy"], ["30k+", "technology employees with granular skill profiles"]],
    },
    {
      key: "ericsson", name: "Ericsson", logo: A.customerStories.ericsson,
      thumb: CDN + "/6a27ebdde0fe844c653e679b_ericcson-thumbnail.webp",
      quote: "TechWolf gave us visibility into our workforce we simply didn't have before. We can now see where our skills are, where they need to be, and what it will take to get there.",
      stats: [["100k+", "employees with personalised skills signatures"], ["75%+", "employees upskilled in critical skills"], ["Enterprise-wide", "executive insights for leaders"]],
    },
    {
      key: "workday", name: "Workday", logo: A.customerStories.workday,
      thumb: CDN + "/6a27ec28439a6142216f60a2_workday-thumbnail.webp",
      quote: "Workday's skills-based hiring approach improved performance and time to productivity from day one.",
      stats: [["15%", "faster time-to-hire with TechWolf"], ["39%", "fewer new hires performing below expectations"], ["14%", "faster time to first deal for AEs"]],
    },
  ];

  function CustomerStories() {
    const [active, setActive] = React.useState(0);
    const s = STORIES[active];
    return (
      <section id="stories" style={{ background: "var(--tw-bg)", padding: "96px 0" }}>
        <div style={CONTAINER}>
          <div style={{ maxWidth: 720, marginBottom: 36 }}>
            <Eyebrow>Customer stories</Eyebrow>
            <h2 style={{ margin: "16px 0 0", fontFamily: "var(--tw-font-display)", fontWeight: 600, fontSize: 40, lineHeight: 1.1, letterSpacing: "-0.02em", color: "var(--tw-text)" }}>
              The most forward-looking F500 companies already use TechWolf
            </h2>
          </div>
          <div style={{ display: "flex", gap: 8, marginBottom: 24 }}>
            {STORIES.map((st, i) => (
              <button key={st.key} onClick={() => setActive(i)} style={{
                padding: "9px 18px", borderRadius: "var(--tw-radius-pill)", cursor: "pointer",
                fontFamily: "var(--tw-font-sans)", fontSize: 14, fontWeight: 500,
                border: "1px solid " + (i === active ? "transparent" : "var(--tw-border)"),
                background: i === active ? "var(--tw-ink-900)" : "transparent",
                color: i === active ? "#fff" : "var(--tw-text-muted)", transition: "var(--tw-transition)",
              }}>{st.name}</button>
            ))}
          </div>
          <Card variant="aurora" padding={0} style={{ overflow: "hidden", display: "grid", gridTemplateColumns: "1.1fr 0.9fr" }}>
            <div style={{ padding: 40, display: "flex", flexDirection: "column" }}>
              <img src={s.logo} alt={s.name} style={{ height: 30, width: "auto", maxWidth: 150, objectFit: "contain", filter: "saturate(0) brightness(1.7)", alignSelf: "flex-start" }} />
              <p style={{ margin: "24px 0 28px", fontSize: 21, lineHeight: 1.45, color: "#fff", fontWeight: 500, letterSpacing: "-0.01em", textWrap: "balance" }}>"{s.quote}"</p>
              <div style={{ display: "flex", gap: 28, marginTop: "auto" }}>
                {s.stats.map(([v, l], i) => <Stat key={i} value={v} label={l} accent={i === 0} />)}
              </div>
              <div style={{ marginTop: 28 }}>
                <Button variant="accent" pill>Read story</Button>
              </div>
            </div>
            <div style={{ position: "relative", minHeight: 380, background: "var(--tw-ink-800)" }}>
              <img src={s.thumb} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
            </div>
          </Card>
        </div>
      </section>
    );
  }

  const PARTNERS = ["SAP", "Workday", "Visier", "Microsoft", "Slack", "ServiceNow"];

  function Integrations() {
    return (
      <section className="tw-dark" style={{ background: "var(--tw-ink-900)", padding: "96px 0", borderTop: "1px solid rgba(255,255,255,0.06)" }}>
        <div style={{ ...CONTAINER, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 64, alignItems: "center" }}>
          <div>
            <Eyebrow tone="accent">Where the data lives</Eyebrow>
            <h2 style={{ margin: "16px 0 14px", fontFamily: "var(--tw-font-display)", fontWeight: 600, fontSize: 40, lineHeight: 1.1, letterSpacing: "-0.02em", color: "#fff" }}>
              Integrated in your HR tech and agent stack
            </h2>
            <p style={{ margin: "0 0 24px", fontSize: 18, lineHeight: 1.55, color: "var(--tw-slate-300)" }}>
              You don't need another app. TechWolf data comes to life in your existing tech stack, or wherever you use your agents.
            </p>
            <TextLink tone="accent" arrow>Discover our integration approach</TextLink>
          </div>
          <div style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "center", minHeight: 320 }}>
            <div style={{ position: "absolute", inset: 0, background: "var(--tw-grad-aurora-dark)", borderRadius: "var(--tw-radius-2xl)" }} />
            <div style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center", gap: 28 }}>
              <LogoTile size={72} variant="light" glow />
              <div style={{ display: "flex", flexWrap: "wrap", gap: 12, justifyContent: "center", maxWidth: 360 }}>
                {PARTNERS.map((p) => (
                  <span key={p} style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", padding: "10px 16px", borderRadius: "var(--tw-radius-pill)", background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)", color: "#fff", fontSize: 14, fontWeight: 600, backdropFilter: "blur(8px)" }}>{p}</span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  function AskTechWolf() {
    const [q, setQ] = React.useState("");
    const [asked, setAsked] = React.useState(null);
    const ask = () => { if (q.trim()) setAsked(q.trim()); };
    return (
      <section style={{ background: "var(--tw-bg-subtle)", padding: "96px 0" }}>
        <div style={{ ...CONTAINER, maxWidth: 880 }}>
          <Card variant="light" padding={36} style={{ boxShadow: "var(--tw-shadow-lg)" }}>
            <Eyebrow>Work Intelligence Index</Eyebrow>
            <h2 style={{ margin: "14px 0 6px", fontFamily: "var(--tw-font-display)", fontWeight: 600, fontSize: 30, letterSpacing: "-0.02em" }}>
              <span className="tw-text-gradient">Ask TechWolf</span>
            </h2>
            <p style={{ margin: "0 0 20px", fontSize: 16, color: "var(--tw-text-muted)" }}>Powered by 2 billion public vacancies. Ask about your workforce, job roles or skills.</p>
            <div style={{ display: "flex", gap: 10 }}>
              <Input size="lg" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Which tasks in Financial Analyst are prone to automation?" iconLeft={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>} />
              <Button variant="primary" size="lg" onClick={ask}>Ask</Button>
            </div>
            {asked && (
              <div style={{ marginTop: 20, padding: 20, borderRadius: "var(--tw-radius-md)", background: "var(--tw-surface-2)", border: "1px solid var(--tw-border)" }}>
                <div style={{ fontSize: 13, color: "var(--tw-text-subtle)", marginBottom: 10 }}>Signal for "{asked}"</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  <Pill label="Automate" value="Data Collection" />
                  <Pill label="Automate" value="Report Generation" />
                  <Pill label="Augment" value="Spreadsheet Modeling" tone="accent" />
                  <Pill label="Humanize" value="Strategic Advisory" tone="outline" />
                </div>
              </div>
            )}
          </Card>
        </div>
      </section>
    );
  }

  window.CustomerStories = CustomerStories;
  window.Integrations = Integrations;
  window.AskTechWolf = AskTechWolf;
})();
