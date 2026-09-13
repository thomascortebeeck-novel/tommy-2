import React, { useState } from "react";
import { Button } from "../components/ui/Button";
import { Pill } from "../components/ui/Pill";
import { Card } from "../components/ui/Card";
import { Chip } from "../components/ui/Chip";
import { Badge } from "../components/ui/Badge";
import { Tag } from "../components/ui/Tag";
import { Sparkle } from "../components/ui/Sparkle";
import { MysteryTimeline } from "../components/ui/MysteryTimeline";
import type { BookingStatus } from "@novel/shared";

// Color tokens derived from packages/config/src/brand-tokens.css.
// If a swatch stops matching the visual, the token has drifted.
const COLOR_TOKENS: { name: string; label: string }[] = [
  { name: "--novel-periwinkle", label: "Periwinkle" },
  { name: "--novel-magenta", label: "Magenta" },
  { name: "--novel-magenta-deep", label: "Magenta Deep" },
  { name: "--novel-gold", label: "Gold" },
  { name: "--novel-ink", label: "Ink" },
  { name: "--novel-ink-soft", label: "Ink Soft" },
  { name: "--novel-cream", label: "Cream" },
  { name: "--novel-cream-deep", label: "Cream Deep" },
  { name: "--novel-tan", label: "Tan" },
  { name: "--novel-white", label: "White" },
];

const GRADIENT_TOKENS: { name: string; label: string }[] = [
  { name: "--novel-gradient-01", label: "Gradient 01 (violet→magenta)" },
  { name: "--novel-gradient-02", label: "Gradient 02 (magenta→violet)" },
];

// Each shadow token as a full class string so Tailwind's scanner includes it.
const SHADOW_ROWS: { cls: string; label: string }[] = [
  { cls: "shadow-novel", label: "shadow-novel" },
  { cls: "shadow-novel-lift", label: "shadow-novel-lift" },
  { cls: "shadow-novel-long", label: "shadow-novel-long" },
  { cls: "shadow-novel-glow", label: "shadow-novel-glow" },
  { cls: "shadow-novel-glow-hover", label: "shadow-novel-glow-hover" },
];

const TIMELINE_STATES: { label: string; status?: BookingStatus }[] = [
  { label: "preview — all locked", status: undefined },
  { label: "matching — 1 revealed", status: "matching" },
  { label: "confirmed — live dot", status: "confirmed" },
  { label: "day_of — fully revealed", status: "day_of" },
  { label: "completed", status: "completed" },
  { label: "cancelled — failed", status: "cancelled" },
];

