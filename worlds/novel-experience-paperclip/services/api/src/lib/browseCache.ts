/**
 * In-process LRU cache for GET /browse venue data (NOVA-3863).
 * 200-entry capacity, 60 s TTL, keyed by {locale, budgetTier, type}.
 * Caches raw venue rows (activities, restaurants + food-types, themed) before
 * user-specific filtering. Call clearBrowseCache() on any venue mutation.
 *
 * Pagination is deliberately NOT part of the key: the SQL fetches the full
 * venue set and the route slices per request, so keying on cursor/limit made
 * every next page a guaranteed cache miss re-running the full venue scans.
 */
import { LRUCache } from "lru-cache";

export interface CachedActivity {
  activity_id: number;
  venue_key: string | null;
  name: string;
  address: string | null;
  lat: number;
  lng: number;
  price_tier: number;
  price_band: string | null;
  duration_min: number;
  indoor_outdoor: string | null;
  accessibility_flags: string[];
  theme_tags: string[];
  description_nl: string | null;
  description_en: string | null;
  image_blurhash: string | null;
  image_urls: { 400?: string; 800?: string; 1200?: string } | null;
  /** Batch-loaded activity categories (activity_has_category) — mystery-safe
   *  slugs, exposed in the projection to power category discovery cards. */
  categories: string[];
}

export interface CachedRestaurant {
  restaurant_id: number;
  venue_key: string | null;
  name: string;
  address: string | null;
  lat: number;
  lng: number;
  price_tier: number;
  price_band: string | null;
  theme_tags: string[];
  description_nl: string | null;
  description_en: string | null;
  image_blurhash: string | null;
  image_urls: { 400?: string; 800?: string; 1200?: string } | null;
  /** Batch-loaded food types — used for in-memory blocklist check, excluded from API response. */
  foodTypes: string[];
}

export interface CachedThemed {
  theme_id: number;
  name: string;
  slug: string;
  price_tier: string;
  theme_tags: string[];
  /** Novel's own theme marketing image (themed_experiences.image_url) — not a
   *  venue photo, safe to expose (already public on /browse/theme pages). */
  image_url: string | null;
}

export interface BrowseCacheEntry {
  activities: CachedActivity[];
  restaurants: CachedRestaurant[];
  themed: CachedThemed[];
  /** key → image_url for active activity_categories/food_types with an image.
   *  Generic stock imagery for discovery cards — never a venue photo. */
  categoryImages: Record<string, string>;
  foodTypeImages: Record<string, string>;
}

export const browseCache = new LRUCache<string, BrowseCacheEntry>({
  max: 200,
  ttl: 60_000,
});

/** Session-lifetime hit/miss counters for ratio logging on error paths. */
export const cacheStats = { hits: 0, misses: 0 };

export function makeBrowseCacheKey(
  budgetTier: number | undefined,
  type: string | undefined,
  locale: string,
): string {
  return JSON.stringify({ budgetTier: budgetTier ?? null, type: type ?? null, locale });
}

/** Evict all cached browse data. Call on any venue write mutation. */
export function clearBrowseCache(): void {
  browseCache.clear();
}
