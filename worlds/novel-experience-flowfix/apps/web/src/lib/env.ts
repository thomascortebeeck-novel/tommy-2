// Dev-startup guard for required Firebase env vars (NOVA-25).
// A missing/blank VITE_FIREBASE_API_KEY (or a bad one) makes Firebase auth init
// throw, React never mounts, and the page goes blank. Catch that misconfiguration
// loudly in DEV instead of letting it fail invisibly. See firebase.ts.

const REQUIRED_FIREBASE_KEYS = [
  "VITE_FIREBASE_API_KEY",
  "VITE_FIREBASE_PROJECT_ID",
] as const;

/**
 * Verifies that the required Firebase env vars are present (unless the Firebase
 * emulator is in use). In DEV, console.warn a grouped list of any missing keys.
 * Returns the list of missing keys so callers/tests can assert on it.
 */
export function checkEnv(): string[] {
  const useEmulator = import.meta.env.VITE_USE_FIREBASE_EMULATOR === "true";
  if (useEmulator) return [];

  const missing = REQUIRED_FIREBASE_KEYS.filter(
    (key) => !import.meta.env[key],
  );

  if (missing.length > 0 && import.meta.env.DEV) {
    console.group("[env] Missing required Firebase env vars");
    missing.forEach((key) => console.warn(key));
    console.warn(
      "Without these, Firebase auth init throws and the app renders a blank page. " +
        "Set them in apps/web/.env (see .env.example) or set VITE_USE_FIREBASE_EMULATOR=true.",
    );
    console.groupEnd();
  }

  return missing;
}
