import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { isPushSupported, enablePush, disablePush } from "../lib/push";
import { useSeo } from "../components/Seo";
import { Button } from "../components/ui/Button";
import { Chip } from "../components/ui/Chip";
import { Skeleton } from "../components/ui/Skeleton";
import { Sparkle } from "../components/ui/Sparkle";
import { DoodleScale } from "../components/onboarding/DoodleScale";
import type { DoodleAxisKey } from "../components/onboarding/doodleScenes";
import { hydrateAdvertisingFromAccount } from "../lib/consent";
import { tasteArchetype } from "../lib/archetype";
import {
  PHOBIA_OPTIONS,
  PHYSICAL_OPTIONS,
  FOOD_RESTRICTION_OPTIONS,
} from "@novel/shared";

// ─── API types ────────────────────────────────────────────────────────────────

interface ProfileData {
  userId: number;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  dob: string | null;
  city: string | null;
  interests: string[];
  /** Public avatar URL (spec G3) — null = initials fallback. */
  avatarUrl: string | null;
  tasteProfileDone: boolean;
  stats: { planned: number; saved: number; past: number };
  restrictions: string[];
  cuisineBlocklist: string[];
  marketingOptIn: boolean;
  advertisingOptIn: boolean;
  whatsappEnabled: boolean;
  pushEnabled: boolean;
}

// ─── Restriction catalogues ──────────────────────────────────────────────────
// Shared vocabularies live in @novel/shared (spec G3, 2026-07-23) — the same
// lists drive the admin venue-flag checkboxes and the worker's soft signal.

// ─── Helpers ──────────────────────────────────────────────────────────────────

function avatarInitials(
  first: string | null,
  last: string | null,
  email: string | null,
): string {
  if (first && last) return (first.charAt(0) + last.charAt(0)).toUpperCase();
  if (first) return first.slice(0, 2).toUpperCase();
  if (email) return email.charAt(0).toUpperCase();
  return "?";
}

/** Profielsterkte (spec G3, operator 2026-07-23): four explainable 25% steps —
 *  foto · smaakquiz · restricties · telefoon — surfaced as actionable chips. */
interface CompletenessStep {
  key: "photo" | "taste" | "restrictions" | "phone";
  done: boolean;
}

function completenessSteps(p: ProfileData): CompletenessStep[] {
  return [
    { key: "photo", done: !!p.avatarUrl },
    { key: "taste", done: p.tasteProfileDone },
    {
      key: "restrictions",
      done: p.restrictions.length > 0 || p.cuisineBlocklist.length > 0,
    },
    { key: "phone", done: !!p.phone },
  ];
}

function completenessPercent(p: ProfileData): number {
  return completenessSteps(p).filter((s) => s.done).length * 25;
}

// ─── Shared primitives ────────────────────────────────────────────────────────

function SectionCard({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={[
        "bg-white rounded-novel shadow-novel p-5 sm:p-6 space-y-4",
        className,
      ].join(" ")}
    >
      {children}
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="font-display text-base font-semibold text-ink tracking-tight">
      {children}
    </h2>
  );
}

