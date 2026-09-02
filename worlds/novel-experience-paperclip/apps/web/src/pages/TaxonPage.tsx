/**
 * Public TAXON pages (operator 2026-07-08 — replace the per-vibe theme pages).
 *
 * Discovery mirrors the BOOKING vocabularies exactly, one page per bookable
 * pick:
 *   - /browse/category/:slug   — activity category (adventure, art, …)
 *   - /browse/food_type/:slug  — restaurant food type (italian, japanese, …)
 *   - /browse/theme/:slug      — themed_experiences PRESET (curated pairing)
 *
 * All reachable by anonymous visitors. Partner venues are NEVER shown (the
 * Novel secret/USP) — each page markets its slice of the catalog with
 * aggregate proof (counts, price bands) and mystery-safe copy. The single CTA
 * parks the pick in localStorage (`novel.pendingIntent`, kind + slug) and
 * routes guests to /signup, logged-in users straight to /book — where the pick
 * arrives prefilled (the custom-vs-theme mode picker stays the user's call).
 */
import React from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useAuth } from "../auth/AuthContext";
import { useSeo } from "../components/Seo";
import { setPendingIntent, type PendingIntentKind } from "../lib/pendingIntent";
import { taxonLabel } from "../lib/taxonLabel";
import { artForThemeTags } from "../lib/themeArt";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Chip } from "../components/ui/Chip";
import { QueryError } from "../components/ui/QueryError";
import { EmptyState } from "../components/ui/EmptyState";
import { ButtonLink } from "../components/ui/ButtonLink";
import { PageSkeleton } from "../components/ui/PageSkeleton";

/** Mirror of the API's taxon-slug guard. */
// Digits allowed since PR #74 ("halloween-2026") — keep in sync with the API's
// browse.ts slug guard and lib/pendingIntent.ts.
const SLUG_RE = /^[a-z][a-z0-9_-]{0,49}$/;

/** api.get throws `API <status>: <body>` — a 404 means "unknown taxon". */
const isNotFound = (err: unknown): boolean =>
  err instanceof Error && err.message.startsWith("API 404");

/** Admin-authored taxon content (Task 6) — shared across category/food-type/theme. */
interface TaxonContent {
  nameNl: string | null;
  nameEn: string | null;
  descriptionNl: string | null;
  descriptionEn: string | null;
  tags: string[];
  imageUrl: string | null;
  seoTitleNl: string | null;
  seoTitleEn: string | null;
  seoDescriptionNl: string | null;
  seoDescriptionEn: string | null;
  ogImageUrl: string | null;
  noindex: boolean;
}

interface CategoryStats extends TaxonContent {
  category: string;
  activities: number;
  priceBands: string[];
}

interface FoodTypeStats extends TaxonContent {
  foodType: string;
  restaurants: number;
  priceBands: string[];
}

interface PresetDetail extends TaxonContent {
  themeId: number;
  name: string;
  slug: string;
  description: string | null;
  themeTags: string[];
  hasActivity: boolean;
  hasRestaurant: boolean;
}

/** What the shared layout needs, whatever the taxon kind. */
interface TaxonView {
  title: string;
  chips: React.ReactNode;
  body: string;
  /** Hero image — theme art or the admin-uploaded taxon image. Never a venue photo. */
  art?: string | undefined;
  /** "What to expect" tags — admin-authored (category/food type) or the preset's theme tags. */
  tags: string[];
  showsPairIcons: boolean;
  /** Per-entity SEO override (Task 11) — falls back to the route default when null. */
  seo: { title: string | null; description: string | null; image: string | null; noindex: boolean };
}

