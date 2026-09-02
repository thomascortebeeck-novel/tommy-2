import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Button } from "../Button";
import { Pill } from "../Pill";
import { Card } from "../Card";
import { Chip } from "../Chip";
import { Badge } from "../Badge";
import { audit } from "../../../test/axe";
import { setPrefersReducedMotion } from "../../../test/setup";

/**
 * Component-level coverage for the reusable Mystery primitives (NOVA-64). Asserts
 * rendered roles/accessible names, gradient-pill vs ghost/outline variants, chip
 * on/off (`aria-pressed`) state, and the reduced-motion render path — plus a
 * jest-axe pass on each interactive primitive. Fast jsdom unit tests, kept apart
 * from the Playwright E2E + visual suites.
 */
describe("Button", () => {
  it("renders a <button> with an accessible name from its children", () => {
    render(<Button>Book now</Button>);
    expect(screen.getByRole("button", { name: "Book now" })).toBeInTheDocument();
  });

  it("applies the violet→magenta gradient token for the gradient variant", () => {
    render(<Button variant="gradient">Reveal</Button>);
    const btn = screen.getByRole("button", { name: "Reveal" });
    expect(btn).toHaveClass("bg-novel-01");
    expect(btn).not.toHaveClass("bg-transparent");
  });

  it("renders the primary CTA as a gradient pill with the coloured glow + motion-safe lift", () => {
    render(
      <Button variant="primary" shape="pill">
        Plan a novel
      </Button>
    );
    const btn = screen.getByRole("button", { name: "Plan a novel" });
    expect(btn).toHaveClass("bg-novel-01");
    // The primary action is the violet→magenta gradient with white display text —
    // never the retired warm `amber` slot (NOVA-67).
    expect(btn).toHaveClass("text-white");
    expect(btn).not.toHaveClass("bg-amber");
    expect(btn).toHaveClass("rounded-novel-pill");
    // Coloured glow at rest, warming to magenta on hover (reference .btn-primary).
    expect(btn).toHaveClass("shadow-novel-glow");
    expect(btn).toHaveClass("hover:shadow-novel-glow-hover");
    // The 2px lift is gated behind motion-safe so reduced-motion users stay still.
    expect(btn).toHaveClass("motion-safe:hover:-translate-y-0.5");
    expect(btn).not.toHaveClass("hover:-translate-y-0.5");
  });

  it("applies a transparent ghost surface for the ghost variant", () => {
    render(<Button variant="ghost">Cancel</Button>);
    const btn = screen.getByRole("button", { name: "Cancel" });
    expect(btn).toHaveClass("bg-transparent");
    expect(btn).toHaveClass("text-ink-soft");
    expect(btn).not.toHaveClass("bg-novel-01");
  });

  it("clears the 44px touch-target floor at the small size", () => {
    render(
      <Button size="sm" shape="pill">
        Sign in
      </Button>
    );
    expect(screen.getByRole("button", { name: "Sign in" })).toHaveClass("min-h-[44px]");
  });

  it("disables the button and shows a spinner while loading", () => {
    const { container } = render(<Button loading>Saving</Button>);
    expect(screen.getByRole("button", { name: "Saving" })).toBeDisabled();
    // The spinner only spins for users who allow motion.
    expect(container.querySelector(".motion-safe\\:animate-spin")).not.toBeNull();
  });

  it("fires onClick when activated, but not while disabled", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const { rerender } = render(<Button onClick={onClick}>Go</Button>);
    await user.click(screen.getByRole("button", { name: "Go" }));
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(
      <Button onClick={onClick} disabled>
        Go
      </Button>
    );
    await user.click(screen.getByRole("button", { name: "Go" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("has no axe violations across its variants", async () => {
    const { container } = render(
      <>
        <Button variant="gradient">Primary</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="outline">Back</Button>
      </>
    );
    expect(await audit(container)).toHaveNoViolations();
  });
});

describe("Pill", () => {
  it("renders a fully-rounded pill and defaults to the gradient CTA", () => {
    render(<Pill>Start the quiz</Pill>);
    const pill = screen.getByRole("button", { name: "Start the quiz" });
    expect(pill).toHaveClass("rounded-novel-pill");
    expect(pill).toHaveClass("bg-novel-01");
  });

  it("supports the hairline outline (ghost) variant", () => {
    render(<Pill variant="outline">Back</Pill>);
    const pill = screen.getByRole("button", { name: "Back" });
    expect(pill).toHaveClass("rounded-novel-pill");
    expect(pill).toHaveClass("bg-transparent");
    expect(pill).not.toHaveClass("bg-novel-01");
  });
});

describe("Chip", () => {
  it("renders a non-interactive info chip (no button role) without handlers", () => {
    render(<Chip>Cozy</Chip>);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("Cozy")).toBeInTheDocument();
  });

  it("exposes aria-pressed=false and the unselected surface when off", () => {
    render(
      <Chip selected={false} onClick={() => {}}>
        Foodies
      </Chip>
    );
    const chip = screen.getByRole("button", { name: "Foodies", pressed: false });
    expect(chip).toHaveClass("bg-cream");
    expect(chip).not.toHaveClass("bg-novel-01");
    // Hover accent is magenta, not the retired amber slot (NOVA-67).
    expect(chip).toHaveClass("hover:border-magenta");
    expect(chip).not.toHaveClass("hover:border-amber");
  });

  it("exposes aria-pressed=true and the gradient fill when on", () => {
    render(
      <Chip selected onClick={() => {}}>
        Foodies
      </Chip>
    );
    const chip = screen.getByRole("button", { name: "Foodies", pressed: true });
    expect(chip).toHaveClass("bg-novel-01");
    expect(chip).toHaveClass("text-ink"); // dark-on-gradient keeps AA contrast
  });

  it("toggles via click", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <Chip selected={false} onClick={onClick}>
        Romantic
      </Chip>
    );
    await user.click(screen.getByRole("button", { name: "Romantic" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("has no axe violations in either state", async () => {
    const { container } = render(
      <>
        <Chip selected onClick={() => {}}>
          On
        </Chip>
        <Chip selected={false} onClick={() => {}}>
          Off
        </Chip>
        <Chip>Static</Chip>
      </>
    );
    expect(await audit(container)).toHaveNoViolations();
  });
});

describe("Card", () => {
  it("renders its children inside the rounded Mystery surface", () => {
    render(<Card>Surface content</Card>);
    expect(screen.getByText("Surface content")).toBeInTheDocument();
  });

  it("carries the big soft long shadow on its surfaces", () => {
    const { container } = render(<Card variant="cream">Soft depth</Card>);
    expect(container.firstElementChild).toHaveClass("shadow-novel-long");
  });

  it("applies the gradient token surface for the gradient variant", () => {
    const { container } = render(<Card variant="gradient">CTA</Card>);
    const card = container.firstElementChild as HTMLElement;
    expect(card).toHaveClass("bg-novel-02");
    expect(card).toHaveClass("rounded-novel-lg");
  });

  it("draws the two-layer gradient border for the gradient-border variant", () => {
    const { container } = render(<Card variant="gradient-border">Bordered</Card>);
    const card = container.firstElementChild as HTMLElement;
    // The gradient hairline is a centralised inline style, not a utility class.
    expect(card.style.border).toBe("2px solid transparent");
    expect(card.style.background).toContain("padding-box");
  });
});

describe("Badge", () => {
  it("renders its label", () => {
    render(<Badge tone="live">Live now</Badge>);
    expect(screen.getByText("Live now")).toBeInTheDocument();
  });

  it("maps each tone to its contrast-safe token surface", () => {
    const { rerender, container } = render(<Badge tone="live">Live</Badge>);
    expect(container.firstElementChild).toHaveClass("bg-novel-01", "text-ink");

    rerender(<Badge tone="soon">Soon</Badge>);
    expect(container.firstElementChild).toHaveClass("bg-cream", "text-ink-soft");
  });

  it("has no axe violations", async () => {
    const { container } = render(<Badge tone="live">Live now</Badge>);
    expect(await audit(container)).toHaveNoViolations();
  });
});

describe("prefers-reduced-motion render path", () => {
  it("reports the reduced-motion preference through the mocked matchMedia", () => {
    setPrefersReducedMotion(true);
    expect(window.matchMedia("(prefers-reduced-motion: reduce)").matches).toBe(true);
  });

  it("still renders interactive primitives and keeps animated transforms motion-safe gated", () => {
    setPrefersReducedMotion(true);
    render(
      <>
        <Button variant="gradient">Reveal</Button>
        <Pill>Start</Pill>
        <Chip selected onClick={() => {}}>
          Foodies
        </Chip>
      </>
    );
    // Components render normally; the press/scale animations are gated behind
    // `motion-safe:` so they no-op under reduced motion while colour/shadow remain.
    const reveal = screen.getByRole("button", { name: "Reveal" });
    expect(reveal).toBeInTheDocument();
    expect(reveal).toHaveClass("motion-safe:active:scale-95");
    expect(reveal).not.toHaveClass("active:scale-95");
  });
});
