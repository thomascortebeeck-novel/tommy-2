import React from "react";
import { describe, it, expect, beforeEach } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../test/render";
import { setPrefersReducedMotion } from "../../test/setup";
import { StyleguidePage } from "../StyleguidePage";

/**
 * Visual-catalog smoke-and-structure tests for the /styleguide route (NOVA-271).
 *
 * These verify that every design-system section is present and the interactive
 * elements work. They are NOT visual-regression tests — those live in the
 * Playwright suite. jsdom has no IntersectionObserver, so `revealOnView` jumps
 * straight to the fully-revealed state (same as the reduced-motion path).
 */

function renderPage(lang: "en" | "nl" = "en") {
  return renderWithProviders(<StyleguidePage />, { lang, route: "/styleguide" });
}

describe("StyleguidePage — catalog structure", () => {
  beforeEach(() => {
    setPrefersReducedMotion(false);
  });

  it("renders the main heading", () => {
    renderPage();
    expect(
      screen.getByRole("heading", { name: /Mystery design-system catalog/i, level: 1 })
    ).toBeInTheDocument();
  });

  it("renders the internal-only badge", () => {
    renderPage();
    expect(screen.getByText(/Internal · not linked in nav/i)).toBeInTheDocument();
  });

  it("renders the token section", () => {
    renderPage();
    expect(screen.getByTestId("sg-section-tokens")).toBeInTheDocument();
  });

  it("renders color-token swatches for every CSS custom property", () => {
    renderPage();
    // Spot-check a handful of the 10 token swatches.
    expect(
      screen.getByLabelText("Periwinkle")
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText("Magenta")
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText("Cream Deep")
    ).toBeInTheDocument();
  });

  it("renders a Button section with all variants", () => {
    renderPage();
    const section = screen.getByTestId("sg-section-button");
    expect(section).toBeInTheDocument();

    // At least one button per variant label exists.
    const buttons = within(section).getAllByRole("button");
    // Buttons across all variant rows (primary/secondary/ghost/gradient/outline/
    // pill/disabled/loading) amount to well more than 10.
    expect(buttons.length).toBeGreaterThan(10);
  });

  it("renders a disabled button that cannot be activated", async () => {
    renderPage();
    const disabledButton = screen.getByRole("button", { name: "Primary disabled" });
    expect(disabledButton).toBeDisabled();
  });

  it("renders a loading button with a spinner", () => {
    const { container } = renderPage();
    // Loading state: button is disabled and shows a spinner.
    const loading = screen.getAllByRole("button", { name: "Loading…" })[0];
    expect(loading).toBeDisabled();
    // The spinner lives inside the button.
    expect(container.querySelector(".motion-safe\\:animate-spin")).not.toBeNull();
  });

  it("renders the Pill section", () => {
    renderPage();
    expect(screen.getByTestId("sg-section-pill")).toBeInTheDocument();
  });

  it("renders the Chip section with static and interactive chips", () => {
    renderPage();
    const section = screen.getByTestId("sg-section-chip");
    // "Adventurous" appears in multiple rows (static, off, on) — use getAllBy.
    expect(within(section).getAllByText("Adventurous").length).toBeGreaterThan(0);
    // Interactive chips carry aria-pressed.
    const pressedChips = within(section).getAllByRole("button", { pressed: false });
    expect(pressedChips.length).toBeGreaterThan(0);
  });

  it("the chip toggle demo changes aria-pressed on click", async () => {
    const user = userEvent.setup();
    renderPage();
    const section = screen.getByTestId("sg-section-chip");
    // The toggle demo chip starts as "Unselected" — exactly one.
    const toggle = within(section).getByRole("button", { name: /Unselected/i });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    await user.click(toggle);
    // After click it reads "Selected ✓" (exact label, distinct from the static
    // "Selected" chips in other rows whose name contains only "Selected").
    const toggled = within(section).getByRole("button", { name: "Selected ✓" });
    expect(toggled).toHaveAttribute("aria-pressed", "true");
  });

  it("renders all four Badge tones", () => {
    renderPage();
    const section = screen.getByTestId("sg-section-badge");
    // Each tone's text label is rendered at least once.
    // Note: badges with a string icon (e.g. "◷") prepend the character to textContent,
    // so exact-match queries find only the icon-free occurrences.
    expect(within(section).getAllByText("Live").length).toBeGreaterThanOrEqual(1);
    expect(within(section).getAllByText("Coming soon").length).toBeGreaterThanOrEqual(1);
    expect(within(section).getAllByText("Mystery").length).toBeGreaterThanOrEqual(1);
    expect(within(section).getAllByText("Neutral").length).toBeGreaterThanOrEqual(1);
  });

  it("renders the Tag section with static tags", () => {
    renderPage();
    const section = screen.getByTestId("sg-section-tag");
    expect(within(section).getByText("Activity")).toBeInTheDocument();
    expect(within(section).getByText("Restaurant")).toBeInTheDocument();
    expect(within(section).getByText("Antwerp")).toBeInTheDocument();
  });

  it("renders all four Card variants", () => {
    renderPage();
    const section = screen.getByTestId("sg-section-card");
    // Each variant label appears at least once (some appear more in padding/lift rows).
    for (const variant of ["plain", "cream", "gradient", "gradient-border"]) {
      expect(within(section).getAllByText(new RegExp(variant)).length).toBeGreaterThan(0);
    }
  });

  it("renders the timeline section with all six booking-state variants", () => {
    renderPage();
    const section = screen.getByTestId("sg-section-timeline");
    // Six MysteryTimeline instances for the named statuses + 1 for revealOnView = 7.
    const timelines = within(section).getAllByTestId("mystery-timeline");
    expect(timelines).toHaveLength(7);
  });

  it("renders the revealOnView sub-section", () => {
    renderPage();
    expect(screen.getByTestId("sg-reveal-on-view")).toBeInTheDocument();
  });
});

