/**
 * OnboardingPage — J2 (spec D2): after the final taste-profile save succeeds,
 * a stored pendingIntent routes the new user straight into the booking flow
 * with the intent handed over via router state (and the key consumed);
 * without one the existing /home landing stays.
 */
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { I18nextProvider } from "react-i18next";
import { render } from "@testing-library/react";
import { makeI18n } from "../../test/render";
import { PENDING_INTENT_KEY, setPendingIntent } from "../../lib/pendingIntent";

const navigate = vi.fn();

// Mutable so mode tests (?step=taste-redo) can swap the params per test; the
// arrow defers the read to render time.
let searchParams = new URLSearchParams();

vi.mock("react-router-dom", () => ({
  useNavigate: () => navigate,
  useSearchParams: () => [searchParams],
}));

vi.mock("../../lib/api", () => ({
  api: {
    post: vi.fn().mockResolvedValue({}),
    patch: vi.fn().mockResolvedValue({}),
  },
}));

// 2026-07-22: OnboardingSignOutLink (rendered on every onboarding sub-screen)
// calls useAuth() for signOut.
const signOut = vi.fn();
vi.mock("../../auth/AuthContext", () => ({
  useAuth: () => ({ signOut }),
}));

// Mutation stub that runs the real mutationFn then fires onSuccess, mirroring
// react-query's happy path so the page's redirect logic actually executes.
vi.mock("@tanstack/react-query", () => ({
  useMutation: (opts: {
    mutationFn: (p: unknown) => Promise<unknown>;
    onSuccess?: () => void;
  }) => ({
    mutate: (payload: unknown) => {
      void opts.mutationFn(payload).then(() => opts.onSuccess?.());
    },
    isPending: false,
    isError: false,
  }),
  useQueryClient: () => ({ setQueryData: vi.fn(), invalidateQueries: vi.fn() }),
}));

import { OnboardingPage } from "../OnboardingPage";
import { api } from "../../lib/api";

function renderPage() {
  const i18n = makeI18n("en");
  return render(
    <I18nextProvider i18n={i18n}>
      <OnboardingPage />
    </I18nextProvider>
  );
}

/** Accept the phase-1 consent gate (shown when no signup bridge exists), click
 *  through the 5 doodle questions, then complete the phone-only final step. */
async function completeOnboarding(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByTestId("consent-terms"));
  await user.click(screen.getByTestId("consent-continue"));
  for (let i = 0; i < 5; i++) {
    await user.click(screen.getByRole("button", { name: /next|finish/i }));
  }
  await user.type(screen.getByTestId("onboarding-phone"), "+32470123456");
  await user.click(screen.getByTestId("onboarding-finish"));
}

describe("OnboardingPage — post-onboarding intent redirect (J2)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("redirects to /book with the intent (and clears the key) when a pendingIntent exists", async () => {
    const user = userEvent.setup();
    setPendingIntent({ kind: "category", value: "culture" });
    renderPage();

    await completeOnboarding(user);

    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith("/book", {
        replace: true,
        state: {
          intent: expect.objectContaining({
            kind: "category",
            value: "culture",
          }),
        },
      })
    );
    expect(localStorage.getItem(PENDING_INTENT_KEY)).toBeNull();
  });

  it("keeps the existing /home landing when no intent is stored", async () => {
    const user = userEvent.setup();
    renderPage();

    await completeOnboarding(user);

    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/home", { replace: true }));
  });

  it("no longer renders the advertising checkbox nor sends advertisingOptIn (cookie banner owns ad consent)", async () => {
    const user = userEvent.setup();
    renderPage();

    // The gate is the only consent surface — no advertising row on it.
    expect(screen.getByTestId("consent-checkboxes")).toBeInTheDocument();
    expect(screen.queryByTestId("consent-advertising")).toBeNull();

    await completeOnboarding(user);

    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/me/consent", expect.anything()));
    const consentBody = (api.post as ReturnType<typeof vi.fn>).mock.calls.find(
      (c) => c[0] === "/me/consent",
    )?.[1] as Record<string, unknown>;
    expect(consentBody).not.toHaveProperty("advertisingOptIn");
    expect(consentBody).toMatchObject({ termsAccepted: true });
  });

  it("skips the consent gate when signup already answered (bridge) and still records consent", async () => {
    const user = userEvent.setup();
    // Written by SignInPage on email signup — terms necessarily accepted there.
    localStorage.setItem(
      "novel-consent-pending",
      JSON.stringify({ termsAccepted: true, marketingOptIn: true }),
    );
    renderPage();

    // No gate: the quiz is the first thing on screen; consent never re-asked.
    expect(screen.queryByTestId("consent-checkboxes")).toBeNull();

    for (let i = 0; i < 5; i++) {
      await user.click(screen.getByRole("button", { name: /next|finish/i }));
    }

    // Final step is phone-only.
    expect(screen.queryByTestId("consent-checkboxes")).toBeNull();
    await user.type(screen.getByTestId("onboarding-phone"), "+32470123456");
    await user.click(screen.getByTestId("onboarding-finish"));

    // Consent is still RECORDED with the signup-time answers.
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/me/consent",
        expect.objectContaining({ termsAccepted: true, marketingOptIn: true }),
      ),
    );
  });

  it("asks consent up front when no bridge exists (Google signups), never at the final step", async () => {
    const user = userEvent.setup();
    renderPage();

    // Phase 1: the gate. Continue is locked until the terms box is ticked.
    expect(screen.getByTestId("consent-checkboxes")).toBeInTheDocument();
    expect(screen.getByTestId("consent-continue")).toBeDisabled();
    await user.click(screen.getByTestId("consent-terms"));
    expect(screen.getByTestId("consent-continue")).toBeEnabled();
    await user.click(screen.getByTestId("consent-continue"));

    for (let i = 0; i < 5; i++) {
      await user.click(screen.getByRole("button", { name: /next|finish/i }));
    }

    // Final step: phone only — no consent rows, finish gated on the phone alone.
    expect(screen.queryByTestId("consent-checkboxes")).toBeNull();
    expect(screen.getByTestId("onboarding-finish")).toBeDisabled();
    await user.type(screen.getByTestId("onboarding-phone"), "+32470123456");
    expect(screen.getByTestId("onboarding-finish")).toBeEnabled();
  });
});

