import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/**
 * AuthContext.signInWithGoogle coverage (NOVA-140). Firebase Auth is mocked so the
 * OAuth branches are exercised without a real popup: happy path, popup-blocked →
 * redirect fallback, user-dismissed popup → resolves quietly, and an unexpected
 * failure → re-thrown (and logged, never swallowed).
 */
const signInWithPopup = vi.fn();
const signInWithRedirect = vi.fn();
const onAuthStateChanged = vi.fn((..._args: unknown[]) => () => {});

vi.mock("firebase/auth", () => ({
  GoogleAuthProvider: class {},
  onAuthStateChanged: (...args: unknown[]) => onAuthStateChanged(...args),
  signInWithEmailAndPassword: vi.fn(),
  signInWithPopup: (...args: unknown[]) => signInWithPopup(...args),
  signInWithRedirect: (...args: unknown[]) => signInWithRedirect(...args),
  signOut: vi.fn(),
}));

// Non-null auth so signInWithGoogle takes the real OAuth path (not the unconfigured guard).
vi.mock("../../lib/firebase", () => ({ auth: {}, db: null }));

import { AuthProvider, useAuth } from "../AuthContext";

function Harness({ onError }: { onError?: (e: unknown) => void }) {
  const { signInWithGoogle } = useAuth();
  return (
    <button
      onClick={async () => {
        try {
          await signInWithGoogle();
        } catch (e) {
          onError?.(e);
        }
      }}
    >
      go
    </button>
  );
}

function clickGoogle(onError?: (e: unknown) => void) {
  render(
    <AuthProvider>
      <Harness onError={onError} />
    </AuthProvider>
  );
  return userEvent.setup().click(screen.getByRole("button", { name: "go" }));
}

describe("AuthContext.signInWithGoogle", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.restoreAllMocks());

  it("signs in via popup on the happy path (no redirect)", async () => {
    signInWithPopup.mockResolvedValueOnce({});
    await clickGoogle();
    await waitFor(() => expect(signInWithPopup).toHaveBeenCalledTimes(1));
    expect(signInWithRedirect).not.toHaveBeenCalled();
  });

  it("falls back to a redirect when the popup is blocked", async () => {
    signInWithPopup.mockRejectedValueOnce({ code: "auth/popup-blocked" });
    signInWithRedirect.mockResolvedValueOnce(undefined);
    await clickGoogle();
    await waitFor(() => expect(signInWithRedirect).toHaveBeenCalledTimes(1));
  });

  it("resolves quietly when the user dismisses the popup", async () => {
    const onError = vi.fn();
    signInWithPopup.mockRejectedValueOnce({ code: "auth/popup-closed-by-user" });
    await clickGoogle(onError);
    await waitFor(() => expect(signInWithPopup).toHaveBeenCalled());
    expect(signInWithRedirect).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });

  it("re-throws (and logs) an unexpected failure instead of swallowing it", async () => {
    const onError = vi.fn();
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    signInWithPopup.mockRejectedValueOnce({ code: "auth/internal-error" });
    await clickGoogle(onError);
    await waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
    expect(consoleError).toHaveBeenCalled();
  });
});
