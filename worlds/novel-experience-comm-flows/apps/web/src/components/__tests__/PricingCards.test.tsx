import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { I18nextProvider } from "react-i18next";
import { SERVICE_FEE_EUR } from "@novel/shared";
import i18n from "../../i18n";
import { PricingCards } from "../PricingCards";

const renderCards = () =>
  render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter>
        <PricingCards />
      </MemoryRouter>
    </I18nextProvider>,
  );

describe("PricingCards", () => {
  it("renders all three tiers with fees from the shared PRD constants", () => {
    renderCards();
    for (const key of ["single", "multi", "themed"] as const) {
      const card = screen.getByTestId(`pricing-${key}`);
      // Fee must come from SERVICE_FEE_EUR — cents always present (3,99 / 4,99 / 5,90).
      const cents = SERVICE_FEE_EUR[key].toFixed(2).split(".")[1];
      expect(card.textContent).toContain(cents);
    }
  });

  it("marks the multi tier as the popular floating card with a badge", () => {
    renderCards();
    const multi = screen.getByTestId("pricing-multi");
    expect(multi.querySelector(".novel-badge-bob")).not.toBeNull();
    expect(screen.getByTestId("pricing-single").querySelector(".novel-badge-bob")).toBeNull();
  });

  it("links every tier CTA to signup", () => {
    renderCards();
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(3);
    for (const link of links) expect(link.getAttribute("href")).toBe("/signup");
  });
});
