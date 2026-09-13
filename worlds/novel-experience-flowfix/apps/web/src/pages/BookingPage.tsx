import React, { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { getAttribution } from "../lib/attribution";
import { IS_E2E } from "../lib/e2e";
import { clearPendingIntent, getPendingIntent, type PendingIntent } from "../lib/pendingIntent";
import { artForThemeTags } from "../lib/themeArt";
import { taxonLabel } from "../lib/taxonLabel";
import { useSeo } from "../components/Seo";
import { Button } from "../components/ui/Button";
import { Sparkle } from "../components/ui/Sparkle";
import { Skeleton } from "../components/ui/Skeleton";
import { AddressAutocomplete, type AddressValue } from "../components/ui/AddressAutocomplete";
import { SlotKindIcon, SparkIcon, TicketIcon, ForkIcon } from "../components/ui/icons";
import { focusRing } from "../components/ui/styles";
import type { AudienceType, BookingCreate, SlotType, TravelMode, StartTimePref } from "@novel/shared";
import { MIN_LEAD_DAYS, StartTimePref as StartTimePrefEnum, telemetry } from "@novel/shared";

/**
 * Booking flow (reworked 2026-07-08 — custom-vs-theme model):
 *   1. Pick HOW to build the evening: a CUSTOM evening (1–2 slots, each an
 *      activity or restaurant steered by an optional category) or a THEME
 *      night (a preset evening: activity + restaurant curated to a theme).
 *      Shown as two illustrated cards; a redirect from browse preselects one.
 *   2. Fill the evening details (group, budget, date, …) and submit.
 *
 * Mystery is preserved throughout: a category narrows the surprise, it never
 * names a venue. "Surprise me" (no category) is the default for every slot.
 */

function getFriSatMin(): string {
  const now = new Date();
  const target = new Date(now);
  target.setDate(now.getDate() + MIN_LEAD_DAYS);
  // advance to next Fri or Sat
  while (target.getDay() !== 5 && target.getDay() !== 6) {
    target.setDate(target.getDate() + 1);
  }
  return target.toISOString().slice(0, 10);
}

function isValidDate(date: string): boolean {
  if (!date) return false;
  const d = new Date(date);
  const day = d.getDay();
  return day === 5 || day === 6;
}

/** Map a failed booking POST to a specific, actionable message. The API throws
 *  `API <status>: <json>` (see lib/api), so the server's error code is in the
 *  message — surface WHY (lead time / weekday / slot full / terms) instead of
 *  a generic "something went wrong". */
function bookingErrorKey(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  if (msg.includes('"terms_not_accepted"')) return "book.errorTerms";
  if (msg.includes('"lead_time"')) return "book.errorLeadTime";
  if (msg.includes('"weekday"')) return "book.errorWeekday";
  if (msg.includes('"theme_not_found"')) return "book.errorTheme";
  if (msg.includes('"slot_full"') || msg.includes("API 409")) return "book.errorSlotFull";
  if (msg.includes('"validation"')) return "book.errorValidation";
  return "book.error";
}

const isTermsError = (err: unknown): boolean =>
  err instanceof Error && err.message.includes('"terms_not_accepted"');

/** Mirrors the extended GET /browse/taxonomy response (booking vocabularies). */
interface TaxonomyResponse {
  activityCategories: string[];
  foodTypes: string[];
  /** key → card image (generic stock, mystery-safe). Absent slugs fall back
   *  to the gradient. */
  categoryImages?: Record<string, string>;
  foodTypeImages?: Record<string, string>;
  themedExperiences: Array<{
    theme_id: number;
    name: string;
    slug: string;
    theme_tags: string[];
    image_url?: string | null;
  }>;
}

type BookingMode = "custom" | "theme";

/** Sentinel themeId for the "Verras me" theme card — a real preset is chosen
 *  client-side at submit (mystery preserved), so the guest never sees which. */
const SURPRISE_THEME = -1;

/** A custom slot under edit. `category` "" = surprise me. */
interface SlotDraft {
  slotType: SlotType;
  category: string;
}

const otherKind = (k: SlotType): SlotType => (k === "activity" ? "restaurant" : "activity");

/** Seed the custom-slot draft from a taxon-page intent (or the default):
 *  a category pick seeds one ACTIVITY slot with that category; a food-type
 *  pick seeds one RESTAURANT slot with that cuisine; anything else starts as
 *  one activity slot on "surprise me". */
function slotsFromIntent(intent: PendingIntent | null): SlotDraft[] {
  if (intent?.kind === "category") return [{ slotType: "activity", category: intent.value }];
  if (intent?.kind === "food_type") return [{ slotType: "restaurant", category: intent.value }];
  return [{ slotType: "activity", category: "" }];
}

const CARD_GRADIENT = "linear-gradient(120deg,#7c3aed,#a855f7 55%,#ec4899)";

/**
 * One selectable image card — the shared unit for the booking pickers (mode,
 * category/cuisine, theme), styled to match the home DiscoveryCard: an image
 * with a top-left kind badge, a title, and an optional hint. `radio` semantics
 * so a grid reads as a single-choice group. No image → the Mystery gradient
 * (used by every "Verras me" card). Never a venue photo.
 */
function SelectableCard(props: {
  selected: boolean;
  onClick: () => void;
  image?: string | null;
  badge: React.ReactNode;
  title: string;
  hint?: React.ReactNode;
  testId?: string;
  dataValue?: string | number;
  dataThemeId?: number;
  ariaLabel: string;
  /** Layout override — the rails pin a fixed width so every card matches. */
  className?: string;
}) {
  const { selected, onClick, image, badge, title, hint, testId, dataValue, dataThemeId, ariaLabel, className } = props;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={ariaLabel}
      onClick={onClick}
      data-testid={testId}
      {...(dataValue !== undefined ? { "data-value": String(dataValue) } : {})}
      {...(dataThemeId !== undefined ? { "data-theme-id": dataThemeId } : {})}
      className={[
        "text-left rounded-novel-lg overflow-hidden bg-white transition-all",
        "shadow-novel motion-safe:hover:-translate-y-0.5",
        selected ? "ring-2 ring-magenta" : "ring-1 ring-cream-deep",
        focusRing,
        className ?? "",
      ].join(" ")}
    >
      <div className="relative h-24 bg-cream-deep overflow-hidden">
        {image ? (
          <img src={image} alt="" aria-hidden="true" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
        ) : (
          <div aria-hidden="true" className="absolute inset-0" style={{ background: CARD_GRADIENT }} />
        )}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1.5 left-1.5 inline-flex items-center gap-1 rounded-full bg-white/85 backdrop-blur-sm px-1.5 py-1 text-magenta-deep shadow-sm"
        >
          {badge}
        </span>
        {selected && (
          <span className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-magenta text-white text-[10px]" aria-hidden="true">
            ✓
          </span>
        )}
      </div>
      <div className="px-2.5 py-2 space-y-0.5">
        <span className="block font-display font-bold text-ink text-xs leading-tight line-clamp-2">{title}</span>
        {hint && <span className="flex items-center gap-1 font-hand text-[11px] text-ink-soft leading-snug">{hint}</span>}
      </div>
    </button>
  );
}

