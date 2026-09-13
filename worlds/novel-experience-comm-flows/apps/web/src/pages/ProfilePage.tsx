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
  tasteProfileDone: boolean;
  stats: { planned: number; saved: number; past: number };
  restrictions: string[];
  cuisineBlocklist: string[];
  marketingOptIn: boolean;
  advertisingOptIn: boolean;
  whatsappEnabled: boolean;
  pushEnabled: boolean;
}

// ─── Restriction / interest catalogues ───────────────────────────────────────

const PHOBIA_OPTIONS = [
  "heights",
  "enclosed_spaces",
  "crowds",
  "darkness",
  "water",
  "loud_noise",
];

const PHYSICAL_OPTIONS = [
  "wheelchair",
  "stairs",
  "long_walking",
  "standing_long",
  "low_light",
];

const FOOD_OPTIONS = [
  "gluten",
  "lactose",
  "nuts",
  "shellfish",
  "pork",
  "vegan",
  "vegetarian",
  "halal",
  "kosher",
];

const INTEREST_SUGGESTIONS = [
  "cooking",
  "art",
  "music",
  "theatre",
  "sport",
  "escape_rooms",
  "wine",
  "coffee",
  "photography",
  "dancing",
  "yoga",
  "gaming",
];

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

function completenessPercent(p: ProfileData): number {
  let score = 0;
  if (p.firstName || p.lastName) score += 25;
  if (p.tasteProfileDone) score += 25;
  if (p.phone || p.city) score += 25;
  if (
    p.interests.length > 0 ||
    p.restrictions.length > 0 ||
    p.cuisineBlocklist.length > 0
  )
    score += 25;
  return score;
}

