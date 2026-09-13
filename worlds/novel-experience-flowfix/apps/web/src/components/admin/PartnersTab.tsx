import React, { useState, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { notifyCritical } from "../../lib/notify";
import { Button } from "../ui/Button";
import { Tag } from "../ui/Tag";
import { QueryError } from "../ui/QueryError";
import { Skeleton } from "../ui/Skeleton";
import { AxisSliders, toAxisValues, type AxisValues } from "../ui/AxisSliders";
import {
  VENUE_ACCESSIBILITY_FLAGS,
  EXPOSURE_TAGS,
  DIETARY_OPTIONS,
  ALLERGY_OPTIONS,
} from "@novel/shared";

// ─── Types ────────────────────────────────────────────────────────────────────

interface PartnerListItem {
  partner_id: number;
  company_name: string;
  email: string | null;
  phone: string | null;
  active: boolean;
  created_at: string;
  activity_count: number;
  restaurant_count: number;
}

interface PartnerListData {
  partners: PartnerListItem[];
  total: number;
  page: number;
  limit: number;
}

interface ActivityRow {
  activity_id: number;
  name: string;
  price_tier: number;
  indoor_outdoor: string | null;
  weather_sensitive: boolean;
  theme_tags: string[];
  active: boolean;
}

interface RestaurantRow {
  restaurant_id: number;
  name: string;
  price_tier: number;
  theme_tags: string[];
  active: boolean;
}

interface PartnerFull {
  partner_id: number;
  company_name: string;
  contact_first: string | null;
  contact_last: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  website: string | null;
  description: string | null;
  webhook_url: string | null;
  active: boolean;
  created_at: string;
  imageAssetId: string | null;
  imageUrl: string | null;
  bookingChannel: string | null;
  bookingChannelDetails: Record<string, unknown> | null;
  activities: ActivityRow[];
  restaurants: RestaurantRow[];
}

interface ActivityFull {
  activity_id: number;
  partner_id: number;
  name: string;
  lat: number;
  lng: number;
  price_tier: number;
  duration_min: number | null;
  capacity_min: number;
  capacity_max: number;
  indoor_outdoor: string | null;
  weather_sensitive: boolean;
  language: string | null;
  accessibility_flags: string[];
  exposure_tags: string[];
  axis_scores: Record<string, number>;
  categories: Array<{ category: string; weight: number }>;
  theme_tags: string[];
  address: string | null;
  description_nl: string | null;
  description_en: string | null;
  dress_code: string | null;
  essentials_nl: string | null;
  essentials_en: string | null;
  min_age: number | null;
  active: boolean;
  imageAssetId: string | null;
  imageUrl: string | null;
}

interface RestaurantFull {
  restaurant_id: number;
  partner_id: number;
  name: string;
  lat: number;
  lng: number;
  price_tier: number;
  capacity_max: number;
  axis_active_calm: number;
  axis_handson_spectator: number;
  axis_novelty_comfort: number;
  axis_heady_sensory: number;
  axis_lively_intimate: number;
  accessibility_flags: string[];
  dietary_options: string[];
  allergy_accommodations: string[];
  theme_tags: string[];
  foodTypes: string[];
  address: string | null;
  description_nl: string | null;
  description_en: string | null;
  dress_code: string | null;
  essentials_nl: string | null;
  essentials_en: string | null;
  min_age: number | null;
  active: boolean;
  imageAssetId: string | null;
  imageUrl: string | null;
}

type DrawerView =
  | { kind: "detail" }
  | { kind: "edit-partner" }
  | { kind: "create-activity" }
  | { kind: "edit-activity"; activityId: number }
  | { kind: "create-restaurant" }
  | { kind: "edit-restaurant"; restaurantId: number };

// ─── Helpers ──────────────────────────────────────────────────────────────────

const INPUT =
  "w-full rounded-novel border border-cream-deep px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-periwinkle";

function splitTags(s: string): string[] {
  return s
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
}

/** Accessibility flags editor (spec G3, 2026-07-23): vocabulary checkboxes +
 *  the original free-text input, both editing the same comma-list state — so
 *  legacy/unusual tags survive round-trips while the shared vocabulary (which
 *  the matcher's soft profile signal keys on) is one click away. */
function AccessibilityFlagsField({
  value,
  onChange,
  t,
}: {
  value: string;
  onChange: (v: string) => void;
  t: ReturnType<typeof useTranslation>["t"];
}) {
  const current = splitTags(value);
  function toggle(flag: string) {
    const next = current.includes(flag)
      ? current.filter((f) => f !== flag)
      : [...current, flag];
    onChange(next.join(", "));
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {VENUE_ACCESSIBILITY_FLAGS.map((flag) => (
          <label key={flag} className="flex items-center gap-1.5 text-sm text-ink">
            <input
              type="checkbox"
              checked={current.includes(flag)}
              onChange={() => toggle(flag)}
              data-testid={`a11y-flag-${flag}`}
            />
            {t(`admin.partners.flag_${flag}`)}
          </label>
        ))}
      </div>
      <input
        className={INPUT}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="wheelchair, step_free"
      />
    </div>
  );
}

/** Restriction-model vocabulary editor (restriction-model 2026-07-24): the same
 *  checkboxes + free-text pattern as {@link AccessibilityFlagsField}, but bound
 *  to any restriction vocabulary (exposure_tags, dietary_options,
 *  allergy_accommodations). Both controls edit one comma-list state, so legacy
 *  tags survive round-trips while the matcher's vocabulary is one click away.
 *  `labelPrefix` selects the i18n slug labels (`admin.partners.<labelPrefix>_<slug>`). */
function VocabTagsField({
  value,
  onChange,
  t,
  vocab,
  labelPrefix,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  t: ReturnType<typeof useTranslation>["t"];
  vocab: readonly string[];
  labelPrefix: string;
  placeholder: string;
}) {
  const current = splitTags(value);
  function toggle(slug: string) {
    const next = current.includes(slug)
      ? current.filter((s) => s !== slug)
      : [...current, slug];
    onChange(next.join(", "));
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {vocab.map((slug) => (
          <label key={slug} className="flex items-center gap-1.5 text-sm text-ink">
            <input
              type="checkbox"
              checked={current.includes(slug)}
              onChange={() => toggle(slug)}
              data-testid={`${labelPrefix}-${slug}`}
            />
            {t(`admin.partners.${labelPrefix}_${slug}`)}
          </label>
        ))}
      </div>
      <input
        className={INPUT}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
    </div>
  );
}

function FieldRow({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
        {label}
      </p>
      {children}
      {hint && <p className="text-xs text-ink-soft/60">{hint}</p>}
    </div>
  );
}

function SaveFeedback({ msg, ok }: { msg: string; ok: boolean }) {
  return (
    <p className={`text-xs mt-1 ${ok ? "text-green-600" : "text-red-500"}`}>
      {msg}
    </p>
  );
}

// ─── Experience feel — the five taste-quiz axes ──────────────────────────────
// Every experience (activity OR restaurant) is scored on the SAME five axes the
// onboarding quiz asks the couple, so matching aligns like-for-like. The pole
// labels are reused from the quiz (onboarding.<axis>.poleL/R): -1 = left pole,
// +1 = right pole — identical semantics to the couple's answers.

// ─── Image upload field — shared idiom (mirrors TaxonEditForm) ──────────────
// Uploads to /admin/media and hands the resulting asset id + URL back to the
// owning form's state, with a thumbnail preview of whatever is currently set.

function ImageUploadField({
  imageUrl,
  onUploaded,
}: {
  imageUrl: string | null;
  onUploaded: (asset: { id: string; url: string }) => void;
}) {
  const { t } = useTranslation();
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(false);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadError(false);
    try {
      const { asset } = await api.postRaw<{ asset: { id: string; url: string } }>(
        "/admin/media", file, file.type,
      );
      onUploaded(asset);
    } catch (err) {
      // F11: surface upload failures instead of silently clearing the spinner —
      // a 500 / oversized-file rejection used to leave the admin with no signal.
      console.error("[PartnersTab] image upload failed", err);
      setUploadError(true);
    } finally {
      setUploading(false);
    }
  }

  return (
    <FieldRow label={t("admin.taxon.imageField")}>
      {imageUrl && (
        <img
          src={imageUrl}
          alt=""
          className="mb-2 h-24 w-full rounded-novel object-cover"
        />
      )}
      <input type="file" accept="image/png,image/jpeg" onChange={handleFile} />
      {uploading && (
        <span className="ml-2 text-[11px] text-ink-soft">
          {t("admin.taxon.uploading")}
        </span>
      )}
      {uploadError && <SaveFeedback msg={t("admin.taxon.uploadError")} ok={false} />}
    </FieldRow>
  );
}