function Section({
  title,
  testId,
  children,
}: {
  title: string;
  testId: string;
  children: React.ReactNode;
}) {
  return (
    <section data-testid={testId} className="space-y-5">
      <h2 className="font-display text-xl font-bold text-ink border-b border-cream-deep pb-2 tracking-display">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <p className="text-xs font-mono text-ink-soft">{label}</p>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}

export function StyleguidePage() {
  const [chipSelected, setChipSelected] = useState(false);

  return (
    <div className="min-h-screen bg-cream-deep py-12 px-4" data-testid="sg-page">
      <div className="max-w-4xl mx-auto space-y-16">

        {/* ── Page header ── */}
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-novel-pill bg-novel-01 px-3 py-0.5 text-xs font-semibold text-white mb-4">
            Internal · not linked in nav
          </span>
          <h1 className="font-display text-4xl font-bold text-ink tracking-display mb-2">
            Mystery design-system catalog
          </h1>
          <p className="font-sans text-base text-ink-soft max-w-prose">
            Every token, primitive and state in one place. Values come from{" "}
            <code className="font-mono text-sm bg-cream rounded px-1 py-0.5">
              packages/config/src/brand-tokens.css
            </code>
            . Drift is immediately visible.
          </p>
        </div>

        {/* ── Color tokens ── */}
        <Section title="Color tokens" testId="sg-section-tokens">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
            {COLOR_TOKENS.map((token) => (
              <div key={token.name} className="space-y-1.5">
                <div
                  className="h-14 rounded-novel border border-cream-deep shadow-novel"
                  style={{ background: `var(${token.name})` }}
                  aria-label={token.label}
                  data-testid={`sg-token-${token.name.replace("--", "")}`}
                />
                <p className="text-[10px] font-mono text-ink-soft leading-tight">{token.name}</p>
                <p className="text-xs text-ink">{token.label}</p>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-2">
            {GRADIENT_TOKENS.map((token) => (
              <div key={token.name} className="space-y-1.5">
                <div
                  className="h-14 rounded-novel shadow-novel"
                  style={{ background: `var(${token.name})` }}
                  aria-label={token.label}
                />
                <p className="text-[10px] font-mono text-ink-soft">{token.name}</p>
                <p className="text-xs text-ink">{token.label}</p>
              </div>
            ))}
          </div>
        </Section>

        {/* ── Typography ── */}
        <Section title="Typography" testId="sg-section-typography">
          <div className="space-y-4">
            <div>
              <p className="text-xs font-mono text-ink-soft mb-1">font-display (Outfit, 750)</p>
              <p className="font-display text-3xl font-bold text-ink tracking-display">
                novel? — the best nights out are a surprise
              </p>
            </div>
            <div>
              <p className="text-xs font-mono text-ink-soft mb-1">font-sans (Inter)</p>
              <p className="font-sans text-base text-ink">
                We plan the whole evening. You show up and enjoy.
              </p>
            </div>
            <div>
              <p className="text-xs font-mono text-ink-soft mb-1">font-hand (Caveat)</p>
              <p className="font-hand text-xl text-ink">Locked in ✦ Surprise at midnight</p>
            </div>
            <div>
              <p className="text-xs font-mono text-ink-soft mb-1">font-marker (Permanent Marker)</p>
              <p className="font-marker text-2xl text-ink">novel?</p>
            </div>
          </div>
        </Section>

        {/* ── Shadow tokens ── */}
        <Section title="Shadow tokens" testId="sg-section-shadows">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-5">
            {SHADOW_ROWS.map(({ cls, label }) => (
              <div key={cls} className="space-y-2">
                <div className={`h-16 rounded-novel bg-white ${cls}`} />
                <p className="text-[10px] font-mono text-ink-soft">{label}</p>
              </div>
            ))}
          </div>
        </Section>

        {/* ── Button ── */}
        <Section title="Button" testId="sg-section-button">
          <Row label="variant=primary (default)">
            <Button size="sm">Small</Button>
            <Button size="md">Medium</Button>
            <Button size="lg">Large</Button>
          </Row>
          <Row label="variant=secondary">
            <Button variant="secondary" size="sm">Small</Button>
            <Button variant="secondary">Medium</Button>
            <Button variant="secondary" size="lg">Large</Button>
          </Row>
          <Row label="variant=ghost">
            <Button variant="ghost" size="sm">Small</Button>
            <Button variant="ghost">Medium</Button>
            <Button variant="ghost" size="lg">Large</Button>
          </Row>
          <Row label="variant=gradient">
            <Button variant="gradient" size="sm">Small</Button>
            <Button variant="gradient">Medium</Button>
            <Button variant="gradient" size="lg">Large</Button>
          </Row>
          <Row label="variant=outline">
            <Button variant="outline" size="sm">Small</Button>
            <Button variant="outline">Medium</Button>
            <Button variant="outline" size="lg">Large</Button>
          </Row>
          <Row label="shape=pill">
            <Button shape="pill" size="sm">Small pill</Button>
            <Button shape="pill">Medium pill</Button>
            <Button shape="pill" size="lg">Large pill</Button>
          </Row>
          <Row label="disabled">
            <Button disabled>Primary disabled</Button>
            <Button variant="secondary" disabled>Secondary disabled</Button>
            <Button variant="ghost" disabled>Ghost disabled</Button>
          </Row>
          <Row label="loading">
            <Button loading>Loading…</Button>
            <Button variant="secondary" loading>Loading…</Button>
          </Row>
        </Section>

        {/* ── Pill ── */}
        <Section title="Pill" testId="sg-section-pill">
          <Row label="variant=gradient (default)">
            <Pill size="sm">Small</Pill>
            <Pill>Medium</Pill>
            <Pill size="lg">Large</Pill>
          </Row>
          <Row label="variant=outline">
            <Pill variant="outline" size="sm">Small</Pill>
            <Pill variant="outline">Medium</Pill>
            <Pill variant="outline" size="lg">Large</Pill>
          </Row>
          <Row label="variant=primary">
            <Pill variant="primary">Primary</Pill>
          </Row>
          <Row label="variant=ghost">
            <Pill variant="ghost">Ghost</Pill>
          </Row>
          <Row label="disabled + loading">
            <Pill disabled>Disabled</Pill>
            <Pill loading>Loading…</Pill>
          </Row>
        </Section>

        {/* ── Chip ── */}
        <Section title="Chip" testId="sg-section-chip">
          <Row label="static (no onClick — renders <span>, not <button>)">
            <Chip>Adventurous</Chip>
            <Chip>Foodie</Chip>
            <Chip>Romantic</Chip>
          </Row>
          <Row label="interactive unselected (aria-pressed=false)">
            <Chip onClick={() => {}}>Adventurous</Chip>
            <Chip onClick={() => {}}>Foodie</Chip>
          </Row>
          <Row label="interactive selected (aria-pressed=true)">
            <Chip selected onClick={() => {}}>Adventurous</Chip>
            <Chip selected onClick={() => {}}>Foodie</Chip>
          </Row>
          <Row label="toggle demo (click to toggle)">
            <Chip
              selected={chipSelected}
              onClick={() => setChipSelected((v) => !v)}
            >
              {chipSelected ? "Selected ✓" : "Unselected"}
            </Chip>
          </Row>
          <Row label="with icon">
            <Chip icon={<Sparkle size={12} color="var(--novel-magenta)" />}>With sparkle</Chip>
            <Chip
              selected
              icon={<Sparkle size={12} color="var(--novel-magenta)" />}
              onClick={() => {}}
            >
              Selected
            </Chip>
          </Row>
        </Section>

        {/* ── Badge ── */}
        <Section title="Badge" testId="sg-section-badge">
          <Row label="all tones">
            <Badge tone="live">Live</Badge>
            <Badge tone="soon">Coming soon</Badge>
            <Badge tone="mystery">Mystery</Badge>
            <Badge tone="neutral">Neutral</Badge>
          </Row>
          <Row label="with icon">
            <Badge tone="live" icon={<Sparkle size={10} color="currentColor" />}>Live</Badge>
            <Badge tone="mystery" icon="✶">Mystery</Badge>
            <Badge tone="soon" icon="◷">Coming soon</Badge>
          </Row>
        </Section>

        {/* ── Tag ── */}
        <Section title="Tag (static alias of Chip)" testId="sg-section-tag">
          <Row label="static display">
            <Tag>Activity</Tag>
            <Tag>Restaurant</Tag>
            <Tag>Antwerp</Tag>
            <Tag>Surprise night</Tag>
          </Row>
        </Section>

        {/* ── Card ── */}
        <Section title="Card" testId="sg-section-card">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {(["plain", "cream", "gradient", "gradient-border"] as const).map((variant) => (
              <Card key={variant} variant={variant} padding="md">
                <p className="font-sans text-sm font-semibold text-ink mb-1">
                  variant=&ldquo;{variant}&rdquo;
                </p>
                <p className="font-sans text-sm text-ink-soft">
                  Mystery card surface with{" "}
                  <code className="font-mono text-xs bg-cream-deep rounded px-1">
                    shadow-novel-long
                  </code>
                  .
                </p>
              </Card>
            ))}
          </div>
          <Row label="padding sizes (variant=plain)">
            {(["none", "sm", "md", "lg"] as const).map((padding) => (
              <Card key={padding} variant="plain" padding={padding} className="flex-1 min-w-[80px]">
                <p className="text-xs font-mono text-ink-soft">padding={padding}</p>
              </Card>
            ))}
          </Row>
          <Row label="lift=true — hover for effect">
            <Card variant="plain" padding="md" lift className="flex-1">
              <p className="text-sm text-ink">Hover — shadow lifts</p>
            </Card>
            <Card variant="cream" padding="md" lift className="flex-1">
              <p className="text-sm text-ink">Hover — cream lift</p>
            </Card>
          </Row>
        </Section>

        {/* ── MysteryTimeline ── */}
        <Section title="MysteryTimeline — all booking states" testId="sg-section-timeline">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-10">
            {TIMELINE_STATES.map(({ label, status }) => (
              <div key={label} className="space-y-2">
                <p className="text-xs font-mono text-ink-soft">{label}</p>
                <MysteryTimeline status={status} />
              </div>
            ))}
          </div>

          <div className="mt-10 space-y-2" data-testid="sg-reveal-on-view">
            <p className="text-xs font-mono text-ink-soft">
              revealOnView=true — scroll-triggered hero reveal
            </p>
            <p className="text-xs text-ink-soft">
              jsdom + reduced-motion both jump straight to the fully-revealed state (no
              staging). In-browser: scroll-away and back to re-trigger.
            </p>
            <div className="flex justify-center pt-4">
              <MysteryTimeline revealOnView />
            </div>
          </div>

          <Card variant="cream" padding="md" className="mt-6">
            <p className="font-sans text-sm font-semibold text-ink mb-1">
              Reduced-motion behaviour
            </p>
            <p className="font-sans text-sm text-ink-soft">
              Under{" "}
              <code className="font-mono text-xs bg-cream-deep rounded px-1">
                prefers-reduced-motion: reduce
              </code>
              , locked stops skip the breathing animation and{" "}
              <code className="font-mono text-xs bg-cream-deep rounded px-1">revealOnView</code>{" "}
              jumps instantly to fully revealed. Test via DevTools → Rendering → Emulate
              CSS media feature, or use the Playwright{" "}
              <code className="font-mono text-xs bg-cream-deep rounded px-1">
                reducedMotion: &ldquo;reduce&rdquo;
              </code>{" "}
              option.
            </p>
          </Card>
        </Section>

      </div>
    </div>
  );
}