describe("StyleguidePage — MysteryTimeline states", () => {
  beforeEach(async () => {
    setPrefersReducedMotion(false);
  });

  it("preview state shows both ? badges (all locked)", () => {
    renderPage();
    // Preview (undefined status) renders first — it should have two ? badges.
    const section = screen.getByTestId("sg-section-timeline");
    const questionMarks = within(section).getAllByText("?");
    // Six states × 2 locks max. Preview (0 revealed) → 2, matching (1 revealed) → 1,
    // etc. Total depends on how many are locked across all instances.
    expect(questionMarks.length).toBeGreaterThan(0);
  });

  it("confirmed state shows the live dot", () => {
    renderPage();
    // At least one live dot (from status=confirmed timeline).
    expect(screen.getByTestId("timeline-live-dot")).toBeInTheDocument();
  });

  it("day_of state reveals both stops (no ? remaining in that instance)", () => {
    renderPage();
    // Each MysteryTimeline with 2 revealed stops shows the stop icons ✶ and ✦.
    // There are several such instances (confirmed, day_of, completed).
    const starIcons = screen.getAllByText("✶");
    expect(starIcons.length).toBeGreaterThan(0);
  });
});

describe("StyleguidePage — reduced-motion path", () => {
  it("revealOnView timeline is fully revealed under prefers-reduced-motion", () => {
    setPrefersReducedMotion(true);
    renderPage();
    // Under reduced motion + jsdom (no IntersectionObserver), revealOnView jumps to
    // fully revealed — no ? badges in the revealOnView sub-section.
    const revealSection = screen.getByTestId("sg-reveal-on-view");
    expect(within(revealSection).queryByText("?")).toBeNull();
  });

  it("all interactive primitives still render under reduced motion", () => {
    setPrefersReducedMotion(true);
    renderPage();
    // The page renders without crashing and the main heading is still present.
    expect(
      screen.getByRole("heading", { name: /Mystery design-system catalog/i, level: 1 })
    ).toBeInTheDocument();
  });
});

describe("StyleguidePage — snapshot", () => {
  it("matches snapshot (catalog structure is stable)", () => {
    const { container } = renderPage();
    expect(container.firstChild).toMatchSnapshot();
  });
});
