/**
 * OnboardingPage — J2 (spec D2): after the final taste-profile save succeeds,
 * a stored pendingIntent routes the new user straight into the booking flow
 * with the intent handed over via router state (and the key consumed);
 * without one the existing /home landing stays.
 */
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { I18nextProvider } from "react-i18next";
import { render } from "@testing-library/react";
import { makeI18n } from "../../test/render";
import { PENDING_INTENT_KEY, setPendingIntent } from "../../lib/pendingIntent";

const navigate = vi.fn();

vi.mock("react-router-dom", () => ({
  useNavigate: () => navigate,
  useSearchParams: () => [new URLSearchParams()],
}));

vi.mock("../../lib/api", () => ({
  api: {
    post: vi.fn().mockResolvedValue({}),
    patch: vi.fn().mockResolvedValue({}),
  },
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

/** Click through the 5 doodle questions, then complete the consent step. */
async function completeOnboarding(user: ReturnType<typeof userEvent.setup>) {
  for (let i = 0; i < 5; i++) {
    await user.click(screen.getByRole("button", { name: /next|finish/i }));
  }
  await user.type(screen.getByTestId("onboarding-phone"), "+32470123456");
  await user.click(screen.getByTestId("consent-terms"));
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

  it("sends advertisingOptIn via POST /me/consent when the advertising box is checked (Task 8)", async () => {
    const user = userEvent.setup();
    renderPage();

    for (let i = 0; i < 5; i++) {
      await user.click(screen.getByRole("button", { name: /next|finish/i }));
    }
    await user.type(screen.getByTestId("onboarding-phone"), "+32470123456");
    await user.click(screen.getByTestId("consent-terms"));
    await user.click(screen.getByTestId("consent-advertising"));
    await user.click(screen.getByTestId("onboarding-finish"));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/me/consent",
        expect.objectContaining({ advertisingOptIn: true }),
      ),
    );
  });
});
