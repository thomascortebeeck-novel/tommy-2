/**
 * ProfilePage — taste scale editor (NOVA-3864 / NOVA-3859).
 *
 * The standalone /quiz retake page was removed (2026-07-07): the profile now
 * embeds the 5 onboarding scales directly. Verifies the editor renders
 * pre-filled from GET /me/taste-profile, saves axes-only via PATCH, and that
 * the onboarding gate is never re-entered for a completed profile.
 */
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import i18n from "../../i18n";

vi.mock("react-router-dom", () => ({
  Link: ({
    children,
    to,
    ...rest
  }: {
    children: React.ReactNode;
    to: string;
    [k: string]: unknown;
  }) => <a href={to} {...rest}>{children}</a>,
}));

vi.mock("../../components/Seo", () => ({ useSeo: vi.fn() }));

// Use vi.hoisted so the mock variables are available when vi.mock factory runs.
const { mockGet, mockPatch } = vi.hoisted(() => ({
  mockGet: vi.fn(),
  mockPatch: vi.fn(),
}));
vi.mock("../../lib/api", () => ({ api: { get: mockGet, patch: mockPatch } }));

// Task 8: the advertising toggle re-syncs the cookie store on save.
const { mockHydrate } = vi.hoisted(() => ({ mockHydrate: vi.fn() }));
vi.mock("../../lib/consent", () => ({ hydrateAdvertisingFromAccount: mockHydrate }));

// Web push seam (NOVA-313) — the profile toggle drives these; the real
// firebase/messaging SDK never loads in tests.
const { mockIsPushSupported, mockEnablePush, mockDisablePush } = vi.hoisted(() => ({
  mockIsPushSupported: vi.fn(() => true),
  mockEnablePush: vi.fn(),
  mockDisablePush: vi.fn(),
}));
vi.mock("../../lib/push", () => ({
  isPushSupported: mockIsPushSupported,
  enablePush: mockEnablePush,
  disablePush: mockDisablePush,
  onForegroundMessage: vi.fn(() => () => {}),
}));

import { ProfilePage } from "../ProfilePage";

const BASE_PROFILE = {
  userId: 1,
  firstName: "A",
  lastName: null,
  email: "a@b.com",
  phone: null,
  dob: null,
  city: null,
  interests: [],
  stats: { planned: 0, saved: 0, past: 0 },
  restrictions: [],
  cuisineBlocklist: [],
  marketingOptIn: false,
  advertisingOptIn: false,
  whatsappEnabled: true,
  pushEnabled: false,
};

const TASTE_PROFILE = {
  axis_active_calm: 0.5,
  axis_handson_spectator: -0.5,
  axis_novelty_comfort: 0,
  axis_heady_sensory: 1,
  axis_lively_intimate: -1,
};

function renderPage(tasteProfileDone: boolean) {
  mockGet.mockImplementation((path: string) =>
    path === "/me/taste-profile"
      ? Promise.resolve(TASTE_PROFILE)
      : Promise.resolve({ ...BASE_PROFILE, tasteProfileDone }),
  );
  mockPatch.mockResolvedValue({ ok: true });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <I18nextProvider i18n={i18n}>
        <ProfilePage />
      </I18nextProvider>
    </QueryClientProvider>
  );
}

describe("ProfilePage — taste scale editor", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage("en");
  });

  it("renders the 5 scales pre-filled from GET /me/taste-profile", async () => {
    renderPage(true);

    await waitFor(() => {
      expect(screen.getByTestId("taste-scales")).toBeInTheDocument();
    });
    // 5 axes × 5 positions = 25 radios, one checked per axis.
    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(25);
    expect(radios.filter((r) => (r as HTMLInputElement).checked)).toHaveLength(5);
    // active_calm = 0.5 → 4th position of the first axis row.
    expect((radios[3] as HTMLInputElement).checked).toBe(true);
  });

  it("saves axes-only via PATCH /me/taste-profile", async () => {
    renderPage(true);
    await waitFor(() => {
      expect(screen.getByTestId("taste-scales")).toBeInTheDocument();
    });

    // Move the first axis (active_calm) to its leftmost position (-1)…
    fireEvent.click(screen.getAllByRole("radio")[0]!);
    // …and save.
    fireEvent.click(screen.getByTestId("save-taste-btn"));

    await waitFor(() => {
      expect(mockPatch).toHaveBeenCalledWith("/me/taste-profile", {
        axes: {
          active_calm: -1,
          handson_spectator: -0.5,
          novelty_comfort: 0,
          heady_sensory: 1,
          lively_intimate: -1,
        },
      });
    });
  });

  it("does not offer the onboarding CTA when the taste profile is done", async () => {
    renderPage(true);

    await waitFor(() => {
      expect(screen.getByTestId("taste-scales")).toBeInTheDocument();
    });
    expect(
      screen.queryByRole("link", { name: /finish your taste quiz/i }),
    ).not.toBeInTheDocument();
    // Completeness hint points at the in-page editor instead of a quiz route.
    expect(
      screen.getByText(/adjust your taste scales/i),
    ).toBeInTheDocument();
  });

  it("offers the /onboarding CTA when the taste profile is not done (self-healing path)", async () => {
    renderPage(false);

    await waitFor(() => {
      expect(
        screen.getByRole("link", { name: /finish your taste quiz/i }),
      ).toBeInTheDocument();
    });
    expect(
      screen.getByRole("link", { name: /finish your taste quiz/i }),
    ).toHaveAttribute("href", "/onboarding");
  });

  it("advertising toggle PATCHes /me/consent and re-syncs the cookie store", async () => {
    renderPage(true);
    await waitFor(() => {
      expect(screen.getByTestId("comm-prefs-advertising-row")).toBeInTheDocument();
    });

    const row = screen.getByTestId("comm-prefs-advertising-row");
    fireEvent.click(within(row).getByRole("switch"));

    await waitFor(() => {
      expect(mockPatch).toHaveBeenCalledWith("/me/consent", { advertisingOptIn: true });
    });
    expect(mockHydrate).toHaveBeenCalledWith(true);
  });

  it("NL: sectie en bewaarknop in het Nederlands", async () => {
    await i18n.changeLanguage("nl");
    renderPage(true);

    await waitFor(() => {
      expect(screen.getByTestId("save-taste-btn")).toHaveTextContent("Sla mijn smaak op");
    });
    expect(screen.getByText("Jouw smaak")).toBeInTheDocument();
  });
});

