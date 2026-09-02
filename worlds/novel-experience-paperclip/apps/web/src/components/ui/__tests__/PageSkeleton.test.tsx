import React from "react";
import { describe, it, expect } from "vitest";
import { screen } from "@testing-library/react";
import { PageSkeleton } from "../PageSkeleton";
import { audit } from "../../../test/axe";
import { renderWithProviders } from "../../../test/render";

describe("PageSkeleton", () => {
  it("renders with role=status so screen readers announce the loading state", () => {
    renderWithProviders(<PageSkeleton />);
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("carries the EN aria-label from i18n", () => {
    renderWithProviders(<PageSkeleton />, { lang: "en" });
    expect(screen.getByRole("status")).toHaveAttribute(
      "aria-label",
      "Getting things ready…"
    );
  });

  it("carries the NL aria-label from i18n", () => {
    renderWithProviders(<PageSkeleton />, { lang: "nl" });
    expect(screen.getByRole("status")).toHaveAttribute(
      "aria-label",
      "Even geduld…"
    );
  });

  it("renders multiple aria-hidden skeleton blocks (decorative shimmer)", () => {
    const { container } = renderWithProviders(<PageSkeleton />);
    const skeletons = container.querySelectorAll("[aria-hidden='true']");
    // 5 hero-area skeletons + 3 content-card skeletons = 8 total
    expect(skeletons.length).toBeGreaterThanOrEqual(8);
  });

  it("covers the full viewport height so there is no visible empty white gap", () => {
    const { container } = renderWithProviders(<PageSkeleton />);
    expect(container.firstElementChild).toHaveClass("min-h-screen");
  });

  it("has no axe violations", async () => {
    const { container } = renderWithProviders(<PageSkeleton />);
    expect(await audit(container)).toHaveNoViolations();
  });
});