function AxisScoreFields({
  values,
  onChange,
}: {
  values: AxisValues;
  onChange: (v: AxisValues) => void;
}) {
  const { t } = useTranslation();
  return (
    <FieldRow label={t("admin.partners.axisSection")}>
      <p className="text-xs text-ink-soft">{t("admin.partners.axisHint")}</p>
      <AxisSliders values={values} onChange={onChange} />
    </FieldRow>
  );
}

// ─── Partner form ─────────────────────────────────────────────────────────────

function PartnerForm({
  initial,
  partnerId,
  onDone,
  onCancel,
}: {
  initial?: PartnerFull;
  partnerId?: number;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const isEdit = partnerId !== undefined;

  const [companyName, setCompanyName] = useState(initial?.company_name ?? "");
  const [contactFirst, setContactFirst] = useState(
    initial?.contact_first ?? "",
  );
  const [contactLast, setContactLast] = useState(initial?.contact_last ?? "");
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [whatsapp, setWhatsapp] = useState(initial?.whatsapp ?? "");
  const [email, setEmail] = useState(initial?.email ?? "");
  const [website, setWebsite] = useState(initial?.website ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [imageAssetId, setImageAssetId] = useState<string | null>(
    initial?.imageAssetId ?? null,
  );
  const [imageUrl, setImageUrl] = useState<string | null>(
    initial?.imageUrl ?? null,
  );
  const [bookingChannel, setBookingChannel] = useState<string>(
    initial?.bookingChannel ?? "",
  );
  const [bookingProvider, setBookingProvider] = useState<string>(
    (initial?.bookingChannelDetails as { provider?: string } | undefined)?.provider ?? "",
  );
  const [bookingUrl, setBookingUrl] = useState<string>(
    (initial?.bookingChannelDetails as { bookingUrl?: string } | undefined)?.bookingUrl ?? "",
  );
  const [feedback, setFeedback] = useState<{ msg: string; ok: boolean } | null>(
    null,
  );

  const mutation = useMutation<unknown, Error, void>({
    mutationFn: () => {
      const body = {
        companyName: companyName.trim(),
        contactFirst: contactFirst.trim() || undefined,
        contactLast: contactLast.trim() || undefined,
        phone: phone.trim() || undefined,
        whatsapp: whatsapp.trim() || undefined,
        email: email.trim() || undefined,
        website: website.trim() || undefined,
        description: description.trim() || undefined,
        imageAssetId,
        imageUrl,
        bookingChannel: bookingChannel || undefined,
        bookingChannelDetails:
          bookingProvider || bookingUrl
            ? {
                ...(bookingProvider ? { provider: bookingProvider } : {}),
                ...(bookingUrl ? { bookingUrl } : {}),
              }
            : undefined,
      };
      return isEdit
        ? api.patch(`/admin/partners/${partnerId}`, body)
        : api.post("/admin/partners", body);
    },
    onSuccess: () => {
      setFeedback({ msg: t("admin.partners.saveSuccess"), ok: true });
      void qc.invalidateQueries({ queryKey: ["admin", "partners"] });
      if (partnerId) {
        void qc.invalidateQueries({
          queryKey: ["admin", "partner-detail", partnerId],
        });
      }
      setTimeout(onDone, 600);
    },
    onError: () => {
      setFeedback({ msg: t("admin.partners.saveError"), ok: false });
    },
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setFeedback(null);
        mutation.mutate();
      }}
      className="space-y-3 py-2"
    >
      <FieldRow label={t("admin.partners.companyName")}>
        <input
          required
          className={INPUT}
          value={companyName}
          onChange={(e) => setCompanyName(e.target.value)}
          data-testid="partner-company-name"
        />
      </FieldRow>
      <div className="grid grid-cols-2 gap-3">
        <FieldRow label={t("admin.partners.contactFirst")}>
          <input
            className={INPUT}
            value={contactFirst}
            onChange={(e) => setContactFirst(e.target.value)}
          />
        </FieldRow>
        <FieldRow label={t("admin.partners.contactLast")}>
          <input
            className={INPUT}
            value={contactLast}
            onChange={(e) => setContactLast(e.target.value)}
          />
        </FieldRow>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <FieldRow label={t("admin.partners.phone")}>
          <input
            type="tel"
            className={INPUT}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </FieldRow>
        <FieldRow label={t("admin.partners.whatsapp")}>
          <input
            type="tel"
            className={INPUT}
            value={whatsapp}
            onChange={(e) => setWhatsapp(e.target.value)}
          />
        </FieldRow>
      </div>
      <FieldRow label={t("admin.partners.email")}>
        <input
          type="email"
          className={INPUT}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </FieldRow>
      <FieldRow label={t("admin.partners.website")}>
        <input
          type="url"
          className={INPUT}
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
          placeholder="https://"
        />
      </FieldRow>
      <FieldRow label={t("admin.partners.description")}>
        <textarea
          className={INPUT}
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </FieldRow>
      <ImageUploadField
        imageUrl={imageUrl}
        onUploaded={(asset) => {
          setImageAssetId(asset.id);
          setImageUrl(asset.url);
        }}
      />
      <FieldRow label={t("admin.partners.bookingChannel")}>
        <select
          className={INPUT}
          data-testid="booking-channel"
          value={bookingChannel}
          onChange={(e) => setBookingChannel(e.target.value)}
        >
          <option value="">—</option>
          <option value="api">api</option>
          <option value="web_widget">web_widget</option>
          <option value="email">email</option>
          <option value="phone">phone</option>
          <option value="walk_in">walk_in</option>
        </select>
      </FieldRow>
      <div className="grid grid-cols-2 gap-3">
        <FieldRow label={t("admin.partners.bookingProvider")}>
          <input
            className={INPUT}
            value={bookingProvider}
            onChange={(e) => setBookingProvider(e.target.value)}
            placeholder="zenchef"
          />
        </FieldRow>
        <FieldRow label={t("admin.partners.bookingUrl")}>
          <input
            type="url"
            className={INPUT}
            value={bookingUrl}
            onChange={(e) => setBookingUrl(e.target.value)}
            placeholder="https://"
          />
        </FieldRow>
      </div>
      <div className="flex items-center gap-2 pt-1">
        <Button
          type="submit"
          variant="primary"
          size="sm"
          loading={mutation.isPending}
        >
          {isEdit
            ? t("admin.partners.savePartner")
            : t("admin.partners.createPartner")}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {t("admin.partners.cancel")}
        </Button>
      </div>
      {feedback && <SaveFeedback msg={feedback.msg} ok={feedback.ok} />}
    </form>
  );
}

// ─── Activity form ────────────────────────────────────────────────────────────

function ActivityForm({
  partnerId,
  activityId,
  onDone,
  onCancel,
}: {
  partnerId: number;
  activityId?: number;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const isEdit = activityId !== undefined;

  const detailQuery = useQuery<{ activity: ActivityFull }>({
    queryKey: ["admin", "activity-detail", activityId ?? 0],
    queryFn: () =>
      api.get<{ activity: ActivityFull }>(`/admin/activities/${activityId!}`),
    enabled: isEdit,
  });

  const act = detailQuery.data?.activity;

  const [name, setName] = useState(act?.name ?? "");
  const [lat, setLat] = useState(act != null ? String(act.lat) : "");
  const [lng, setLng] = useState(act != null ? String(act.lng) : "");
  const [priceTier, setPriceTier] = useState(
    act != null ? String(act.price_tier) : "2",
  );
  const [durationMin, setDurationMin] = useState(
    act?.duration_min != null ? String(act.duration_min) : "",
  );
  const [capacityMin, setCapacityMin] = useState(
    act != null ? String(act.capacity_min) : "1",
  );
  const [capacityMax, setCapacityMax] = useState(
    act != null ? String(act.capacity_max) : "99",
  );
  const [indoorOutdoor, setIndoorOutdoor] = useState(
    act?.indoor_outdoor ?? "indoor",
  );
  const [weatherSensitive, setWeatherSensitive] = useState(
    act?.weather_sensitive ?? false,
  );
  const [themeTags, setThemeTags] = useState(
    (act?.theme_tags ?? []).join(", "),
  );
  const [accessibilityFlags, setAccessibilityFlags] = useState(
    (act?.accessibility_flags ?? []).join(", "),
  );
  const [exposureTags, setExposureTags] = useState(
    (act?.exposure_tags ?? []).join(", "),
  );
  const [address, setAddress] = useState(act?.address ?? "");
  // Essentials for the T-24h send (spec H4) — surfaced venue-anonymously.
  const [dressCode, setDressCode] = useState(act?.dress_code ?? "");
  const [essentialsNl, setEssentialsNl] = useState(act?.essentials_nl ?? "");
  const [essentialsEn, setEssentialsEn] = useState(act?.essentials_en ?? "");
  const [minAge, setMinAge] = useState(act?.min_age != null ? String(act.min_age) : "");
  const [axes, setAxes] = useState<AxisValues>(toAxisValues(act?.axis_scores));
  const [categories, setCategories] = useState(
    (act?.categories ?? []).map((c) => c.category).join(", "),
  );
  const [imageAssetId, setImageAssetId] = useState<string | null>(
    act?.imageAssetId ?? null,
  );
  const [imageUrl, setImageUrl] = useState<string | null>(
    act?.imageUrl ?? null,
  );
  const [feedback, setFeedback] = useState<{ msg: string; ok: boolean } | null>(
    null,
  );

  // Sync form state once the edit detail arrives
  useEffect(() => {
    if (!act) return;
    setName(act.name);
    setLat(String(act.lat));
    setLng(String(act.lng));
    setPriceTier(String(act.price_tier));
    setDurationMin(act.duration_min != null ? String(act.duration_min) : "");
    setCapacityMin(String(act.capacity_min));
    setCapacityMax(String(act.capacity_max));
    setIndoorOutdoor(act.indoor_outdoor ?? "indoor");
    setWeatherSensitive(act.weather_sensitive);
    setThemeTags(act.theme_tags.join(", "));
    setAccessibilityFlags(act.accessibility_flags.join(", "));
    setExposureTags(act.exposure_tags.join(", "));
    setAddress(act.address ?? "");
    setDressCode(act.dress_code ?? "");
    setEssentialsNl(act.essentials_nl ?? "");
    setEssentialsEn(act.essentials_en ?? "");
    setMinAge(act.min_age != null ? String(act.min_age) : "");
    setAxes(toAxisValues(act.axis_scores));
    setCategories((act.categories ?? []).map((c) => c.category).join(", "));
    setImageAssetId(act.imageAssetId ?? null);
    setImageUrl(act.imageUrl ?? null);
  }, [detailQuery.data]);

  const mutation = useMutation<unknown, Error, void>({
    mutationFn: () => {
      const body = {
        name: name.trim(),
        lat: parseFloat(lat),
        lng: parseFloat(lng),
        priceTier: parseInt(priceTier, 10),
        durationMin: durationMin ? parseInt(durationMin, 10) : undefined,
        capacityMin: parseInt(capacityMin, 10),
        capacityMax: parseInt(capacityMax, 10),
        indoorOutdoor: indoorOutdoor || undefined,
        weatherSensitive,
        themeTags: splitTags(themeTags),
        accessibilityFlags: splitTags(accessibilityFlags),
        exposureTags: splitTags(exposureTags),
        address: address.trim() || undefined,
        dressCode: dressCode.trim() || undefined,
        essentialsNl: essentialsNl.trim() || undefined,
        essentialsEn: essentialsEn.trim() || undefined,
        minAge: minAge ? parseInt(minAge, 10) : undefined,
        // Same five taste-quiz axes as the couple's onboarding answers.
        axisScores: axes,
        // Categories power chosen-category matching + the browse lanes; a
        // partner-added experience without one is invisible to category picks.
        categories: splitTags(categories).map((category) => ({
          category: category.toLowerCase(),
          weight: 0.8,
        })),
        imageAssetId,
        imageUrl,
      };
      return isEdit
        ? api.patch(`/admin/activities/${activityId}`, body)
        : api.post("/admin/activities", { ...body, partnerId });
    },
    onSuccess: () => {
      setFeedback({ msg: t("admin.partners.saveSuccess"), ok: true });
      void qc.invalidateQueries({
        queryKey: ["admin", "partner-detail", partnerId],
      });
      if (activityId) {
        void qc.invalidateQueries({
          queryKey: ["admin", "activity-detail", activityId],
        });
      }
      setTimeout(onDone, 600);
    },
    onError: () => {
      setFeedback({ msg: t("admin.partners.saveError"), ok: false });
    },
  });

  if (isEdit && detailQuery.isLoading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} radius="sm" className="h-8 w-full" />
        ))}
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setFeedback(null);
        mutation.mutate();
      }}
      className="space-y-3 py-2"
    >
      <FieldRow label={t("admin.partners.activityNameLabel")}>
        <input
          required
          className={INPUT}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </FieldRow>
      <div className="grid grid-cols-2 gap-3">
        <FieldRow label={t("admin.partners.lat")}>
          <input
            required
            type="number"
            step="any"
            className={INPUT}
            value={lat}
            onChange={(e) => setLat(e.target.value)}
            placeholder="51.22"
          />
        </FieldRow>
        <FieldRow label={t("admin.partners.lng")}>
          <input
            required
            type="number"
            step="any"
            className={INPUT}
            value={lng}
            onChange={(e) => setLng(e.target.value)}
            placeholder="4.40"
          />
        </FieldRow>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <FieldRow label={t("admin.partners.priceTier")}>
          <input
            required
            type="number"
            min="1"
            max="4"
            className={INPUT}
            value={priceTier}
            onChange={(e) => setPriceTier(e.target.value)}
          />
        </FieldRow>
        <FieldRow label={t("admin.partners.capacityMin")}>
          <input
            type="number"
            min="1"
            className={INPUT}
            value={capacityMin}
            onChange={(e) => setCapacityMin(e.target.value)}
          />
        </FieldRow>
        <FieldRow label={t("admin.partners.capacityMax")}>
          <input
            type="number"
            min="1"
            className={INPUT}
            value={capacityMax}
            onChange={(e) => setCapacityMax(e.target.value)}
          />
        </FieldRow>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <FieldRow label={t("admin.partners.durationMin")}>
          <input
            type="number"
            min="1"
            className={INPUT}
            value={durationMin}
            onChange={(e) => setDurationMin(e.target.value)}
            placeholder="60"
          />
        </FieldRow>
        <FieldRow label={t("admin.partners.indoorOutdoor")}>
          <select
            className={INPUT}
            value={indoorOutdoor}
            onChange={(e) => setIndoorOutdoor(e.target.value)}
          >
            <option value="indoor">{t("admin.partners.indoor")}</option>
            <option value="outdoor">{t("admin.partners.outdoor")}</option>
            <option value="both">{t("admin.partners.both")}</option>
          </select>
        </FieldRow>
      </div>
      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          id="act-weather-sensitive"
          checked={weatherSensitive}
          onChange={(e) => setWeatherSensitive(e.target.checked)}
          className="rounded border-cream-deep text-periwinkle focus:ring-periwinkle"
        />
        <label htmlFor="act-weather-sensitive" className="text-sm text-ink">
          {t("admin.partners.weatherSensitive")}
        </label>
      </div>
      <AxisScoreFields values={axes} onChange={setAxes} />
      <FieldRow label={t("admin.partners.activityCategories")}>
        <input
          className={INPUT}
          value={categories}
          onChange={(e) => setCategories(e.target.value)}
          placeholder="creative, culinary"
        />
      </FieldRow>
      <FieldRow label={t("admin.partners.themeTags")}>
        <input
          className={INPUT}
          value={themeTags}
          onChange={(e) => setThemeTags(e.target.value)}
          placeholder="artsy, cozy"
        />
      </FieldRow>
      <FieldRow label={t("admin.partners.accessibilityFlags")}>
        <AccessibilityFlagsField
          value={accessibilityFlags}
          onChange={setAccessibilityFlags}
          t={t}
        />
      </FieldRow>
      <FieldRow label={t("admin.partners.exposureTags")} hint={t("admin.partners.exposureTagsHint")}>
        <VocabTagsField
          value={exposureTags}
          onChange={setExposureTags}
          t={t}
          vocab={EXPOSURE_TAGS}
          labelPrefix="exposure"
          placeholder="heights, water"
        />
      </FieldRow>
      <FieldRow label={t("admin.partners.address")}>
        <input
          className={INPUT}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="Lange Nieuwstraat 1, Antwerp"
        />
      </FieldRow>
      {/* Essentials for the T-24h send (spec H4) — venue-anonymous copy. */}
      <div className="grid grid-cols-2 gap-3">
        <FieldRow label={t("admin.partners.dressCode")}>
          <input
            className={INPUT}
            value={dressCode}
            onChange={(e) => setDressCode(e.target.value)}
            data-testid="essentials-dress-code"
            placeholder="sportief, dichte schoenen"
          />
        </FieldRow>
        <FieldRow label={t("admin.partners.minAge")}>
          <input
            type="number"
            min="0"
            max="21"
            className={INPUT}
            value={minAge}
            onChange={(e) => setMinAge(e.target.value)}
            data-testid="essentials-min-age"
          />
        </FieldRow>
      </div>
      <FieldRow label={t("admin.partners.essentialsNl")} hint={t("admin.partners.essentialsHint")}>
        <textarea
          className={INPUT}
          rows={2}
          value={essentialsNl}
          onChange={(e) => setEssentialsNl(e.target.value)}
          data-testid="essentials-nl"
        />
      </FieldRow>
      <FieldRow label={t("admin.partners.essentialsEn")}>
        <textarea
          className={INPUT}
          rows={2}
          value={essentialsEn}
          onChange={(e) => setEssentialsEn(e.target.value)}
          data-testid="essentials-en"
        />
      </FieldRow>
      <ImageUploadField
        imageUrl={imageUrl}
        onUploaded={(asset) => {
          setImageAssetId(asset.id);
          setImageUrl(asset.url);
        }}
      />
      <div className="flex items-center gap-2 pt-1">
        <Button
          type="submit"
          variant="primary"
          size="sm"
          loading={mutation.isPending}
        >
          {isEdit
            ? t("admin.partners.savePartner")
            : t("admin.partners.createActivity")}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {t("admin.partners.cancel")}
        </Button>
      </div>
      {feedback && <SaveFeedback msg={feedback.msg} ok={feedback.ok} />}
    </form>
  );
}

