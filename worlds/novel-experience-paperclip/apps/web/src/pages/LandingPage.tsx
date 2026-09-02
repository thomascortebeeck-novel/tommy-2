import React from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { buttonClasses } from "../components/ui/Button";
import { ButtonLink } from "../components/ui/ButtonLink";
import { Card } from "../components/ui/Card";
import { Badge } from "../components/ui/Badge";
import { Logo } from "../components/ui/Logo";
import { TonightLanes } from "../components/TonightLanes";
import { PricingCards } from "../components/PricingCards";
import { PhoneChat } from "../components/PhoneChat";
import { STEP_DOODLES } from "../components/HowStepDoodles";
import { gifSrc } from "../components/onboarding/gifScenes";
import { AnimatedTestimonials } from "../components/AnimatedTestimonials";
import { GenreFanCarousel } from "../components/GenreFanCarousel";
import { TasteChips } from "../components/ui/TasteChips";
import { FaqSection } from "../components/ui/FaqSection";
import { Sparkle } from "../components/ui/Sparkle";
import { GooeyText } from "../components/ui/GooeyText";
import { LiquidGlassButtonLink } from "../components/ui/LiquidGlassButtonLink";
import { LanguageToggle } from "../components/ui/LanguageToggle";
import { Seo } from "../components/Seo";
import { useAuth } from "../auth/AuthContext";
import { useReveal } from "../lib/hooks/useReveal";

/** Mystery glass surface for the sticky nav — AA-legible over scrolled content. */
const glassStyle: React.CSSProperties = {
  background: "var(--novel-glass)",
  backdropFilter: "blur(var(--novel-glass-blur))",
  WebkitBackdropFilter: "blur(var(--novel-glass-blur))",
  borderBottom: "1px solid var(--novel-hairline)",
};

/** Shared focus-visible ring so every nav link is clearly keyboard-focusable. */
const navLinkClass =
  "px-3 py-2 rounded-novel text-sm font-medium text-ink-soft hover:text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle focus-visible:ring-offset-2 focus-visible:ring-offset-cream";

/**
 * Section kicker — the magenta uppercase label above each section heading
 * (reference .kicker). Uses the deepest brand magenta (`magenta-deep`) for AA
 * legibility on the cream/lavender section backgrounds; the display face +
 * letter-spacing give it the Mystery "kicker" texture.
 */
const kickerClass =
  "font-marker text-sm font-bold uppercase tracking-[0.14em] text-magenta-deep";