function loyaltyTier(past: number): "bronze" | "silver" | "gold" {
  if (past >= 5) return "gold";
  if (past >= 2) return "silver";
  return "bronze";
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
        <ProfileHeader data={data} qc={qc} t={t} />
        <StatsSection data={data} t={t} />
        <ReferralSection data={data} t={t} />
        <InterestsSection data={data} qc={qc} t={t} />
        <TasteSection qc={qc} t={t} />
        <RestrictionsSection data={data} qc={qc} t={t} />
        <CommunicationPreferencesSection data={data} qc={qc} t={t} />
        <CompletenessSection data={data} t={t} />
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
        <div
          aria-hidden
          className="w-14 h-14 rounded-novel-pill flex items-center justify-center text-white font-display font-bold text-xl flex-shrink-0"
          style={{ background: "var(--novel-gradient-01)" }}
        >
          {initials}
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
          <div className="space-y-1">
            <label className="text-xs font-medium text-ink-soft uppercase tracking-wide">
              {t("profile.city")}
            </label>
            <InputField
              value={form.city}
              onChange={field("city")}
              placeholder="Antwerpen"
            />
          </div>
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

// ─── Stats section ────────────────────────────────────────────────────────────

function StatsSection({
  data,
  t,
}: {
  data: ProfileData;
  t: ReturnType<typeof useTranslation>["t"];
}) {
  const items = [
    { label: t("profile.statsPlanned"), value: data.stats.planned },
    { label: t("profile.statsSaved"), value: data.stats.saved },
    { label: t("profile.statsPast"), value: data.stats.past },
  ];

  return (
    <SectionCard>
      <SectionTitle>{t("profile.statsSection")}</SectionTitle>
      <div
        className="grid grid-cols-3 divide-x divide-cream-deep"
        data-testid="profile-stats"
      >
        {items.map((item) => (
          <div key={item.label} className="text-center px-2 py-1">
            <p className="font-display font-bold text-2xl text-ink leading-none">
              {item.value}
            </p>
            <p className="text-xs text-ink-soft mt-1">{item.label}</p>
          </div>
        ))}
      </div>
    </SectionCard>
  );
}

// ─── Referral section ─────────────────────────────────────────────────────────

function ReferralSection({
  data,
  t,
}: {
  data: ProfileData;
  t: ReturnType<typeof useTranslation>["t"];
}) {
  const [copied, setCopied] = useState(false);
  const referralLink = `https://app.novel-experience.com/r/${data.userId}`;

  function copyLink() {
    void navigator.clipboard.writeText(referralLink).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <SectionCard>
      <SectionTitle>{t("profile.referralSection")}</SectionTitle>
      <p className="text-sm text-ink-soft">{t("profile.referralBody")}</p>
      <div className="flex items-center gap-2" data-testid="referral-row">
        <code className="flex-1 bg-cream-deep rounded-novel px-3 py-2 text-xs text-ink-soft truncate select-all">
          {referralLink}
        </code>
        <Button
          variant="secondary"
          size="sm"
          onClick={copyLink}
          aria-label={t("profile.referralCopy")}
          data-testid="referral-copy-btn"
        >
          {copied ? (
            <span className="text-periwinkle">{t("profile.referralCopied")}</span>
          ) : (
            t("profile.referralCopy")
          )}
        </Button>
      </div>
    </SectionCard>
  );
}

// ─── Interests section ────────────────────────────────────────────────────────

function InterestsSection({
  data,
  qc,
  t,
}: {
  data: ProfileData;
  qc: ReturnType<typeof useQueryClient>;
  t: ReturnType<typeof useTranslation>["t"];
}) {
  const [draft, setDraft] = useState<string[]>(data.interests);
  const [input, setInput] = useState("");

  const save = useMutation({
    mutationFn: (interests: string[]) =>
      api.patch<{ ok: boolean }>("/me/interests", { interests }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["profile"] }),
  });

  function toggle(tag: string) {
    const next = draft.includes(tag)
      ? draft.filter((x) => x !== tag)
      : [...draft, tag];
    setDraft(next);
    save.mutate(next);
  }

  function addCustom() {
    const tag = input.trim().toLowerCase().replace(/\s+/g, "_");
    if (!tag || draft.includes(tag)) {
      setInput("");
      return;
    }
    const next = [...draft, tag];
    setDraft(next);
    setInput("");
    save.mutate(next);
  }

  const suggestions = INTEREST_SUGGESTIONS.filter((s) => !draft.includes(s));

  return (
    <SectionCard>
      <SectionTitle>{t("profile.interestsSection")}</SectionTitle>
      <p className="text-sm text-ink-soft">{t("profile.interestsBody")}</p>

      {draft.length > 0 && (
        <div className="flex flex-wrap gap-2" data-testid="selected-interests">
          {draft.map((tag) => (
            <Chip key={tag} selected onClick={() => toggle(tag)}>
              {t(`profile.interest_${tag}`, tag.replace(/_/g, " "))} ×
            </Chip>
          ))}
        </div>
      )}

      <div className="flex gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addCustom();
            }
          }}
          placeholder={t("profile.interestsPlaceholder")}
          aria-label={t("profile.interestsPlaceholder")}
          className="flex-1 rounded-novel border border-cream-deep bg-cream px-3 py-2 text-sm text-ink
                     focus:outline-none focus:ring-2 focus:ring-periwinkle focus:ring-offset-1
                     hover:border-periwinkle transition-colors"
        />
        <Button variant="outline" size="sm" onClick={addCustom}>
          {t("profile.addInterest")}
        </Button>
      </div>

      {suggestions.length > 0 && (
        <div>
          <p className="text-xs text-ink-soft mb-2">
            {t("profile.interestsSuggestions")}
          </p>
          <div className="flex flex-wrap gap-2" data-testid="interest-suggestions">
            {suggestions.map((s) => (
              <Chip key={s} onClick={() => toggle(s)}>
                {t(`profile.interest_${s}`, s.replace(/_/g, " "))}
              </Chip>
            ))}
          </div>
        </div>
      )}
    </SectionCard>
  );
}

