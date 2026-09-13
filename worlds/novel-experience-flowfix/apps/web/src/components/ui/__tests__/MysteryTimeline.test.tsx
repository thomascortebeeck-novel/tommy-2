import React from "react";
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import i18n from "../../../i18n";
import { audit } from "../../../test/axe";
import { setPrefersReducedMotion } from "../../../test/setup";
import { MysteryTimeline } from "../MysteryTimeline";

/**
 * MysteryTimeline coverage — the animated phone-mockup arc (Activity → Restaurant):
 * the staged mystery `?` reveal, the rare gold micro-sparkle, and the
 * prefers-reduced-motion static fully-revealed fallback.
 *
 * Real i18n (forced EN) backs the copy assertions. jsdom ships no
 * IntersectionObserver, so the hero `revealOnView` path jumps straight to the
 * final fully-revealed state — exactly the reduced-motion fallback — which keeps
 * these deterministic without faking the observer.
 */
function renderTimeline(ui: React.ReactElement) {
  return render(<I18nextProvider i18n={i18n}>{ui}</I18nextProvider>);
}

describe("MysteryTimeline", () => {
  beforeEach(async () => {
    setPrefersReducedMotion(false);
    await i18n.changeLanguage("en");
  });

  it("renders both locked stops behind a `?` in the preview (no status)", () => {
    renderTimeline(<MysteryTimeline />);
    for (const label of ["Activity", "Restaurant"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    // Both stops are still a surprise → two `?` badges.
    expect(screen.getAllByText("?")).toHaveLength(2);
  });

  it("breathes the locked `?` badges (motion-safe gated, staggered)", () => {
    renderTimeline(<MysteryTimeline />);
    const badges = screen.getAllByText("?");
    badges.forEach((badge) => {
      expect(badge.className).toContain("motion-safe:animate-[novel-mystery-pulse");
    });
    // Staggered: each locked stop carries its own animation-delay.
    const delays = badges.map((b) => (b as HTMLElement).style.animationDelay);
    expect(new Set(delays).size).toBe(badges.length);
  });

  it("reveals both stops and shows the gold sparkle at day_of", () => {
    const { container } = renderTimeline(<MysteryTimeline status="day_of" />);
    // Both categories surface (no `?` left), each badge popping in motion-safe.
    expect(screen.queryByText("?")).toBeNull();
    expect(screen.getByText("Activity")).toBeInTheDocument();
    expect(screen.getByText("Restaurant")).toBeInTheDocument();

    // Exactly one rare gold sparkle, twinkling motion-safe.
    const sparkle = container.querySelector(
      ".motion-safe\\:animate-\\[novel-twinkle_2\\.8s_ease-in-out_infinite\\]"
    ) as HTMLElement | null;
    expect(sparkle).not.toBeNull();
    expect(sparkle?.style.color).toContain("--novel-gold");
  });

  it("falls back to the fully-revealed static arc under prefers-reduced-motion (hero)", () => {
    setPrefersReducedMotion(true);
    renderTimeline(<MysteryTimeline revealOnView />);
    // Reduced motion jumps straight to the final state: no `?`, all categories shown.
    expect(screen.queryByText("?")).toBeNull();
    for (const label of ["Activity", "Restaurant"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it("exposes the timeline wrapper as a labelled group", () => {
    renderTimeline(<MysteryTimeline />);
    const wrapper = screen.getByRole("group", {
      name: "Surprise itinerary. Details revealed on your date night",
    });
    expect(wrapper).toBeInTheDocument();
  });

  it("labels each locked stop for screen readers", () => {
    renderTimeline(<MysteryTimeline />);
    // Both stops are locked in the no-status preview.
    const lockedStops = screen.getAllByRole("listitem", {
      name: "Hidden stop. Revealed on the day",
    });
    expect(lockedStops).toHaveLength(2);
  });

  it("does not label revealed stops with the locked stop aria-label", () => {
    // matching → 1 revealed stop, 1 still locked
    renderTimeline(<MysteryTimeline status="matching" />);
    const lockedStops = screen.getAllByRole("listitem", {
      name: "Hidden stop. Revealed on the day",
    });
    expect(lockedStops).toHaveLength(1);
  });

  it("ships the wrapper and locked-stop aria-labels in Dutch", async () => {
    await i18n.changeLanguage("nl");
    renderTimeline(<MysteryTimeline />);
    expect(
      screen.getByRole("group", {
        name: "Verrassingsprogramma. Details onthuld op jouw avond",
      })
    ).toBeInTheDocument();
    const lockedStops = screen.getAllByRole("listitem", {
      name: "Verborgen stop. Onthuld op de dag zelf",
    });
    expect(lockedStops).toHaveLength(2);
  });

  it("has no axe violations in the revealed day-of state", async () => {
    const { container } = renderTimeline(<MysteryTimeline status="day_of" />);
    const root = within(container).getByTestId("mystery-timeline");
    expect(await audit(root)).toHaveNoViolations();
  });

  it("shows a pulsing live dot and confirmed copy at status=confirmed", () => {
    renderTimeline(<MysteryTimeline status="confirmed" />);
    // Both stops must be revealed at confirmed state (same reveal count as day_of).
    expect(screen.queryByText("?")).toBeNull();
    // The live-indicator dot is present (aria-hidden, decorative).
    expect(screen.getByTestId("timeline-live-dot")).toBeInTheDocument();
    // Confirmed copy renders (not the generic revealHint or allSet).
    expect(screen.getByText("Locked in. Your evening is ready")).toBeInTheDocument();
    // The dot carries the pulsing animation class (motion-safe gated).
    const dot = screen.getByTestId("timeline-live-dot") as HTMLElement;
    expect(dot.className).toContain("motion-safe:animate-[novel-live-pulse");
  });

  it("shows confirmed copy in Dutch at status=confirmed", async () => {
    await i18n.changeLanguage("nl");
    renderTimeline(<MysteryTimeline status="confirmed" />);
    expect(screen.getByText("Geregeld. Jullie avond staat klaar")).toBeInTheDocument();
  });

  // ── Live form-preview stops (booking form mirrors the picks) ───────────────

  it("renders one sealed stop per draft slot in live preview mode", () => {
    renderTimeline(<MysteryTimeline stops={[{ kind: "activity", label: null }]} />);
    // A single custom slot → a single stop, still behind its `?`.
    expect(screen.getAllByText("?")).toHaveLength(1);
    expect(screen.getByText("Activity")).toBeInTheDocument();
    expect(screen.getByText("Still a surprise")).toBeInTheDocument();
  });

  it("un-blurs a picked stop with the pick's label and hint", () => {
    renderTimeline(
      <MysteryTimeline
        stops={[
          { kind: "activity", label: "Adventure", hint: "Activity" },
          { kind: "restaurant", label: null },
        ]}
      />
    );
    // Picked stop: revealed label (no blur), kind as the hand-written hint.
    const picked = screen.getByText("Adventure");
    expect(picked.style.filter).toBe("");
    expect(screen.getByText("Activity")).toBeInTheDocument();
    // The other slot stays sealed: blurred generic label + one `?` badge.
    const sealed = screen.getByText("Restaurant");
    expect(sealed.style.filter).toContain("blur");
    expect(screen.getAllByText("?")).toHaveLength(1);
    // Not fully revealed → no gold sparkle yet.
    expect(
      document.querySelector(".motion-safe\\:animate-\\[novel-twinkle_2\\.8s_ease-in-out_infinite\\]")
    ).toBeNull();
  });

  it("shows the gold sparkle once every preview stop is picked", () => {
    const { container } = renderTimeline(
      <MysteryTimeline
        stops={[
          { kind: "activity", label: "Artist's Evening", hint: "Activity" },
          { kind: "restaurant", label: "Artist's Evening", hint: "Restaurant" },
        ]}
      />
    );
    expect(screen.queryByText("?")).toBeNull();
    expect(screen.getAllByText("Artist's Evening")).toHaveLength(2);
    expect(
      container.querySelector(".motion-safe\\:animate-\\[novel-twinkle_2\\.8s_ease-in-out_infinite\\]")
    ).not.toBeNull();
  });

  it("matches snapshot in the locked preview state", () => {
    const { container } = renderTimeline(<MysteryTimeline />);
    expect(container.firstChild).toMatchSnapshot();
  });

  it("matches snapshot in the confirmed (live dot) state", () => {
    const { container } = renderTimeline(<MysteryTimeline status="confirmed" />);
    expect(container.firstChild).toMatchSnapshot();
  });
});
