/**
 * Firebase Admin auth verifier (PRD §FR-AUTH, §11).
 * Initialises once; uses emulator when FIREBASE_AUTH_EMULATOR_HOST is set.
 */
import { initializeApp, getApps } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import type { VerifyToken } from "../app.js";

function initFirebase() {
  if (getApps().length === 0) {
    // ADC — no explicit credential needed when running on GCP / with GOOGLE_APPLICATION_CREDENTIALS
    initializeApp();
  }
}

/**
 * The initialized Admin Auth instance (NOVA-316).
 *
 * verifyIdToken only fetches public signing keys and needs NO IAM, but
 * generateEmailVerificationLink/getUser call Identity Toolkit and DO: the
 * runtime SA needs roles/firebaseauth.admin. Auth "working" is therefore not
 * evidence that these calls will — they 403 without the grant (infra/main.tf).
 */
export function getAdminAuth(): Auth {
  initFirebase();
  return getAuth();
}

export function makeFirebaseVerifyToken(): VerifyToken {
  const auth = getAdminAuth();
  return async (token: string) => {
    const decoded = await auth.verifyIdToken(token);
    return {
      uid: decoded.uid,
      email: decoded.email,
      name: decoded.name,
      emailVerified: decoded.email_verified,
    };
  };
}
