import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { Routes, Route } from "react-router-dom";
import { renderWithProviders } from "../../test/render";

const mockUseQuery = vi.fn();
vi.mock("@tanstack/react-query", () => ({ useQuery: (o: unknown) => mockUseQuery(o) }));
vi.mock("../../lib/api", () => ({ api: { get: vi.fn() } }));
vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ user: null }) }));

import { CategoryPage, ThemePresetPage } from "../TaxonPage";

beforeEach(() => vi.clearAllMocks());

function renderPage() {
  return renderWithProviders(
    <Routes>
      <Route path="/browse/category/:slug" element={<CategoryPage />} />
    </Routes>,
    { route: "/browse/category/adventurous", lang: "en" }
  );
}

function renderThemePage(lang: "en" | "nl") {
  return renderWithProviders(
    <Routes>
      <Route path="/browse/theme/:slug" element={<ThemePresetPage />} />
    </Routes>,
    { route: "/browse/theme/midnight-jazz", lang }
  );
}

describe("Airbnb TaxonLayout", () => {
  it("renders hero image, description, tags, and the booking CTA — no venue name", () => {
    mockUseQuery.mockReturnValue({
      data: {
        category: "adventurous", activities: 14, priceBands: ["€€", "€€€€"],
        nameEn: "Adventurous", nameNl: "Avontuurlijk",
        descriptionEn: "Heart-racing evenings.", descriptionNl: "Spannende avonden.",
        tags: ["hands-on", "outdoorsy"], imageUrl: "https://cdn.example.com/a.png",
        seoTitleEn: "Adventurous date night", seoDescriptionEn: "Book it",
        ogImageUrl: null, noindex: false,
      },
      isLoading: false, isError: false, refetch: vi.fn(),
    });
    renderPage();
    expect(screen.getByText("Adventurous")).toBeInTheDocument();
    expect(screen.getByText("Heart-racing evenings.")).toBeInTheDocument();
    expect(screen.getByText("hands-on")).toBeInTheDocument();
    expect(screen.getByRole("img")).toHaveAttribute("src", "https://cdn.example.com/a.png");
    expect(screen.getByText(/Book this surprise/i)).toBeInTheDocument();
  });

  // Content-completeness gate (final-review fix): a taxon page is indexable only
  // when it has an admin-uploaded image AND a current-language description.
  // Backfilled rows default noindex=false in the DB but are thin — the page must
  // still force noindex client-side (Googlebot renders JS, per project architecture).
  it("emits index,follow when the page has an image and a current-language description", () => {
    mockUseQuery.mockReturnValue({
      data: {
        category: "adventurous", activities: 14, priceBands: ["€€", "€€€€"],
        nameEn: "Adventurous", nameNl: "Avontuurlijk",
        descriptionEn: "Heart-racing evenings.", descriptionNl: "Spannende avonden.",
        tags: ["hands-on", "outdoorsy"], imageUrl: "https://cdn.example.com/a.png",
        seoTitleEn: "Adventurous date night", seoDescriptionEn: "Book it",
        ogImageUrl: null, noindex: false,
      },
      isLoading: false, isError: false, refetch: vi.fn(),
    });
    renderPage();
    const robots = document.head.querySelector('meta[name="robots"]');
    expect(robots?.getAttribute("content")).toBe("index,follow");
  });

  it("emits noindex,follow for a thin backfilled page (noindex:false but no image)", () => {
    mockUseQuery.mockReturnValue({
      data: {
        category: "adventurous", activities: 14, priceBands: ["€€", "€€€€"],
        nameEn: "Adventurous", nameNl: "Avontuurlijk",
        descriptionEn: "Heart-racing evenings.", descriptionNl: "Spannende avonden.",
        tags: [], imageUrl: null,
        seoTitleEn: null, seoDescriptionEn: null,
        ogImageUrl: null, noindex: false,
      },
      isLoading: false, isError: false, refetch: vi.fn(),
    });
    renderPage();
    const robots = document.head.querySelector('meta[name="robots"]');
    expect(robots?.getAttribute("content")).toBe("noindex,follow");
  });

  it("emits noindex,follow for a thin backfilled page (has an image but no current-language description)", () => {
    mockUseQuery.mockReturnValue({
      data: {
        category: "adventurous", activities: 14, priceBands: ["€€", "€€€€"],
        nameEn: "Adventurous", nameNl: "Avontuurlijk",
        descriptionEn: "", descriptionNl: "",
        tags: [], imageUrl: "https://cdn.example.com/a.png",
        seoTitleEn: null, seoDescriptionEn: null,
        ogImageUrl: null, noindex: false,
      },
      isLoading: false, isError: false, refetch: vi.fn(),
    });
    renderPage();
    const robots = document.head.querySelector('meta[name="robots"]');
    expect(robots?.getAttribute("content")).toBe("noindex,follow");
  });
});

describe("ThemePresetPage bilingual name", () => {
  const baseData = {
    themeId: 1, slug: "midnight-jazz",
    name: "Middernacht Jazz", nameEn: "Midnight Jazz",
    description: "Sfeervolle avond.", descriptionNl: "Sfeervolle avond.", descriptionEn: "A moody evening.",
    themeTags: ["cozy"], hasActivity: true, hasRestaurant: true,
    imageUrl: "https://cdn.example.com/theme.png",
    seoTitleNl: null, seoTitleEn: null, seoDescriptionNl: null, seoDescriptionEn: null,
    ogImageUrl: null, noindex: false,
  };

  it("shows the NL name (the name column) when the UI language is NL", () => {
    mockUseQuery.mockReturnValue({ data: baseData, isLoading: false, isError: false, refetch: vi.fn() });
    renderThemePage("nl");
    expect(screen.getByText("Middernacht Jazz")).toBeInTheDocument();
  });

  it("shows the EN name when the UI language is EN", () => {
    mockUseQuery.mockReturnValue({ data: baseData, isLoading: false, isError: false, refetch: vi.fn() });
    renderThemePage("en");
    expect(screen.getByText("Midnight Jazz")).toBeInTheDocument();
  });

  it("falls back to the NL name when nameEn is empty", () => {
    mockUseQuery.mockReturnValue({
      data: { ...baseData, nameEn: null },
      isLoading: false, isError: false, refetch: vi.fn(),
    });
    renderThemePage("en");
    expect(screen.getByText("Middernacht Jazz")).toBeInTheDocument();
  });
});