function InputField({
  value,
  onChange,
  placeholder,
  type = "text",
  readOnly = false,
}: {
  value: string;
  onChange?: (v: string) => void;
  placeholder?: string;
  type?: string;
  readOnly?: boolean;
}) {
  return (
    <input
      type={type}
      value={value}
      readOnly={readOnly}
      onChange={(e) => onChange?.(e.target.value)}
      placeholder={placeholder}
      className={[
        "w-full rounded-novel border px-3 py-2 text-sm text-ink",
        "focus:outline-none focus:ring-2 focus:ring-periwinkle focus:ring-offset-1",
        readOnly
          ? "border-cream-deep bg-cream text-ink-soft cursor-not-allowed"
          : "border-cream-deep bg-cream hover:border-periwinkle transition-colors",
      ].join(" ")}
    />
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export function ProfilePage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  useSeo("profile", "/profile");

  const { data, isLoading, isError } = useQuery<ProfileData>({
    queryKey: ["profile"],
    queryFn: () => api.get<ProfileData>("/me/profile"),
  });

  if (isLoading) return <ProfileSkeleton />;
  if (isError || !data) return <ProfileErrorState t={t} />;

  return (
    <div className="min-h-screen bg-cream" data-testid="profile-page">
      <div className="max-w-2xl mx-auto px-4 py-8 space-y-5">
        <div className="flex items-center gap-2 pb-1">
          <Sparkle size={20} />
          <h1 className="font-marker text-2xl text-ink">{t("profile.title")}</h1>
        </div>
        {/* Anchors: the Profielsterkte chips deep-link into their sections. */}
        <div id="profile-header">
          <ProfileHeader data={data} qc={qc} t={t} />
        </div>
        <TasteSection qc={qc} t={t} />
        <div id="restrictions-section">
          <RestrictionsSection data={data} qc={qc} t={t} />
        </div>
        <CommunicationPreferencesSection data={data} qc={qc} t={t} />
        <CompletenessSection data={data} t={t} />
        <PurchasesSection t={t} />
        <LegalSection t={t} />
      </div>
    </div>
  );
}

// ─── Header section ───────────────────────────────────────────────────────────

function ProfileHeader({
  data,
  qc,
  t,
}: {
  data: ProfileData;
  qc: ReturnType<typeof useQueryClient>;
  t: ReturnType<typeof useTranslation>["t"];
}) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({
    firstName: data.firstName ?? "",
    lastName: data.lastName ?? "",
    phone: data.phone ?? "",
    dob: data.dob ?? "",
    city: data.city ?? "",
  });

  const save = useMutation({
    mutationFn: (body: typeof form) => api.patch<{ ok: boolean }>("/me", body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["profile"] });
      setEditing(false);
    },
  });

  // Avatar upload (spec G3): raw body → POST /me/avatar; the size gate here
  // mirrors the server's 5 MB cap so oversized picks fail before the network.
  const uploadAvatar = useMutation({
    mutationFn: async (file: File) => {
      if (file.size > 5 * 1024 * 1024) throw new Error("too_large");
      return api.postRaw<{ avatarUrl: string }>("/me/avatar", file, file.type);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["profile"] });
      void qc.invalidateQueries({ queryKey: ["me"] });
    },
  });

  function field(k: keyof typeof form) {
    return (v: string) => setForm((f) => ({ ...f, [k]: v }));
  }

  const initials = avatarInitials(data.firstName, data.lastName, data.email);
  const displayName =
    [data.firstName, data.lastName].filter(Boolean).join(" ") ||
    data.email ||
    "—";

  return (
    <SectionCard>
      <div className="flex items-center gap-4">
        <div className="relative w-14 h-14 flex-shrink-0">
          {data.avatarUrl ? (
            <img
              src={data.avatarUrl}
              alt=""
              className="w-14 h-14 rounded-novel-pill object-cover"
              data-testid="profile-avatar-img"
            />
          ) : (
            <div
              aria-hidden
              className="w-14 h-14 rounded-novel-pill flex items-center justify-center text-white font-display font-bold text-xl"
              style={{ background: "var(--novel-gradient-01)" }}
            >
              {initials}
            </div>
          )}
          <label
            className="absolute -bottom-1 -right-1 bg-white rounded-full shadow-novel p-1 cursor-pointer hover:ring-2 hover:ring-periwinkle"
            title={t("profile.changePhoto")}
          >
            <span aria-hidden="true" className="block text-xs leading-none">📷</span>
            <span className="sr-only">{t("profile.changePhoto")}</span>
            <input
              type="file"
              accept="image/jpeg,image/png"
              className="sr-only"
              data-testid="avatar-input"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) uploadAvatar.mutate(file);
                e.target.value = "";
              }}
            />
          </label>
        </div>
        <div className="flex-1 min-w-0">
          <p
            className="font-display font-semibold text-ink text-lg truncate"
            data-testid="profile-display-name"
          >
            {displayName}
          </p>
          {data.email && (
            <p className="text-sm text-ink-soft truncate">{data.email}</p>
          )}
        </div>
        {!editing && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setForm({
                firstName: data.firstName ?? "",
                lastName: data.lastName ?? "",
                phone: data.phone ?? "",
                dob: data.dob ?? "",
                city: data.city ?? "",
              });
              setEditing(true);
            }}
            aria-label={t("profile.editProfile")}
          >
            {t("profile.editProfile")}
          </Button>
        )}
      </div>

      {uploadAvatar.isPending && (
        <p className="text-xs text-ink-soft">{t("profile.photoUploading")}</p>
      )}
      {uploadAvatar.isError && (
        <p role="alert" className="text-xs text-magenta-deep">
          {t("profile.photoError")}
        </p>
      )}

      {editing && (
        <form
          className="space-y-3 pt-2"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(form);
          }}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-ink-soft uppercase tracking-wide">
                {t("profile.firstName")}
              </label>
              <InputField
                value={form.firstName}
                onChange={field("firstName")}
                placeholder={t("profile.firstName")}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-ink-soft uppercase tracking-wide">
                {t("profile.lastName")}
              </label>
              <InputField
                value={form.lastName}
                onChange={field("lastName")}
                placeholder={t("profile.lastName")}
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-ink-soft uppercase tracking-wide">
              {t("profile.email")}
            </label>
            <InputField value={data.email ?? ""} readOnly />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-ink-soft uppercase tracking-wide">
              {t("profile.phone")}
            </label>
            <InputField
              value={form.phone}
              onChange={field("phone")}
              type="tel"
              placeholder="+32 …"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-ink-soft uppercase tracking-wide">
              {t("profile.dob")}
            </label>
            <InputField value={form.dob} onChange={field("dob")} type="date" />
          </div>
          {/* Woonplaats removed from the UI (operator 2026-07-23) — `city`
              stays in the form state untouched so PATCH /me (which rewrites
              all five columns) never clears a previously saved value. */}
          <div className="flex gap-2 pt-1">
            <Button
              type="submit"
              variant="primary"
              size="sm"
              loading={save.isPending}
            >
              {save.isPending ? t("profile.saving") : t("profile.saveChanges")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setEditing(false)}
              disabled={save.isPending}
            >
              {t("profile.cancelEdit")}
            </Button>
          </div>
          {save.isError && (
            <p role="alert" className="text-sm text-magenta-deep">
              {t("common.error")}
            </p>
          )}
        </form>
      )}
    </SectionCard>
  );
}