describe("ProfilePage — web push toggle (NOVA-313)", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    mockIsPushSupported.mockReturnValue(true);
    await i18n.changeLanguage("en");
  });

  function renderWithProfile(overrides: Record<string, unknown>) {
    mockGet.mockImplementation((path: string) =>
      path === "/me/taste-profile"
        ? Promise.resolve(TASTE_PROFILE)
        : Promise.resolve({ ...BASE_PROFILE, tasteProfileDone: true, ...overrides }),
    );
    mockPatch.mockResolvedValue({ ok: true });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={qc}>
        <I18nextProvider i18n={i18n}>
          <ProfilePage />
        </I18nextProvider>
      </QueryClientProvider>,
    );
  }

  function pushSwitch() {
    return within(screen.getByTestId("comm-prefs-push-row")).getByRole("switch");
  }

  it("toggling push ON calls enablePush() and reflects enabled on 'granted'", async () => {
    mockEnablePush.mockResolvedValue("granted");
    renderWithProfile({ pushEnabled: false });

    await waitFor(() =>
      expect(screen.getByTestId("comm-prefs-push-row")).toBeInTheDocument(),
    );
    expect(pushSwitch()).toHaveAttribute("aria-checked", "false");

    fireEvent.click(pushSwitch());

    await waitFor(() => expect(mockEnablePush).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(pushSwitch()).toHaveAttribute("aria-checked", "true"),
    );
  });

  it("toggling push OFF calls disablePush()", async () => {
    mockDisablePush.mockResolvedValue(undefined);
    renderWithProfile({ pushEnabled: true });

    await waitFor(() =>
      expect(screen.getByTestId("comm-prefs-push-row")).toBeInTheDocument(),
    );
    expect(pushSwitch()).toHaveAttribute("aria-checked", "true");

    fireEvent.click(pushSwitch());

    await waitFor(() => expect(mockDisablePush).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(pushSwitch()).toHaveAttribute("aria-checked", "false"),
    );
    expect(mockEnablePush).not.toHaveBeenCalled();
  });

  it("renders the toggle disabled with the unsupported hint when isPushSupported() is false", async () => {
    mockIsPushSupported.mockReturnValue(false);
    renderWithProfile({ pushEnabled: false });

    await waitFor(() =>
      expect(screen.getByTestId("comm-prefs-push-row")).toBeInTheDocument(),
    );
    expect(pushSwitch()).toBeDisabled();
    expect(screen.getByTestId("comm-prefs-push-hint")).toHaveTextContent(
      i18n.t("profile.commPrefsPushUnsupported"),
    );
    expect(mockEnablePush).not.toHaveBeenCalled();
  });

  it("surfaces the blocked hint and leaves the toggle off on a 'denied' result", async () => {
    mockEnablePush.mockResolvedValue("denied");
    renderWithProfile({ pushEnabled: false });

    await waitFor(() =>
      expect(screen.getByTestId("comm-prefs-push-row")).toBeInTheDocument(),
    );

    fireEvent.click(pushSwitch());

    await waitFor(() => expect(mockEnablePush).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByTestId("comm-prefs-push-hint")).toHaveTextContent(
        i18n.t("profile.commPrefsPushBlocked"),
      ),
    );
    expect(pushSwitch()).toHaveAttribute("aria-checked", "false");
  });
});
