/**
 * Web push (FCM) registration seam (NOVA-313, Phase 3).
 *
 * The Firebase messaging SDK (`firebase/messaging`) is DYNAMICALLY imported so it
 * stays off the first-paint bundle — mirroring the lazy Firestore pattern
 * (firestoreClient.ts / useBookingStatus). Background notifications are handled by
 * the service worker (`public/firebase-messaging-sw.js`); this module owns the
 * foreground: capability detection, permission, token registration
 * (`POST /me/push-subscriptions`), de-registration (`DELETE`), and an in-app
 * foreground-message handler.
 *
 * Every failure is wrapped: enable/disable never throw back into the caller (the
 * profile toggle stays responsive), routing anything unexpected through
 * notifyCritical so it is never silently swallowed.
 */
import app from "./firebase";
import { api } from "./api";
import { notifyCritical } from "./notify";

/** Same-origin FCM service worker. Public config is appended as a query string. */
const SW_PATH = "/firebase-messaging-sw.js";

/**
 * Build the SW registration URL, passing the PUBLIC Firebase web config on the
 * query string. The service worker reads these to `firebase.initializeApp(...)` —
 * no secrets, nothing hardcoded, and no build-time string injection needed. When
 * Firebase is unconfigured (tests, blank-boot) the query is omitted and the bare
 * `/firebase-messaging-sw.js` path is used.
 */
function serviceWorkerUrl(): string {
  const env = import.meta.env;
  const params = new URLSearchParams();
  if (env.VITE_FIREBASE_API_KEY) params.set("apiKey", env.VITE_FIREBASE_API_KEY);
  if (env.VITE_FIREBASE_PROJECT_ID) params.set("projectId", env.VITE_FIREBASE_PROJECT_ID);
  if (env.VITE_FIREBASE_MESSAGING_SENDER_ID)
    params.set("messagingSenderId", env.VITE_FIREBASE_MESSAGING_SENDER_ID);
  if (env.VITE_FIREBASE_APP_ID) params.set("appId", env.VITE_FIREBASE_APP_ID);
  const qs = params.toString();
  return qs ? `${SW_PATH}?${qs}` : SW_PATH;
}

/** The Web Push certificate (VAPID public key) from the Firebase console. */
function vapidKey(): string | undefined {
  return import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined;
}

/**
 * All four browser push APIs plus a secure context are required. Gated up front
 * so nothing (permission prompts, SW registration, Firebase init) fires in a
 * browser that cannot deliver web push.
 */
export function isPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    window.isSecureContext
  );
}

/**
 * Request permission and register this device's FCM token with the API.
 *
 * - `unsupported` — the browser lacks the push APIs, or Firebase is not configured.
 * - `denied` — the user declined the prompt, or registration failed (reported).
 * - `granted` — permission given, token minted and posted to the API.
 */
export async function enablePush(): Promise<"granted" | "denied" | "unsupported"> {
  if (!isPushSupported() || !app) return "unsupported";

  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return "denied";

    const registration = await navigator.serviceWorker.register(serviceWorkerUrl());

    const { getMessaging, getToken } = await import("firebase/messaging");
    const messaging = getMessaging(app);
    const token = await getToken(messaging, {
      vapidKey: vapidKey(),
      serviceWorkerRegistration: registration,
    });
    if (!token) return "denied";

    await api.post("/me/push-subscriptions", { token, userAgent: navigator.userAgent });
    return "granted";
  } catch (err) {
    // A blocked prompt, SW/registration failure, or FCM error — surface it, keep
    // the toggle honest by reporting "denied" rather than crashing the caller.
    notifyCritical("push.enable", err);
    return "denied";
  }
}

/**
 * Revoke this device: drop the local FCM token (best-effort) and tell the API to
 * revoke the server-side subscription. Passes the current token when known so the
 * API revokes only THIS device; falls back to a user-wide revoke otherwise.
 */
export async function disablePush(): Promise<void> {
  if (!isPushSupported() || !app) return;

  try {
    const { getMessaging, getToken, deleteToken } = await import("firebase/messaging");
    const messaging = getMessaging(app);

    let token: string | undefined;
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      token = await getToken(messaging, {
        vapidKey: vapidKey(),
        serviceWorkerRegistration: registration ?? undefined,
      });
    } catch {
      // Token could not be resolved — fall through to a user-wide revoke below.
    }

    // Best-effort: stop this device from receiving further pushes.
    await deleteToken(messaging).catch(() => undefined);

    await api.delete("/me/push-subscriptions", token ? { token } : undefined);
  } catch (err) {
    notifyCritical("push.disable", err);
  }
}

/**
 * Subscribe to foreground FCM messages (an in-app toast). Returns a synchronous
 * unsubscribe function that also cancels the pending async subscription, so a
 * fast unmount never leaks a listener. No-op (returns a no-op unsub) when push is
 * unsupported.
 */
export function onForegroundMessage(
  cb: (m: { title?: string; body?: string }) => void,
): () => void {
  if (!isPushSupported() || !app) return () => {};

  let unsubscribe: (() => void) | null = null;
  let cancelled = false;

  void (async () => {
    try {
      const { getMessaging, onMessage } = await import("firebase/messaging");
      const messaging = getMessaging(app);
      const off = onMessage(messaging, (payload) => {
        const notification = (payload as { notification?: { title?: string; body?: string } })
          .notification;
        cb({ title: notification?.title, body: notification?.body });
      });
      if (cancelled) off();
      else unsubscribe = off;
    } catch (err) {
      notifyCritical("push.onMessage", err);
    }
  })();

  return () => {
    cancelled = true;
    unsubscribe?.();
  };
}