// ─── Taste scales section ─────────────────────────────────────────────────────

/** Same 5 axes, same order, as the mandatory onboarding quiz (OnboardingPage). */
const TASTE_AXES: DoodleAxisKey[] = [
  "active_calm",
  "handson_spectator",
  "novelty_comfort",
  "heady_sensory",
  "lively_intimate",
];

interface TasteProfileData {
  axis_active_calm: number;
  axis_handson_spectator: number;
  axis_novelty_comfort: number;
  axis_heady_sensory: number;
  axis_lively_intimate: number;
}

function TasteSection({
  qc,
  t,
}: {
  qc: ReturnType<typeof useQueryClient>;
  t: ReturnType<typeof useTranslation>["t"];
}) {
  const { data, isLoading, isError } = useQuery<TasteProfileData>({
    queryKey: ["taste-profile"],
    queryFn: () => api.get<TasteProfileData>("/me/taste-profile"),
  });

  // Archetype badge (spec G3): same mapping the home dashboard uses — the
  // label updates live once the sliders are saved and the query refetches.
  const archetype = data
    ? tasteArchetype({
        active_calm: data.axis_active_calm,
        handson_spectator: data.axis_handson_spectator,
        novelty_comfort: data.axis_novelty_comfort,
        heady_sensory: data.axis_heady_sensory,
        lively_intimate: data.axis_lively_intimate,
      })
    : null;

  return (
    <SectionCard>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <SectionTitle>{t("profile.tasteSection")}</SectionTitle>
        {archetype && (
          <span
            className="rounded-novel-pill px-3 py-1 text-sm font-semibold text-white"
            style={{ background: "var(--novel-gradient-01)" }}
            data-testid="taste-archetype"
          >
            {t(`home.archetype.${archetype}`)}
          </span>
        )}
      </div>
      {archetype && (
        <p className="font-hand text-sm text-ink-soft">
          {t(`home.archetypeHint.${archetype}`)}
        </p>
      )}
      <p className="text-sm text-ink-soft">{t("profile.tasteBody")}</p>
      <Link
        to="/onboarding?step=taste-redo"
        className="inline-flex items-center gap-1 text-sm font-semibold text-periwinkle hover:underline"
        data-testid="redo-quiz-link"
      >
        {t("profile.redoQuiz")}
      </Link>
      {isLoading && <Skeleton className="h-40 w-full" />}
      {isError && (
        <p role="alert" className="text-sm text-magenta-deep">
          {t("common.error")}
        </p>
      )}
      {data && (
        <TasteScalesEditor
          initial={{
            active_calm: data.axis_active_calm,
            handson_spectator: data.axis_handson_spectator,
            novelty_comfort: data.axis_novelty_comfort,
            heady_sensory: data.axis_heady_sensory,
            lively_intimate: data.axis_lively_intimate,
          }}
          qc={qc}
          t={t}
        />
      )}
    </SectionCard>
  );
}

