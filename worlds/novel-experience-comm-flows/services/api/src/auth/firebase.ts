/**
 * Firebase Admin auth verifier (PRD §FR-AUTH, §11).
 * Initialises once; uses emulator when FIREBASE_AUTH_EMULATOR_HOST is set.
 */
import { initializeApp, getApps } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import type { VerifyToken } from "../app.js";

function initFirebase() {
  if (getApps().length === 0) {
    // ADC — no explicit credential needed when running on GCP / with GOOGLE_APPLICATION_CREDENTIALS
    initializeApp();
  }
}

export function makeFirebaseVerifyToken(): VerifyToken {
  initFirebase();
  const auth = getAuth();
  return async (token: string) => {
    const decoded = await auth.verifyIdToken(token);
    return { uid: decoded.uid, email: decoded.email, name: decoded.name };
  };
}