// ─── Restaurant form ──────────────────────────────────────────────────────────

function RestaurantForm({
  partnerId,
  restaurantId,
  onDone,
  onCancel,
}: {
  partnerId: number;
  restaurantId?: number;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const isEdit = restaurantId !== undefined;

  const detailQuery = useQuery<{ restaurant: RestaurantFull }>({
    queryKey: ["admin", "restaurant-detail", restaurantId ?? 0],
    queryFn: () =>
      api.get<{ restaurant: RestaurantFull }>(
        `/admin/restaurants/${restaurantId!}`,
      ),
    enabled: isEdit,
  });

  const rest = detailQuery.data?.restaurant;

  const [name, setName] = useState(rest?.name ?? "");
  const [lat, setLat] = useState(rest != null ? String(rest.lat) : "");
  const [lng, setLng] = useState(rest != null ? String(rest.lng) : "");
  const [priceTier, setPriceTier] = useState(
    rest != null ? String(rest.price_tier) : "2",
  );
  const [capacityMax, setCapacityMax] = useState(
    rest != null ? String(rest.capacity_max) : "99",
  );
  const [axes, setAxes] = useState<AxisValues>(
    toAxisValues(
      rest != null
        ? {
            active_calm: rest.axis_active_calm,
            handson_spectator: rest.axis_handson_spectator,
            novelty_comfort: rest.axis_novelty_comfort,
            heady_sensory: rest.axis_heady_sensory,
            lively_intimate: rest.axis_lively_intimate,
          }
        : null,
    ),
  );
  const [themeTags, setThemeTags] = useState(
    (rest?.theme_tags ?? []).join(", "),
  );
  const [foodTypes, setFoodTypes] = useState(
    (rest?.foodTypes ?? []).join(", "),
  );
  const [accessibilityFlags, setAccessibilityFlags] = useState(
    (rest?.accessibility_flags ?? []).join(", "),
  );
  const [dietaryOptions, setDietaryOptions] = useState(
    (rest?.dietary_options ?? []).join(", "),
  );
  const [allergyAccommodations, setAllergyAccommodations] = useState(
    (rest?.allergy_accommodations ?? []).join(", "),
  );
  const [address, setAddress] = useState(rest?.address ?? "");
  // Essentials for the T-24h send (spec H4) — surfaced venue-anonymously.
  const [dressCode, setDressCode] = useState(rest?.dress_code ?? "");
  const [essentialsNl, setEssentialsNl] = useState(rest?.essentials_nl ?? "");
  const [essentialsEn, setEssentialsEn] = useState(rest?.essentials_en ?? "");
  const [minAge, setMinAge] = useState(rest?.min_age != null ? String(rest.min_age) : "");
  const [imageAssetId, setImageAssetId] = useState<string | null>(
    rest?.imageAssetId ?? null,
  );
  const [imageUrl, setImageUrl] = useState<string | null>(
    rest?.imageUrl ?? null,
  );
  const [feedback, setFeedback] = useState<{ msg: string; ok: boolean } | null>(
    null,
  );

  useEffect(() => {
    if (!rest) return;
    setName(rest.name);
    setLat(String(rest.lat));
    setLng(String(rest.lng));
    setPriceTier(String(rest.price_tier));
    setCapacityMax(String(rest.capacity_max));
    setAxes(
      toAxisValues({
        active_calm: rest.axis_active_calm,
        handson_spectator: rest.axis_handson_spectator,
        novelty_comfort: rest.axis_novelty_comfort,
        heady_sensory: rest.axis_heady_sensory,
        lively_intimate: rest.axis_lively_intimate,
      }),
    );
    setThemeTags(rest.theme_tags.join(", "));
    setFoodTypes(rest.foodTypes.join(", "));
    setAccessibilityFlags(rest.accessibility_flags.join(", "));
    setDietaryOptions(rest.dietary_options.join(", "));
    setAllergyAccommodations(rest.allergy_accommodations.join(", "));
    setAddress(rest.address ?? "");
    setDressCode(rest.dress_code ?? "");
    setEssentialsNl(rest.essentials_nl ?? "");
    setEssentialsEn(rest.essentials_en ?? "");
    setMinAge(rest.min_age != null ? String(rest.min_age) : "");
    setImageAssetId(rest.imageAssetId ?? null);
    setImageUrl(rest.imageUrl ?? null);
  }, [detailQuery.data]);

  const mutation = useMutation<unknown, Error, void>({
    mutationFn: () => {
      const body = {
        name: name.trim(),
        lat: parseFloat(lat),
        lng: parseFloat(lng),
        priceTier: parseInt(priceTier, 10),
        capacityMax: parseInt(capacityMax, 10),
        // Same five taste-quiz axes as the couple's onboarding answers.
        axisActiveCalm: axes.active_calm,
        axisHandsonSpectator: axes.handson_spectator,
        axisNoveltyComfort: axes.novelty_comfort,
        axisHeadySensory: axes.heady_sensory,
        axisLivelyIntimate: axes.lively_intimate,
        themeTags: splitTags(themeTags),
        foodTypes: splitTags(foodTypes),
        accessibilityFlags: splitTags(accessibilityFlags),
        dietaryOptions: splitTags(dietaryOptions),
        allergyAccommodations: splitTags(allergyAccommodations),
        address: address.trim() || undefined,
        dressCode: dressCode.trim() || undefined,
        essentialsNl: essentialsNl.trim() || undefined,
        essentialsEn: essentialsEn.trim() || undefined,
        minAge: minAge ? parseInt(minAge, 10) : undefined,
        imageAssetId,
        imageUrl,
      };
      return isEdit
        ? api.patch(`/admin/restaurants/${restaurantId}`, body)
        : api.post("/admin/restaurants", { ...body, partnerId });
    },
    onSuccess: () => {
      setFeedback({ msg: t("admin.partners.saveSuccess"), ok: true });
      void qc.invalidateQueries({
        queryKey: ["admin", "partner-detail", partnerId],
      });
      if (restaurantId) {
        void qc.invalidateQueries({
          queryKey: ["admin", "restaurant-detail", restaurantId],
        });
      }
      setTimeout(onDone, 600);
    },
    onError: () => {
      setFeedback({ msg: t("admin.partners.saveError"), ok: false });
    },
  });

  if (isEdit && detailQuery.isLoading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} radius="sm" className="h-8 w-full" />
        ))}
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setFeedback(null);
        mutation.mutate();
      }}
      className="space-y-3 py-2"
    >
      <FieldRow label={t("admin.partners.restaurantNameLabel")}>
        <input
          required
          className={INPUT}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </FieldRow>
      <div className="grid grid-cols-2 gap-3">
        <FieldRow label={t("admin.partners.lat")}>
          <input
            required
            type="number"
            step="any"
            className={INPUT}
            value={lat}
            onChange={(e) => setLat(e.target.value)}
            placeholder="51.22"
          />
        </FieldRow>
        <FieldRow label={t("admin.partners.lng")}>
          <input
            required
            type="number"
            step="any"
            className={INPUT}
            value={lng}
            onChange={(e) => setLng(e.target.value)}
            placeholder="4.40"
          />
        </FieldRow>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <FieldRow label={t("admin.partners.priceTier")}>
          <input
            required
            type="number"
            min="1"
            max="4"
            className={INPUT}
            value={priceTier}
            onChange={(e) => setPriceTier(e.target.value)}
          />
        </FieldRow>
        <FieldRow label={t("admin.partners.capacityMax")}>
          <input
            type="number"
            min="1"
            className={INPUT}
            value={capacityMax}
            onChange={(e) => setCapacityMax(e.target.value)}
          />
        </FieldRow>
      </div>
      <AxisScoreFields values={axes} onChange={setAxes} />
      <FieldRow label={t("admin.partners.themeTags")}>
        <input
          className={INPUT}
          value={themeTags}
          onChange={(e) => setThemeTags(e.target.value)}
          placeholder="foodie, cozy"
        />
      </FieldRow>
      <FieldRow label={t("admin.partners.foodTypes")}>
        <input
          className={INPUT}
          value={foodTypes}
          onChange={(e) => setFoodTypes(e.target.value)}
          placeholder="italian, pizza"
        />
      </FieldRow>
      <FieldRow label={t("admin.partners.accessibilityFlags")}>
        <input
          className={INPUT}
          value={accessibilityFlags}
          onChange={(e) => setAccessibilityFlags(e.target.value)}
          placeholder="wheelchair"
        />
      </FieldRow>
      <FieldRow label={t("admin.partners.dietaryOptions")} hint={t("admin.partners.dietaryOptionsHint")}>
        <VocabTagsField
          value={dietaryOptions}
          onChange={setDietaryOptions}
          t={t}
          vocab={DIETARY_OPTIONS}
          labelPrefix="dietary"
          placeholder="vegetarian, vegan"
        />
      </FieldRow>
      <FieldRow label={t("admin.partners.allergyAccommodations")} hint={t("admin.partners.allergyAccommodationsHint")}>
        <VocabTagsField
          value={allergyAccommodations}
          onChange={setAllergyAccommodations}
          t={t}
          vocab={ALLERGY_OPTIONS}
          labelPrefix="allergy"
          placeholder="gluten, nuts"
        />
      </FieldRow>
      <FieldRow label={t("admin.partners.address")}>
        <input
          className={INPUT}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="Korte Gasthuisstraat 1, Antwerp"
        />
      </FieldRow>
      {/* Essentials for the T-24h send (spec H4) — venue-anonymous copy. */}
      <div className="grid grid-cols-2 gap-3">
        <FieldRow label={t("admin.partners.dressCode")}>
          <input
            className={INPUT}
            value={dressCode}
            onChange={(e) => setDressCode(e.target.value)}
            data-testid="essentials-dress-code"
            placeholder="smart casual"
          />
        </FieldRow>
        <FieldRow label={t("admin.partners.minAge")}>
          <input
            type="number"
            min="0"
            max="21"
            className={INPUT}
            value={minAge}
            onChange={(e) => setMinAge(e.target.value)}
            data-testid="essentials-min-age"
          />
        </FieldRow>
      </div>
      <FieldRow label={t("admin.partners.essentialsNl")} hint={t("admin.partners.essentialsHint")}>
        <textarea
          className={INPUT}
          rows={2}
          value={essentialsNl}
          onChange={(e) => setEssentialsNl(e.target.value)}
          data-testid="essentials-nl"
        />
      </FieldRow>
      <FieldRow label={t("admin.partners.essentialsEn")}>
        <textarea
          className={INPUT}
          rows={2}
          value={essentialsEn}
          onChange={(e) => setEssentialsEn(e.target.value)}
          data-testid="essentials-en"
        />
      </FieldRow>
      <ImageUploadField
        imageUrl={imageUrl}
        onUploaded={(asset) => {
          setImageAssetId(asset.id);
          setImageUrl(asset.url);
        }}
      />
      <div className="flex items-center gap-2 pt-1">
        <Button
          type="submit"
          variant="primary"
          size="sm"
          loading={mutation.isPending}
        >
          {isEdit
            ? t("admin.partners.savePartner")
            : t("admin.partners.createRestaurant")}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {t("admin.partners.cancel")}
        </Button>
      </div>
      {feedback && <SaveFeedback msg={feedback.msg} ok={feedback.ok} />}
    </form>
  );
}

