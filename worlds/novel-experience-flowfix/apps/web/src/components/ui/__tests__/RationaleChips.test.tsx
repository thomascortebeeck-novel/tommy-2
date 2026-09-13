import React from "react";
import { describe, it, expect } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import { RationaleChips } from "../RationaleChips";
import { audit } from "../../../test/axe";

describe("RationaleChips", () => {
  it("renders nothing when tags list is empty", () => {
    const { container } = renderWithProviders(<RationaleChips tags={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it("renders a chip for each tag", () => {
    renderWithProviders(<RationaleChips tags={["close-by", "fits-your-vibe"]} />);
    const list = screen.getByTestId("rationale-chips");
    expect(within(list).getByText("Close by")).toBeInTheDocument();
    expect(within(list).getByText("Fits your taste")).toBeInTheDocument();
  });

  it("renders all six defined tags", () => {
    const all = ["close-by", "fits-your-vibe", "weather-smart", "dietary-matched", "popular-pick", "new-arrival"];
    renderWithProviders(<RationaleChips tags={all} />);
    const list = screen.getByTestId("rationale-chips");
    expect(within(list).getByText("Close by")).toBeInTheDocument();
    expect(within(list).getByText("Fits your taste")).toBeInTheDocument();
    expect(within(list).getByText("Weather-friendly")).toBeInTheDocument();
    expect(within(list).getByText("Diet-safe")).toBeInTheDocument();
    expect(within(list).getByText("Well loved")).toBeInTheDocument();
    expect(within(list).getByText("New in town")).toBeInTheDocument();
  });

  it("falls back to the raw tag string for unknown tags", () => {
    renderWithProviders(<RationaleChips tags={["unknown-future-tag"]} />);
    expect(screen.getByText("unknown-future-tag")).toBeInTheDocument();
  });

  it("renders the heading label", () => {
    renderWithProviders(<RationaleChips tags={["close-by"]} />);
    expect(screen.getByText("Why this pick")).toBeInTheDocument();
  });

  it("renders in Dutch when locale is nl", () => {
    renderWithProviders(<RationaleChips tags={["close-by", "dietary-matched"]} />, { lang: "nl" });
    expect(screen.getByText("Dichtbij")).toBeInTheDocument();
    expect(screen.getByText("Dieetveilig")).toBeInTheDocument();
    expect(screen.getByText("Waarom dit")).toBeInTheDocument();
  });

  it("exposes an accessible list with a label", () => {
    renderWithProviders(<RationaleChips tags={["close-by"]} />);
    const list = screen.getByRole("list", { name: "Why this pick" });
    expect(list).toBeInTheDocument();
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
  });

  it("has no axe violations", async () => {
    const { container } = renderWithProviders(
      <RationaleChips tags={["close-by", "fits-your-vibe", "dietary-matched"]} />
    );
    const root = container.querySelector("[data-testid='rationale-chips']") as HTMLElement;
    expect(await audit(root)).toHaveNoViolations();
  });
});
