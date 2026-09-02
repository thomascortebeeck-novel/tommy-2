/**
 * Message copy guards — docs/brand/VOICE-AND-TONE.md operator rules:
 * no em/en dashes in customer-facing copy, no raw YYYY-MM-DD dates, and
 * day-of messages carry a Google Maps directions link with the address.
 */
import { describe, expect, it } from "vitest";
import {
  TEMPLATES,
  renderTemplate,
  mapsDirectionsUrl,
  formatBookingDate,
  type TemplateParams,
} from "../templates.js";

const FULL: TemplateParams = {
  partnerName: "An",
  bookingDate: "2026-07-10",
  groupSize: 4,
  startTime: "18:30",
  activityName: "Keramiekstudio",
  restaurantName: "Brasserie Zuid",
  userName: "Thomas",
  bookingId: 53,
  activityAddress: "Kloosterstraat 1, 2000 Antwerpen",
  restaurantAddress: "Zuiderterras 2, 2000 Antwerpen",
  funFact: "Het gebouw dateert van 1562.",
  firstVenueName: "Keramiekstudio",
  firstVenueAddress: "Kloosterstraat 1, 2000 Antwerpen",
  secondVenueName: "Brasserie Zuid",
  nextVenueName: "Brasserie Zuid",
  nextVenueAddress: "Zuiderterras 2, 2000 Antwerpen",
  prevSlotType: "activity",
};

describe("voice guide operator rules", () => {
  it("no rendered template contains an em or en dash", () => {
    const variants: TemplateParams[] = [
      FULL,
      {},
      { ...FULL, prevSlotType: "restaurant", funFact: undefined },
    ];
    for (const t of TEMPLATES) {
      for (const params of variants) {
        expect(t.render(params), `${t.id} (${t.language})`).not.toMatch(/[—–]/);
      }
    }
  });

  it("no rendered template leaks a raw YYYY-MM-DD date", () => {
    for (const t of TEMPLATES) {
      expect(t.render(FULL), `${t.id} (${t.language})`).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    }
  });
});

describe("mapsDirectionsUrl", () => {
  it("builds a keyless Google Maps directions link with the address encoded", () => {
    expect(mapsDirectionsUrl("Kloosterstraat 1, 2000 Antwerpen")).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=Kloosterstraat%201%2C%202000%20Antwerpen",
    );
  });
});

describe("formatBookingDate", () => {
  it("formats ISO dates as human dates (nl/en, optional year)", () => {
    expect(formatBookingDate("2026-07-10", "nl")).toBe("vrijdag 10 juli");
    expect(formatBookingDate("2026-07-10", "en")).toBe("Friday 10 July");
    expect(formatBookingDate("2026-07-10", "nl", { year: true })).toBe("vrijdag 10 juli 2026");
  });

  it("passes non-ISO input through and falls back when missing", () => {
    expect(formatBookingDate("morgen", "nl")).toBe("morgen");
    expect(formatBookingDate(undefined, "nl")).toBe("nader te bepalen");
    expect(formatBookingDate(undefined, "en")).toBe("to be confirmed");
  });
});

describe("day-of copy", () => {
  it("reveal includes address + route link for the first venue only", () => {
    const body = renderTemplate("user_dayof_whatsapp", "nl", FULL);
    expect(body).toContain("Eerste stop: Keramiekstudio");
    expect(body).toContain("Adres: Kloosterstraat 1, 2000 Antwerpen");
    expect(body).toContain(
      "Route: https://www.google.com/maps/dir/?api=1&destination=Kloosterstraat",
    );
    expect(body).toContain("Daarna: Brasserie Zuid");
  });

  it("reveal omits the address block when no address is known", () => {
    const body = renderTemplate("user_dayof_whatsapp", "nl", {
      ...FULL,
      firstVenueAddress: undefined,
    });
    expect(body).not.toContain("Adres:");
    expect(body).not.toContain("Route:");
  });

  it("handover includes a route link to the next venue and keeps the fun fact", () => {
    const body = renderTemplate("user_dayof_post_activity", "nl", FULL);
    expect(body).toContain("Volgende stop: Brasserie Zuid.");
    expect(body).toContain(
      "Route: https://www.google.com/maps/dir/?api=1&destination=Zuiderterras",
    );
    expect(body).toContain("Het gebouw dateert van 1562.");
  });

  it("booking confirmed renders a human date, never ISO", () => {
    const body = renderTemplate("user_booking_confirmed", "nl", FULL);
    expect(body).toContain("vrijdag 10 juli");
    expect(body).not.toContain("2026-07-10");
  });
});
