/* eslint-disable */
/**
 * Firebase Cloud Messaging service worker (NOVA-313, Phase 3).
 *
 * Handles BACKGROUND web push (app tab closed / not focused). Foreground messages
 * are handled in-app by onForegroundMessage() in src/lib/push.ts.
 *
 * firebase v11 is used in the app; this SW loads the matching compat build from
 * gstatic via importScripts. The service worker runs in its OWN worker context —
 * its CSP comes from this file's HTTP response headers, NOT the page's <meta> CSP
 * (which never governs workers). The static host serves this file with no CSP
 * header, so these gstatic imports are unrestricted regardless of the app CSP.
 *
 * The PUBLIC Firebase web config (no secrets) is passed on the registration URL
 * query string by push.ts — nothing is hardcoded and no build-time injection is
 * required.
 */
importScripts("https://www.gstatic.com/firebasejs/11.1.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/11.1.0/firebase-messaging-compat.js");

const config = new URL(self.location.href).searchParams;

firebase.initializeApp({
  apiKey: config.get("apiKey") || undefined,
  projectId: config.get("projectId") || undefined,
  messagingSenderId: config.get("messagingSenderId") || undefined,
  appId: config.get("appId") || undefined,
});

const messaging = firebase.messaging();

// Background message → OS notification. Title/body come from the FCM notification
// payload (or the data payload as a fallback); deep_link rides in data.
messaging.onBackgroundMessage((payload) => {
  const notification = payload.notification || {};
  const data = payload.data || {};
  const title = notification.title || data.title || "Novel";
  const body = notification.body || data.body || "";
  const deepLink = data.deep_link || "/";

  return self.registration.showNotification(title, {
    body,
    icon: "/brand/icon-512.png",
    badge: "/brand/favicon-48.png",
    tag: data.dedupe_key || undefined,
    data: { deep_link: deepLink },
  });
});

// Notification click → focus an existing tab (navigating it to the deep link) or
// open a fresh window at the deep link.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.deep_link) || "/";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ("focus" in client) {
            client.focus();
            if ("navigate" in client && target) {
              return client.navigate(target).catch(() => undefined);
            }
            return undefined;
          }
        }
        if (self.clients.openWindow) return self.clients.openWindow(target);
        return undefined;
      }),
  );
});
