/**
 * VerifyEmailBanner — J2 (spec D3): the dismissible post-signup "check your
 * inbox" notice. Flag-driven via localStorage so it renders wherever the
 * redirect lands; dismissing clears the flag for good.
 */
import React from "react";
import { describe, it, expect, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../test/render";
import { audit } from "../../test/axe";
import {
  VerifyEmailBanner,
  VERIFY_EMAIL_NOTICE_KEY,
  setVerifyEmailNotice,
} from "../VerifyEmailBanner";

describe("VerifyEmailBanner (J2, spec D3)", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("renders nothing when the notice flag is not set", () => {
    renderWithProviders(<VerifyEmailBanner />);
    expect(screen.queryByTestId("verify-email-banner")).toBeNull();
  });

  it("shows the check-your-inbox copy when the flag is set", () => {
    setVerifyEmailNotice();
    renderWithProviders(<VerifyEmailBanner />, { lang: "en" });
    expect(screen.getByTestId("verify-email-banner")).toBeInTheDocument();
    expect(screen.getByText(/check your inbox to verify your email/i)).toBeInTheDocument();
  });

  it("renders the NL copy too (i18n parity)", () => {
    setVerifyEmailNotice();
    renderWithProviders(<VerifyEmailBanner />, { lang: "nl" });
    expect(screen.getByText(/check je inbox om je e-mailadres te bevestigen/i)).toBeInTheDocument();
  });

  it("dismiss hides the banner and clears the flag", async () => {
    const user = userEvent.setup();
    setVerifyEmailNotice();
    renderWithProviders(<VerifyEmailBanner />, { lang: "en" });

    await user.click(screen.getByTestId("verify-email-dismiss"));

    expect(screen.queryByTestId("verify-email-banner")).toBeNull();
    expect(localStorage.getItem(VERIFY_EMAIL_NOTICE_KEY)).toBeNull();
  });

  it("has no axe violations", async () => {
    setVerifyEmailNotice();
    const { container } = renderWithProviders(<VerifyEmailBanner />, { lang: "en" });
    expect(await audit(container)).toHaveNoViolations();
  });
});
