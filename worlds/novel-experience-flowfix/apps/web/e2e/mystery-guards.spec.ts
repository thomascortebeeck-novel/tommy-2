import { test, expect, type Page } from "@playwright/test";
import {
  booking,
  BOOKING_ID,
  gotoLanding,
  seedBooking,
  setLanguage,
  stubApi,
  type Lang,
} from "./helpers";

const LANGS: Lang[] = ["nl", "en"];

/**
 * Deterministic guards for the redesigned "Mystery" landing + status surfaces
 * (NOVA-30). These are the invariants the pixel snapshots in `visual.spec.ts`
 * can't assert on their own — the mystery rule, the gradient-text fallback, and
 * the reduced-motion contract — encoded as computed-style/DOM checks so they run
 * in the standard E2E job with no committed baselines.
 */

const VENUE = { name: "Bar Burbure", address: "Burburestraat 6, Antwerpen" };

/** Parse a CSS color (rgb/rgba) into its alpha channel; 1 when opaque/unspecified. */
function alphaOf(color: string): number {
  const m = color.match(/rgba?\(([^)]+)\)/);
  if (!m) return 1;
  const parts = m[1].split(",").map((p) => parseFloat(p.trim()));
  return parts.length === 4 ? parts[3] : 1;
}

test.describe("mystery rule · venue stays hidden until day_of", () => {
  test.beforeEach(async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page);
  });

  // Statuses that precede the day-of reveal: even if the realtime projection were
  // to carry a venue early, the status page must never render its name/address.
  for (const status of ["queued", "matching", "approved", "contacting", "confirmed"]) {
    test(`venue is concealed at status=${status}`, async ({ page }) => {
      // Seed a venue on purpose — the lock must hold against leaked data, not just
      // against an absent field.
      await seedBooking(page, booking(status, { venue: VENUE }));
      await page.goto(`/bookings/${BOOKING_ID}`);
      await expect(page.getByRole("heading", { name: "Your booking" })).toBeVisible();

      await expect(page.getByText("Hidden until the day")).toBeVisible();
      await expect(page.getByText(VENUE.name)).toHaveCount(0);
      await expect(page.getByText(VENUE.address)).toHaveCount(0);
    });
  }

  test("day_of finally surfaces the venue (and only then)", async ({ page }) => {
    await seedBooking(page, booking("day_of", { venue: VENUE }));
    await page.goto(`/bookings/${BOOKING_ID}`);
    await expect(page.getByText(VENUE.name)).toBeVisible();
    await expect(page.getByText(VENUE.address)).toBeVisible();
    await expect(page.getByText("Hidden until the day")).toHaveCount(0);
  });
});

test.describe("gradient-clipped headline keyword keeps an accessible solid fill", () => {
  for (const lang of ["nl", "en"] as Lang[]) {
    test(`keyword text is opaque, not transparent (${lang})`, async ({ page }) => {
      await gotoLanding(page, lang);

      // The Mystery accent word is the GooeyText morph keyword; the accessible
      // pattern keeps `color` a solid fill. Assert the fill is never the
      // invisible `transparent`/alpha-0 trap.
      const keyword = page.locator("h1 .text-magenta-deep").first();
      await expect(keyword).toBeVisible();

      const color = await keyword.evaluate((el) => getComputedStyle(el).color);
      expect(alphaOf(color), `keyword color was ${color}`).toBeGreaterThan(0.99);
    });
  }
});

test.describe("prefers-reduced-motion disables hero + reveal animations", () => {
  // test.use({ reducedMotion: "reduce" }) does not reach matchMedia in this
  // setup (verified: no-preference still matches) — emulate per page instead.
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
  });

  test("hero keyword morph is static under reduced motion", async ({ page }) => {
    await gotoLanding(page, "en");
    // GooeyText renders its static single-word form under reduced motion:
    // a plain span, no aria-hidden morphing word stack in the h1.
    const h1 = page.locator("h1").first();
    await expect(h1.locator(".text-magenta-deep").first()).toBeVisible();
    await expect(h1.locator('[aria-hidden="true"]')).toHaveCount(0);
  });

  test("timeline reveal has no transition under reduced motion", async ({ page }) => {
    await reducedMotionStatus(page, "approved");
    // The MysteryTimeline un-blur uses `motion-safe:transition-*`; reduced motion
    // strips it, so the stop labels animate instantly (duration 0s).
    const label = page.locator('[data-testid="mystery-timeline"] ol li span span').first();
    const duration = await label.evaluate((el) => getComputedStyle(el).transitionDuration);
    expect(["0s", ""]).toContain(duration);
  });
});

