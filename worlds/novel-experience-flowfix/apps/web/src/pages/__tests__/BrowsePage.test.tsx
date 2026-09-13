/**
 * BrowsePage — kind-chip filter rail + swim lanes (operator 2026-07-23).
 * Kind chips filter WITHIN lanes (themes count as both activity and restaurant);
 * the € budget chips are gone. Also covers the branded empty state in NL and EN.
 */
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../test/render";

// Mock useNavigate so the page doesn't blow up without a full router tree.
vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return { ...actual, useNavigate: () => vi.fn() };
});

// Mock useQuery so we can control what the page receives without a network.
const mockUseQuery = vi.fn();
vi.mock("@tanstack/react-query", () => ({
  useQuery: (opts: unknown) => mockUseQuery(opts),
}));

// DiscoveryCard's book CTA reads the auth state (guest → /signup); the unit
// suite renders without an AuthProvider, so stub a guest session.
vi.mock("../../auth/AuthContext", () => ({
  useAuth: () => ({ user: null }),
}));

vi.mock("../../lib/api", () => ({
  api: { get: vi.fn() },
}));

import { BrowsePage } from "../BrowsePage";

/** Stub useQuery to return a resolved experiences list.
 *  BrowsePage unpacks `data.results`, so wrap in the response envelope. */
function withExperiences(experiences: object[]) {
  mockUseQuery.mockReturnValue({
    data: { results: experiences },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  });
}

/** Stub useQuery to return the empty list. */
function withEmpty() {
  withExperiences([]);
}

/** Stub useQuery to return the loading state. */
function withLoading() {
  mockUseQuery.mockReturnValue({ data: undefined, isLoading: true, isError: false, refetch: vi.fn() });
}

function renderPage(lang: "en" | "nl" = "en") {
  return renderWithProviders(<BrowsePage />, { lang });
}