function TasteScalesEditor({
  initial,
  qc,
  t,
}: {
  initial: Record<DoodleAxisKey, number>;
  qc: ReturnType<typeof useQueryClient>;
  t: ReturnType<typeof useTranslation>["t"];
}) {
  const [values, setValues] = useState<Record<DoodleAxisKey, number>>(initial);
  const [savedMsg, setSavedMsg] = useState(false);

  const save = useMutation({
    mutationFn: (axes: Record<DoodleAxisKey, number>) =>
      api.patch<{ ok: boolean }>("/me/taste-profile", { axes }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["taste-profile"] });
      setSavedMsg(true);
      setTimeout(() => setSavedMsg(false), 2000);
    },
  });

  return (
    <div className="space-y-5" data-testid="taste-scales">
      {TASTE_AXES.map((key) => (
        <div key={key} className="space-y-1">
          <p className="text-xs font-semibold text-ink-soft uppercase tracking-wide">
            {t(`onboarding.${key}.q`)}
          </p>
          <DoodleScale
            compact
            axisKey={key}
            question={t(`onboarding.${key}.q`)}
            poleL={t(`onboarding.${key}.poleL`)}
            poleR={t(`onboarding.${key}.poleR`)}
            copy={t(`onboarding.${key}.copy`, { returnObjects: true }) as string[]}
            value={values[key]}
            onChange={(v) => setValues((prev) => ({ ...prev, [key]: v }))}
          />
        </div>
      ))}

      <div className="flex items-center gap-3 pt-1">
        <Button
          variant="primary"
          size="sm"
          onClick={() => save.mutate(values)}
          loading={save.isPending}
          data-testid="save-taste-btn"
        >
          {t("profile.saveTaste")}
        </Button>
        {savedMsg && (
          <span className="text-sm text-periwinkle">{t("profile.saved")}</span>
        )}
        {save.isError && (
          <span role="alert" className="text-sm text-magenta-deep">
            {t("common.error")}
          </span>
        )}
      </div>
    </div>
  );
}