describe("OnboardingPage — WhatsApp OTP (VITE_REQUIRE_PHONE_VERIFY=1)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.stubEnv("VITE_REQUIRE_PHONE_VERIFY", "1");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("routes finish through the code screen and only commits after verify-check", async () => {
    const user = userEvent.setup();
    // Email-signup bridge → gate skipped, straight to the quiz.
    localStorage.setItem(
      "novel-consent-pending",
      JSON.stringify({ termsAccepted: true, marketingOptIn: false }),
    );
    renderPage();

    for (let i = 0; i < 5; i++) {
      await user.click(screen.getByRole("button", { name: /next|finish/i }));
    }
    await user.type(screen.getByTestId("onboarding-phone"), "+32470123456");
    await user.click(screen.getByTestId("onboarding-finish"));

    // Stage A: number saved + code requested; the quiz is NOT posted yet.
    await waitFor(() => expect(screen.getByTestId("onboarding-otp-input")).toBeInTheDocument());
    expect(api.patch).toHaveBeenCalledWith("/me/phone", { phone: "+32470123456" });
    expect(api.post).toHaveBeenCalledWith("/me/phone/verify-start", {});
    expect(api.post).not.toHaveBeenCalledWith("/quiz", expect.anything());

    // Stage B: the right code commits quiz + consent and routes home.
    await user.type(screen.getByTestId("onboarding-otp-input"), "123456");
    await user.click(screen.getByTestId("onboarding-otp-verify"));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/me/phone/verify-check", { code: "123456" }),
    );
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/quiz", expect.anything()));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/home", { replace: true }));
  });

  it("keeps the verify button locked until 6 digits are typed", async () => {
    const user = userEvent.setup();
    localStorage.setItem(
      "novel-consent-pending",
      JSON.stringify({ termsAccepted: true, marketingOptIn: false }),
    );
    renderPage();

    for (let i = 0; i < 5; i++) {
      await user.click(screen.getByRole("button", { name: /next|finish/i }));
    }
    await user.type(screen.getByTestId("onboarding-phone"), "+32470123456");
    await user.click(screen.getByTestId("onboarding-finish"));

    await waitFor(() => expect(screen.getByTestId("onboarding-otp-input")).toBeInTheDocument());
    expect(screen.getByTestId("onboarding-otp-verify")).toBeDisabled();
    await user.type(screen.getByTestId("onboarding-otp-input"), "123");
    expect(screen.getByTestId("onboarding-otp-verify")).toBeDisabled();
    await user.type(screen.getByTestId("onboarding-otp-input"), "456");
    expect(screen.getByTestId("onboarding-otp-verify")).toBeEnabled();
  });
});

describe("OnboardingPage — taste-redo mode (?step=taste-redo, spec G3)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    searchParams = new URLSearchParams("step=taste-redo");
  });
  afterEach(() => {
    searchParams = new URLSearchParams();
  });

  it("skips the consent gate, PATCHes axes only, and returns to /profile", async () => {
    const user = userEvent.setup();
    renderPage();

    // No gate even without a signup bridge — the user consented long ago.
    expect(screen.queryByTestId("consent-checkboxes")).toBeNull();

    for (let i = 0; i < 5; i++) {
      await user.click(screen.getByRole("button", { name: /next|finish/i }));
    }

    // Axes-only PATCH; never /quiz, never consent, never the phone step.
    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith("/me/taste-profile", { axes: expect.any(Object) }),
    );
    expect(api.post).not.toHaveBeenCalledWith("/quiz", expect.anything());
    expect(api.post).not.toHaveBeenCalledWith("/me/consent", expect.anything());
    expect(api.patch).not.toHaveBeenCalledWith("/me/phone", expect.anything());
    expect(screen.queryByTestId("onboarding-phone")).toBeNull();

    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/profile", { replace: true }));
  });
});

describe("OnboardingPage — sign out (2026-07-22)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("shows a sign-out link on the consent gate and signs out to the landing page when clicked", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(signOut).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/", { replace: true }));
  });

  it("keeps the sign-out link available on a quiz question, not just the consent gate", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByTestId("consent-terms"));
    await user.click(screen.getByTestId("consent-continue"));
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
  });
});
