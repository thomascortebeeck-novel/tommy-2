/**
 * Taxon-level aggregation of the mystery-safe /browse rows (operator direction
 * 2026-07-08, superseding the per-vibe aggregation). Venue identity is sealed,
 * so per-venue cards carry no distinguishing information — the discovery units
 * are the BOOKING vocabularies instead:
 *   - activity CATEGORIES (activity_has_category slugs),
 *   - restaurant FOOD TYPES (restaurant_has_food_type slugs),
 *   - THEME PRESETS (themed_experiences rows — Novel's own curated pairings).
 * One card per taxon, summarising what hides underneath (how many venues, the
 * price spread) without ever identifying one. Uniqueness invariant: no two
 * cards share a slug or an href.
 */

/** The mystery-safe subset of a /browse row this aggregation consumes. */
export interface DiscoverySourceRow {
  entityType: "activity" | "restaurant" | "themed";
  price_tier: number | string;
  /** Activity rows: activity_has_category slugs. */
  categories?: string[];
  /** Restaurant rows: restaurant_has_food_type slugs. */
  food_types?: string[];
  /** Themed rows: the preset's own marketing identity. (theme_id tolerates a
   *  pg-bigint string — coerced during aggregation.) */
  theme_id?: number | string;
  name?: string;
  slug?: string;
  theme_tags?: string[];
  /** Themed rows: the preset's marketing image (never a venue photo). */
  image_url?: string | null;
}

/** The /browse `taxonomy` block: taxon slug → card image URL (generic stock). */
export interface DiscoveryTaxonomyImages {
  categoryImages?: Record<string, string>;
  foodTypeImages?: Record<string, string>;
}

export interface TaxonSummary {
  slug: string;
  /** Number of catalog venues carrying this taxon (a venue counts toward every
   *  taxon it has — an adventure+outdoor kayak strengthens both). */
  count: number;
  minTier: number;
  maxTier: number;
  /** Card art from the taxonomy tables — absent taxa fall back to the gradient. */
  imageUrl?: string;
}

export interface PresetSummary {
  themeId: number;
  name: string;
  slug: string;
  themeTags: string[];
  /** DB marketing image; null falls back to the bundled tag-keyed vibe art. */
  imageUrl: string | null;
}

export interface DiscoverySummary {
  categories: TaxonSummary[];
  foodTypes: TaxonSummary[];
  presets: PresetSummary[];
}

function addTaxon(map: Map<string, TaxonSummary>, slug: string, tier: number): void {
  const entry = map.get(slug) ?? { slug, count: 0, minTier: tier, maxTier: tier };
  entry.count += 1;
  entry.minTier = Math.min(entry.minTier, tier);
  entry.maxTier = Math.max(entry.maxTier, tier);
  map.set(slug, entry);
}

/** Sort: most venues first, then alphabetical — deterministic per result set. */
const byCountThenSlug = (a: TaxonSummary, b: TaxonSummary) =>
  b.count - a.count || a.slug.localeCompare(b.slug);

/**
 * Collapse /browse rows into the three taxon card lists. Taxa with zero rows
 * are naturally absent, so filtered browse results only surface what can
 * actually be booked. `taxonomyImages` (the /browse `taxonomy` block) joins
 * card art onto category/food-type summaries; omitting it keeps the gradient.
 */
export function aggregateDiscovery(
  rows: DiscoverySourceRow[],
  taxonomyImages?: DiscoveryTaxonomyImages
): DiscoverySummary {
  const categories = new Map<string, TaxonSummary>();
  const foodTypes = new Map<string, TaxonSummary>();
  const presets: PresetSummary[] = [];

  for (const row of rows) {
    if (row.entityType === "activity" && typeof row.price_tier === "number") {
      for (const slug of row.categories ?? []) addTaxon(categories, slug, row.price_tier);
    } else if (row.entityType === "restaurant" && typeof row.price_tier === "number") {
      for (const slug of row.food_types ?? []) addTaxon(foodTypes, slug, row.price_tier);
    } else if (row.entityType === "themed") {
      const themeId = Number(row.theme_id);
      if (Number.isFinite(themeId) && row.name && row.slug) {
        presets.push({
          themeId,
          name: row.name,
          slug: row.slug,
          themeTags: row.theme_tags ?? [],
          imageUrl: row.image_url ?? null,
        });
      }
    }
  }

  const withArt = (list: TaxonSummary[], images?: Record<string, string>) =>
    images
      ? list.map((t) => (images[t.slug] ? { ...t, imageUrl: images[t.slug] } : t))
      : list;

  return {
    categories: withArt([...categories.values()].sort(byCountThenSlug), taxonomyImages?.categoryImages),
    foodTypes: withArt([...foodTypes.values()].sort(byCountThenSlug), taxonomyImages?.foodTypeImages),
    presets,
  };
}