function RestrictionsGroup({
  title,
  options,
  selected,
  onToggle,
  labelPrefix,
  t,
}: {
  title: string;
  options: string[];
  selected: string[];
  onToggle: (item: string) => void;
  labelPrefix: string;
  t: ReturnType<typeof useTranslation>["t"];
}) {
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-ink-soft uppercase tracking-wide">
        {title}
      </p>
      <div className="flex flex-wrap gap-2">
        {options.map((opt) => (
          <Chip
            key={opt}
            selected={selected.includes(opt)}
            onClick={() => onToggle(opt)}
          >
            {t(`${labelPrefix}${opt}`, opt.replace(/_/g, " "))}
          </Chip>
        ))}
      </div>
    </div>
  );
}

function RestrictionsSection({
  data,
  qc,
  t,
}: {
  data: ProfileData;
  qc: ReturnType<typeof useQueryClient>;
  t: ReturnType<typeof useTranslation>["t"];
}) {
  const [restrictions, setRestrictions] = useState<string[]>(data.restrictions);
  const [cuisineBlocklist, setCuisine] = useState<string[]>(
    data.cuisineBlocklist,
  );
  const [savedMsg, setSavedMsg] = useState(false);

  const save = useMutation({
    mutationFn: (body: {
      restrictions: string[];
      cuisineBlocklist: string[];
    }) => api.patch<{ ok: boolean }>("/me/restrictions", body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["profile"] });
      setSavedMsg(true);
      setTimeout(() => setSavedMsg(false), 2000);
    },
  });

  return (
    <SectionCard>
      <SectionTitle>{t("profile.restrictionsSection")}</SectionTitle>
      <p className="text-sm text-ink-soft">{t("profile.restrictionsBody")}</p>

      <RestrictionsGroup
        title={t("profile.restrictionGroupPhobia")}
        options={[...PHOBIA_OPTIONS]}
        selected={restrictions}
        onToggle={(item) =>
          setRestrictions((prev) =>
            prev.includes(item)
              ? prev.filter((r) => r !== item)
              : [...prev, item],
          )
        }
        labelPrefix="profile.restriction_"
        t={t}
      />
      <RestrictionsGroup
        title={t("profile.restrictionGroupPhysical")}
        options={[...PHYSICAL_OPTIONS]}
        selected={restrictions}
        onToggle={(item) =>
          setRestrictions((prev) =>
            prev.includes(item)
              ? prev.filter((r) => r !== item)
              : [...prev, item],
          )
        }
        labelPrefix="profile.restriction_"
        t={t}
      />
      <RestrictionsGroup
        title={t("profile.restrictionGroupAllergies")}
        options={[...FOOD_RESTRICTION_OPTIONS]}
        selected={cuisineBlocklist}
        onToggle={(item) =>
          setCuisine((prev) =>
            prev.includes(item)
              ? prev.filter((r) => r !== item)
              : [...prev, item],
          )
        }
        labelPrefix="profile.food_"
        t={t}
      />

      <div className="flex items-center gap-3 pt-1">
        <Button
          variant="primary"
          size="sm"
          onClick={() => save.mutate({ restrictions, cuisineBlocklist })}
          loading={save.isPending}
          data-testid="save-restrictions-btn"
        >
          {t("profile.saveRestrictions")}
        </Button>
        {savedMsg && (
          <span className="text-sm text-periwinkle">{t("profile.saved")}</span>
        )}
        {save.isError && (
          <span role="alert" className="text-sm text-magenta-deep">
            {t("common.error")}
          </span>
        )}
      </div>
    </SectionCard>
  );
}

// ─── Communication preferences section ───────────────────────────────────────

function ToggleSwitch({
  checked,
  onChange,
  id,
  disabled = false,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  id: string;
  disabled?: boolean;
}) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      id={id}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={[
        "relative inline-flex h-6 w-11 flex-shrink-0 rounded-full border-2 border-transparent",
        "transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-periwinkle focus:ring-offset-2",
        checked ? "bg-periwinkle" : "bg-cream-deep",
        disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer",
      ].join(" ")}
    >
      <span
        aria-hidden
        className={[
          "pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow",
          "transform transition-transform duration-200",
          checked ? "translate-x-5" : "translate-x-0",
        ].join(" ")}
      />
    </button>
  );
}