test.describe("day-of reveal section (NOVA-38)", () => {
  const ACTIVITY_SLOT = {
    slotType: "activity",
    venueName: "The Escape Room",
    venueAddress: "Groenplaats 1, Antwerpen",
    arrivalTime: "19:00",
  };
  const RESTAURANT_SLOT = {
    slotType: "restaurant",
    venueName: "Bar Burbure",
    venueAddress: "Burburestraat 6, Antwerpen",
    arrivalTime: "21:00",
  };

  test("shows reveal section with venue names and directions links at day_of (EN)", async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page);
    await seedBooking(page, booking("day_of", { revealSlots: [ACTIVITY_SLOT, RESTAURANT_SLOT] }));
    await page.goto(`/bookings/${BOOKING_ID}`);
    await expect(page.getByRole("heading", { name: "Your booking" })).toBeVisible();

    const reveal = page.getByTestId("day-of-reveal");
    await expect(reveal).toBeVisible();

    // Both venue names must surface
    await expect(reveal.getByText("The Escape Room")).toBeVisible();
    await expect(reveal.getByText("Bar Burbure")).toBeVisible();

    // Both addresses must surface
    await expect(reveal.getByText("Groenplaats 1, Antwerpen")).toBeVisible();
    await expect(reveal.getByText("Burburestraat 6, Antwerpen")).toBeVisible();

    // Arrival times must be shown
    await expect(reveal.getByText(/19:00/)).toBeVisible();
    await expect(reveal.getByText(/21:00/)).toBeVisible();

    // Two "Get directions" links pointing at Google Maps
    const links = reveal.getByRole("link", { name: /Get directions/i });
    await expect(links).toHaveCount(2);
    const firstHref = await links.first().getAttribute("href");
    expect(firstHref).toContain("google.com/maps");
    expect(firstHref).toContain("The%20Escape%20Room");

    // Mystery rule: "Hidden until the day" must not appear at day_of
    await expect(page.getByText("Hidden until the day")).toHaveCount(0);
  });

  test("falls back to legacy venue field when no revealSlots", async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page);
    await seedBooking(page, booking("day_of", { venue: VENUE }));
    await page.goto(`/bookings/${BOOKING_ID}`);
    await expect(page.getByRole("heading", { name: "Your booking" })).toBeVisible();

    const reveal = page.getByTestId("day-of-reveal");
    await expect(reveal).toBeVisible();
    await expect(reveal.getByText(VENUE.name)).toBeVisible();
    await expect(reveal.getByText(VENUE.address)).toBeVisible();

    const link = reveal.getByRole("link", { name: /Get directions/i });
    await expect(link).toHaveCount(1);
  });

  test("reveal section is absent before day_of even when revealSlots present", async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page);
    // projectBooking strips revealSlots before day_of — but guard at render level too
    await seedBooking(page, booking("confirmed", { revealSlots: [ACTIVITY_SLOT] }));
    await page.goto(`/bookings/${BOOKING_ID}`);
    await expect(page.getByRole("heading", { name: "Your booking" })).toBeVisible();
    await expect(page.getByTestId("day-of-reveal")).toHaveCount(0);
    await expect(page.getByText("Hidden until the day")).toBeVisible();
  });

  test("reveal section renders correct NL copy at day_of", async ({ page }) => {
    await setLanguage(page, "nl");
    await stubApi(page);
    await seedBooking(page, booking("day_of", { revealSlots: [ACTIVITY_SLOT, RESTAURANT_SLOT] }));
    await page.goto(`/bookings/${BOOKING_ID}`);
    await expect(page.getByRole("heading", { name: "Jouw boeking" })).toBeVisible();

    const reveal = page.getByTestId("day-of-reveal");
    await expect(reveal).toBeVisible();
    await expect(reveal.getByText("Vanavond is het zover")).toBeVisible();
    await expect(reveal.getByText("Jullie activiteit")).toBeVisible();
    await expect(reveal.getByText("Jullie restaurant")).toBeVisible();
    await expect(reveal.getByText("The Escape Room")).toBeVisible();
    await expect(reveal.getByText("Bar Burbure")).toBeVisible();

    const links = reveal.getByRole("link", { name: /Routebeschrijving/i });
    await expect(links).toHaveCount(2);
  });

  test("reveal shows no arrival time when slot has none", async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page);
    const slotNoTime = { slotType: "activity", venueName: "Studio Marlow", venueAddress: "Nationalestraat 5, Antwerpen" };
    await seedBooking(page, booking("day_of", { revealSlots: [slotNoTime] }));
    await page.goto(`/bookings/${BOOKING_ID}`);
    await expect(page.getByTestId("day-of-reveal")).toBeVisible();
    await expect(page.getByText(/Arrive around/)).toHaveCount(0);
  });

  test("reveal section is empty / absent when no venue data at day_of", async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page);
    // day_of with neither revealSlots nor venue — DayOfRevealSection returns null
    await seedBooking(page, booking("day_of", { venue: null, revealSlots: null }));
    await page.goto(`/bookings/${BOOKING_ID}`);
    await expect(page.getByRole("heading", { name: "Your booking" })).toBeVisible();
    await expect(page.getByTestId("day-of-reveal")).toHaveCount(0);
  });
});