// ─── Restrictions section ─────────────────────────────────────────────────────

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

  return (
    <SectionCard>
      <SectionTitle>{t("profile.tasteSection")}</SectionTitle>
      <p className="text-sm text-ink-soft">{t("profile.tasteBody")}</p>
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
        options={PHOBIA_OPTIONS}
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
        options={PHYSICAL_OPTIONS}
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
        options={FOOD_OPTIONS}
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
  const [whatsapp, setWhatsapp] = useState(data.whatsappEnabled);
  const [marketing, setMarketing] = useState(data.marketingOptIn);
  const [advertising, setAdvertising] = useState(data.advertisingOptIn);
  const [push, setPush] = useState<boolean>(data.pushEnabled ?? false);
  const [pushHint, setPushHint] = useState<"blocked" | "unsupported" | null>(null);
  const [savedMsg, setSavedMsg] = useState(false);

  // Push support is a device/browser capability, resolved once per render.
  const pushSupported = isPushSupported();

  const save = useMutation({
    mutationFn: (body: {
      whatsappEnabled?: boolean;
      marketingOptIn?: boolean;
      advertisingOptIn?: boolean;
    }) => api.patch<{ ok: boolean }>("/me/consent", body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["profile"] });
      setSavedMsg(true);
      setTimeout(() => setSavedMsg(false), 2000);
    },
  });

  function handleWhatsapp(v: boolean) {
    setWhatsapp(v);
    save.mutate({ whatsappEnabled: v });
  }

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
        <div className="flex items-start gap-3" data-testid="comm-prefs-whatsapp-row">
          <ToggleSwitch
            id="comm-prefs-whatsapp"
            checked={whatsapp}
            onChange={handleWhatsapp}
            disabled={save.isPending}
          />
          <label htmlFor="comm-prefs-whatsapp" className="cursor-pointer space-y-0.5">
            <p className="text-sm font-medium text-ink">
              {t("profile.commPrefsWhatsappLabel")}
            </p>
            <p className="text-xs text-ink-soft">{t("profile.commPrefsWhatsappHint")}</p>
          </label>
        </div>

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
  const pct = completenessPercent(data);
  const tier = loyaltyTier(data.stats.past);
  const points = data.stats.past * 100 + data.stats.planned * 50;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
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
        {data.tasteProfileDone ? (
          <>
            <p className="text-sm text-ink-soft">{t("profile.completenessBody")}</p>
            <p className="text-xs text-ink-soft">{t("profile.tasteEditHint")}</p>
          </>
        ) : (
          <>
            <p className="text-sm text-ink-soft">
              {t("profile.completenessBodyIncomplete")}
            </p>
            {/* Practically unreachable — OnboardingGuard forces new accounts
                through /onboarding before any guarded page — but kept as a
                self-healing path if the flag is ever false here. */}
            <Link
              to="/onboarding"
              className="inline-flex items-center gap-1 text-sm font-semibold text-periwinkle hover:underline"
            >
              {t("profile.finishOnboardingCta")}
            </Link>
          </>
        )}
      </SectionCard>

      <SectionCard>
        <div className="flex items-center gap-2">
          <Sparkle size={16} />
          <SectionTitle>{t("profile.loyaltySection")}</SectionTitle>
        </div>
        <div
          className="rounded-novel p-4 text-center"
          style={{ background: "var(--novel-gradient-01)" }}
          data-testid="loyalty-widget"
        >
          <p className="font-display font-bold text-3xl text-white leading-none">
            {points}
          </p>
          <p className="text-white/80 text-xs mt-1">pts</p>
        </div>
        <p className="text-sm font-semibold text-ink text-center">
          {t(`profile.loyaltyLevel.${tier}`)}
        </p>
        <p className="text-xs text-ink-soft text-center">{t("profile.loyaltyHint")}</p>
      </SectionCard>
    </div>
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