function CommunicationPreferencesSection({
  data,
  qc,
  t,
}: {
  data: ProfileData;
  qc: ReturnType<typeof useQueryClient>;
  t: ReturnType<typeof useTranslation>["t"];
}) {
  const [marketing, setMarketing] = useState(data.marketingOptIn);
  const [advertising, setAdvertising] = useState(data.advertisingOptIn);
  const [push, setPush] = useState<boolean>(data.pushEnabled ?? false);
  const [pushHint, setPushHint] = useState<"blocked" | "unsupported" | null>(null);
  const [savedMsg, setSavedMsg] = useState(false);

  // Push support is a device/browser capability, resolved once per render.
  const pushSupported = isPushSupported();

  const save = useMutation({
    mutationFn: (body: {
      marketingOptIn?: boolean;
      advertisingOptIn?: boolean;
    }) => api.patch<{ ok: boolean }>("/me/consent", body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["profile"] });
      setSavedMsg(true);
      setTimeout(() => setSavedMsg(false), 2000);
    },
  });

  function handleMarketing(v: boolean) {
    setMarketing(v);
    save.mutate({ marketingOptIn: v });
  }

  function handleAdvertising(v: boolean) {
    setAdvertising(v);
    // Re-sync the cookie-consent store once the server change lands (per-call
    // callback) so the GTM load / hashed-id purchase push gate stays in step
    // with the account preference; the App-level consent subscriber loads GTM
    // when this newly grants advertising.
    save.mutate(
      { advertisingOptIn: v },
      { onSuccess: () => hydrateAdvertisingFromAccount(v) },
    );
  }

  // Push opt-in runs through the browser permission + FCM token seam, not the
  // /me/consent mutation: enablePush() already flips push_enabled server-side
  // via POST /me/push-subscriptions (disablePush() reverses it). We reflect the
  // outcome locally and re-sync the profile query on success.
  async function handlePush(next: boolean) {
    setPushHint(null);
    if (next) {
      const result = await enablePush();
      if (result === "granted") {
        setPush(true);
        void qc.invalidateQueries({ queryKey: ["profile"] });
      } else if (result === "denied") {
        setPush(false);
        setPushHint("blocked");
      } else {
        setPush(false);
        setPushHint("unsupported");
      }
    } else {
      setPush(false);
      await disablePush();
      void qc.invalidateQueries({ queryKey: ["profile"] });
    }
  }

  const pushHintText = !pushSupported
    ? t("profile.commPrefsPushUnsupported")
    : pushHint === "blocked"
      ? t("profile.commPrefsPushBlocked")
      : pushHint === "unsupported"
        ? t("profile.commPrefsPushUnsupported")
        : t("profile.commPrefsPushHint");

  return (
    <SectionCard>
      <SectionTitle>{t("profile.commPrefsSection")}</SectionTitle>

      <div
        className="rounded-novel bg-cream px-4 py-3 text-sm text-ink-soft border border-cream-deep"
        data-testid="comm-prefs-transactional-note"
      >
        {t("profile.commPrefsTransactionalNote")}
      </div>

      <div className="space-y-4">
        <div className="flex items-start gap-3" data-testid="comm-prefs-marketing-row">
          <ToggleSwitch
            id="comm-prefs-marketing"
            checked={marketing}
            onChange={handleMarketing}
            disabled={save.isPending}
          />
          <label htmlFor="comm-prefs-marketing" className="cursor-pointer space-y-0.5">
            <p className="text-sm font-medium text-ink">
              {t("profile.commPrefsMarketingLabel")}
            </p>
            <p className="text-xs text-ink-soft">{t("profile.commPrefsMarketingHint")}</p>
          </label>
        </div>

        <div className="flex items-start gap-3" data-testid="comm-prefs-advertising-row">
          <ToggleSwitch
            id="comm-prefs-advertising"
            checked={advertising}
            onChange={handleAdvertising}
            disabled={save.isPending}
          />
          <label htmlFor="comm-prefs-advertising" className="cursor-pointer space-y-0.5">
            <p className="text-sm font-medium text-ink">
              {t("profile.commPrefsAdvertisingLabel")}
            </p>
            <p className="text-xs text-ink-soft">{t("profile.commPrefsAdvertisingHint")}</p>
          </label>
        </div>

        <div className="flex items-start gap-3" data-testid="comm-prefs-push-row">
          <ToggleSwitch
            id="comm-prefs-push"
            checked={push}
            onChange={(v) => void handlePush(v)}
            disabled={!pushSupported}
          />
          <label htmlFor="comm-prefs-push" className="cursor-pointer space-y-0.5">
            <p className="text-sm font-medium text-ink">
              {t("profile.commPrefsPushLabel")}
            </p>
            <p className="text-xs text-ink-soft" data-testid="comm-prefs-push-hint">
              {pushHintText}
            </p>
          </label>
        </div>
      </div>

      <div className="flex items-center gap-3 min-h-[1.25rem]">
        {savedMsg && (
          <span
            className="text-sm text-periwinkle"
            data-testid="comm-prefs-saved-msg"
          >
            {t("profile.saved")}
          </span>
        )}
        {save.isError && (
          <span role="alert" className="text-sm text-magenta-deep">
            {t("common.error")}
          </span>
        )}
      </div>
    </SectionCard>
  );
}

