import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getFirestore, type Firestore } from 'firebase/firestore';
import { getFunctions, type Functions } from 'firebase/functions';

// Firebase web config is PUBLIC BY DESIGN — these values identify the project
// to the SDK, they don't authenticate. The real secrets (HMAC_SECRET,
// IP_HASH_SALT) live server-side in Cloud Functions Secret Manager. Firestore
// access is gated by firestore.rules and the submitScore callable.
//
// We hardcode the prod values here so production builds work even without a
// .env.local on the CI runner. .env.local still wins locally if present
// (handy when pointing at an emulator or a fork).
const FALLBACK_CONFIG = {
  apiKey: 'AIzaSyCFhJRb1EVqgvG_S-AYJj8vz9ecaS-OsH4',
  authDomain: 'wolf-match-it-up.firebaseapp.com',
  projectId: 'wolf-match-it-up',
  storageBucket: 'wolf-match-it-up.firebasestorage.app',
  messagingSenderId: '613260926891',
  appId: '1:613260926891:web:796e2f8875d08ec5243cee',
};

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || FALLBACK_CONFIG.apiKey,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || FALLBACK_CONFIG.authDomain,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || FALLBACK_CONFIG.projectId,
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || FALLBACK_CONFIG.storageBucket,
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || FALLBACK_CONFIG.messagingSenderId,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || FALLBACK_CONFIG.appId,
};

const region = import.meta.env.VITE_FIREBASE_REGION || 'europe-west1';

let _app: FirebaseApp | null = null;
let _db: Firestore | null = null;
let _fns: Functions | null = null;

export function isFirebaseConfigured(): boolean {
  return Boolean(config.apiKey && config.projectId);
}

export function app(): FirebaseApp {
  if (!_app) {
    if (!isFirebaseConfigured()) {
      throw new Error('Firebase config missing.');
    }
    _app = initializeApp(config);
  }
  return _app;
}

export function db(): Firestore {
  if (!_db) _db = getFirestore(app());
  return _db;
}

export function fns(): Functions {
  if (!_fns) _fns = getFunctions(app(), region);
  return _fns;
}
