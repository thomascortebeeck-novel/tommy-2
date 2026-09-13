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
import { MysteryTimeline, type TimelinePreviewStop } from "../components/ui/MysteryTimeline";
import { SlotKindIcon, SparkIcon, TicketIcon, ForkIcon } from "../components/ui/icons";
import { focusRing } from "../components/ui/styles";
import type { BookingCreate, SlotType, TravelMode, StartTimePref, Occasion } from "@novel/shared";
import { MIN_LEAD_DAYS, OCCASIONS, telemetry } from "@novel/shared";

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
  themedExperiences: Array<{ theme_id: number; name: string; slug: string; theme_tags: string[] }>;
}

type BookingMode = "custom" | "theme";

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
    return fromState ?? getPendingIntent();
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
  const [mode, setMode] = useState<BookingMode>(intent?.kind === "theme" ? "theme" : "custom");
  const [slots, setSlots] = useState<SlotDraft[]>(() => slotsFromIntent(intent));
  const [themeId, setThemeId] = useState<number | null>(null);
  const [themeError, setThemeError] = useState(false);

  const [groupSize, setGroupSize] = useState(2);
  const [budgetTier, setBudgetTier] = useState(2);
  const [date, setDate] = useState(getFriSatMin());
  const [startTimePref, setStartTimePref] = useState<StartTimePref>("19:00");
  const [maxDistanceKm, setMaxDistanceKm] = useState(20);
  const [travelMode, setTravelMode] = useState<TravelMode>("car");
  const [notes, setNotes] = useState("");
  const [occasion, setOccasion] = useState<Occasion | "">("");
  const [dateError, setDateError] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState(false);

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

  const categoryLabel = (kind: SlotType, slug: string): string =>
    taxonLabel(t, kind === "activity" ? "category" : "food_type", slug);

  const slotKindLabel = (kind: SlotType): string =>
    kind === "activity" ? t("book.slotActivity") : t("book.slotRestaurant");

  // The "Your evening" phone card mirrors the form LIVE: a picked category /
  // food type / theme preset un-blurs its stop with the pick's name; a
  // "surprise me" slot stays sealed. Still mystery-safe — a taxon narrows the
  // pool, it never names a venue.
  const selectedPreset = presets.find((p) => p.theme_id === themeId) ?? null;
  const previewStops: TimelinePreviewStop[] =
    mode === "theme"
      ? (["activity", "restaurant"] as const).map((kind) => ({
          kind,
          label: selectedPreset?.name ?? null,
          hint: selectedPreset ? slotKindLabel(kind) : undefined,
        }))
      : slots.map((s) => ({
          kind: s.slotType,
          label: s.category ? categoryLabel(s.slotType, s.category) : null,
          hint: s.category ? slotKindLabel(s.slotType) : undefined,
        }));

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
    mutationFn: (payload: BookingCreate) => api.post<{ bookingId: number }>("/bookings", payload),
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
      budgetTier,
      date,
      startTimePref: startTimePref as StartTimePref,
      maxDistanceKm,
      travelMode,
      notes: notes || undefined,
      occasion: occasion || undefined,
      language: locale,
      accessibilityNeeds: [],
      // The day-of WhatsApp guidance IS the product (transactional, not marketing) —
      // every couple gets it; there is no opt-out of the core experience. A user can
      // still mute the channel later in their profile (channel preference, not consent).
      whatsappOptIn: true,
    };
    if (mode === "theme") {
      mutation.mutate({ ...base, type: "themed", themeId: themeId!, slots: [] } as BookingCreate);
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

      {/* Mystery preview — mirrors the picks below live: chosen categories /
          the chosen theme un-blur their stop; "surprise me" stays sealed. */}
      <div className="rounded-novel-lg bg-cream-deep p-8 flex justify-center">
        <MysteryTimeline stops={previewStops} />
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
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
                    {selected && (
                      <span className="absolute top-2 right-2 flex h-6 w-6 items-center justify-center rounded-full bg-magenta text-white text-xs" aria-hidden="true">
                        ✓
                      </span>
                    )}
                  </div>
                  <div className="p-3 space-y-0.5">
                    <span className="flex items-center gap-1.5 font-display font-bold text-ink text-sm">
                      <span className="text-magenta-deep">{card.icon}</span>
                      {card.title}
                    </span>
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

                {/* Category — "surprise me" is the default; a pick narrows the
                    mystery pool without ever naming a venue. */}
                <FormField label={t("book.slotCategoryLabel")}>
                  <select
                    value={slot.category}
                    onChange={(e) => setSlotCategory(idx, e.target.value)}
                    className="form-select"
                    data-testid="slot-category"
                  >
                    <option value="">✨ {t("book.surpriseMe")}</option>
                    {(slot.slotType === "activity" ? taxonomy?.activityCategories : taxonomy?.foodTypes)?.map(
                      (c) => (
                        <option key={c} value={c}>
                          {categoryLabel(slot.slotType, c)}
                        </option>
                      )
                    )}
                  </select>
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

        {/* Step 2b: theme night — preset evenings (activity + restaurant). */}
        {mode === "theme" && (
          <FormField label={t("book.themeListLabel")} error={themeError ? t("book.errorThemePick") : null}>
            <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label={t("book.themeListLabel")} data-testid="theme-presets">
              {presets.map((preset) => {
                const selected = themeId === preset.theme_id;
                const art = artForThemeTags(preset.theme_tags);
                return (
                  <button
                    key={preset.theme_id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => {
                      setThemeId(preset.theme_id);
                      setThemeError(false);
                    }}
                    data-testid="theme-preset-card"
                    data-theme-id={preset.theme_id}
                    className={[
                      "text-left rounded-novel-lg overflow-hidden bg-white transition-all",
                      "shadow-novel motion-safe:hover:-translate-y-0.5",
                      selected ? "ring-2 ring-magenta" : "ring-1 ring-cream-deep",
                      focusRing,
                    ].join(" ")}
                  >
                    {art && (
                      <div className="relative h-24 bg-cream-deep overflow-hidden">
                        <img src={art} alt="" aria-hidden="true" className="absolute inset-0 w-full h-full object-cover" />
                        {selected && (
                          <span className="absolute top-2 right-2 flex h-6 w-6 items-center justify-center rounded-full bg-magenta text-white text-xs" aria-hidden="true">
                            ✓
                          </span>
                        )}
                      </div>
                    )}
                    <div className="p-3 space-y-1">
                      <span className="block font-display font-bold text-ink text-sm">{preset.name}</span>
                      <span className="flex items-center gap-2 text-ink-soft text-xs">
                        <span className="inline-flex items-center gap-1">
                          <TicketIcon className="w-3.5 h-3.5" />
                          <span className="sr-only">{t("book.slotActivity")}</span>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <ForkIcon className="w-3.5 h-3.5" />
                          <span className="sr-only">{t("book.slotRestaurant")}</span>
                        </span>
                        {t("book.themePresetIncludes")}
                      </span>
                    </div>
                  </button>
                );
              })}
              {presets.length === 0 && (
                <p className="font-hand text-ink-soft text-sm col-span-full">{t("book.themeListEmpty")}</p>
              )}
            </div>
          </FormField>
        )}

        {/* Group size */}
        <FormField label={`${t("book.groupSizeLabel")}: ${groupSize}`}>
          <input
            type="range"
            min="2"
            max="6"
            value={groupSize}
            onChange={(e) => setGroupSize(Number(e.target.value))}
            className="w-full accent-magenta"
          />
        </FormField>

        {/* Budget */}
        <FormField label={t("book.budgetLabel")}>
          <select
            value={budgetTier}
            onChange={(e) => setBudgetTier(Number(e.target.value))}
            className="form-select"
          >
            {[1, 2, 3, 4, 5].map((tier) => (
              <option key={tier} value={tier}>
                {t(`book.budget${tier}`)}
              </option>
            ))}
          </select>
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

        {/* Start time */}
        <FormField label={t("book.startTimeLabel")}>
          <select
            value={startTimePref}
            onChange={(e) => setStartTimePref(e.target.value as StartTimePref)}
            className="form-select"
          >
            <option value="19:00">19:00</option>
            <option value="20:00">20:00</option>
            <option value="21:00">21:00</option>
          </select>
        </FormField>

        {/* Distance */}
        <FormField label={`${t("book.distanceLabel")}: ${maxDistanceKm} km`}>
          <input
            type="range"
            min="5"
            max="100"
            step="5"
            value={maxDistanceKm}
            onChange={(e) => setMaxDistanceKm(Number(e.target.value))}
            className="w-full accent-magenta"
          />
        </FormField>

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

        {/* Occasion (NOVA-16) */}
        <FormField label={t("book.occasionLabel")}>
          <select
            value={occasion}
            onChange={(e) => setOccasion(e.target.value as Occasion | "")}
            className="form-select"
          >
            <option value="">{t("book.occasionNone")}</option>
            {OCCASIONS.map((o) => (
              <option key={o} value={o}>
                {t(`taxonomy.occasion_${o}`)}
              </option>
            ))}
          </select>
        </FormField>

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