/** Uniform card size inside the horizontal rails — categories, cuisines and
 *  themes all render identical tiles (operator 2026-07-22: theme cards looked
 *  squat next to the category grid). */
const RAIL_CARD = "w-40 flex-none snap-start";

/**
 * Search box + horizontal snap rail for a card radiogroup. The lead card
 * ("Verras me") is pinned outside the filter so the default pick never
 * disappears; the scrollbar is hidden (matches the home swim-lanes).
 */
function SearchableCardRail({
  ariaLabel,
  railTestId,
  searchTestId,
  lead,
  items,
}: {
  ariaLabel: string;
  railTestId?: string;
  searchTestId?: string;
  lead: React.ReactNode;
  /** label drives the search match; node is the rendered card. */
  items: Array<{ key: string | number; label: string; node: React.ReactNode }>;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = q ? items.filter((i) => i.label.toLowerCase().includes(q)) : items;
  return (
    <div className="space-y-2">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t("book.searchPlaceholder")}
        aria-label={t("book.searchPlaceholder")}
        data-testid={searchTestId}
        className="form-input h-9 text-sm"
      />
      <div
        role="radiogroup"
        aria-label={ariaLabel}
        data-testid={railTestId}
        className="flex gap-2 overflow-x-auto no-scrollbar snap-x pb-1"
      >
        {lead}
        {shown.map((i) => (
          <React.Fragment key={i.key}>{i.node}</React.Fragment>
        ))}
        {q !== "" && shown.length === 0 && (
          <p className="self-center whitespace-nowrap px-2 font-hand text-sm text-ink-soft">
            {t("book.searchNoResults")}
          </p>
        )}
      </div>
    </div>
  );
}