// ── NOVA-655: weather hint on booking status page ────────────────────────────

test.describe("weather hint (NOVA-655)", () => {
  test.beforeEach(async ({ page }) => {
    await stubApi(page);
  });

  test("shows rain hint during planning phases (EN)", async ({ page }) => {
    await setLanguage(page, "en");
    await seedBooking(page, booking("matching", { weatherHint: "rain" }));
    await page.goto(`/bookings/${BOOKING_ID}`);
    await expect(page.getByRole("heading", { name: "Your booking" })).toBeVisible();
    await expect(page.getByTestId("weather-hint")).toBeVisible();
    await expect(page.getByText("Looks like rain. We've got you covered inside.")).toBeVisible();
  });

  test("shows rain hint in NL", async ({ page }) => {
    await setLanguage(page, "nl");
    await seedBooking(page, booking("matching", { weatherHint: "rain" }));
    await page.goto(`/bookings/${BOOKING_ID}`);
    await expect(page.getByRole("heading", { name: "Jouw boeking" })).toBeVisible();
    await expect(page.getByText("Regen op komst. Wij zorgen dat jullie binnen zitten.")).toBeVisible();
  });

  test("shows cold hint during planning phases (EN)", async ({ page }) => {
    await setLanguage(page, "en");
    await seedBooking(page, booking("approved", { weatherHint: "cold" }));
    await page.goto(`/bookings/${BOOKING_ID}`);
    await expect(page.getByTestId("weather-hint")).toBeVisible();
    await expect(page.getByText("Cold evening ahead. We've found somewhere cosy.")).toBeVisible();
  });

  test("no weather hint when forecast is clear", async ({ page }) => {
    await setLanguage(page, "en");
    await seedBooking(page, booking("matching", { weatherHint: null }));
    await page.goto(`/bookings/${BOOKING_ID}`);
    await expect(page.getByRole("heading", { name: "Your booking" })).toBeVisible();
    await expect(page.getByTestId("weather-hint")).toHaveCount(0);
  });

  test("weather hint hidden at day_of (venue revealed, no need for hint)", async ({ page }) => {
    await setLanguage(page, "en");
    await seedBooking(
      page,
      booking("day_of", { weatherHint: "rain", venue: { name: "Studio A", address: "Antwerpen" } })
    );
    await page.goto(`/bookings/${BOOKING_ID}`);
    await expect(page.getByRole("heading", { name: "Your booking" })).toBeVisible();
    // The hint is only shown in planning phases (isPlanning), not at day_of.
    await expect(page.getByTestId("weather-hint")).toHaveCount(0);
  });
});

test.describe("slot model · only activity + restaurant (NOVA-3856)", () => {
  const BANNED_EN = ["Drinks", "Dessert", "Rides"];
  const BANNED_NL = ["Drankjes", "Dessert", "Vervoer"];

  for (const lang of LANGS) {
    // The dedicated "What's included" (#included) section was folded into the
    // #how / pricing sections, so the guard scans the whole landing page: no
    // banned slot-type tile may appear anywhere.
    test(`landing shows no banned slot-type tiles (${lang})`, async ({ page }) => {
      await gotoLanding(page, lang);
      await expect(page.locator("#how")).toBeVisible();
      const banned = lang === "en" ? BANNED_EN : BANNED_NL;
      for (const label of banned) {
        await expect(page.getByText(label, { exact: true })).toHaveCount(0);
      }
    });
  }

  test("booking slot kinds only offer Activity and Restaurant (EN)", async ({ page }) => {
    await setLanguage(page, "en");
    // /book is guarded — without the API stub the signed-in boot fetches hit a
    // dead origin and the page error-boundaries before the form renders.
    await stubApi(page);
    await page.goto("/book");
    await expect(page.getByRole("heading", { name: "Book your experience" })).toBeVisible();
    // 2026-07-08: the slot-type select became an icon radio pair — still only
    // the two canonical kinds, no Drinks/Dessert/Transport tiles. Scope to the
    // "Slot type" radiogroup: the slot card also hosts the CATEGORY radio rail
    // (Surprise me + categories), which raced into the old all-radios grep —
    // unmasked once this test got its API stub (taxonomy now renders in time).
    await expect(page.getByTestId("slot-kind-activity")).toBeVisible();
    await expect(page.getByTestId("slot-kind-restaurant")).toBeVisible();
    const kindLabels = await page
      .locator('[data-testid="slot-card"]')
      .first()
      .getByRole("radiogroup", { name: "Slot type" })
      .getByRole("radio")
      .allTextContents();
    expect(kindLabels.map((s) => s.trim())).toEqual(["Activity", "Restaurant"]);
  });
});

