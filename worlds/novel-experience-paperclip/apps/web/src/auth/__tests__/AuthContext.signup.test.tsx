/**
 * AuthContext.signUp — NOVA-316: the API now owns verification mail (minted,
 * branded, queued and tracked on the first GET /me). The client no longer
 * calls Firebase's sendEmailVerification at all.
 */
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";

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

describe("AuthContext.signUp — verification email (NOVA-316)", () => {
  const fakeUser = { uid: "new-user", email: "new@novel.test" };

  beforeEach(() => {
    vi.clearAllMocks();
    createUserWithEmailAndPassword.mockResolvedValue({ user: fakeUser });
    sendEmailVerification.mockResolvedValue(undefined);
  });

  it("does not send verification mail from the client — the API owns it now (NOVA-316)", async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });

    await result.current.signUp("new@novel.test", "supersecret");

    expect(createUserWithEmailAndPassword).toHaveBeenCalledWith(
      expect.anything(),
      "new@novel.test",
      "supersecret"
    );
    expect(sendEmailVerification).not.toHaveBeenCalled();
  });

  it("does not send a verification email on plain sign-in", async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });

    await result.current.signIn("old@novel.test", "supersecret");

    expect(sendEmailVerification).not.toHaveBeenCalled();
  });
});