export function CategoryPage() {
  const { t, i18n } = useTranslation();
  const { slug } = useParams<{ slug: string }>();
  const { data, isLoading, isError, error, refetch } = useQuery<CategoryStats>({
    queryKey: ["taxon-category", slug],
    queryFn: () => api.get<CategoryStats>(`/browse/category/${slug}`),
    enabled: !!slug && SLUG_RE.test(slug),
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
  const label = slug ? taxonLabel(t, "category", slug) : "";
  const lng = i18n.language.startsWith("nl") ? "nl" : "en";
  const localizedDesc = lng === "nl" ? data?.descriptionNl : data?.descriptionEn;
  const view: TaxonView | null = data
    ? {
        title: (lng === "nl" ? data.nameNl : data.nameEn) || label,
        chips: (
          <>
            <Chip>{t("themePage.statActivities", { count: data.activities })}</Chip>
            <PriceBandChip bands={data.priceBands} />
          </>
        ),
        body: (lng === "nl" ? data.descriptionNl : data.descriptionEn) ?? t("themePage.categoryBody", { label }),
        art: data.imageUrl ?? undefined,
        tags: data.tags ?? [],
        showsPairIcons: false,
        seo: {
          title: lng === "nl" ? data.seoTitleNl : data.seoTitleEn,
          description: lng === "nl" ? data.seoDescriptionNl : data.seoDescriptionEn,
          image: data.ogImageUrl ?? data.imageUrl,
          // Content-completeness gate (final-review fix): a page is indexable only
          // when it has an admin-uploaded image AND a current-language description.
          // Backfilled rows default noindex=false but are thin — keep them out of
          // the index regardless of the DB flag. A manual noindex:true always wins.
          noindex: Boolean(data.noindex) || !data.imageUrl || !(localizedDesc && localizedDesc.trim()),
        },
      }
    : null;
  return (
    <TaxonLayout
      kind="category"
      slug={slug}
      seoPath={`/browse/category/${slug ?? ""}`}
      state={{ isLoading, isError, error, refetch }}
      view={view}
    />
  );
}

export function FoodTypePage() {
  const { t, i18n } = useTranslation();
  const { slug } = useParams<{ slug: string }>();
  const { data, isLoading, isError, error, refetch } = useQuery<FoodTypeStats>({
    queryKey: ["taxon-food-type", slug],
    queryFn: () => api.get<FoodTypeStats>(`/browse/food_type/${slug}`),
    enabled: !!slug && SLUG_RE.test(slug),
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
  const label = slug ? taxonLabel(t, "food_type", slug) : "";
  const lng = i18n.language.startsWith("nl") ? "nl" : "en";
  const localizedDesc = lng === "nl" ? data?.descriptionNl : data?.descriptionEn;
  const view: TaxonView | null = data
    ? {
        title: (lng === "nl" ? data.nameNl : data.nameEn) || label,
        chips: (
          <>
            <Chip>{t("themePage.statRestaurants", { count: data.restaurants })}</Chip>
            <PriceBandChip bands={data.priceBands} />
          </>
        ),
        body: (lng === "nl" ? data.descriptionNl : data.descriptionEn) ?? t("themePage.cuisineBody", { label }),
        art: data.imageUrl ?? undefined,
        tags: data.tags ?? [],
        showsPairIcons: false,
        seo: {
          title: lng === "nl" ? data.seoTitleNl : data.seoTitleEn,
          description: lng === "nl" ? data.seoDescriptionNl : data.seoDescriptionEn,
          image: data.ogImageUrl ?? data.imageUrl,
          // Content-completeness gate (final-review fix) — see CategoryPage for rationale.
          noindex: Boolean(data.noindex) || !data.imageUrl || !(localizedDesc && localizedDesc.trim()),
        },
      }
    : null;
  return (
    <TaxonLayout
      kind="food_type"
      slug={slug}
      seoPath={`/browse/food_type/${slug ?? ""}`}
      state={{ isLoading, isError, error, refetch }}
      view={view}
    />
  );
}

export function ThemePresetPage() {
  const { t, i18n } = useTranslation();
  const { slug } = useParams<{ slug: string }>();
  const { data, isLoading, isError, error, refetch } = useQuery<PresetDetail>({
    queryKey: ["taxon-preset", slug],
    queryFn: () => api.get<PresetDetail>(`/browse/theme/${slug}`),
    enabled: !!slug && SLUG_RE.test(slug),
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
  const lng = i18n.language.startsWith("nl") ? "nl" : "en";
  const bodySrc = data ? (lng === "nl" ? data.descriptionNl : data.descriptionEn) : null;
  const view: TaxonView | null = data
    ? {
        title: lng === "nl" ? data.name : (data.nameEn || data.name),
        chips: <Chip>{t("themePage.presetIncludes")}</Chip>,
        // Admin-authored description drives the page when set; else the
        // generic mystery-safe copy (comm-flow theme CRUD 2026-07-11).
        body: bodySrc?.trim() ? bodySrc : t("themePage.presetBody", { name: data.name }),
        art: data.imageUrl ?? artForThemeTags(data.themeTags),
        tags: data.themeTags,
        showsPairIcons: true,
        seo: {
          title: lng === "nl" ? data.seoTitleNl : data.seoTitleEn,
          description: lng === "nl" ? data.seoDescriptionNl : data.seoDescriptionEn,
          image: data.ogImageUrl ?? data.imageUrl,
          // Content-completeness gate (final-review fix) — see CategoryPage for
          // rationale. bodySrc is already the current-language description.
          noindex: Boolean(data.noindex) || !data.imageUrl || !(bodySrc && bodySrc.trim()),
        },
      }
    : null;
  return (
    <TaxonLayout
      kind="theme"
      slug={slug}
      seoPath={`/browse/theme/${slug ?? ""}`}
      state={{ isLoading, isError, error, refetch }}
      view={view}
    />
  );
}

function PriceBandChip({ bands }: { bands: string[] }) {
  if (bands.length === 0) return null;
  return (
    <Chip>{bands.length > 1 ? `${bands[0]} – ${bands[bands.length - 1]}` : bands[0]}</Chip>
  );
}

function TaxonLayout({
  kind,
  slug,
  seoPath,
  state,
  view,
}: {
  kind: PendingIntentKind;
  slug: string | undefined;
  seoPath: string;
  state: { isLoading: boolean; isError: boolean; error?: unknown; refetch: () => void };
  view: TaxonView | null;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();

  useSeo("experienceDetail", seoPath, view?.seo ?? undefined);

  const validSlug = !!slug && SLUG_RE.test(slug);

  function addToBooking() {
    if (!validSlug) return;
    setPendingIntent({ kind, value: slug });
    // Guest → signup funnel (intent survives in localStorage, D2); user →
    // booking flow. The pick ALSO rides the URL (operator 2026-07-22) so a
    // refresh/share of /book keeps it preselected.
    const param = kind === "theme" ? "theme" : kind === "category" ? "category" : "food";
    navigate(user ? `/book?${param}=${encodeURIComponent(slug)}` : "/signup");
  }

  // Invalid slug and an API 404 (unknown taxon) render the same not-found state.
  if (!validSlug || (state.isError && isNotFound(state.error))) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-10">
        <EmptyState
          title={t("detail.notFoundTitle")}
          body={t("detail.notFoundBody")}
          data-testid="detail-not-found"
          action={
            <ButtonLink to="/browse" variant="secondary" size="sm">
              {t("detail.back")}
            </ButtonLink>
          }
        />
      </div>
    );
  }

  if (state.isLoading) return <PageSkeleton />;

  if (!view) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-10">
        <QueryError message={t("detail.error")} onRetry={() => state.refetch()} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-10" data-testid="experience-detail">
      {/* Back to browse */}
      <Link to="/browse" className="text-sm text-periwinkle underline">
        ← {t("taxonPage.back")}
      </Link>

      {/* Hero image — theme vibe art, or the admin-uploaded taxon image. Never a venue photo.
          Alt text is the taxon title itself (mystery-safe) rather than empty — this is
          meaningful content, not decoration, so it stays in the accessibility tree
          (an empty alt demotes the implicit role to "presentation"). */}
      {view.art && (
        <img
          src={view.art}
          alt={view.title}
          className="mt-3 h-56 w-full rounded-novel-lg object-cover"
        />
      )}

      {/* Taxon name + mystery kicker */}
      <div className="mt-4">
        <div className="text-xs font-semibold uppercase tracking-wide text-magenta">
          {t(`taxonPage.kicker.${kind}`)}
        </div>
        <h1 className="font-display text-3xl text-ink">{view.title}</h1>
      </div>

      {/* Aggregate proof — counts + price range, never a venue */}
      <div className="mt-3 flex flex-wrap items-center gap-2" data-testid="detail-chips">
        {view.chips}
      </div>

      {/* Two-column Airbnb-style listing: mystery-safe story + tags + sealed
          promise on the left, sticky booking rail on the right. */}
      <div className="mt-6 grid gap-6 md:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div>
          <p className="whitespace-pre-line text-ink">{view.body}</p>

          {view.tags.length > 0 && (
            <>
              <div className="mt-5 text-sm font-semibold text-ink-soft">
                {t("taxonPage.whatToExpect")}
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {view.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-novel bg-periwinkle/10 px-3 py-1 text-xs text-periwinkle"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </>
          )}

          {/* The sealed promise — never a venue name */}
          <Card variant="cream" className="mt-6" data-testid="theme-sealed-note">
            <div className="flex items-start gap-3">
              <span aria-hidden className="text-xl">
                🔒
              </span>
              <div>
                <div className="font-semibold text-ink">{t("taxonPage.sealedTitle")}</div>
                <p className="text-sm text-ink-soft">{t("taxonPage.sealedBody")}</p>
              </div>
            </div>
          </Card>
        </div>

        {/* Sticky booking rail — parks the pick and hands over to the booking
            flow, where the custom-vs-theme decision is made (mode picker). */}
        <div className="h-max rounded-novel-lg border border-cream-deep bg-white p-4 md:sticky md:top-6">
          <Button variant="primary" className="w-full" onClick={addToBooking} data-testid="detail-cta">
            {t("taxonPage.book")}
          </Button>
        </div>
      </div>
    </div>
  );
}