export function BookingPage() {
  const { t, i18n } = useTranslation();
  useSeo("book");
  const navigate = useNavigate();
  const location = useLocation();

  // J2 (spec D2): a browse pick arrives either via router state (the
  // post-onboarding handoff) or straight from localStorage (a logged-in user
  // sent here by a theme page/card). The initializer must stay a PURE read:
  // StrictMode double-invokes it, so clearing storage here destroys the intent
  // before the render that React keeps gets to read it (the second invocation
  // would see empty storage). The consume happens in the mount effect below.
  const [intent] = useState<PendingIntent | null>(() => {
    const fromState = (location.state as { intent?: PendingIntent } | null)?.intent ?? null;
    // URL params carry the pick across refreshes/shares/auth hops (operator
    // 2026-07-22): /book?theme=<slug> | ?category=<slug> | ?food=<slug>.
    const params = new URLSearchParams(location.search);
    const savedAt = new Date().toISOString();
    const fromQuery: PendingIntent | null = params.get("theme")
      ? { kind: "theme", value: params.get("theme")!, savedAt }
      : params.get("category")
        ? { kind: "category", value: params.get("category")!, savedAt }
        : params.get("food")
          ? { kind: "food_type", value: params.get("food")!, savedAt }
          : null;
    return fromState ?? fromQuery ?? getPendingIntent();
  });

  // Consume the stored key after mount (idempotent — StrictMode runs effects
  // twice) so a later, unrelated visit starts clean.
  useEffect(() => {
    clearPendingIntent();
  }, []);

  // Booking vocabularies (activity categories, food types, theme presets).
  const { data: taxonomy } = useQuery<TaxonomyResponse>({
    queryKey: ["booking-taxonomy"],
    queryFn: () => api.get<TaxonomyResponse>("/browse/taxonomy"),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const presets = taxonomy?.themedExperiences ?? [];

  // The custom-vs-theme decision is made HERE, in the mode picker. A taxon
  // intent only PREFILLS it: arriving from a preset page opens theme mode
  // with that preset; category/food-type pages seed a custom slot. Fully
  // changeable either way.
  // G4 (2026-07-23): voucher-redemption deep link — /book?type=single|multi|themed
  // preselects the gifted product's shape (read once at mount; a taxon intent
  // still wins because it is more specific).
  const [giftType] = useState(() => {
    const t = new URLSearchParams(window.location.search).get("type");
    return t === "single" || t === "multi" || t === "themed" ? t : null;
  });
  const [mode, setMode] = useState<BookingMode>(
    intent?.kind === "theme" || (giftType === "themed" && !intent) ? "theme" : "custom",
  );
  const [slots, setSlots] = useState<SlotDraft[]>(() => {
    if (!intent && giftType === "multi") {
      return [
        { slotType: "activity", category: "" },
        { slotType: "restaurant", category: "" },
      ];
    }
    return slotsFromIntent(intent);
  });
  const [themeId, setThemeId] = useState<number | null>(null);
  const [themeError, setThemeError] = useState(false);

  const [groupSize, setGroupSize] = useState(2);
  // What the number field DISPLAYS — may be transiently empty while typing;
  // groupSize itself always holds the last valid, clamped value.
  const [groupSizeDraft, setGroupSizeDraft] = useState("2");
  const [audienceType, setAudienceType] = useState<AudienceType>("couple");
  const [budgetTier, setBudgetTier] = useState(2);
  const [date, setDate] = useState(getFriSatMin());
  const [startTimePref, setStartTimePref] = useState<StartTimePref>("19:00");
  const [travelMode, setTravelMode] = useState<TravelMode>("car");
  const [notes, setNotes] = useState("");
  const [dateError, setDateError] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState(false);

  // Home address (operator 2026-07-22, required): saved to the profile at
  // submit, then copied onto the booking row server-side — this is what turns
  // the 20 km distance filter on (unset coords = Antwerp-center default).
  const [homeAddress, setHomeAddress] = useState<AddressValue>({ address: "", lat: null, lng: null });
  const [addressError, setAddressError] = useState<string | null>(null);

  // Returning guests: prefill from the saved profile address, once, and only
  // while the field is still untouched (never clobber in-progress typing).
  const { data: profile } = useQuery<{
    homeAddress?: string | null;
    homeLat?: number | null;
    homeLng?: number | null;
  }>({
    queryKey: ["profile"],
    queryFn: () => api.get("/me/profile"),
    staleTime: 60_000,
    retry: false,
  });
  useEffect(() => {
    if (!profile?.homeAddress) return;
    setHomeAddress((cur) =>
      cur.address
        ? cur
        : { address: profile.homeAddress!, lat: profile.homeLat ?? null, lng: profile.homeLng ?? null },
    );
  }, [profile]);

  // A preset-page intent selects that preset once the taxonomy arrives; when
  // the preset vanished from the catalog (or none exist), degrade to a custom
  // evening rather than stranding the user on an empty list.
  useEffect(() => {
    if (!taxonomy || intent?.kind !== "theme" || themeId !== null) return;
    const match = taxonomy.themedExperiences.find((p) => p.slug === intent.value);
    if (match) {
      setThemeId(match.theme_id);
    } else if (taxonomy.themedExperiences.length === 0) {
      setMode("custom");
    }
  }, [taxonomy]);

  const locale = (i18n.language === "nl" ? "nl" : "en") as "nl" | "en";

  // Experience language (spec H2, 2026-07-23): the language of the day-of
  // WhatsApp sequence, comm flows and essentials — NOT a UI-language toggle.
  // Defaults to the UI locale (what the form used to send silently); the
  // chips below make the choice explicit.
  const [language, setLanguage] = useState<"nl" | "en">(locale);

  const categoryLabel = (kind: SlotType, slug: string): string =>
    taxonLabel(t, kind === "activity" ? "category" : "food_type", slug);

  // Server-side date-rule state: the Ops-console bypass (or server test mode)
  // relaxes lead-time/weekday guards — mirror it so the client checks agree.
  const { data: dateRules } = useQuery<{ dateRulesBypassed: boolean }>({
    queryKey: ["booking-date-config"],
    queryFn: () => api.get<{ dateRulesBypassed: boolean }>("/bookings/config"),
    staleTime: 60_000,
    retry: false,
  });
  const dateRulesRelaxed = IS_E2E || dateRules?.dateRulesBypassed === true;

  const mutation = useMutation({
    mutationFn: async (payload: BookingCreate) => {
      // Profile save FIRST: POST /bookings copies users.home_lat/lng onto the
      // booking row at insert time, so the address must land before the booking.
      await api.patch("/me/address", {
        homeAddress: homeAddress.address.trim(),
        homeLat: homeAddress.lat,
        homeLng: homeAddress.lng,
      });
      return api.post<{ bookingId: number }>("/bookings", payload);
    },
    onSuccess: async (data) => {
      void telemetry.emit({
        eventType: "booking_created",
        locale,
        bookingId: data.bookingId,
        props: { type: mode === "theme" ? "themed" : slots.length === 2 ? "multi" : "single" },
      });
      try {
        // Attach last-touch UTM attribution (marketing-attribution-gtm) so the
        // Stripe webhook can record the conversion's campaign; only when captured.
        const attribution = getAttribution();
        const { url } = await api.post<{ url: string }>("/billing/checkout", {
          bookingId: data.bookingId,
          ...(attribution ? { attribution } : {}),
        });
        window.location.href = url;
      } catch {
        // Checkout unavailable — show error and land on status page so the booking isn't lost.
        setCheckoutError(true);
        navigate(`/bookings/${data.bookingId}`);
      }
    },
  });

  const minDate = getFriSatMin();

  function chooseMode(next: BookingMode) {
    setMode(next);
    setThemeError(false);
  }

  function setSlotKind(idx: number, kind: SlotType) {
    setSlots((prev) => {
      if (prev.length === 2) {
        // Two slots are always one activity + one restaurant: flipping one
        // slot's kind swaps the other (categories reset — they belong to a kind).
        if (prev[idx]!.slotType === kind) return prev;
        return prev.map((s, i) => ({
          slotType: i === idx ? kind : otherKind(kind),
          category: "",
        }));
      }
      return prev.map((s, i) => (i === idx && s.slotType !== kind ? { slotType: kind, category: "" } : s));
    });
  }

  function setSlotCategory(idx: number, category: string) {
    setSlots((prev) => prev.map((s, i) => (i === idx ? { ...s, category } : s)));
  }

  function addSecondSlot() {
    setSlots((prev) =>
      prev.length === 1 ? [...prev, { slotType: otherKind(prev[0]!.slotType), category: "" }] : prev
    );
  }

  function removeSecondSlot() {
    setSlots((prev) => (prev.length === 2 ? [prev[0]!] : prev));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (mode === "theme" && themeId === null) {
      setThemeError(true);
      return;
    }
    if (!homeAddress.address.trim()) {
      setAddressError(t("book.addressRequired"));
      return;
    }
    setAddressError(null);
    // Must be a Fri/Sat AND at least MIN_LEAD_DAYS out — mirror the server's two
    // guards client-side so a too-soon date fails here with a clear message
    // instead of a bare 422 from the API. TEST BUILDS ONLY (J8, spec D8/D9):
    // under VITE_E2E the mirrors are skipped, matching the server's test-mode
    // relaxation (same-day + any-weekday) so the journey can book "today".
    if (!dateRulesRelaxed) {
      if (!isValidDate(date)) {
        setDateError(t("book.errorWeekday"));
        return;
      }
      if (date < minDate) {
        setDateError(t("book.errorLeadTime"));
        return;
      }
    }
    setDateError(null);
    const base = {
      groupSize,
      audienceType,
      budgetTier,
      date,
      startTimePref: startTimePref as StartTimePref,
      // Fixed product parameter (operator 2026-07-22) — no longer user-facing.
      maxDistanceKm: 20,
      travelMode,
      notes: notes || undefined,
      // City scope (spec H2): Antwerp-only launch — the sole card below is
      // always selected; the zod enum widens when city #2 arrives.
      city: "antwerp" as const,
      // Occasion is archived from the funnel (operator 2026-07-22): the column,
      // matching bonus and {{occasion}} token stay server-side and dormant.
      language,
      accessibilityNeeds: [],
      // The day-of WhatsApp guidance IS the product (transactional, not marketing) —
      // every couple gets it; there is no opt-out of the core experience. A user can
      // still mute the channel later in their profile (channel preference, not consent).
      whatsappOptIn: true,
    };
    if (mode === "theme") {
      // "Verras me" (SURPRISE_THEME): pick a live theme for the guest here, so
      // the booking stores a concrete theme while the guest never sees which
      // (mystery preserved). A real preset pick submits as-is.
      let resolvedThemeId = themeId!;
      if (themeId === SURPRISE_THEME) {
        if (presets.length === 0) {
          setThemeError(true);
          return;
        }
        resolvedThemeId = presets[Math.floor(Math.random() * presets.length)]!.theme_id;
      }
      mutation.mutate({ ...base, type: "themed", themeId: resolvedThemeId, slots: [] } as BookingCreate);
    } else {
      mutation.mutate({
        ...base,
        type: slots.length === 2 ? "multi" : "single",
        slots: slots.map((s) => ({
          slotType: s.slotType,
          chosenCategory: s.category || undefined,
        })),
      } as BookingCreate);
    }
  }

  // Optimistic submit state — a layout-matched preview of the status page this
  // routes to on success, so the cross-page hop never flashes a blank screen.
  // On error the mutation settles (isPending → false) and the form returns with
  // its error message (state is preserved — the page component never unmounts).
  if (mutation.isPending) {
    return <BookingSubmittingSkeleton />;
  }

  const modeCards: Array<{ value: BookingMode; art: string; icon: React.ReactNode; title: string; body: string }> = [
    {
      value: "custom",
      art: "/vibes/mode-custom.svg",
      icon: (
        <span className="flex items-center gap-1">
          <TicketIcon className="w-4 h-4" />
          <ForkIcon className="w-4 h-4" />
        </span>
      ),
      title: t("book.modeCustomTitle"),
      body: t("book.modeCustomBody"),
    },
    {
      value: "theme",
      art: "/vibes/mode-theme.svg",
      icon: <SparkIcon className="w-4 h-4" />,
      title: t("book.modeThemeTitle"),
      body: t("book.modeThemeBody"),
    },
  ];

  return (
    <div className="max-w-xl mx-auto px-4 py-10 space-y-8">
      <div className="space-y-2">
        <h1 className="font-marker text-3xl text-ink flex items-center gap-2">
          <Sparkle size={20} /> {t("book.title")}
        </h1>
        <p className="font-hand text-ink-soft">{t("book.subtitle")}</p>
      </div>

      {/* The "Jouw avond" mystery-preview card lived here until 2026-07-22
          (operator: removed — the form should open on the choices, not a
          placeholder). The status page keeps its MysteryTimeline. */}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* City (spec H2) — first field on purpose: it communicates launch
            scope. One preselected Antwerp card today; becomes a real selector
            at city #2 (audience-card pattern, radio semantics). */}
        <FormField label={t("book.cityLabel")} hint={t("book.cityHint")}>
          <div
            className="grid grid-cols-2 gap-2"
            role="radiogroup"
            aria-label={t("book.cityLabel")}
            data-testid="city-cards"
          >
            <button
              type="button"
              role="radio"
              aria-checked="true"
              data-testid="city-antwerp"
              className={[
                "flex items-center justify-center gap-1.5 rounded-novel px-3 py-2.5",
                "font-sans font-medium text-sm transition-colors",
                "bg-white text-ink ring-2 ring-magenta",
                focusRing,
              ].join(" ")}
            >
              <span aria-hidden="true">📍</span>
              {t("book.cityAntwerp")}
            </button>
          </div>
        </FormField>

        {/* Step 1: custom vs theme — illustrated picker (radio semantics). */}
        <fieldset className="space-y-1.5">
          <legend className="block font-sans font-medium text-ink text-sm mb-1.5">
            {t("book.modeLabel")}
          </legend>
          <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label={t("book.modeLabel")}>
            {modeCards.map((card) => {
              const selected = mode === card.value;
              return (
                <button
                  key={card.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => chooseMode(card.value)}
                  data-testid={`booking-mode-${card.value}`}
                  className={[
                    "text-left rounded-novel-lg overflow-hidden bg-white transition-all",
                    "shadow-novel motion-safe:hover:-translate-y-0.5",
                    selected ? "ring-2 ring-magenta" : "ring-1 ring-cream-deep",
                    focusRing,
                  ].join(" ")}
                >
                  <div className="relative h-24 bg-cream-deep overflow-hidden">
                    <img src={card.art} alt="" aria-hidden="true" className="absolute inset-0 w-full h-full object-cover" />
                    {/* Top-left kind badge — same treatment as the home cards. */}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-white/85 backdrop-blur-sm px-2 py-1 text-magenta-deep shadow-sm"
                    >
                      {card.icon}
                    </span>
                    {selected && (
                      <span className="absolute top-2 right-2 flex h-6 w-6 items-center justify-center rounded-full bg-magenta text-white text-xs" aria-hidden="true">
                        ✓
                      </span>
                    )}
                  </div>
                  <div className="p-3 space-y-0.5">
                    <span className="block font-display font-bold text-ink text-sm">{card.title}</span>
                    <span className="block font-hand text-xs text-ink-soft leading-snug">{card.body}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* Step 2a: custom evening — 1–2 slots, each steered by a category. */}
        {mode === "custom" && (
          <div className="space-y-4" data-testid="custom-slots">
            {slots.map((slot, idx) => (
              <div key={idx} className="p-4 bg-cream-deep rounded-novel space-y-4" data-testid="slot-card">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-ink flex items-center gap-2">
                    <span className="text-magenta-deep">
                      <SlotKindIcon kind={slot.slotType} className="w-5 h-5" />
                    </span>
                    {idx === 0 ? t("book.slot1") : t("book.slot2")}
                  </h3>
                  {idx === 1 && (
                    <button
                      type="button"
                      onClick={removeSecondSlot}
                      data-testid="remove-slot-btn"
                      className={`text-sm text-ink-soft hover:text-ink rounded-novel px-1 ${focusRing}`}
                    >
                      {t("book.removeSlot")}
                    </button>
                  )}
                </div>

                {/* Kind toggle — icon buttons, same glyphs as everywhere else. */}
                <FormField label={t("book.slotTypeLabel")}>
                  <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t("book.slotTypeLabel")}>
                    {(["activity", "restaurant"] as const).map((kind) => {
                      const selected = slot.slotType === kind;
                      return (
                        <button
                          key={kind}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => setSlotKind(idx, kind)}
                          data-testid={`slot-kind-${kind}`}
                          className={[
                            "flex items-center justify-center gap-2 rounded-novel px-3 py-2.5",
                            "font-sans font-medium text-sm transition-colors",
                            selected ? "bg-white text-ink ring-2 ring-magenta" : "bg-white/60 text-ink-soft hover:bg-white",
                            focusRing,
                          ].join(" ")}
                        >
                          <SlotKindIcon kind={kind} />
                          {kind === "activity" ? t("book.slotActivity") : t("book.slotRestaurant")}
                        </button>
                      );
                    })}
                  </div>
                </FormField>

                {/* Category — a grid of image cards (mirrors the home cards).
                    "Verras me" leads and is the default; a pick narrows the
                    mystery pool without ever naming a venue. */}
                <FormField label={t("book.slotCategoryLabel")}>
                  <SearchableCardRail
                    ariaLabel={t("book.slotCategoryLabel")}
                    railTestId="slot-category"
                    searchTestId="slot-category-search"
                    lead={
                      <SelectableCard
                        selected={slot.category === ""}
                        onClick={() => setSlotCategory(idx, "")}
                        badge={<SparkIcon className="w-4 h-4" />}
                        title={t("book.surpriseMe")}
                        testId="slot-category-option"
                        dataValue=""
                        ariaLabel={t("book.surpriseMe")}
                        className={RAIL_CARD}
                      />
                    }
                    items={((slot.slotType === "activity" ? taxonomy?.activityCategories : taxonomy?.foodTypes) ?? []).map((c) => {
                      const images = slot.slotType === "activity" ? taxonomy?.categoryImages : taxonomy?.foodTypeImages;
                      const label = categoryLabel(slot.slotType, c);
                      return {
                        key: c,
                        label,
                        node: (
                          <SelectableCard
                            selected={slot.category === c}
                            onClick={() => setSlotCategory(idx, c)}
                            image={images?.[c]}
                            badge={<SlotKindIcon kind={slot.slotType} className="w-4 h-4" />}
                            title={label}
                            testId="slot-category-option"
                            dataValue={c}
                            ariaLabel={label}
                            className={RAIL_CARD}
                          />
                        ),
                      };
                    })}
                  />
                </FormField>
              </div>
            ))}

            {slots.length === 1 && (
              <button
                type="button"
                onClick={addSecondSlot}
                data-testid="add-slot-btn"
                className={[
                  "w-full flex items-center justify-center gap-2 rounded-novel border-2 border-dashed border-cream-deep",
                  "px-4 py-3 font-sans font-medium text-sm text-ink-soft hover:text-ink hover:border-magenta/40",
                  "transition-colors",
                  focusRing,
                ].join(" ")}
              >
                <SlotKindIcon kind={otherKind(slots[0]!.slotType)} />
                {slots[0]!.slotType === "activity" ? t("book.addRestaurant") : t("book.addActivity")}
              </button>
            )}
          </div>
        )}

        {/* Step 2b: theme night — preset evenings (activity + restaurant) shown
            as image cards, plus a "Verras me" card (we pick a theme, kept
            secret). Mirrors the home cards. */}
        {mode === "theme" && (
          <FormField label={t("book.themeListLabel")} error={themeError ? t("book.errorThemePick") : null}>
            <SearchableCardRail
              ariaLabel={t("book.themeListLabel")}
              railTestId="theme-presets"
              searchTestId="theme-search"
              lead={
                <SelectableCard
                  selected={themeId === SURPRISE_THEME}
                  onClick={() => {
                    setThemeId(SURPRISE_THEME);
                    setThemeError(false);
                  }}
                  badge={<SparkIcon className="w-4 h-4" />}
                  title={t("book.surpriseMe")}
                  hint={t("book.surpriseThemeHint")}
                  testId="theme-surprise-card"
                  ariaLabel={t("book.surpriseMe")}
                  className={RAIL_CARD}
                />
              }
              items={presets.map((preset) => ({
                key: preset.theme_id,
                label: preset.name,
                node: (
                  <SelectableCard
                    selected={themeId === preset.theme_id}
                    onClick={() => {
                      setThemeId(preset.theme_id);
                      setThemeError(false);
                    }}
                    image={preset.image_url ?? artForThemeTags(preset.theme_tags)}
                    badge={<SparkIcon className="w-4 h-4" />}
                    title={preset.name}
                    hint={
                      <>
                        <TicketIcon className="w-3.5 h-3.5" />
                        <ForkIcon className="w-3.5 h-3.5" />
                        <span>{t("book.themePresetIncludes")}</span>
                      </>
                    }
                    testId="theme-preset-card"
                    dataThemeId={preset.theme_id}
                    ariaLabel={preset.name}
                    className={RAIL_CARD}
                  />
                ),
              }))}
            />
            {presets.length === 0 && (
              <p className="mt-2 font-hand text-ink-soft text-sm">{t("book.themeListEmpty")}</p>
            )}
          </FormField>
        )}

        {/* Group size — open number field (operator 2026-07-22); the 2–6
            bounds mirror BookingCreate.groupSize, clamped on blur so typing
            never fights the field. */}
        <FormField label={t("book.groupSizeLabel")}>
          <input
            type="number"
            inputMode="numeric"
            min={2}
            max={6}
            value={groupSizeDraft}
            data-testid="group-size"
            onChange={(e) => {
              setGroupSizeDraft(e.target.value);
              const v = parseInt(e.target.value, 10);
              if (!Number.isNaN(v)) setGroupSize(Math.max(2, Math.min(6, v)));
            }}
            onBlur={() => setGroupSizeDraft(String(groupSize))}
            className="form-input w-28"
          />
        </FormField>

        {/* Audience — who the evening is for (operator 2026-07-22). Drives
            day-of comm-flow selection (audience × shape); couple = default. */}
        <FormField label={t("book.audienceLabel")}>
          <div
            className="grid grid-cols-3 gap-2"
            role="radiogroup"
            aria-label={t("book.audienceLabel")}
            data-testid="audience-type"
          >
            {(["couple", "friends", "colleagues"] as const).map((a) => {
              const selected = audienceType === a;
              const label = t(
                a === "couple"
                  ? "book.audienceCouple"
                  : a === "friends"
                    ? "book.audienceFriends"
                    : "book.audienceColleagues"
              );
              return (
                <button
                  key={a}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setAudienceType(a)}
                  data-testid={`audience-${a}`}
                  className={[
                    "flex items-center justify-center rounded-novel px-3 py-2.5",
                    "font-sans font-medium text-sm transition-colors",
                    selected ? "bg-white text-ink ring-2 ring-magenta" : "bg-white/60 text-ink-soft hover:bg-white",
                    focusRing,
                  ].join(" ")}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </FormField>

        {/* Budget — four tappable €-pills (operator 2026-07-23: € 0–25 ·
            €€ 25–50 · €€€ 50–100 · €€€€ 100+ p.p.). The full range lives in
            the native hover tooltip (title) and in the ⓘ caption below,
            which also serves touch devices. */}
        <FormField label={t("book.budgetLabel")}>
          <div className="flex gap-2" role="radiogroup" aria-label={t("book.budgetLabel")} data-testid="budget-tiers">
            {[1, 2, 3, 4].map((tier) => {
              const selected = budgetTier === tier;
              return (
                <button
                  key={tier}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setBudgetTier(tier)}
                  title={t(`book.budget${tier}`)}
                  aria-label={t(`book.budget${tier}`)}
                  data-testid={`budget-${tier}`}
                  className={[
                    "flex-1 rounded-novel-pill px-2 py-2.5 font-sans font-semibold text-sm tabular-nums",
                    "transition-colors",
                    selected ? "bg-white text-ink ring-2 ring-magenta" : "bg-white/60 text-ink-soft hover:bg-white",
                    focusRing,
                  ].join(" ")}
                >
                  {"€".repeat(tier)}
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 font-hand text-xs text-ink-soft" data-testid="budget-hint">
            <span aria-hidden="true">ⓘ </span>
            {t(`book.budget${budgetTier}`)}
          </p>
        </FormField>

        {/* Date */}
        <FormField
          label={t("book.dateLabel")}
          hint={dateRulesRelaxed ? t("book.testModeNote") : t("book.dateHelp")}
          error={dateError}
        >
          <input
            type="date"
            value={date}
            /* No min while relaxed — test builds (J8) and the Ops-console
               bypass both let the operator book any day; prod keeps the
               native constraint. */
            min={dateRulesRelaxed ? undefined : minDate}
            onChange={(e) => setDate(e.target.value)}
            className="form-input"
            required
          />
        </FormField>

        {/* Start time — 30-min chips, 14:00–22:00 (operator 2026-07-22). A
            horizontal snap row beats a 17-option dropdown on mobile: one tap,
            controlled values, and the picked chip stays visible. */}
        <FormField label={t("book.startTimeLabel")}>
          <div
            className="flex gap-2 overflow-x-auto no-scrollbar snap-x pb-1 -mb-1"
            role="radiogroup"
            aria-label={t("book.startTimeLabel")}
            data-testid="start-time-chips"
          >
            {StartTimePrefEnum.options.map((time) => {
              const selected = startTimePref === time;
              return (
                <button
                  key={time}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setStartTimePref(time)}
                  data-testid={`start-time-${time}`}
                  className={[
                    "flex-none snap-start rounded-novel-pill px-3.5 py-2",
                    "font-sans font-medium text-sm tabular-nums transition-colors",
                    selected ? "bg-white text-ink ring-2 ring-magenta" : "bg-white/60 text-ink-soft hover:bg-white",
                    focusRing,
                  ].join(" ")}
                >
                  {time}
                </button>
              );
            })}
          </div>
        </FormField>

        {/* Experience language (spec H2) — drives bookings.language and with
            it every day-of message; labeled so it never reads as a UI toggle. */}
        <FormField label={t("book.languageLabel")}>
          <div
            className="flex gap-2"
            role="radiogroup"
            aria-label={t("book.languageLabel")}
            data-testid="language-chips"
          >
            {(["nl", "en"] as const).map((lng) => {
              const selected = language === lng;
              return (
                <button
                  key={lng}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setLanguage(lng)}
                  data-testid={`lang-chip-${lng}`}
                  className={[
                    "rounded-novel-pill px-4 py-2 font-sans font-medium text-sm transition-colors",
                    selected ? "bg-white text-ink ring-2 ring-magenta" : "bg-white/60 text-ink-soft hover:bg-white",
                    focusRing,
                  ].join(" ")}
                >
                  {t(lng === "nl" ? "book.languageNl" : "book.languageEn")}
                </button>
              );
            })}
          </div>
        </FormField>

        {/* Max distance is a fixed product parameter (20 km, operator
            2026-07-22) — sent in the payload, no longer user-facing. */}

        {/* Travel mode */}
        <FormField label={t("book.travelModeLabel")}>
          <select
            value={travelMode}
            onChange={(e) => setTravelMode(e.target.value as TravelMode)}
            className="form-select"
          >
            <option value="car">{t("book.travelCar")}</option>
            <option value="public">{t("book.travelPublic")}</option>
            <option value="bike">{t("book.travelBike")}</option>
            <option value="walk">{t("book.travelWalk")}</option>
          </select>
        </FormField>

        {/* Home address (operator 2026-07-22): Places-backed "where are you
            coming from". Activates the real 20 km distance filter — before
            this every guest silently resolved to Antwerp-center. Degrades to
            a plain text input when the Maps key is absent or blocked. */}
        <FormField label={t("book.addressLabel")} hint={t("book.addressHint")} error={addressError}>
          <AddressAutocomplete
            value={homeAddress}
            onChange={(v) => {
              setHomeAddress(v);
              if (v.address.trim()) setAddressError(null);
            }}
          />
        </FormField>

        {/* Occasion (NOVA-16) — ARCHIVED from the funnel (operator 2026-07-22):
            the column, matching bonus and {{occasion}} token stay server-side;
            re-add a picker here once occasion-aware comm flows exist. */}

        {/* Notes */}
        <FormField label={t("book.notesLabel")}>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={t("book.notesPlaceholder")}
            rows={3}
            maxLength={2000}
            className="form-input resize-none"
          />
        </FormField>

        {/* The day-of WhatsApp guidance is the core experience (transactional, not
            marketing) — shown as what-to-expect, not an opt-in gate. */}
        <div className="flex items-start gap-3 rounded-novel bg-cream-deep p-4">
          <span className="mt-0.5 text-lg flex-shrink-0" aria-hidden="true">💬</span>
          <div className="space-y-0.5">
            <p className="font-sans font-medium text-ink text-sm">{t("book.whatsappTitle")}</p>
            <p className="text-xs text-ink-soft font-hand">{t("book.whatsappBody")}</p>
          </div>
        </div>

        {mutation.isError && (
          <p className="text-sm text-red-600 bg-red-50 rounded-novel px-3 py-2" data-testid="booking-error">
            {t(bookingErrorKey(mutation.error))}
            {isTermsError(mutation.error) && (
              <>
                {" "}
                <Link to="/onboarding?step=consent" className="underline font-medium">
                  {t("book.errorTermsCta")}
                </Link>
              </>
            )}
          </p>
        )}
        {checkoutError && (
          <p className="text-sm text-violet-700 bg-violet-50 rounded-novel px-3 py-2">{t("payment.error")}</p>
        )}

        <Button
          type="submit"
          variant="primary"
          size="lg"
          loading={mutation.isPending}
          className="w-full"
        >
          {mutation.isPending ? t("book.submitting") : t("book.submit")}
        </Button>
      </form>
    </div>
  );
}

/**
 * Optimistic preview shown while a booking is being created. Mirrors the status
 * page's structure (header, timeline hero, details card) at matching dimensions so
 * the redirect on success lands without a layout jump or blank flash.
 */
function BookingSubmittingSkeleton() {
  const { t } = useTranslation();
  return (
    <div
      className="max-w-xl mx-auto px-4 py-10 space-y-8"
      role="status"
      aria-label={t("book.submitting")}
    >
      {/* Header. */}
      <div className="space-y-2">
        <Skeleton className="h-9 w-2/3" />
        <Skeleton className="h-5 w-1/2" />
      </div>

      {/* Timeline hero (placeholders lightened against the cream-deep surface). */}
      <div className="rounded-novel-lg bg-cream-deep p-8 flex flex-col items-center gap-6">
        <Skeleton radius="full" className="h-20 w-20 bg-white/60" />
        <div className="w-full flex flex-col items-center gap-2">
          <Skeleton className="h-6 w-3/5 bg-white/60" />
          <Skeleton className="h-4 w-2/5 bg-white/60" />
        </div>
      </div>

      {/* Details card. */}
      <div className="bg-white rounded-novel p-6 shadow-novel space-y-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex justify-between items-center">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4 w-28" />
          </div>
        ))}
      </div>
    </div>
  );
}

function FormField({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  children: React.ReactNode;
}) {
  // The control must be programmatically labelled (screen readers, getByLabel).
  const id = React.useId();
  const control = React.isValidElement<{ id?: string }>(children)
    ? React.cloneElement(children, { id })
    : children;
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block font-sans font-medium text-ink text-sm">
        {label}
      </label>
      {control}
      {hint && <p className="text-xs text-ink-soft font-hand">{hint}</p>}
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