// ─── Completeness + loyalty section ──────────────────────────────────────────

function CompletenessSection({
  data,
  t,
}: {
  data: ProfileData;
  t: ReturnType<typeof useTranslation>["t"];
}) {
  const steps = completenessSteps(data);
  const pct = completenessPercent(data);
  // Where each incomplete chip sends the user (spec G3: actionable steps).
  const stepAnchor: Record<CompletenessStep["key"], string> = {
    photo: "#profile-header",
    taste: "/onboarding?step=taste-redo",
    restrictions: "#restrictions-section",
    phone: "#profile-header",
  };
  const chipCls = (done: boolean) =>
    [
      "rounded-novel-pill px-3 py-1.5 text-sm font-medium transition-colors",
      done
        ? "bg-periwinkle/10 text-ink"
        : "bg-white ring-1 ring-cream-deep text-ink-soft hover:ring-periwinkle",
    ].join(" ");

  return (
    <SectionCard>
      <div className="flex items-center justify-between">
        <SectionTitle>{t("profile.completenessSection")}</SectionTitle>
        <span className="text-sm font-semibold text-periwinkle">
          {t("profile.completenessPercent", { pct })}
        </span>
      </div>
      <div
        className="w-full bg-cream-deep rounded-novel-pill h-2 overflow-hidden"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        data-testid="completeness-bar"
      >
        <div
          className="h-2 rounded-novel-pill transition-all duration-700"
          style={{ width: `${pct}%`, background: "var(--novel-gradient-01)" }}
        />
      </div>
      {/* The four 25% steps as actionable chips — done ones show a check,
          open ones link to the section (or quiz) that completes them. */}
      <div className="flex flex-wrap gap-2" data-testid="completeness-steps">
        {steps.map((s) => {
          const label = `${t(`profile.step_${s.key}`)}${s.done ? " ✓" : ""}`;
          return s.key === "taste" && !s.done ? (
            <Link
              key={s.key}
              to={stepAnchor[s.key]}
              className={chipCls(s.done)}
              data-testid={`step-${s.key}`}
            >
              {label}
            </Link>
          ) : (
            <a
              key={s.key}
              href={stepAnchor[s.key]}
              className={chipCls(s.done)}
              data-testid={`step-${s.key}`}
            >
              {label}
            </a>
          );
        })}
      </div>
      <p className="text-sm text-ink-soft">
        {pct === 100
          ? t("profile.completenessBody")
          : t("profile.completenessBodyIncomplete")}
      </p>
    </SectionCard>
  );
}

