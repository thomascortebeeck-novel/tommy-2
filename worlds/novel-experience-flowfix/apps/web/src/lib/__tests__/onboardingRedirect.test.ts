import { describe, it, expect } from "vitest";
import { resolveOnboardingPath } from "../onboardingRedirect";

describe("resolveOnboardingPath", () => {
  it("returns null when me is not yet known (fail open)", () => {
    expect(resolveOnboardingPath(undefined, { requirePhoneVerify: false })).toBeNull();
    expect(resolveOnboardingPath(null, { requirePhoneVerify: false })).toBeNull();
  });

  it("sends an account with no taste profile to /onboarding", () => {
    const me = { tasteProfileDone: false, termsAccepted: true };
    expect(resolveOnboardingPath(me, { requirePhoneVerify: false })).toBe("/onboarding");
  });

  it("sends a done-quiz-but-no-terms account to the consent step", () => {
    const me = { tasteProfileDone: true, termsAccepted: false };
    expect(resolveOnboardingPath(me, { requirePhoneVerify: false })).toBe("/onboarding?step=consent");
  });

  it("sends an otherwise-complete account with an unverified phone to the phone step, only when required", () => {
    const me = { tasteProfileDone: true, termsAccepted: true, phoneVerified: false };
    expect(resolveOnboardingPath(me, { requirePhoneVerify: true })).toBe("/onboarding?step=phone");
    expect(resolveOnboardingPath(me, { requirePhoneVerify: false })).toBeNull();
  });

  it("returns null (proceed normally) for a fully complete account", () => {
    const me = { tasteProfileDone: true, termsAccepted: true, phoneVerified: true };
    expect(resolveOnboardingPath(me, { requirePhoneVerify: true })).toBeNull();
  });

  it("returns null when phoneVerified is undefined and the gate is off", () => {
    const me = { tasteProfileDone: true, termsAccepted: true };
    expect(resolveOnboardingPath(me, { requirePhoneVerify: false })).toBeNull();
  });
});
