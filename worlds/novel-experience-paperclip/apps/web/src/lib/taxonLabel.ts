import type { TFunction } from "i18next";

/**
 * i18n label for a DB-driven taxon slug (activity category or restaurant food
 * type). Unknown slugs — added later by an admin — fall back to a humanized
 * version rather than a raw key, so the UI never breaks on vocabulary growth.
 */
export function taxonLabel(
  t: TFunction,
  kind: "category" | "food_type",
  slug: string
): string {
  const fallback = slug.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
  return kind === "category"
    ? t(`taxonomy.category_${slug}`, { defaultValue: fallback })
    : t(`taxonomy.food_${slug}`, { defaultValue: fallback });
}
