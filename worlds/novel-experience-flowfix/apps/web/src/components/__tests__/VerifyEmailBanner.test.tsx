/**
 * VerifyEmailBanner (NOVA-316) — reports a fact GET /me knows (emailVerified),
 * instead of asserting an unconditional "we sent it" localStorage flag. See
 * VerifyEmailBanner.tsx for the root-cause story.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../test/render";
import { audit } from "../../test/axe";
import { VerifyEmailBanner } from "../VerifyEmailBanner";

const meMock = vi.fn();
const postMock = vi.fn().mockResolvedValue({});
const queryOptionsMock = vi.fn();
type MockUser = {
  uid: string;
  emailVerified?: boolean;
  reload?: () => Promise<void>;
  getIdToken?: (forceRefresh?: boolean) => Promise<string>;
};
// Mutable so a test can simulate a signed-out visitor. The `mock` prefix lets
// the hoisted vi.mock factory below reference it.
let mockUser: MockUser | null = { uid: "u1" };

// There is no useMe hook in this codebase — the banner reads /me via useQuery
// with the same ["me"] key OnboardingGuard uses. Stub useQuery's return value
// but record the options object it's called with, so tests can assert on the
// queryKey/enabled contract, not just the mocked data. Keep the rest of
// react-query real so the provider in renderWithProviders still works.
vi.mock("@tanstack/react-query", async (orig) => ({
  ...(await orig<typeof import("@tanstack/react-query")>()),
  useQuery: (options: unknown) => {
    queryOptionsMock(options);
    return meMock();
  },
}));
vi.mock("../../lib/api", () => ({ api: { post: (...a: unknown[]) => postMock(...a) } }));
vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ user: mockUser }) }));

beforeEach(() => {
  meMock.mockReset();
  postMock.mockReset().mockResolvedValue({});
  queryOptionsMock.mockClear();
  mockUser = { uid: "u1" };
});

describe("VerifyEmailBanner (NOVA-316)", () => {
  it("renders nothing while /me is loading", () => {
    meMock.mockReturnValue({ data: undefined });
    renderWithProviders(<VerifyEmailBanner />);
    expect(screen.queryByTestId("verify-email-banner")).toBeNull();
  });

  it("renders nothing for a verified user", () => {
    meMock.mockReturnValue({ data: { emailVerified: true } });
    renderWithProviders(<VerifyEmailBanner />);
    expect(screen.queryByTestId("verify-email-banner")).toBeNull();
  });

  it("renders for an unverified user", () => {
    meMock.mockReturnValue({ data: { emailVerified: false } });
    renderWithProviders(<VerifyEmailBanner />, { lang: "en" });
    expect(screen.getByTestId("verify-email-banner")).toBeInTheDocument();
  });

  it("resends on click", async () => {
    meMock.mockReturnValue({ data: { emailVerified: false } });
    const user = userEvent.setup();
    renderWithProviders(<VerifyEmailBanner />, { lang: "en" });
    await user.click(screen.getByTestId("verify-email-resend"));
    expect(postMock).toHaveBeenCalledWith("/me/resend-verification", {});
  });

  it("dismisses for the session", async () => {
    meMock.mockReturnValue({ data: { emailVerified: false } });
    const user = userEvent.setup();
    renderWithProviders(<VerifyEmailBanner />, { lang: "en" });
    await user.click(screen.getByTestId("verify-email-dismiss"));
    expect(screen.queryByTestId("verify-email-banner")).toBeNull();
  });

  // The mock wholesale-replaces useQuery, so nothing else in this file exercises
  // the arguments the component actually passes it. Both are load-bearing:
  // queryKey must match OnboardingGuard's so the two share one cached /me fetch,
  // and enabled must be false for a signed-out visitor so it never fires /me.
  it("passes OnboardingGuard's queryKey and enables the fetch for a signed-in user", () => {
    meMock.mockReturnValue({ data: { emailVerified: false } });
    renderWithProviders(<VerifyEmailBanner />, { lang: "en" });
    expect(queryOptionsMock).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: ["me"], enabled: true })
    );
  });

  it("disables the /me fetch for a signed-out visitor", () => {
    mockUser = null;
    meMock.mockReturnValue({ data: undefined });
    renderWithProviders(<VerifyEmailBanner />, { lang: "en" });
    expect(queryOptionsMock).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: ["me"], enabled: false })
    );
  });

  it("has no axe violations", async () => {
    meMock.mockReturnValue({ data: { emailVerified: false } });
    const { container } = renderWithProviders(<VerifyEmailBanner />, { lang: "en" });
    expect(await audit(container)).toHaveNoViolations();
  });

  it("keeps showing Sent after a 429 — a send genuinely happened within the last 60s", async () => {
    meMock.mockReturnValue({ data: { emailVerified: false } });
    postMock.mockRejectedValueOnce(new Error("API 429: rate limited"));
    const user = userEvent.setup();
    renderWithProviders(<VerifyEmailBanner />, { lang: "en" });
    const button = screen.getByTestId("verify-email-resend");
    await user.click(button);
    await waitFor(() => expect(button).toBeDisabled());
    expect(button).toHaveTextContent("Sent");
  });

  it("re-enables the resend button after a non-429 failure instead of claiming it sent", async () => {
    meMock.mockReturnValue({ data: { emailVerified: false } });
    postMock.mockRejectedValueOnce(new Error("API 500: boom"));
    const user = userEvent.setup();
    renderWithProviders(<VerifyEmailBanner />, { lang: "en" });
    const button = screen.getByTestId("verify-email-resend");
    await user.click(button);
    await waitFor(() => expect(button).not.toBeDisabled());
    expect(button).toHaveTextContent("Resend");
  });

  it("polls to catch verification completed on another device, then mints a fresh token and refetches /me", async () => {
    vi.useFakeTimers();
    try {
      const refetchMock = vi.fn().mockResolvedValue({});
      meMock.mockReturnValue({ data: { emailVerified: false }, refetch: refetchMock });
      const reloadMock = vi.fn().mockImplementation(async () => {
        firebaseUser.emailVerified = true;
      });
      const getIdTokenMock = vi.fn().mockResolvedValue("fresh-token");
      const firebaseUser: MockUser = {
        uid: "u1",
        emailVerified: false,
        reload: reloadMock,
        getIdToken: getIdTokenMock,
      };
      mockUser = firebaseUser;

      renderWithProviders(<VerifyEmailBanner />, { lang: "en" });

      await vi.advanceTimersByTimeAsync(20_000);

      expect(reloadMock).toHaveBeenCalled();
      expect(getIdTokenMock).toHaveBeenCalledWith(true);
      expect(refetchMock).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not mint a fresh token or refetch while reload() still reports unverified", async () => {
    vi.useFakeTimers();
    try {
      const refetchMock = vi.fn().mockResolvedValue({});
      meMock.mockReturnValue({ data: { emailVerified: false }, refetch: refetchMock });
      const reloadMock = vi.fn().mockResolvedValue(undefined);
      const getIdTokenMock = vi.fn().mockResolvedValue("fresh-token");
      mockUser = {
        uid: "u1",
        emailVerified: false,
        reload: reloadMock,
        getIdToken: getIdTokenMock,
      };

      renderWithProviders(<VerifyEmailBanner />, { lang: "en" });

      await vi.advanceTimersByTimeAsync(20_000);

      expect(reloadMock).toHaveBeenCalled();
      expect(getIdTokenMock).not.toHaveBeenCalled();
      expect(refetchMock).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
