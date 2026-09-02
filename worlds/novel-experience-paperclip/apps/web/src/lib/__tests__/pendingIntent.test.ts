/**
 * pendingIntent (J1/D2) — the localStorage handoff between a public taxon
 * page/card and the post-signup booking flow. Storage is untrusted: reads are
 * schema-guarded, expiry-checked, and self-cleaning on garbage.
 */
import { describe, it, expect, beforeEach } from "vitest";
import {
  PENDING_INTENT_KEY,
  PENDING_INTENT_MAX_AGE_MS,
  getPendingIntent,
  setPendingIntent,
  clearPendingIntent,
  consumePendingIntentTarget,
} from "../pendingIntent";

describe("pendingIntent", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("set → get roundtrips the intent and stamps savedAt", () => {
    setPendingIntent({ kind: "category", value: "adventure" });

    const intent = getPendingIntent();
    expect(intent).toMatchObject({ kind: "category", value: "adventure" });
    expect(Number.isNaN(Date.parse(intent!.savedAt))).toBe(false);
  });

  it("uses the novel.pendingIntent storage key", () => {
    setPendingIntent({ kind: "food_type", value: "italian" });
    expect(PENDING_INTENT_KEY).toBe("novel.pendingIntent");
    expect(localStorage.getItem("novel.pendingIntent")).not.toBeNull();
  });

  it("carries all three taxon kinds", () => {
    for (const [kind, value] of [
      ["category", "adventure"],
      ["food_type", "italian"],
      ["theme", "artists-evening"],
    ] as const) {
      setPendingIntent({ kind, value });
      expect(getPendingIntent()).toMatchObject({ kind, value });
    }
  });

  it("returns null when nothing is stored", () => {
    expect(getPendingIntent()).toBeNull();
  });

  it("clear removes the intent", () => {
    setPendingIntent({ kind: "theme", value: "artists-evening" });
    clearPendingIntent();
    expect(getPendingIntent()).toBeNull();
    expect(localStorage.getItem(PENDING_INTENT_KEY)).toBeNull();
  });

  it("ignores and removes malformed JSON", () => {
    localStorage.setItem(PENDING_INTENT_KEY, "{not json");
    expect(getPendingIntent()).toBeNull();
    expect(localStorage.getItem(PENDING_INTENT_KEY)).toBeNull();
  });

  it.each([
    ["unknown kind", { kind: "vibe", value: "artsy", savedAt: new Date().toISOString() }],
    ["bad slug (uppercase)", { kind: "category", value: "Adventure", savedAt: new Date().toISOString() }],
    ["bad slug (injection-ish)", { kind: "category", value: "a; DROP", savedAt: new Date().toISOString() }],
    ["legacy themeTag shape", { themeTag: "foodie", savedAt: new Date().toISOString() }],
    ["legacy mode shape", { mode: "theme", themeTag: "foodie", savedAt: new Date().toISOString() }],
    ["legacy bookingType shape", { themeTag: "foodie", bookingType: "single", savedAt: new Date().toISOString() }],
    ["missing savedAt", { kind: "category", value: "adventure" }],
    ["unparseable savedAt", { kind: "category", value: "adventure", savedAt: "not-a-date" }],
    ["numeric value", { kind: "category", value: 4, savedAt: new Date().toISOString() }],
  ])("ignores and removes a schema-invalid payload (%s)", (_label, payload) => {
    localStorage.setItem(PENDING_INTENT_KEY, JSON.stringify(payload));
    expect(getPendingIntent()).toBeNull();
    expect(localStorage.getItem(PENDING_INTENT_KEY)).toBeNull();
  });

  it("ignores and removes an intent older than 7 days", () => {
    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
    localStorage.setItem(
      PENDING_INTENT_KEY,
      JSON.stringify({ kind: "category", value: "art", savedAt: eightDaysAgo })
    );
    expect(getPendingIntent()).toBeNull();
    expect(localStorage.getItem(PENDING_INTENT_KEY)).toBeNull();
  });

  it("keeps an intent just inside the 7-day window", () => {
    const savedAt = new Date(Date.now() - (PENDING_INTENT_MAX_AGE_MS - 60_000)).toISOString();
    localStorage.setItem(
      PENDING_INTENT_KEY,
      JSON.stringify({ kind: "category", value: "art", savedAt })
    );
    expect(getPendingIntent()).toMatchObject({ kind: "category", value: "art" });
  });

  it("treats a future savedAt as invalid (clock tampering)", () => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    localStorage.setItem(
      PENDING_INTENT_KEY,
      JSON.stringify({ kind: "category", value: "art", savedAt: tomorrow })
    );
    expect(getPendingIntent()).toBeNull();
  });

  // ── J2 (spec D2): post-onboarding redirect target ──────────────────────────
  describe("consumePendingIntentTarget", () => {
    it("routes to /book with the intent and clears the key when an intent exists", () => {
      setPendingIntent({ kind: "theme", value: "riverside-adventure" });

      const target = consumePendingIntentTarget();
      expect(target.to).toBe("/book");
      expect(target.intent).toMatchObject({ kind: "theme", value: "riverside-adventure" });
      // Consumed: a second onboarding run must not re-apply the pick.
      expect(localStorage.getItem(PENDING_INTENT_KEY)).toBeNull();
    });

    it("routes to /home with no intent when nothing is stored", () => {
      expect(consumePendingIntentTarget()).toEqual({ to: "/home", intent: null });
    });

    it("routes to /home when only an expired intent is stored", () => {
      const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
      localStorage.setItem(
        PENDING_INTENT_KEY,
        JSON.stringify({ kind: "category", value: "art", savedAt: eightDaysAgo })
      );
      expect(consumePendingIntentTarget()).toEqual({ to: "/home", intent: null });
    });
  });
});
