/**
 * HomePage — logged-in dashboard (operator 2026-07-22): upcoming hero with
 * countdown (suggestions when nothing planned), stats strip with the taste
 * archetype, past-experience memory cards, gift CTA. The three discovery
 * lanes moved to /browse and must NOT render here anymore.
 */
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderWithProviders } from "../../test/render";

const mocks = vi.hoisted(() => ({
  bookings: [] as unknown[],
  profile: undefined as unknown,
  taste: undefined as unknown,
  browse: undefined as unknown,
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: (opts: { queryKey?: unknown[] }) => {
    const key = opts.queryKey?.[0];
    if (key === "bookings")
      return { data: mocks.bookings, isLoading: false, isError: false, refetch: vi.fn() };
    if (key === "profile") return { data: mocks.profile, isLoading: false, isError: false };
    if (key === "taste-profile") return { data: mocks.taste, isLoading: false, isError: false };
    if (key === "browse-home")
      return { data: mocks.browse, isLoading: false, isError: false };
    return { data: undefined, isLoading: false, isError: false };
  },
}));
vi.mock("../../lib/api", () => ({ api: { get: vi.fn() } }));
vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ user: { uid: "u1" } }) }));

import { HomePage } from "../HomePage";

/** ISO date exactly `days` from today (local). */
function isoIn(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function renderPage(lang: "en" | "nl" = "en") {
  return renderWithProviders(<HomePage />, { lang });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.bookings = [];
  mocks.profile = { memberSince: "2026-05-10T00:00:00Z", tasteProfileDone: true, stats: { planned: 0, past: 2, venuesVisited: 3 } };
  mocks.taste = {
    axis_active_calm: 0.8,
    axis_handson_spectator: 0,
    axis_novelty_comfort: 0.6,
    axis_heady_sensory: 0,
    axis_lively_intimate: 0,
  };
  mocks.browse = { results: [] };
});

describe("HomePage — dashboard", () => {
  it("no longer renders the old discovery lanes", () => {
    renderPage();
    expect(screen.queryByTestId("home-lanes")).toBeNull();
    expect(screen.queryByTestId("lane-categories")).toBeNull();
  });

  it("shows the upcoming hero with a day countdown and hides suggestions", () => {
    mocks.bookings = [
      { id: 7, type: "multi", status: "confirmed", date: isoIn(5), groupSize: 2, rating: null },
    ];
    renderPage();
    const hero = screen.getByTestId("upcoming-hero");
    expect(hero).toHaveAttribute("href", "/bookings/7");
    expect(within(hero).getByTestId("hero-countdown")).toHaveTextContent("5");
    expect(screen.queryByTestId("home-suggestions")).toBeNull();
  });

  it("shows the suggestions lane when nothing is planned", () => {
    mocks.browse = {
      results: [
        { entityType: "activity", price_tier: 2, categories: ["adventure"], theme_tags: [] },
        { entityType: "themed", theme_id: 9, name: "Artist's Evening", slug: "artists-evening", price_tier: "themed", theme_tags: [] },
      ],
    };
    renderPage();
    const lane = screen.getByTestId("home-suggestions-lane");
    expect(within(lane).getAllByTestId("discovery-card").length).toBeGreaterThan(0);
  });

  it("stats strip: experiences, venues, archetype (active+novelty → Adventurer), member since", () => {
    renderPage();
    const stats = screen.getByTestId("home-stats");
    expect(stats).toHaveTextContent("2"); // experiences enjoyed
    expect(stats).toHaveTextContent("3"); // hidden spots
    expect(screen.getByTestId("archetype-tile")).toHaveTextContent("The Adventurer");
    expect(stats).toHaveTextContent(/May 2026/i);
  });

  it("shows the taste-quiz CTA tile when no taste profile exists", () => {
    mocks.taste = undefined;
    renderPage();
    expect(screen.getByTestId("archetype-cta")).toHaveAttribute("href", "/profile");
  });

  it("past cards link to the story page; rated shows stars, unrated shows the feedback chip", () => {
    mocks.bookings = [
      { id: 3, type: "themed", status: "completed", date: "2026-06-05", groupSize: 2, rating: 4, themeSlug: "halloween-2026", slots: [] },
      { id: 2, type: "single", status: "completed", date: "2026-05-01", groupSize: 2, rating: null, themeSlug: null, slots: [{ slotType: "restaurant", category: "italian" }] },
    ];
    renderPage();
    const cards = screen.getAllByTestId("past-card");
    expect(cards).toHaveLength(2);
    expect(within(cards[0]!).getByTestId("past-card-story")).toHaveAttribute("href", "/bookings/3/story");
    expect(cards[0]).toHaveTextContent("★★★★");
    expect(cards[1]).toHaveTextContent(/leave feedback/i);
    // "Verras me opnieuw" recreates the evening's shape via the /book deep links.
    expect(within(cards[0]!).getByTestId("past-card-rebook")).toHaveAttribute("href", "/book?theme=halloween-2026");
    expect(within(cards[1]!).getByTestId("past-card-rebook")).toHaveAttribute("href", "/book?food=italian");
  });

  it("hero counts down in hours+minutes inside 48h of the chosen start time", () => {
    const today = new Date();
    const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    mocks.bookings = [
      { id: 9, type: "single", status: "confirmed", date: iso, groupSize: 2, rating: null, startTimePref: "23:59", slots: [] },
    ];
    renderPage();
    // Started-or-not depends on wall clock; before 23:59 today this shows Xh Ym.
    const countdown = screen.getByTestId("hero-countdown");
    expect(countdown.textContent).toMatch(/\d+h \d+m|Today!/);
  });

  it("renders the gift CTA", () => {
    renderPage();
    expect(screen.getByTestId("home-gift-cta")).toHaveAttribute("href", "/gift");
  });
});