test.describe("timeline confirmed state · live dot appears at mobile + desktop", () => {
  const VIEWPORTS = [
    { name: "mobile", width: 390, height: 844 },
    { name: "desktop", width: 1440, height: 900 },
  ] as const;

  for (const vp of VIEWPORTS) {
    test(`live dot is visible and labelled at ${vp.name}`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await setLanguage(page, "en");
      await stubApi(page);
      await seedBooking(page, booking("confirmed"));
      await page.goto(`/bookings/${BOOKING_ID}`);
      await expect(page.getByRole("heading", { name: "Your booking" })).toBeVisible();

      // The live dot must be present: confirmed = both stops revealed + pulsing dot.
      const dot = page.getByTestId("timeline-live-dot");
      await expect(dot).toBeVisible();

      // Confirmed copy (not generic revealHint) must appear under the phone.
      await expect(
        page.getByText("Locked in. Your evening is ready")
      ).toBeVisible();

      // Neither stop should still show '?' — both are revealed at confirmed.
      // Scope to the timeline: the "novel?" brand mark also contains a '?'.
      await expect(page.getByTestId("mystery-timeline").getByText("?")).toHaveCount(0);
    });
  }

  test("live dot does NOT appear before confirmed state (matching)", async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page);
    await seedBooking(page, booking("matching"));
    await page.goto(`/bookings/${BOOKING_ID}`);
    await expect(page.getByRole("heading", { name: "Your booking" })).toBeVisible();

    await expect(page.getByTestId("timeline-live-dot")).toHaveCount(0);
  });

  test("live dot does NOT appear at day_of (uses allSet copy instead)", async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page);
    await seedBooking(page, booking("day_of"));
    await page.goto(`/bookings/${BOOKING_ID}`);
    await expect(page.getByRole("heading", { name: "Your booking" })).toBeVisible();

    await expect(page.getByTestId("timeline-live-dot")).toHaveCount(0);
    await expect(page.getByText("All set. Enjoy your evening!")).toBeVisible();
  });
});

/** Open the realtime status page in a known planning state for reveal checks. */
async function reducedMotionStatus(page: Page, status: string): Promise<void> {
  await setLanguage(page, "en");
  await stubApi(page);
  await seedBooking(page, booking(status));
  await page.goto(`/bookings/${BOOKING_ID}`);
  await expect(page.getByRole("heading", { name: "Your booking" })).toBeVisible();
}

