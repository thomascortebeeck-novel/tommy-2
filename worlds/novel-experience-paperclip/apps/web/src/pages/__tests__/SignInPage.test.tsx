import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { I18nextProvider } from "react-i18next";
import i18n from "../../i18n";
import { audit } from "../../test/axe";

/**
 * SignInPage coverage (NOVA-140) — the "Continue with Google" CTA that doubles as
 * sign-in AND first-time sign-up, sitting above the email/password form behind an
 * "or" divider. Router + AuthContext are mocked so the page renders in isolation;
 * real i18n (forced to EN) backs the assertions so the brand copy is exercised too.
 */
const navigate = vi.fn();
const signIn = vi.fn();
const signUp = vi.fn();
const signInWithGoogle = vi.fn();
// Mutable so a test can simulate landing on the /signup route. The `mock` prefix
// lets the hoisted vi.mock factory reference it.
let mockPathname = "/signin";

vi.mock("react-router-dom", () => ({
  useNavigate: () => navigate,
  useLocation: () => ({ pathname: mockPathname, state: undefined }),
}));

vi.mock("../../auth/AuthContext", () => ({
  useAuth: () => ({ signIn, signUp, signInWithGoogle }),
}));

vi.mock("../../lib/api", () => ({
  api: { get: vi.fn() },
}));

// 2026-07-22 fix: sign-in/Google now check /me up front (via
// queryClient.fetchQuery) to route straight to /onboarding when needed,
// instead of always landing on /home and letting OnboardingGuard bounce
// onward. Default to a fully-onboarded response so the pre-existing
// /home and /book expectations below keep holding; individual tests
// override it to cover the "still needs onboarding" path.
const fetchQuery = vi.fn().mockResolvedValue({
  tasteProfileDone: true,
  termsAccepted: true,
  phoneVerified: true,
});
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ fetchQuery }),
}));

// Imported after the mocks so the page picks up the mocked router/auth.
import { SignInPage } from "../SignInPage";

function renderPage() {
  return render(
    <I18nextProvider i18n={i18n}>
      <SignInPage />
    </I18nextProvider>
  );
}

