import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import { getAuth, connectAuthEmulator, type Auth } from "firebase/auth";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? "",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? "",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? "",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ?? "",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? "",
  appId: import.meta.env.VITE_FIREBASE_APP_ID ?? "",
};

export const useEmulator = import.meta.env.VITE_USE_FIREBASE_EMULATOR === "true";

// The emulator needs no real key, so it counts as "configured".
export const isFirebaseConfigured =
  useEmulator || Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

let app: FirebaseApp | null = null;
let auth: Auth | null = null;

// NOTE: only firebase/app + firebase/auth load eagerly — auth is genuinely
// root-level (AuthContext wraps the app). Firestore is used by exactly one
// lazy route (BookingStatusPage) and is dynamically imported there
// (useBookingStatus), keeping the vendor-firestore chunk off first paint.
if (isFirebaseConfigured) {
  app =
    getApps().length === 0 ? initializeApp(firebaseConfig) : (getApps()[0] as FirebaseApp);
  auth = getAuth(app);

  if (useEmulator) {
    try {
      connectAuthEmulator(auth, "http://localhost:9099", { disableWarnings: true });
    } catch {
      // already connected
    }
  }
} else {
  console.warn(
    "Firebase not configured: VITE_FIREBASE_API_KEY and VITE_FIREBASE_PROJECT_ID are missing. " +
      "Auth and Firestore are disabled; the app will still boot. " +
      "Set the VITE_FIREBASE_* env vars (or VITE_USE_FIREBASE_EMULATOR=true) to enable them.",
  );
}

export { auth };
export default app;
