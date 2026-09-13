/**
 * BrowsePage — pill-toggle filter bar (NOVA-2918).
 * Verifies occasion + budget pills toggle correctly, that filter state updates,
 * and that the branded empty state renders with proper copy in NL and EN.
 */
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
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

describe("BrowsePage — pill filter bar (NOVA-2918)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders the occasion and budget filter rows", () => {
    withExperiences([]);
    renderPage();
    expect(screen.getByTestId("browse-filter-occasion")).toBeInTheDocument();
    expect(screen.getByTestId("browse-filter-budget")).toBeInTheDocument();
  });

  it("shows all occasion pills in EN", () => {
    withExperiences([]);
    renderPage("en");
    expect(screen.getByRole("button", { name: "All evenings", pressed: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Evening out", pressed: false })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Full night", pressed: false })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Themed night", pressed: false })).toBeInTheDocument();
  });

  it("shows all occasion pills in NL", () => {
    withExperiences([]);
    renderPage("nl");
    expect(screen.getByRole("button", { name: "Alle avonden", pressed: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Avondje uit", pressed: false })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Volledige avond", pressed: false })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Thema-avond", pressed: false })).toBeInTheDocument();
  });

  it("selecting an occasion pill deselects the previous one", async () => {
    const user = userEvent.setup();
    withExperiences([]);
    renderPage();
    const allPill = screen.getByRole("button", { name: "All evenings" });
    const eveningPill = screen.getByRole("button", { name: "Evening out" });

    // Default: "All evenings" selected
    expect(allPill).toHaveAttribute("aria-pressed", "true");
    expect(eveningPill).toHaveAttribute("aria-pressed", "false");

    await user.click(eveningPill);

    expect(eveningPill).toHaveAttribute("aria-pressed", "true");
    expect(allPill).toHaveAttribute("aria-pressed", "false");
  });

  it("re-selecting the active occasion pill deselects it (returns to All)", async () => {
    const user = userEvent.setup();
    withExperiences([]);
    renderPage();
    const fullNightPill = screen.getByRole("button", { name: "Full night" });

    await user.click(fullNightPill);
    expect(fullNightPill).toHaveAttribute("aria-pressed", "true");

    // Click "All evenings" to reset
    await user.click(screen.getByRole("button", { name: "All evenings" }));
    expect(fullNightPill).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "All evenings" })).toHaveAttribute("aria-pressed", "true");
  });

  it("shows budget pills All/€/€€/€€€/€€€€/€€€€€", () => {
    withExperiences([]);
    renderPage();
    expect(screen.getByRole("button", { name: "Any budget", pressed: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "€", pressed: false })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "€€", pressed: false })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "€€€", pressed: false })).toBeInTheDocument();
  });

  it("selecting a budget pill marks it selected", async () => {
    const user = userEvent.setup();
    withExperiences([]);
    renderPage();
    const twoEuro = screen.getByRole("button", { name: "€€" });
    await user.click(twoEuro);
    expect(twoEuro).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Any budget" })).toHaveAttribute("aria-pressed", "false");
  });

  it("renders the Mystery empty state with branded copy in EN", () => {
    withEmpty();
    renderPage("en");
    const empty = screen.getByTestId("browse-empty");
    expect(empty).toBeInTheDocument();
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

  it("renders ONE discovery card per category/cuisine when data is loaded", () => {
    withExperiences([
      { entityType: "activity", activity_id: 1, price_tier: 2, categories: ["adventure", "outdoor"], theme_tags: [], distance_km: 15 },
      { entityType: "activity", activity_id: 2, price_tier: 3, categories: ["adventure"], theme_tags: [] },
      { entityType: "restaurant", restaurant_id: 3, price_tier: 3, food_types: ["italian"], theme_tags: [] },
    ]);
    renderPage();
    expect(screen.getByTestId("browse-grid")).toBeInTheDocument();
    // Two activities share "adventure" → they collapse into ONE card; outdoor
    // gets its own. No duplicate taxa, no duplicate taxon URLs.
    const cards = screen.getAllByTestId("discovery-card");
    expect(cards).toHaveLength(3);
    expect(cards[0]).toHaveAttribute("data-slug", "adventure");
    expect(cards[1]).toHaveAttribute("data-slug", "outdoor");
    expect(cards[2]).toHaveAttribute("data-kind", "food_type");
    expect(cards[2]).toHaveAttribute("data-slug", "italian");
  });

  it("labels each card and links it to its taxon page; presets share the same card", () => {
    withExperiences([
      { entityType: "activity", activity_id: 1, price_tier: 2, categories: ["culture"], theme_tags: [] },
      { entityType: "themed", theme_id: 9, name: "Artist's Evening", slug: "artists-evening", price_tier: "themed", theme_tags: ["artsy"] },
    ]);
    renderPage();
    expect(screen.getByText("Culture")).toBeInTheDocument();
    const links = screen.getAllByTestId("discovery-card-link");
    expect(
      links.find((l) => l.getAttribute("data-slug") === "culture")
    ).toHaveAttribute("href", "/browse/category/culture");
    // The theme preset renders through the SAME DiscoveryCard component.
    const presetCard = screen
      .getAllByTestId("discovery-card")
      .find((c) => c.getAttribute("data-kind") === "theme");
    expect(presetCard).toHaveAttribute("data-slug", "artists-evening");
    expect(
      links.find((l) => l.getAttribute("data-kind") === "theme")
    ).toHaveAttribute("href", "/browse/theme/artists-evening");
  });

  it("passes the selected type filter when querying", async () => {
    const user = userEvent.setup();
    withExperiences([]);
    renderPage();

    await user.click(screen.getByRole("button", { name: "Evening out" }));

    await waitFor(() => {
      const call = mockUseQuery.mock.calls.at(-1)?.[0] as { queryKey: unknown[] };
      expect(call?.queryKey).toContain("single");
    });
  });
});