// ─── Purchases section (spec G3) ─────────────────────────────────────────────

interface PurchaseRow {
  kind: "voucher" | "booking_fee";
  label: string;
  amountEur: string;
  status: string;
  bookingId: number | null;
  createdAt: string;
}

function PurchasesSection({ t }: { t: ReturnType<typeof useTranslation>["t"] }) {
  const { data, isLoading, isError } = useQuery<{ purchases: PurchaseRow[] }>({
    queryKey: ["purchases"],
    queryFn: () => api.get<{ purchases: PurchaseRow[] }>("/me/purchases"),
  });
  // Defensive: never let a malformed response take down the whole page.
  const purchases = Array.isArray(data?.purchases) ? data.purchases : null;

  return (
    <SectionCard>
      <SectionTitle>{t("profile.purchasesSection")}</SectionTitle>
      {isLoading && <Skeleton className="h-16 w-full" />}
      {isError && (
        <p role="alert" className="text-sm text-magenta-deep">
          {t("common.error")}
        </p>
      )}
      {purchases && purchases.length === 0 && (
        <p className="text-sm text-ink-soft">{t("profile.purchasesEmpty")}</p>
      )}
      {purchases && purchases.length > 0 && (
        <ul className="divide-y divide-cream-deep" data-testid="purchases-list">
          {purchases.map((p, i) => (
            <li
              key={`${p.kind}-${p.createdAt}-${i}`}
              className="py-2.5 flex items-center justify-between gap-3 text-sm"
            >
              <div className="min-w-0">
                <p className="text-ink truncate">
                  {p.kind === "voucher"
                    ? t("profile.purchaseVoucher", { code: p.label })
                    : t("profile.purchaseBookingFee", { id: p.bookingId ?? "" })}
                </p>
                <p className="text-xs text-ink-soft">
                  {new Date(p.createdAt).toLocaleDateString()}
                </p>
              </div>
              <div className="text-right flex-shrink-0">
                <p className="font-semibold text-ink tabular-nums">
                  €{Number(p.amountEur).toFixed(2)}
                </p>
                <p className="text-xs text-ink-soft">
                  {t(`profile.purchaseStatus.${p.status}`, p.status)}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}

// ─── Legal section (spec G3) ─────────────────────────────────────────────────

function LegalSection({ t }: { t: ReturnType<typeof useTranslation>["t"] }) {
  return (
    <SectionCard>
      <SectionTitle>{t("profile.legalSection")}</SectionTitle>
      <ul className="space-y-2 text-sm" data-testid="legal-links">
        <li>
          <a href="/terms" className="text-periwinkle hover:underline">
            {t("profile.legalTerms")}
          </a>
        </li>
        <li>
          <a href="/#faq" className="text-periwinkle hover:underline">
            {t("profile.legalFaq")}
          </a>
        </li>
        <li>
          <a
            href="mailto:hello@novel-experience.com"
            className="text-periwinkle hover:underline"
          >
            {t("profile.legalContact")}
          </a>
        </li>
      </ul>
    </SectionCard>
  );
}

// ─── Loading / error states ───────────────────────────────────────────────────

function ProfileSkeleton() {
  return (
    <div className="min-h-screen bg-cream">
      <div className="max-w-2xl mx-auto px-4 py-8 space-y-5">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="bg-white rounded-novel shadow-novel p-6 space-y-3"
          >
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
          </div>
        ))}
      </div>
    </div>
  );
}

function ProfileErrorState({
  t,
}: {
  t: ReturnType<typeof useTranslation>["t"];
}) {
  return (
    <div className="min-h-screen bg-cream flex items-center justify-center">
      <div className="text-center space-y-3 px-4">
        <p className="text-ink-soft">{t("common.error")}</p>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => window.location.reload()}
        >
          {t("common.retry")}
        </Button>
      </div>
    </div>
  );
}
