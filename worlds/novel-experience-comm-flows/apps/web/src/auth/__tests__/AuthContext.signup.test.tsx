/**
 * AuthContext.signUp — J2 (spec D3): after Firebase creates the account, the
 * verification email is requested fire-and-forget (Firebase sends it; nothing
 * custom, no SMTP). A send failure must never reject the sign-up.
 */
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";

const createUserWithEmailAndPassword = vi.fn();
const sendEmailVerification = vi.fn();

vi.mock("firebase/auth", () => ({
  GoogleAuthProvider: class {},
  createUserWithEmailAndPassword: (...args: unknown[]) =>
    createUserWithEmailAndPassword(...args),
  sendEmailVerification: (...args: unknown[]) => sendEmailVerification(...args),
  onAuthStateChanged: (_auth: unknown, cb: (u: null) => void) => {
    cb(null);
    return () => {};
  },
  signInWithEmailAndPassword: vi.fn(),
  signInWithPopup: vi.fn(),
  signInWithRedirect: vi.fn(),
  signOut: vi.fn(),
}));

// A configured (non-null) auth instance so signUp takes the real path.
vi.mock("../../lib/firebase", () => ({ auth: {} }));

import { AuthProvider, useAuth } from "../AuthContext";

function wrapper({ children }: { children: React.ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>;
}

describe("AuthContext.signUp — verification email (J2, spec D3)", () => {
  const fakeUser = { uid: "new-user", email: "new@novel.test" };

  beforeEach(() => {
    vi.clearAllMocks();
    createUserWithEmailAndPassword.mockResolvedValue({ user: fakeUser });
    sendEmailVerification.mockResolvedValue(undefined);
  });

  it("creates the account and sends the verification email to the new user", async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });

    await result.current.signUp("new@novel.test", "supersecret");

    expect(createUserWithEmailAndPassword).toHaveBeenCalledWith(
      expect.anything(),
      "new@novel.test",
      "supersecret"
    );
    await waitFor(() => expect(sendEmailVerification).toHaveBeenCalledWith(fakeUser));
  });

  it("does not block or reject sign-up when the verification email fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    sendEmailVerification.mockRejectedValueOnce(new Error("smtp down"));

    const { result } = renderHook(() => useAuth(), { wrapper });

    await expect(result.current.signUp("new@novel.test", "supersecret")).resolves.toBeUndefined();
    await waitFor(() =>
      expect(warn).toHaveBeenCalledWith("sendEmailVerification failed", expect.any(Error))
    );
    warn.mockRestore();
  });

  it("does not send a verification email on plain sign-in", async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });

    await result.current.signIn("old@novel.test", "supersecret");

    expect(sendEmailVerification).not.toHaveBeenCalled();
  });
});
