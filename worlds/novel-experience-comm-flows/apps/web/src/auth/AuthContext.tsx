import React, { createContext, useContext, useEffect, useState } from "react";
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  type User,
} from "firebase/auth";
import { auth } from "../lib/firebase";
import { IS_E2E, E2E_USER, e2eInitialUser, e2eMarkSignedIn } from "../lib/e2e";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // E2E seam (NOVA-21): sign in a deterministic stand-in so the Playwright
    // funnel can reach the protected routes without a live Firebase project.
    // J8 (spec D9): the full-journey harness can start the session signed OUT
    // (`__E2E_SIGNED_OUT__`) to exercise the guest → signup funnel; signUp/
    // signIn below then flip to the stand-in user.
    if (IS_E2E) {
      setUser(e2eInitialUser());
      setLoading(false);
      return;
    }
    // Firebase may be unconfigured (auth === null) - the app must still boot,
    // just in a logged-out state. Don't crash on a null auth instance.
    if (!auth) {
      setLoading(false);
      return;
    }
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  async function signIn(email: string, password: string) {
    // E2E seam: no real Firebase — flip the deterministic stand-in to signed in.
    if (IS_E2E) {
      e2eMarkSignedIn();
      setUser(E2E_USER);
      return;
    }
    if (!auth) throw new Error("Authentication is not configured (set VITE_FIREBASE_* env vars).");
    await signInWithEmailAndPassword(auth, email, password);
  }

  /**
   * First-time email/password sign-up. Firebase creates the account and signs the
   * user in immediately, so `onAuthStateChanged` flows them into the logged-in app
   * (no prior profile/booking data — handled gracefully downstream, same as a new
   * Google user). Firebase rejects duplicates (auth/email-already-in-use), weak
   * passwords (auth/weak-password, <6 chars) and malformed emails — the caller maps
   * those codes to friendly copy.
   */
  async function signUp(email: string, password: string) {
    // E2E seam (NOVA-21/J8): no real account creation or verification email in
    // test builds. When the journey harness started the session signed out,
    // this is the moment the stand-in user signs in (sticky across page loads).
    if (IS_E2E) {
      e2eMarkSignedIn();
      setUser(E2E_USER);
      return;
    }
    if (!auth) throw new Error("Authentication is not configured (set VITE_FIREBASE_* env vars).");
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    // J2 (spec D3): Firebase sends the verification email — nothing custom, no
    // SMTP anywhere. Fire-and-forget: a send failure must never block the funnel
    // (the user continues to onboarding regardless), so it only logs a warning.
    sendEmailVerification(cred.user).catch((err: unknown) => {
      console.warn("sendEmailVerification failed", err);
    });
  }

  /**
   * Continue with Google — used for BOTH sign-in and first-time sign-up (Firebase
   * auto-creates the account for a new Google user; `onAuthStateChanged` then flows
   * them into the logged-in app with no prior profile/booking data, handled
   * gracefully downstream). Tries a popup first and falls back to a full-page
   * redirect when the browser blocks it. User-dismissed popups (closed/cancelled)
   * resolve quietly — they aren't failures. Anything genuinely unexpected is
   * re-thrown so the caller can surface it (and logged so it isn't swallowed).
   */
  async function signInWithGoogle() {
    // E2E seam (NOVA-21/J8): no real OAuth popup in headless tests — sign in the
    // deterministic stand-in (no-op when it is already the current user).
    if (IS_E2E) {
      e2eMarkSignedIn();
      setUser(E2E_USER);
      return;
    }
    if (!auth) throw new Error("Authentication is not configured (set VITE_FIREBASE_* env vars).");
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      // The browser blocked the popup → fall back to a full-page redirect.
      if (code === "auth/popup-blocked") {
        await signInWithRedirect(auth, provider);
        return;
      }
      // The user dismissed the popup themselves — not an error to report.
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
        return;
      }
      // Unexpected failure — log it (don't swallow silently) and let the caller show
      // the error state. The web app's error boundary is the console (see firebase.ts);
      // there is no in-browser Slack notifier.
      console.error("Google sign-in failed", err);
      throw err;
    }
  }

  async function signOut() {
    if (!auth) return;
    await firebaseSignOut(auth);
  }

  async function getIdToken(): Promise<string | null> {
    if (!user) return null;
    return user.getIdToken();
  }

  return (
    <AuthContext.Provider value={{ user, loading, signIn, signUp, signInWithGoogle, signOut, getIdToken }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
