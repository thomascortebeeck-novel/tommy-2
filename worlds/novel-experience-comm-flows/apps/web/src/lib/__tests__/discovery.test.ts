/**
 * aggregateDiscovery — the taxon aggregation feeding every discovery surface
 * (landing, Home lanes, Browse sections). Uniqueness invariant: one summary
 * per category / food type / preset, never per venue.
 */
import { describe, it, expect } from "vitest";
import { aggregateDiscovery, type DiscoverySourceRow } from "../discovery";

const act = (categories: string[], tier = 2): DiscoverySourceRow => ({
  entityType: "activity",
  price_tier: tier,
  categories,
});
const rest = (food_types: string[], tier = 3): DiscoverySourceRow => ({
  entityType: "restaurant",
  price_tier: tier,
  food_types,
});
const preset = (theme_id: number, name: string, slug: string, tags: string[] = []): DiscoverySourceRow => ({
  entityType: "themed",
  price_tier: "themed",
  theme_id,
  name,
  slug,
  theme_tags: tags,
});

describe("aggregateDiscovery", () => {
  it("collapses venues into one summary per taxon (never per venue)", () => {
    const out = aggregateDiscovery([
      act(["adventure"]),
      act(["adventure", "outdoor"]),
      rest(["italian"]),
      rest(["italian", "vegan"]),
    ]);
    expect(out.categories.map((c) => c.slug)).toEqual(["adventure", "outdoor"]);
    expect(out.categories[0]).toMatchObject({ slug: "adventure", count: 2 });
    expect(out.foodTypes.map((f) => f.slug)).toEqual(["italian", "vegan"]);
    expect(out.foodTypes[0]).toMatchObject({ slug: "italian", count: 2 });
  });

  it("tracks the price spread per taxon", () => {
    const out = aggregateDiscovery([act(["art"], 1), act(["art"], 4)]);
    expect(out.categories[0]).toMatchObject({ minTier: 1, maxTier: 4 });
  });

  it("orders taxa by venue count, then alphabetically", () => {
    const out = aggregateDiscovery([
      act(["culture"]),
      act(["adventure"]),
      act(["adventure"]),
      act(["art"]),
    ]);
    expect(out.categories.map((c) => c.slug)).toEqual(["adventure", "art", "culture"]);
  });

  it("passes theme presets through with their marketing identity", () => {
    const out = aggregateDiscovery([
      preset(1, "Artist's Evening", "artists-evening", ["artsy"]),
      preset(2, "Riverside Adventure", "riverside-adventure", ["adventurous"]),
    ]);
    expect(out.presets).toEqual([
      { themeId: 1, name: "Artist's Evening", slug: "artists-evening", themeTags: ["artsy"] },
      { themeId: 2, name: "Riverside Adventure", slug: "riverside-adventure", themeTags: ["adventurous"] },
    ]);
  });

  it("activities never feed food types (and vice versa); malformed rows are skipped", () => {
    const out = aggregateDiscovery([
      act(["food"]),
      rest(["italian"]),
      { entityType: "themed", price_tier: "themed" }, // preset without identity
      { entityType: "activity", price_tier: 2 }, // no categories
    ]);
    expect(out.categories.map((c) => c.slug)).toEqual(["food"]);
    expect(out.foodTypes.map((f) => f.slug)).toEqual(["italian"]);
    expect(out.presets).toEqual([]);
  });

  it("returns empty lists for an empty catalog", () => {
    expect(aggregateDiscovery([])).toEqual({ categories: [], foodTypes: [], presets: [] });
  });
});