describe("SignInPage — Continue with Google", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    localStorage.clear();
    mockPathname = "/signin";
    await i18n.changeLanguage("en");
  });

  it("renders a labelled Google button and an 'or' divider above the email form", () => {
    renderPage();
    expect(
      screen.getByRole("button", { name: "Continue with Google" })
    ).toBeInTheDocument();
    expect(screen.getByText("or")).toBeInTheDocument();
    // It is NOT the Mystery gradient surface (Google brand rules) — neutral white.
    const btn = screen.getByRole("button", { name: "Continue with Google" });
    expect(btn).toHaveClass("bg-white");
    expect(btn).not.toHaveClass("bg-novel-01");
    // Focus ring uses the violet/magenta token, never the retired amber.
    expect(btn).toHaveClass("focus-visible:ring-magenta");
    expect(btn).not.toHaveClass("focus-visible:ring-amber");
  });

  it("calls signInWithGoogle and navigates on success (sign-in or first-time sign-up)", async () => {
    const user = userEvent.setup();
    signInWithGoogle.mockResolvedValueOnce(undefined);
    renderPage();
    await user.click(screen.getByRole("button", { name: "Continue with Google" }));
    expect(signInWithGoogle).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/home", { replace: true }));
  });

  it("routes a brand-new Google signup straight to /onboarding, never /home (2026-07-22)", async () => {
    const user = userEvent.setup();
    signInWithGoogle.mockResolvedValueOnce(undefined);
    fetchQuery.mockResolvedValueOnce({ tasteProfileDone: false, termsAccepted: false });
    renderPage();
    await user.click(screen.getByRole("button", { name: "Continue with Google" }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/onboarding", { replace: true }));
  });

  it("routes a sign-in whose account never finished onboarding straight to /onboarding (2026-07-22)", async () => {
    const user = userEvent.setup({ delay: null });
    signIn.mockResolvedValueOnce(undefined);
    fetchQuery.mockResolvedValueOnce({ tasteProfileDone: false, termsAccepted: true });
    renderPage();
    await user.type(screen.getByLabelText("Email address"), "midway@novel.test");
    await user.type(screen.getByLabelText("Password"), "supersecret");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/onboarding", { replace: true }));
  });

  it("fails open to /home when the eager /me check errors (2026-07-22)", async () => {
    const user = userEvent.setup({ delay: null });
    signIn.mockResolvedValueOnce(undefined);
    fetchQuery.mockRejectedValueOnce(new Error("network down"));
    renderPage();
    await user.type(screen.getByLabelText("Email address"), "flaky@novel.test");
    await user.type(screen.getByLabelText("Password"), "supersecret");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/home", { replace: true }));
  });

  it("shows the branded Google error and does not navigate when sign-in fails", async () => {
    const user = userEvent.setup();
    signInWithGoogle.mockRejectedValueOnce(new Error("boom"));
    renderPage();
    await user.click(screen.getByRole("button", { name: "Continue with Google" }));
    expect(await screen.findByText(/Couldn't continue with Google/i)).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("toggles to first-time sign-up, calls signUp and navigates on success", async () => {
    const user = userEvent.setup();
    signUp.mockResolvedValueOnce(undefined);
    renderPage();
    // Switch from returning sign-in to create-account mode.
    await user.click(screen.getByRole("button", { name: "Create one" }));
    expect(screen.getByRole("button", { name: "Create account" })).toBeInTheDocument();
    await user.type(screen.getByLabelText("Email address"), "new@novel.test");
    await user.type(screen.getByLabelText("Password"), "supersecret");
    // T&C must be accepted before the button is enabled (NOVA-3869).
    await user.click(screen.getByTestId("consent-terms"));
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(signUp).toHaveBeenCalledWith("new@novel.test", "supersecret");
    expect(signIn).not.toHaveBeenCalled();
    // 2026-07-22: a fresh email signup is deterministically new — routes
    // straight to /onboarding, no /me round-trip, never visits /home.
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/onboarding", { replace: true }));
    expect(fetchQuery).not.toHaveBeenCalled();
  });

  it("maps auth/email-already-in-use to a friendly sign-up error", async () => {
    // delay: null makes typing instant so this test is not flaky under suite load.
    const user = userEvent.setup({ delay: null });
    signUp.mockRejectedValueOnce({ code: "auth/email-already-in-use" });
    renderPage();
    await user.click(screen.getByRole("button", { name: "Create one" }));
    await user.type(screen.getByLabelText("Email address"), "taken@novel.test");
    await user.type(screen.getByLabelText("Password"), "supersecret");
    // T&C must be accepted before the button is enabled (NOVA-3869).
    await user.click(screen.getByTestId("consent-terms"));
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText(/already has an account/i)).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("routes a returning user with a parked browse pick straight to /book (J2)", async () => {
    const user = userEvent.setup({ delay: null });
    signIn.mockResolvedValueOnce(undefined);
    localStorage.setItem(
      "novel.pendingIntent",
      JSON.stringify({ kind: "theme", value: "artists-evening", savedAt: new Date().toISOString() })
    );
    renderPage();
    await user.type(screen.getByLabelText("Email address"), "old@novel.test");
    await user.type(screen.getByLabelText("Password"), "supersecret");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    // The intent stays in storage — the booking flow consumes it on mount.
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/book", { replace: true }));
    expect(localStorage.getItem("novel.pendingIntent")).not.toBeNull();
  });

  it("lands in sign-up mode when rendered on the /signup route", () => {
    mockPathname = "/signup";
    renderPage();
    expect(screen.getByRole("heading", { name: "Create your account" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create account" })).toBeInTheDocument();
  });

  it("has no axe violations", async () => {
    const { container } = renderPage();
    expect(await audit(container)).toHaveNoViolations();
  });
});