// ─── Partner detail drawer ────────────────────────────────────────────────────

function PartnerDetailDrawer({
  partnerId,
  onClose,
}: {
  partnerId: number;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const closeRef = useRef<HTMLButtonElement>(null);
  const [view, setView] = useState<DrawerView>({ kind: "detail" });

  const detailQuery = useQuery<{ partner: PartnerFull }>({
    queryKey: ["admin", "partner-detail", partnerId],
    queryFn: () =>
      api.get<{ partner: PartnerFull }>(`/admin/partners/${partnerId}`),
  });

  const archivePartnerMutation = useMutation<unknown, Error, boolean>({
    mutationFn: (active) =>
      api.patch(`/admin/partners/${partnerId}`, { active }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["admin", "partners"] });
      void qc.invalidateQueries({
        queryKey: ["admin", "partner-detail", partnerId],
      });
    },
    onError: () => {
      notifyCritical(
        "admin/partner-archive",
        `Failed to toggle partner ${partnerId}`,
      );
    },
  });

  const archiveActivityMutation = useMutation<
    unknown,
    Error,
    { activityId: number; active: boolean }
  >({
    mutationFn: ({ activityId, active }) =>
      api.patch(`/admin/activities/${activityId}`, { active }),
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: ["admin", "partner-detail", partnerId],
      });
    },
    onError: () => {
      notifyCritical("admin/activity-archive", "Failed to toggle activity");
    },
  });

  const archiveRestaurantMutation = useMutation<
    unknown,
    Error,
    { restaurantId: number; active: boolean }
  >({
    mutationFn: ({ restaurantId, active }) =>
      api.patch(`/admin/restaurants/${restaurantId}`, { active }),
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: ["admin", "partner-detail", partnerId],
      });
    },
    onError: () => {
      notifyCritical(
        "admin/restaurant-archive",
        "Failed to toggle restaurant",
      );
    },
  });

  useEffect(() => {
    if (detailQuery.isError) {
      notifyCritical(
        "admin/partner-detail",
        `Failed to load partner ${partnerId}`,
      );
    }
  }, [detailQuery.isError, partnerId]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [onClose]);

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  const partner = detailQuery.data?.partner;

  function drawerTitle() {
    if (view.kind === "edit-partner") return t("admin.partners.editPartner");
    if (view.kind === "create-activity") return t("admin.partners.newActivity");
    if (view.kind === "edit-activity") return t("admin.partners.editActivity");
    if (view.kind === "create-restaurant")
      return t("admin.partners.newRestaurant");
    if (view.kind === "edit-restaurant")
      return t("admin.partners.editRestaurant");
    return partner?.company_name ?? "—";
  }

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-black/30"
        aria-hidden="true"
        onClick={onClose}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={t("admin.partners.drawerTitle")}
        className="fixed inset-y-0 right-0 z-50 flex w-full max-w-xl flex-col overflow-hidden bg-white shadow-xl"
        data-testid="partner-detail-drawer"
      >
        {/* Header */}
        <div className="flex flex-shrink-0 items-center justify-between border-b border-cream-deep bg-cream px-5 py-4">
          <div className="flex items-center gap-2 min-w-0">
            {view.kind !== "detail" && (
              <button
                className="shrink-0 text-xs text-periwinkle underline hover:no-underline"
                onClick={() => setView({ kind: "detail" })}
              >
                ← {t("admin.partners.back")}
              </button>
            )}
            <p className="truncate font-semibold text-ink">{drawerTitle()}</p>
            {partner && !partner.active && (
              <Tag className="shrink-0 text-xs">{t("admin.partners.archivedLabel")}</Tag>
            )}
          </div>
          <button
            ref={closeRef}
            onClick={onClose}
            className="ml-2 shrink-0 rounded px-2 py-1 text-sm font-medium text-ink-soft hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle"
            aria-label={t("admin.partners.close")}
          >
            {t("admin.partners.close")}
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-6 overflow-y-auto p-5">
          {detailQuery.isLoading ? (
            <div
              role="status"
              aria-label={t("common.loading")}
              className="space-y-3"
            >
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} radius="md" className="h-8 w-full" />
              ))}
            </div>
          ) : detailQuery.isError ? (
            <QueryError onRetry={() => void detailQuery.refetch()} />
          ) : partner ? (
            <>
              {view.kind === "edit-partner" && (
                <PartnerForm
                  initial={partner}
                  partnerId={partnerId}
                  onDone={() => setView({ kind: "detail" })}
                  onCancel={() => setView({ kind: "detail" })}
                />
              )}
              {view.kind === "create-activity" && (
                <ActivityForm
                  partnerId={partnerId}
                  onDone={() => setView({ kind: "detail" })}
                  onCancel={() => setView({ kind: "detail" })}
                />
              )}
              {view.kind === "edit-activity" && (
                <ActivityForm
                  partnerId={partnerId}
                  activityId={view.activityId}
                  onDone={() => setView({ kind: "detail" })}
                  onCancel={() => setView({ kind: "detail" })}
                />
              )}
              {view.kind === "create-restaurant" && (
                <RestaurantForm
                  partnerId={partnerId}
                  onDone={() => setView({ kind: "detail" })}
                  onCancel={() => setView({ kind: "detail" })}
                />
              )}
              {view.kind === "edit-restaurant" && (
                <RestaurantForm
                  partnerId={partnerId}
                  restaurantId={view.restaurantId}
                  onDone={() => setView({ kind: "detail" })}
                  onCancel={() => setView({ kind: "detail" })}
                />
              )}

              {view.kind === "detail" && (
                <>
                  {/* Contact section */}
                  <section aria-label={t("admin.partners.contactSection")}>
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-soft">
                        {t("admin.partners.contactSection")}
                      </h3>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setView({ kind: "edit-partner" })}
                      >
                        {t("admin.partners.editPartner")}
                      </Button>
                    </div>
                    {partner.imageUrl && (
                      <img
                        src={partner.imageUrl}
                        alt=""
                        className="mb-3 h-20 w-20 rounded-novel object-cover"
                        data-testid="partner-card-image"
                      />
                    )}
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                      {(partner.contact_first || partner.contact_last) && (
                        <div className="col-span-2">
                          <dt className="text-xs text-ink-soft/60">
                            {t("admin.partners.contactFirst")} /{" "}
                            {t("admin.partners.contactLast")}
                          </dt>
                          <dd className="text-ink">
                            {[partner.contact_first, partner.contact_last]
                              .filter(Boolean)
                              .join(" ")}
                          </dd>
                        </div>
                      )}
                      {partner.email && (
                        <div>
                          <dt className="text-xs text-ink-soft/60">
                            {t("admin.partners.email")}
                          </dt>
                          <dd className="text-ink">{partner.email}</dd>
                        </div>
                      )}
                      {partner.phone && (
                        <div>
                          <dt className="text-xs text-ink-soft/60">
                            {t("admin.partners.phone")}
                          </dt>
                          <dd className="text-ink">{partner.phone}</dd>
                        </div>
                      )}
                      {partner.whatsapp && (
                        <div>
                          <dt className="text-xs text-ink-soft/60">
                            {t("admin.partners.whatsapp")}
                          </dt>
                          <dd className="text-ink">{partner.whatsapp}</dd>
                        </div>
                      )}
                      {partner.website && (
                        <div className="col-span-2">
                          <dt className="text-xs text-ink-soft/60">
                            {t("admin.partners.website")}
                          </dt>
                          <dd>
                            <a
                              href={partner.website}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs text-periwinkle underline"
                            >
                              {partner.website}
                            </a>
                          </dd>
                        </div>
                      )}
                      {(() => {
                        const bcd = (partner.bookingChannelDetails ?? {}) as {
                          bookingUrl?: string; apiBase?: string; provider?: string;
                        };
                        const url = bcd.bookingUrl ?? bcd.apiBase ?? null;
                        if (!url && !partner.bookingChannel) return null;
                        return (
                          <div className="col-span-2">
                            <dt className="text-xs text-ink-soft/60">
                              {t("admin.partners.bookingChannel")}
                            </dt>
                            <dd className="text-ink">
                              {partner.bookingChannel ?? "—"}
                              {url && (
                                <>
                                  {" · "}
                                  <a
                                    href={url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    data-testid="partner-booking-link"
                                    className="text-xs text-periwinkle underline"
                                  >
                                    {t("admin.discovery.openBooking")}
                                    {bcd.provider ? ` (${bcd.provider})` : ""} ↗
                                  </a>
                                </>
                              )}
                            </dd>
                          </div>
                        );
                      })()}
                      {partner.description && (
                        <div className="col-span-2">
                          <dt className="text-xs text-ink-soft/60">
                            {t("admin.partners.description")}
                          </dt>
                          <dd className="text-ink">{partner.description}</dd>
                        </div>
                      )}
                    </dl>
                    <div className="mt-4 border-t border-cream-deep pt-3">
                      <Button
                        variant="ghost"
                        size="sm"
                        loading={archivePartnerMutation.isPending}
                        onClick={() =>
                          archivePartnerMutation.mutate(!partner.active)
                        }
                      >
                        {partner.active
                          ? t("admin.partners.archiveAction")
                          : t("admin.partners.restoreAction")}
                      </Button>
                    </div>
                  </section>

                  {/* Activities section */}
                  <section aria-label={t("admin.partners.activitiesSection")}>
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-soft">
                        {t("admin.partners.activitiesSection")}
                      </h3>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setView({ kind: "create-activity" })}
                        data-testid="new-activity-btn"
                      >
                        {t("admin.partners.newActivity")}
                      </Button>
                    </div>
                    {partner.activities.length === 0 ? (
                      <p className="text-sm text-ink-soft">
                        {t("admin.partners.noActivities")}
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {partner.activities.map((act) => (
                          <li
                            key={act.activity_id}
                            className={`flex items-start justify-between rounded-novel border px-3 py-2 ${
                              act.active
                                ? "border-cream-deep bg-white"
                                : "border-cream-deep bg-cream opacity-60"
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-ink text-sm">
                                {act.name}
                              </p>
                              <p className="text-xs text-ink-soft">
                                {"€".repeat(act.price_tier)}
                                {act.indoor_outdoor
                                  ? ` · ${act.indoor_outdoor}`
                                  : ""}
                                {act.weather_sensitive ? " · ☂" : ""}
                              </p>
                              {act.theme_tags.length > 0 && (
                                <div className="mt-1 flex flex-wrap gap-1">
                                  {act.theme_tags.map((tag) => (
                                    <Tag key={tag} className="text-xs">
                                      {tag}
                                    </Tag>
                                  ))}
                                </div>
                              )}
                            </div>
                            <div className="ml-2 flex shrink-0 gap-3">
                              <button
                                className="text-xs text-periwinkle underline hover:no-underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-periwinkle"
                                onClick={() =>
                                  setView({
                                    kind: "edit-activity",
                                    activityId: act.activity_id,
                                  })
                                }
                              >
                                {t("admin.partners.edit")}
                              </button>
                              <button
                                className="text-xs text-ink-soft underline hover:no-underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-periwinkle"
                                onClick={() =>
                                  archiveActivityMutation.mutate({
                                    activityId: act.activity_id,
                                    active: !act.active,
                                  })
                                }
                              >
                                {act.active
                                  ? t("admin.partners.archiveAction")
                                  : t("admin.partners.restoreAction")}
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>

                  {/* Restaurants section */}
                  <section aria-label={t("admin.partners.restaurantsSection")}>
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-soft">
                        {t("admin.partners.restaurantsSection")}
                      </h3>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setView({ kind: "create-restaurant" })}
                        data-testid="new-restaurant-btn"
                      >
                        {t("admin.partners.newRestaurant")}
                      </Button>
                    </div>
                    {partner.restaurants.length === 0 ? (
                      <p className="text-sm text-ink-soft">
                        {t("admin.partners.noRestaurants")}
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {partner.restaurants.map((r) => (
                          <li
                            key={r.restaurant_id}
                            className={`flex items-start justify-between rounded-novel border px-3 py-2 ${
                              r.active
                                ? "border-cream-deep bg-white"
                                : "border-cream-deep bg-cream opacity-60"
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-ink text-sm">
                                {r.name}
                              </p>
                              <p className="text-xs text-ink-soft">
                                {"€".repeat(r.price_tier)}
                              </p>
                              {r.theme_tags.length > 0 && (
                                <div className="mt-1 flex flex-wrap gap-1">
                                  {r.theme_tags.map((tag) => (
                                    <Tag key={tag} className="text-xs">
                                      {tag}
                                    </Tag>
                                  ))}
                                </div>
                              )}
                            </div>
                            <div className="ml-2 flex shrink-0 gap-3">
                              <button
                                className="text-xs text-periwinkle underline hover:no-underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-periwinkle"
                                onClick={() =>
                                  setView({
                                    kind: "edit-restaurant",
                                    restaurantId: r.restaurant_id,
                                  })
                                }
                              >
                                {t("admin.partners.edit")}
                              </button>
                              <button
                                className="text-xs text-ink-soft underline hover:no-underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-periwinkle"
                                onClick={() =>
                                  archiveRestaurantMutation.mutate({
                                    restaurantId: r.restaurant_id,
                                    active: !r.active,
                                  })
                                }
                              >
                                {r.active
                                  ? t("admin.partners.archiveAction")
                                  : t("admin.partners.restoreAction")}
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </>
              )}
            </>
          ) : null}
        </div>
      </aside>
    </>
  );
}

// ─── PartnersTab ──────────────────────────────────────────────────────────────

const PAGE_LIMIT = 20;

export function PartnersTab() {
  const { t } = useTranslation();
  const [rawSearch, setRawSearch] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [selectedPartnerId, setSelectedPartnerId] = useState<number | null>(
    null,
  );
  const [showCreateForm, setShowCreateForm] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const qc = useQueryClient();

  function handleSearch(v: string) {
    setRawSearch(v);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setSearch(v.trim());
      setPage(1);
    }, 300);
  }

  const listQuery = useQuery<PartnerListData>({
    queryKey: ["admin", "partners", search, page, includeArchived],
    queryFn: () =>
      api.get<PartnerListData>(
        `/admin/partners?q=${encodeURIComponent(search)}&page=${page}&includeArchived=${String(includeArchived)}`,
      ),
  });

  useEffect(() => {
    if (listQuery.isError) {
      notifyCritical("admin/partners-list", "Failed to load partners");
    }
  }, [listQuery.isError]);

  const partners = listQuery.data?.partners ?? [];
  const total = listQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT));

  return (
    <div className="space-y-4">
      {/* Toolbar — always rendered so it's accessible immediately */}
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={rawSearch}
          onChange={(e) => handleSearch(e.target.value)}
          placeholder={t("admin.partners.searchPlaceholder")}
          aria-label={t("admin.partners.searchPlaceholder")}
          className="min-w-[200px] flex-1 max-w-sm rounded-novel border border-cream-deep px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-periwinkle"
          data-testid="partners-search"
        />
        <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-soft">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => {
              setIncludeArchived(e.target.checked);
              setPage(1);
            }}
            className="rounded border-cream-deep text-periwinkle focus:ring-periwinkle"
          />
          {t("admin.partners.showArchived")}
        </label>
        {listQuery.isFetching && (
          <span className="text-xs text-ink-soft">{t("common.loading")}</span>
        )}
        <div className="ml-auto">
          <Button
            variant="primary"
            size="sm"
            onClick={() => setShowCreateForm((v) => !v)}
            data-testid="new-partner-btn"
          >
            {t("admin.partners.newPartner")}
          </Button>
        </div>
      </div>

      {/* Inline create form */}
      {showCreateForm && (
        <div className="rounded-novel border border-violet-200 bg-cream/50 p-4">
          <h3 className="mb-3 text-sm font-semibold text-ink">
            {t("admin.partners.newPartner")}
          </h3>
          <PartnerForm
            onDone={() => {
              setShowCreateForm(false);
              void qc.invalidateQueries({ queryKey: ["admin", "partners"] });
            }}
            onCancel={() => setShowCreateForm(false)}
          />
        </div>
      )}

      {/* List area */}
      {listQuery.isLoading ? (
        <div
          role="status"
          aria-label={t("common.loading")}
          className="space-y-2 py-4"
        >
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} radius="md" className="h-12 w-full" />
          ))}
        </div>
      ) : listQuery.isError ? (
        <QueryError onRetry={() => void listQuery.refetch()} />
      ) : partners.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-16">
          <span className="font-marker text-2xl text-ink-soft/40">novel?</span>
          <p className="font-hand text-lg text-ink-soft">
            {search
              ? t("admin.partners.noResults")
              : t("admin.partners.empty")}
          </p>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-novel shadow-novel">
            <table
              className="w-full bg-white text-sm"
              data-testid="partners-table"
            >
              <thead className="bg-cream-deep">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold text-ink-soft">
                    {t("admin.partners.nameCol")}
                  </th>
                  <th className="px-4 py-3 text-left font-semibold text-ink-soft">
                    {t("admin.partners.emailCol")}
                  </th>
                  <th className="px-4 py-3 text-left font-semibold text-ink-soft">
                    {t("admin.partners.activitiesCol")}
                  </th>
                  <th className="px-4 py-3 text-left font-semibold text-ink-soft">
                    {t("admin.partners.restaurantsCol")}
                  </th>
                  <th className="px-4 py-3 text-left font-semibold text-ink-soft">
                    {t("admin.partners.statusCol")}
                  </th>
                  <th className="sr-only">{t("admin.partners.view")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-deep">
                {partners.map((p) => (
                  <tr
                    key={p.partner_id}
                    className={`transition-colors hover:bg-cream ${
                      selectedPartnerId === p.partner_id ? "bg-cream" : ""
                    }`}
                  >
                    <td className="px-4 py-3 font-semibold text-ink">
                      {p.company_name}
                    </td>
                    <td className="px-4 py-3 text-ink-soft">
                      {p.email ?? "—"}
                    </td>
                    <td className="px-4 py-3 font-mono text-ink">
                      {p.activity_count}
                    </td>
                    <td className="px-4 py-3 font-mono text-ink">
                      {p.restaurant_count}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                          p.active
                            ? "bg-green-100 text-green-700"
                            : "bg-cream-deep text-ink-soft"
                        }`}
                      >
                        {p.active
                          ? t("admin.partners.activeLabel")
                          : t("admin.partners.archivedLabel")}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        className="text-xs text-periwinkle underline hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle"
                        onClick={() =>
                          setSelectedPartnerId(
                            selectedPartnerId === p.partner_id
                              ? null
                              : p.partner_id,
                          )
                        }
                        aria-pressed={selectedPartnerId === p.partner_id}
                        data-testid={`view-partner-${p.partner_id}`}
                      >
                        {t("admin.partners.view")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between text-sm">
              <span className="text-ink-soft">
                {t("admin.partners.page", { page, total: totalPages })}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  {t("admin.partners.prev")}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  {t("admin.partners.next")}
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Detail drawer */}
      {selectedPartnerId !== null && (
        <PartnerDetailDrawer
          partnerId={selectedPartnerId}
          onClose={() => setSelectedPartnerId(null)}
        />
      )}
    </div>
  );
}
