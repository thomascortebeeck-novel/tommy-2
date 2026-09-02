import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { initializeFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);

// Firestore: use initializeFirestore (not getFirestore) so we can enable
// experimentalAutoDetectLongPolling. This is important for environments
// where the streaming channel (QUIC / WebChannel) is flaky — VPNs,
// corporate proxies, weak mobile networks — which would otherwise surface
// as ERR_QUIC_PROTOCOL_ERROR console errors even though Firebase recovers
// transparently. Long-polling fallback kicks in automatically when the
// streaming channel misbehaves.
export const firestore = initializeFirestore(app, {
  experimentalAutoDetectLongPolling: true,
});

export const storage = getStorage(app);
export default app;
