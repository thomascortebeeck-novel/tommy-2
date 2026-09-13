import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Web push (FCM) registration seam coverage (NOVA-313, Phase 3).
 *
 * `push.ts` dynamically imports `firebase/messaging` (kept off first paint like
 * Firestore), so the module is mocked wholesale. The browser push APIs
 * (`Notification`, `navigator.serviceWorker`, `PushManager`, `isSecureContext`)
 * are absent under jsdom, so each "supported" test opts them in explicitly and a
 * global teardown restores the unsupported baseline. `./firebase` (app),
 * `./api`, and `./notify` are mocked so no real network or Firebase init runs.
 */

vi.mock("../firebase", () => ({ default: { name: "[TEST-APP]" }, auth: null }));
vi.mock("../api", () => ({
  api: {
    post: vi.fn().mockResolvedValue({ ok: true }),
    delete: vi.fn().mockResolvedValue({ ok: true }),
  },
}));
vi.mock("../notify", () => ({ notifyCritical: vi.fn() }));
vi.mock("firebase/messaging", () => ({
  getMessaging: vi.fn(() => ({ __brand: "messaging" })),
  getToken: vi.fn(),
  deleteToken: vi.fn().mockResolvedValue(true),
  onMessage: vi.fn(() => vi.fn()),
}));

import { api } from "../api";
import * as messaging from "firebase/messaging";
import { isPushSupported, enablePush, disablePush, onForegroundMessage } from "../push";

const swRegistration = { scope: "/", active: null } as unknown as ServiceWorkerRegistration;
const requestPermission = vi.fn();
let serviceWorkerMock: { register: ReturnType<typeof vi.fn>; getRegistration: ReturnType<typeof vi.fn> };

/** Opt the jsdom environment into the four APIs `isPushSupported()` requires. */
function enableSupport(secure = true): void {
  serviceWorkerMock = {
    register: vi.fn().mockResolvedValue(swRegistration),
    getRegistration: vi.fn().mockResolvedValue(swRegistration),
  };
  Object.defineProperty(window, "isSecureContext", { configurable: true, value: secure });
  Object.defineProperty(window, "PushManager", { configurable: true, value: class PushManager {} });
  Object.defineProperty(window, "Notification", { configurable: true, value: { requestPermission } });
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: serviceWorkerMock });
}

/** Restore the unsupported baseline (jsdom ships none of these). */
function clearSupport(): void {
  delete (window as { PushManager?: unknown }).PushManager;
  delete (window as { Notification?: unknown }).Notification;
  delete (navigator as { serviceWorker?: unknown }).serviceWorker;
  Object.defineProperty(window, "isSecureContext", { configurable: true, value: false });
}

beforeEach(() => {
  vi.clearAllMocks();
  clearSupport();
});

afterEach(() => {
  vi.unstubAllEnvs();
  clearSupport();
});

describe("isPushSupported", () => {
  it("is false when the push APIs are absent", () => {
    expect(isPushSupported()).toBe(false);
  });

  it("is true when Notification + serviceWorker + PushManager exist in a secure context", () => {
    enableSupport(true);
    expect(isPushSupported()).toBe(true);
  });

  it("is false in a non-secure context even with the APIs present", () => {
    enableSupport(false);
    expect(isPushSupported()).toBe(false);
  });
});

describe("enablePush", () => {
  it("returns 'unsupported' and posts nothing when the APIs are absent", async () => {
    await expect(enablePush()).resolves.toBe("unsupported");
    expect(api.post).not.toHaveBeenCalled();
  });

  it("registers the SW, mints a token and posts it on granted permission", async () => {
    enableSupport();
    requestPermission.mockResolvedValue("granted");
    vi.mocked(messaging.getToken).mockResolvedValue("tok-123");
    vi.stubEnv("VITE_FIREBASE_VAPID_KEY", "vapid-xyz");

    await expect(enablePush()).resolves.toBe("granted");

    expect(serviceWorkerMock.register).toHaveBeenCalledWith(
      expect.stringContaining("/firebase-messaging-sw.js"),
    );
    expect(messaging.getToken).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ vapidKey: "vapid-xyz", serviceWorkerRegistration: swRegistration }),
    );
    expect(api.post).toHaveBeenCalledWith("/me/push-subscriptions", {
      token: "tok-123",
      userAgent: navigator.userAgent,
    });
  });

  it("returns 'denied' and posts nothing when the user declines", async () => {
    enableSupport();
    requestPermission.mockResolvedValue("denied");

    await expect(enablePush()).resolves.toBe("denied");
    expect(messaging.getToken).not.toHaveBeenCalled();
    expect(api.post).not.toHaveBeenCalled();
  });
});

describe("disablePush", () => {
  it("deletes the local token and calls the DELETE endpoint with the token", async () => {
    enableSupport();
    vi.mocked(messaging.getToken).mockResolvedValue("tok-abc");
    vi.stubEnv("VITE_FIREBASE_VAPID_KEY", "vapid-xyz");

    await disablePush();

    expect(messaging.deleteToken).toHaveBeenCalled();
    expect(api.delete).toHaveBeenCalledWith("/me/push-subscriptions", { token: "tok-abc" });
  });

  it("no-ops when push is unsupported", async () => {
    await disablePush();
    expect(api.delete).not.toHaveBeenCalled();
  });
});

describe("onForegroundMessage", () => {
  it("returns a callable no-op unsubscribe when unsupported", () => {
    const off = onForegroundMessage(() => {});
    expect(typeof off).toBe("function");
    expect(() => off()).not.toThrow();
  });

  it("forwards notification title/body from an onMessage payload", async () => {
    enableSupport();
    const received: Array<{ title?: string; body?: string }> = [];
    const off = onForegroundMessage((m) => received.push(m));

    await vi.waitFor(() => expect(messaging.onMessage).toHaveBeenCalled());
    const handler = vi.mocked(messaging.onMessage).mock.calls[0]![1] as (p: unknown) => void;
    handler({ notification: { title: "Hi", body: "There" } });

    expect(received).toEqual([{ title: "Hi", body: "There" }]);
    off();
  });
});