test.describe("rationale chips · non-spoiling personalisation hints (NOVA-270)", () => {
  test("shows rationale chips when tags are present (EN)", async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page);
    await seedBooking(
      page,
      booking("approved", { rationaleTag: ["close-by", "fits-your-vibe", "dietary-matched"] })
    );
    await page.goto(`/bookings/${BOOKING_ID}`);
    await expect(page.getByRole("heading", { name: "Your booking" })).toBeVisible();

    const chips = page.getByTestId("rationale-chips");
    await expect(chips).toBeVisible();
    await expect(chips.getByText("Why this pick")).toBeVisible();
    await expect(chips.getByText("Close by")).toBeVisible();
    await expect(chips.getByText("Fits your taste")).toBeVisible();
    await expect(chips.getByText("Diet-safe")).toBeVisible();
  });

  test("shows rationale chips in Dutch (NL)", async ({ page }) => {
    await setLanguage(page, "nl");
    await stubApi(page);
    await seedBooking(
      page,
      booking("confirmed", { rationaleTag: ["close-by", "popular-pick"] })
    );
    await page.goto(`/bookings/${BOOKING_ID}`);
    await expect(page.getByRole("heading", { name: "Jouw boeking" })).toBeVisible();

    const chips = page.getByTestId("rationale-chips");
    await expect(chips).toBeVisible();
    await expect(chips.getByText("Waarom dit")).toBeVisible();
    await expect(chips.getByText("Dichtbij")).toBeVisible();
    await expect(chips.getByText("Erg geliefd")).toBeVisible();
  });

  test("rationale chips are absent when no tags present", async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page);
    // No rationaleTag field at all
    await seedBooking(page, booking("approved"));
    await page.goto(`/bookings/${BOOKING_ID}`);
    await expect(page.getByRole("heading", { name: "Your booking" })).toBeVisible();
    await expect(page.getByTestId("rationale-chips")).toHaveCount(0);
  });

  test("rationale chips are hidden at day_of (venue reveal takes priority)", async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page);
    await seedBooking(
      page,
      booking("day_of", {
        rationaleTag: ["close-by", "popular-pick"],
        revealSlots: [{ slotType: "activity", venueName: "Studio X", venueAddress: "Antwerpen" }],
      })
    );
    await page.goto(`/bookings/${BOOKING_ID}`);
    await expect(page.getByRole("heading", { name: "Your booking" })).toBeVisible();
    // Reveal section shows — chips do not
    await expect(page.getByTestId("day-of-reveal")).toBeVisible();
    await expect(page.getByTestId("rationale-chips")).toHaveCount(0);
  });

  test("chips do not reveal the venue name or address", async ({ page }) => {
    const VENUE = { name: "Bar Burbure", address: "Burburestraat 6" };
    await setLanguage(page, "en");
    await stubApi(page);
    await seedBooking(
      page,
      booking("approved", {
        rationaleTag: ["close-by", "popular-pick"],
        venue: VENUE,
      })
    );
    await page.goto(`/bookings/${BOOKING_ID}`);
    await expect(page.getByRole("heading", { name: "Your booking" })).toBeVisible();
    await expect(page.getByTestId("rationale-chips")).toBeVisible();
    // Mystery rule: venue name/address must not appear outside the day_of reveal
    await expect(page.getByText(VENUE.name)).toHaveCount(0);
    await expect(page.getByText(VENUE.address)).toHaveCount(0);
  });
});

// ── NOVA-659: overbooking guard — happy path (confirmed state UI) ─────────────
//
// The DB-level guard (booking_slots_active_entity_uniq partial unique index +
// atomic UPDATE WHERE status='contacting') lives entirely on the server; the UI
// sees only the confirmed booking that results from the single winning request.
// These tests verify the status page renders the "confirmed" state correctly
// after the guard has let exactly one request through.

test.describe("NOVA-659 overbooking guard · confirmed booking status page", () => {
  test.beforeEach(async ({ page }) => {
    await stubApi(page);
  });

  test("confirmed booking shows 'Locked in' copy and live dot (EN)", async ({ page }) => {
    await setLanguage(page, "en");
    await seedBooking(page, booking("confirmed"));
    await page.goto(`/bookings/${BOOKING_ID}`);
    await expect(page.getByRole("heading", { name: "Your booking" })).toBeVisible();

    // The live pulsing dot signals the booking is locked in — the single winner
    // of a concurrent confirm race produces exactly this state.
    await expect(page.getByTestId("timeline-live-dot")).toBeVisible();

    // Confirmed copy must appear; venue still hidden (mystery rule).
    await expect(page.getByText("Locked in. Your evening is ready")).toBeVisible();
    await expect(page.getByText("Hidden until the day")).toBeVisible();

    // No day-of reveal section — venue stays concealed until day_of.
    await expect(page.getByTestId("day-of-reveal")).toHaveCount(0);
  });

  test("confirmed booking shows 'Geregeld' copy and live dot (NL)", async ({ page }) => {
    await setLanguage(page, "nl");
    await seedBooking(page, booking("confirmed"));
    await page.goto(`/bookings/${BOOKING_ID}`);
    await expect(page.getByRole("heading", { name: "Jouw boeking" })).toBeVisible();

    await expect(page.getByTestId("timeline-live-dot")).toBeVisible();
    await expect(page.getByText("Geregeld. Jullie avond staat klaar")).toBeVisible();
    await expect(page.getByText("Verborgen tot de dag")).toBeVisible();
    await expect(page.getByTestId("day-of-reveal")).toHaveCount(0);
  });
});
