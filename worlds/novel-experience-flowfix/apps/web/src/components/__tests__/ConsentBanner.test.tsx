import React from "react";
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { I18nextProvider } from "react-i18next";
import i18n from "../../i18n";
import { ConsentBanner } from "../ConsentBanner";
import {
  isAnalyticsAllowed,
  isAdvertisingAllowed,
  hasDecided,
  CONSENT_VERSION,
  __resetConsentForTests,
} from "../../lib/consent";
import { audit } from "../../test/axe";

/**
 * ConsentBanner coverage (NOVA-269, extended NOVA-311 for the advertising category).
 * Real i18n (forced to EN) backs the assertions so the brand copy is exercised.
 * Verifies the banner shows while undecided, hides after a choice, that "accept all"
 * opts into analytics + advertising, that "only essentials" records a decision
 * without either, the granular manage → save path (incl. the advertising toggle),
 * and a clean axe pass.
 */
function renderBanner() {
  return render(
    <I18nextProvider i18n={i18n}>
      <ConsentBanner />
    </I18nextProvider>,
  );
}

describe("ConsentBanner", () => {
  beforeEach(async () => {
    localStorage.clear();
    __resetConsentForTests();
    await i18n.changeLanguage("en");
  });

  it("renders the banner with the three choice controls while undecided", () => {
    renderBanner();
    expect(screen.getByRole("region", { name: "First, the cookies" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sounds good" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Only the essentials" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Let me choose" })).toBeInTheDocument();
  });

  it("opts into analytics and advertising and dismisses on 'accept all'", async () => {
    const user = userEvent.setup();
    renderBanner();
    await user.click(screen.getByRole("button", { name: "Sounds good" }));
    expect(isAnalyticsAllowed()).toBe(true);
    expect(isAdvertisingAllowed()).toBe(true);
    await waitFor(() => expect(screen.queryByRole("region")).not.toBeInTheDocument());
  });

  it("records a decision without analytics or advertising on 'only the essentials'", async () => {
    const user = userEvent.setup();
    renderBanner();
    await user.click(screen.getByRole("button", { name: "Only the essentials" }));
    expect(hasDecided()).toBe(true);
    expect(isAnalyticsAllowed()).toBe(false);
    expect(isAdvertisingAllowed()).toBe(false);
    await waitFor(() => expect(screen.queryByRole("region")).not.toBeInTheDocument());
  });

  it("lets the visitor enable analytics granularly and save", async () => {
    const user = userEvent.setup();
    renderBanner();
    await user.click(screen.getByRole("button", { name: "Let me choose" }));

    // The necessary toggle is locked on; analytics and advertising start off.
    const analytics = screen.getByRole("checkbox", { name: "Analytics" });
    const advertising = screen.getByRole("checkbox", { name: "Advertising" });
    expect(analytics).not.toBeChecked();
    expect(advertising).not.toBeChecked();
    await user.click(analytics);
    await user.click(screen.getByRole("button", { name: "Save my choice" }));

    expect(isAnalyticsAllowed()).toBe(true);
    expect(isAdvertisingAllowed()).toBe(false);
  });

  it("lets the visitor enable advertising independently of analytics and save", async () => {
    const user = userEvent.setup();
    renderBanner();
    await user.click(screen.getByRole("button", { name: "Let me choose" }));

    const advertising = screen.getByRole("checkbox", { name: "Advertising" });
    await user.click(advertising);
    await user.click(screen.getByRole("button", { name: "Save my choice" }));

    expect(isAdvertisingAllowed()).toBe(true);
    expect(isAnalyticsAllowed()).toBe(false);
  });

  it("renders nothing once a choice has already been made", () => {
    __resetConsentForTests();
    rejectFirst();
    const { container } = renderBanner();
    expect(container).toBeEmptyDOMElement();
  });

  it("has no axe violations", async () => {
    const user = userEvent.setup();
    const { container } = renderBanner();
    // Audit both the collapsed and the expanded (granular) states.
    expect(await audit(container)).toHaveNoViolations();
    await user.click(screen.getByRole("button", { name: "Let me choose" }));
    expect(await audit(container)).toHaveNoViolations();
  });
});

// Helper: make a prior decision (essentials-only) so the banner should stay hidden.
function rejectFirst() {
  localStorage.setItem(
    "novel-consent",
    JSON.stringify({
      v: CONSENT_VERSION,
      analytics: false,
      advertising: false,
      ts: "2026-06-30T00:00:00.000Z",
    }),
  );
  __resetConsentForTests();
}
