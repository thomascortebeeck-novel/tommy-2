/**
 * The app's ONLY Firestore consumer surface. This module is loaded via a
 * dynamic import from useBookingStatus, so the Firestore SDK stays off the
 * first-paint bundle — while the STATIC named imports here keep the SDK
 * tree-shakeable inside the lazy vendor-firestore chunk (a bare dynamic
 * `import("firebase/firestore")` would pull the whole namespace).
 */
import {
  getFirestore,
  doc,
  onSnapshot,
  connectFirestoreEmulator,
  type Firestore,
  type DocumentSnapshot,
} from "firebase/firestore";
import app, { isFirebaseConfigured, useEmulator } from "./firebase";

let db: Firestore | null | undefined;

function resolveDb(): Firestore | null {
  if (db === undefined) {
    if (!isFirebaseConfigured || !app) {
      db = null;
    } else {
      db = getFirestore(app);
      if (useEmulator) {
        try {
          connectFirestoreEmulator(db, "localhost", 8080);
        } catch {
          // already connected
        }
      }
    }
  }
  return db;
}

/**
 * Subscribe to a booking document. Returns the unsubscribe function, or null
 * when Firestore is not configured (caller degrades gracefully).
 */
export function subscribeBooking(
  id: string,
  onData: (snap: DocumentSnapshot) => void,
  onError: () => void,
): (() => void) | null {
  const database = resolveDb();
  if (!database) return null;
  return onSnapshot(doc(database, "bookings", id), onData, onError);
}