export function LandingPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const ctaTo = user ? "/browse" : "/signin";

  // Scroll-reveal refs — each section fades in as it enters the viewport.
  // howRef targets the grid div so its children can stagger independently.
  const [howRef, howRevealed] = useReveal<HTMLDivElement>();
  const [pricingRef, pricingRevealed] = useReveal();
  const [chipsRef, chipsRevealed] = useReveal();
  const [citiesRef, citiesRevealed] = useReveal();
  const [ctaRef, ctaRevealed] = useReveal();

  // Logged-out: marketing anchors. Logged-in: the same app links as Navbar, so
  // the top bar serves one purpose everywhere (operator 2026-07-05).
  const navLinks = user
    ? [
        { href: "/home", label: t("nav.home") },
        { href: "/browse", label: t("nav.browse") },
        { href: "/profile", label: t("nav.profile") },
      ]
    : [
        { href: "#how", label: t("landing.navHow") },
        { href: "#pricing", label: t("landing.navPricing") },
        { href: "#cities", label: t("landing.navCities") },
      ];

  // Antwerp is live; the rest of Belgium follows. Keep order stable.
  const cities = [
    { name: "Antwerpen", live: true },
    { name: "Gent", live: false },
    { name: "Brussel", live: false },
    { name: "Leuven", live: false },
  ];

  return (
    <div className="min-h-screen bg-cream">
      <Seo route="landing" />
      {/* Sticky glass nav */}
      <header className="sticky top-0 z-50" style={glassStyle}>
        <div className="max-w-5xl mx-auto px-3 sm:px-4 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <Link
            to="/"
            className="flex items-center gap-2 flex-shrink-0 self-stretch focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle focus-visible:ring-offset-2 focus-visible:ring-offset-cream rounded-novel"
          >
            <Sparkle size={20} />
            <Logo size="sm" />
          </Link>

          <nav
            aria-label={t("landing.howItWorksTitle")}
            className="hidden md:flex items-center gap-1"
          >
            {navLinks.map((link) =>
              user ? (
                <Link key={link.href} to={link.href} className={navLinkClass}>
                  {link.label}
                </Link>
              ) : (
                <a key={link.href} href={link.href} className={navLinkClass}>
                  {link.label}
                </a>
              ),
            )}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
            <LanguageToggle />
            <ButtonLink to={ctaTo} variant="primary" size="sm" shape="pill">
              {user ? t("nav.home") : t("landing.navCta")}
            </ButtonLink>
          </div>
        </div>
      </header>

      {/* Hero — mobile-first single-column stack (copy → CTA → phone mockup); the
          two-column desktop layout (copy left, mockup right) only kicks in at lg.
          The <section> is full-bleed; the two radial-gradient washes fill every
          pixel from edge-to-edge (matching trymystery.html lines 53-55) so no
          cream background bleeds through. The aurora blobs layer on top as depth. */}
      <section
        className="relative"
        style={{
          background: [
            "radial-gradient(1100px 480px at 78% -8%, rgba(236,72,153,.10), transparent 60%)",
            "radial-gradient(900px 420px at 8% 8%, rgba(124,58,237,.10), transparent 60%)",
          ].join(", "),
        }}
      >
        {/* Drifting violet→magenta aurora behind the hero. Purely decorative
            (aria-hidden), GPU-cheap (animates transform only — no layout/paint),
            and motion-safe-gated so prefers-reduced-motion gets a calm static
            wash. Spans the full section width (= viewport) and self-clips via its
            own overflow-hidden, so the gradient fills edge-to-edge without leaking
            a horizontal scrollbar or clipping the mockup's shadow. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <div
            className="absolute -left-[12%] -top-[28%] h-[60vh] w-[60vh] rounded-full opacity-40 blur-3xl will-change-transform motion-safe:animate-[novel-hero-drift_18s_ease-in-out_infinite]"
            style={{ background: "var(--novel-gradient-01)" }}
          />
          <div
            className="absolute -right-[10%] top-[8%] h-[55vh] w-[55vh] rounded-full opacity-30 blur-3xl will-change-transform motion-safe:animate-[novel-hero-drift_24s_ease-in-out_infinite_reverse]"
            style={{ background: "var(--novel-gradient-02)" }}
          />
        </div>
        <div className="relative z-10 max-w-5xl mx-auto px-4 pt-12 sm:pt-16 pb-20 sm:pb-24 flex flex-col items-center gap-12 lg:flex-row lg:items-center lg:gap-10">
          {/* Copy + CTA */}
          <div className="flex flex-col items-center text-center gap-6 sm:gap-8 lg:flex-1 lg:items-start lg:text-left">
            {/* Eyebrow pill — white pill + hairline border (DESIGN-TARGET §Hero). */}
            <span
              className="inline-flex items-center gap-2 rounded-novel-pill bg-white px-4 py-2 text-sm font-semibold text-ink shadow-novel"
              style={{ border: "1px solid var(--novel-hairline)" }}
            >
              <Sparkle size={14} color="var(--novel-magenta)" />
              {t("landing.eyebrow")}
            </span>

            <h1 className="font-sans text-4xl sm:text-5xl md:text-7xl font-bold text-ink leading-tight max-w-3xl">
              {t("landing.headline")}{" "}
              <GooeyText
                words={t("landing.morph.hero", { returnObjects: true }) as string[]}
                className="font-bold text-magenta-deep"
              />
            </h1>

            <p className="font-hand text-xl md:text-2xl text-ink-soft max-w-xl leading-relaxed">
              {t("landing.subheadline")}
            </p>

            <div className="flex flex-col sm:flex-row gap-4 w-full sm:w-auto">
              <LiquidGlassButtonLink to={ctaTo} className="w-full sm:w-auto">
                {t("landing.ctaPrimary")}
              </LiquidGlassButtonLink>
              <a
                href="#how"
                className={buttonClasses({
                  variant: "secondary",
                  size: "lg",
                  shape: "pill",
                  className: "w-full sm:w-auto",
                })}
              >
                {t("landing.ctaSecondary")}
              </a>
            </div>

          </div>

          {/* Hero visual — the scrollable day-of WhatsApp conversation (concrete,
              mystery-safe: street + hint, never the venue). */}
          <div className="flex w-full justify-center lg:flex-1 lg:justify-end">
            <PhoneChat />
          </div>
        </div>
      </section>

      {/* Tonight's surprises — public taster of the browse swim-lanes (focus cards,
          mystery-safe). Gives logged-out visitors the Netflix-lane preview. */}
      <TonightLanes />

      {/* Why novel? — three USPs with GIF visuals (operator 2026-07-05; replaces
          the invented proof stats). Self-hosted meme WebPs (same licensed set the
          onboarding quiz uses, see gifScenes.ts) — no external GIPHY hotlinks. */}
      <section className="bg-cream-deep py-[74px]">
        <div className="max-w-5xl mx-auto px-4 grid md:grid-cols-3 gap-8">
          {(
            [
              // 2026-07-21 fix: these three used to be raw GIPHY ids, a leftover
              // from before gifSrc() switched to the self-hosted bucket
              // (2026-07-17) — they 404'd against the real asset paths ever
              // since. Swapped for the matching self-hosted ids (same GIPHY
              // provenance, see each scene's `source` field in gifScenes.ts).
              { n: "1", gif: "memes/heady_sensory-2.webp" },
              { n: "2", gif: "memes/heady_sensory-3.webp" },
              { n: "3", gif: "memes/active_calm-2.webp" },
            ] as const
          ).map(({ n, gif }) => (
            <Card key={n} variant="cream" lift className="flex flex-col gap-3 overflow-hidden !p-0">
              <img
                src={gifSrc(gif)}
                alt=""
                aria-hidden="true"
                loading="lazy"
                className="h-56 w-full object-cover"
              />
              <div className="flex flex-col gap-2 px-6 pb-6 pt-1">
                <h3 className="font-marker text-xl text-ink">{t(`landing.valueProp${n}Title`)}</h3>
                <p className="font-hand text-ink-soft leading-relaxed">
                  {t(`landing.valueProp${n}Body`)}
                </p>
              </div>
            </Card>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="max-w-5xl mx-auto px-4 py-[74px] scroll-mt-20">
        <p className={[kickerClass, "text-center mb-3"].join(" ")}>
          {t("landing.kickerHow")}
        </p>
        <h2 className="font-marker text-4xl text-ink text-center mb-12">
          {t("landing.howItWorksTitle")}
        </h2>
        <div
          ref={howRef}
          className={[
            "grid md:grid-cols-3 gap-6 novel-stagger-container",
            howRevealed ? "is-revealed" : "",
          ].join(" ")}
        >
          {/* Three steps (spec H3, 2026-07-23): tell us about you → book →
              the Big Reveal. Doodles reuse the existing set: taste quiz,
              date-booking, sealed envelope (indexes 0 / 2 / 3). */}
          {([1, 2, 3] as const).map((step) => {
            const Doodle = [STEP_DOODLES[0]!, STEP_DOODLES[2]!, STEP_DOODLES[3]!][step - 1]!;
            return (
              <div key={step} className="flex flex-col items-center text-center gap-3 novel-stagger-child">
                {/* Doodle scene per step (operator 2026-07-05) with a small
                    gradient step chip anchored to its corner. */}
                <div className="relative flex h-28 w-full items-center justify-center rounded-novel-lg bg-white shadow-novel">
                  <div className="absolute -left-2 -top-2 flex h-8 w-8 items-center justify-center rounded-[10px] bg-novel-01 font-marker text-sm text-white shadow-novel-glow">
                    {step}
                  </div>
                  <Doodle />
                </div>
                <p className="font-hand text-ink text-xl">{t(`landing.step${step}`)}</p>
                <p className="font-sans text-sm text-ink-soft leading-relaxed max-w-[36ch]">
                  {t(`landing.stepBody${step}`)}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Pricing — honest service-fee cards (creative-pricing composition) */}
      <section
        id="pricing"
        ref={pricingRef as React.RefObject<HTMLElement>}
        className={[
          "max-w-5xl mx-auto px-4 py-[74px] scroll-mt-20 novel-reveal",
          pricingRevealed ? "is-revealed" : "",
        ].join(" ")}
      >
        <div className="flex flex-col items-center text-center gap-3 mb-10">
          <p className={kickerClass}>{t("landing.kickerPricing")}</p>
          <h2 className="font-marker text-4xl text-ink">{t("landing.pricing.title")}</h2>
          <p className="font-hand text-xl text-ink-soft max-w-lg leading-relaxed">
            {t("landing.pricing.subtitle")}
          </p>
        </div>
        <PricingCards />
      </section>

      {/* Genre card-fan — a fanned deck of experience genres (mystery-safe vibes) */}
      <GenreFanCarousel />

      {/* Personalization taste chips → quiz prefill */}
      <section
        ref={chipsRef as React.RefObject<HTMLElement>}
        className={["py-[74px] novel-reveal", chipsRevealed ? "is-revealed" : ""].join(" ")}
      >
        <div className="px-4">
          <TasteChips />
        </div>
      </section>

      {/* Cities */}
      <section
        id="cities"
        ref={citiesRef as React.RefObject<HTMLElement>}
        className={[
          "bg-cream-deep py-[74px] scroll-mt-20 novel-reveal",
          citiesRevealed ? "is-revealed" : "",
        ].join(" ")}
      >
        <div className="max-w-5xl mx-auto px-4 flex flex-col items-center text-center gap-3">
          <p className={kickerClass}>{t("landing.kickerCities")}</p>
          <h2 className="font-marker text-4xl text-ink">{t("landing.citiesTitle")}</h2>
          <p className="font-hand text-xl text-ink-soft max-w-lg leading-relaxed">
            {t("landing.citiesSubtitle")}
          </p>
          <ul className="flex flex-wrap justify-center gap-3 mt-6">
            {cities.map((city) => (
              <li key={city.name}>
                <span
                  className={[
                    "inline-flex items-center gap-2 px-5 py-2.5 rounded-novel-pill font-semibold text-sm novel-lift",
                    city.live
                      ? "bg-novel-01 text-ink shadow-novel"
                      : "bg-cream text-ink-soft border border-cream-deep",
                  ].join(" ")}
                >
                  {city.live && <Sparkle size={14} color="var(--novel-ink)" />}
                  {city.name}
                  <Badge tone={city.live ? "live" : "soon"}>
                    {city.live ? t("landing.cityLive") : t("landing.cityComingSoon")}
                  </Badge>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Testimonials — animated rotating stack (couples · friends · teams) */}
      <AnimatedTestimonials />

      {/* FAQ — objection handling before final CTA */}
      <FaqSection />

      {/* Gift-voucher CTA — high-intent revenue path (NOVA-39) */}
      <section className="max-w-5xl mx-auto px-4 py-[74px]">
        <Card
          variant="cream"
          padding="lg"
          className="flex flex-col sm:flex-row items-center gap-8"
          lift
        >
          <div className="flex-1 flex flex-col gap-3">
            <p className={kickerClass}>{t("landing.giftCtaKicker")}</p>
            <h2 className="font-marker text-3xl text-ink">{t("landing.giftCtaTitle")}</h2>
            <p className="font-hand text-lg text-ink-soft leading-relaxed">
              {t("landing.giftCtaBody")}
            </p>
          </div>
          <ButtonLink to="/gift" variant="primary" size="lg" shape="pill" className="flex-shrink-0">
            {t("landing.giftCtaCta")}
          </ButtonLink>
        </Card>
      </section>

      {/* Gradient final CTA */}
      <section
        ref={ctaRef as React.RefObject<HTMLElement>}
        className={["px-4 pb-20 novel-reveal", ctaRevealed ? "is-revealed" : ""].join(" ")}
      >
        <Card
          variant="gradient"
          padding="none"
          className="max-w-4xl mx-auto px-6 sm:px-8 py-12 sm:py-16 text-center flex flex-col items-center gap-6"
        >
          <h2 className="font-marker text-4xl md:text-5xl text-ink max-w-2xl">
            {t("landing.finalCtaTitle")}
          </h2>
          <p className="font-hand text-xl md:text-2xl text-ink leading-relaxed max-w-xl">
            {t("landing.finalCtaSubtitle")}
          </p>
          {/* Closing gooey morph — cycles the audiences (couples → friends → team →
              tonight) so the broadening reads at a glance. Reduced-motion safe. */}
          <p className="font-marker text-2xl md:text-3xl text-ink flex flex-wrap items-center justify-center gap-x-2">
            {t("landing.morph.madeFor")}{" "}
            <GooeyText
              words={t("landing.morph.closing", { returnObjects: true }) as string[]}
              className="font-bold"
            />
          </p>
          <ButtonLink to={ctaTo} variant="secondary" size="lg" shape="pill">
            {t("landing.ctaPrimary")}
          </ButtonLink>
        </Card>
      </section>

      {/* Footer */}
      <footer className="border-t border-cream-deep bg-cream">
        <div className="max-w-5xl mx-auto px-4 py-10 flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
          <div className="flex flex-col items-center sm:items-start gap-1">
            <Logo size="sm" />
            <p className="font-hand text-ink-soft">{t("landing.footerTagline")}</p>
          </div>
          <p className="text-sm text-ink-soft">{t("landing.footerRights")}</p>
        </div>
      </footer>
    </div>
  );
}