describe("BrowsePage — filter rail + swim lanes (operator 2026-07-22)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const ROWS = [
    { entityType: "activity", activity_id: 1, price_tier: 2, categories: ["adventure", "outdoor"], theme_tags: [] },
    { entityType: "activity", activity_id: 2, price_tier: 3, categories: ["adventure"], theme_tags: [] },
    { entityType: "restaurant", restaurant_id: 3, price_tier: 3, food_types: ["italian"], theme_tags: [] },
    { entityType: "themed", theme_id: 9, name: "Artist's Evening", slug: "artists-evening", price_tier: "themed", theme_tags: ["artsy"] },
  ];

  it("renders kind + city chips in one rail; occasion and budget filters are gone", () => {
    withExperiences([]);
    renderPage();
    expect(screen.getByTestId("browse-filter-kind")).toBeInTheDocument();
    expect(screen.getByTestId("browse-filter-city")).toBeInTheDocument();
    expect(screen.queryByTestId("browse-filter-budget")).toBeNull();
    expect(screen.queryByTestId("browse-filter-occasion")).toBeNull();
    expect(screen.queryByRole("button", { name: "All evenings" })).toBeNull();
  });

  it("shows the new title and NL chip labels (no 'avonden' copy)", () => {
    withExperiences([]);
    renderPage("nl");
    expect(screen.getByRole("heading", { name: "Zoek jouw favoriete ervaring" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Activiteiten", pressed: false })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Restaurants", pressed: false })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Thema's", pressed: false })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Antwerpen", pressed: true })).toBeInTheDocument();
  });

  it("kind chips are single-select and toggle off on re-click", async () => {
    const user = userEvent.setup();
    withExperiences([]);
    renderPage();
    const activities = screen.getByRole("button", { name: "Activities" });
    const restaurants = screen.getByRole("button", { name: "Restaurants" });
    await user.click(activities);
    expect(activities).toHaveAttribute("aria-pressed", "true");
    await user.click(restaurants);
    expect(restaurants).toHaveAttribute("aria-pressed", "true");
    expect(activities).toHaveAttribute("aria-pressed", "false");
    await user.click(restaurants);
    expect(restaurants).toHaveAttribute("aria-pressed", "false");
  });

  it("renders Populair + Nieuw + per-kind lanes; per-kind lanes keep ONE card per taxon", () => {
    withExperiences(ROWS);
    renderPage();
    // Populair ranks by hidden-venue count: adventure (2 venues) leads.
    const popular = within(screen.getByTestId("browse-lane-popular")).getAllByTestId("discovery-card");
    expect(popular[0]).toHaveAttribute("data-slug", "adventure");
    // Nieuw: newest themes first.
    expect(
      within(screen.getByTestId("browse-lane-new")).getAllByTestId("discovery-card")[0]
    ).toHaveAttribute("data-slug", "artists-evening");
    const cats = within(screen.getByTestId("browse-section-categories")).getAllByTestId("discovery-card");
    expect(cats).toHaveLength(2); // adventure dupes collapse; outdoor separate
    expect(within(screen.getByTestId("browse-section-cuisines")).getAllByTestId("discovery-card")).toHaveLength(1);
    expect(within(screen.getByTestId("browse-section-themes")).getAllByTestId("discovery-card")).toHaveLength(1);
  });

  it("the kind filter narrows lanes client-side; themes count as both kinds", async () => {
    const user = userEvent.setup();
    withExperiences(ROWS);
    renderPage();
    await user.click(screen.getByRole("button", { name: "Activities" }));
    expect(screen.getByTestId("browse-section-categories")).toBeInTheDocument();
    expect(screen.queryByTestId("browse-section-cuisines")).toBeNull();
    // Themed evenings contain an activity → they stay visible under Activities.
    expect(screen.getByTestId("browse-section-themes")).toBeInTheDocument();
    expect(screen.getByTestId("browse-lane-new")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Activities" })); // off
    await user.click(screen.getByRole("button", { name: "Restaurants" }));
    // …and they contain a restaurant → visible under Restaurants too.
    expect(screen.getByTestId("browse-section-themes")).toBeInTheDocument();
    expect(screen.queryByTestId("browse-section-categories")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Restaurants" })); // off
    await user.click(screen.getByRole("button", { name: "Themes" }));
    // Thema's chip narrows to themes ONLY.
    expect(screen.queryByTestId("browse-lane-popular")).toBeNull();
    expect(screen.getByTestId("browse-section-themes")).toBeInTheDocument();
    expect(screen.queryByTestId("browse-section-categories")).toBeNull();
    expect(screen.queryByTestId("browse-section-cuisines")).toBeNull();
  });

  it("renders the Mystery empty state with branded copy in EN", () => {
    withEmpty();
    renderPage("en");
    expect(screen.getByTestId("browse-empty")).toBeInTheDocument();
    expect(screen.getByText("Nothing lined up yet")).toBeInTheDocument();
    expect(screen.getByText(/check back Friday/i)).toBeInTheDocument();
  });

  it("renders the Mystery empty state in NL", () => {
    withEmpty();
    renderPage("nl");
    expect(screen.getByText("Nog niets gepland")).toBeInTheDocument();
    expect(screen.getByText(/kom vrijdag terug/i)).toBeInTheDocument();
  });

  it("shows the loading spinner while isLoading", () => {
    withLoading();
    renderPage();
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("labels each card and links it to its taxon page; presets share the same card", () => {
    withExperiences([
      { entityType: "activity", activity_id: 1, price_tier: 2, categories: ["culture"], theme_tags: [] },
      { entityType: "themed", theme_id: 9, name: "Artist's Evening", slug: "artists-evening", price_tier: "themed", theme_tags: ["artsy"] },
    ]);
    renderPage();
    // Cards may repeat across lanes (Populair + its kind lane) — first match wins.
    expect(screen.getAllByText("Culture").length).toBeGreaterThan(0);
    const links = screen.getAllByTestId("discovery-card-link");
    expect(
      links.find((l) => l.getAttribute("data-slug") === "culture")
    ).toHaveAttribute("href", "/browse/category/culture");
    const presetCard = screen
      .getAllByTestId("discovery-card")
      .find((c) => c.getAttribute("data-kind") === "theme");
    expect(presetCard).toHaveAttribute("data-slug", "artists-evening");
    expect(
      links.find((l) => l.getAttribute("data-kind") === "theme")
    ).toHaveAttribute("href", "/browse/theme/artists-evening");
  });
});
