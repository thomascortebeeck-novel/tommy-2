import React, { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { notifyCritical } from "../lib/notify";
import { useSeo } from "../components/Seo";
import { Button } from "../components/ui/Button";
import { Tag } from "../components/ui/Tag";
import { QueryError } from "../components/ui/QueryError";
import { Skeleton } from "../components/ui/Skeleton";
import { PageSkeleton } from "../components/ui/PageSkeleton";
import { AdminQueueSkeleton, AdminDetailSkeleton } from "../components/admin/AdminQueueSkeleton";
import { UsersTab } from "../components/admin/UsersTab";
import { PartnersTab } from "../components/admin/PartnersTab";
import { DiscoveryTab } from "../components/ui/DiscoveryTab";
import { OutreachTab } from "../components/admin/OutreachTab";
import { GamesTab } from "../components/admin/GamesTab";
import { CategoriesTab } from "../components/admin/CategoriesTab";
import { ComplianceTab } from "../components/ui/ComplianceTab";
import { MarketingTab } from "../components/admin/marketing/MarketingTab";
import { FlowsTab } from "../components/admin/FlowsTab";
import { useAuth } from "../auth/AuthContext";
import type { BookingStatus } from "@novel/shared";

type AdminTab = "bookings" | "users" | "partners" | "discovery" | "outreach" | "conversations" | "flows" | "games" | "categories" | "compliance" | "marketing";

const TABS: AdminTab[] = ["bookings", "users", "partners", "discovery", "outreach", "conversations", "flows", "games", "categories", "compliance", "marketing"];

interface QueueSlot {
  slot_type: string;
  chosen_category: string | null;
}

interface BookingQueueItem {
  booking_id: number;
  type: string;
  status: BookingStatus;
  date: string;
  user_id: number;
  group_size: number;
  theme_name: string | null;
  slots: QueueSlot[];
}

/** "creative" → "Creative", "street_food" → "Street food". */
function prettyCategory(slug: string): string {
  const s = slug.replace(/[-_]/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Booking dates arrive as ISO timestamps — render a short human date. */
function formatBookingDate(iso: string, lang: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(lang === "nl" ? "nl-BE" : "en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(d);
}

/** What the evening IS: the theme preset name, or one chip per slot with the
 *  picked category ("surprise" when the couple left it to us). */
function BookingComposition({
  themeName,
  slots,
}: {
  themeName?: string | null;
  slots?: QueueSlot[] | null;
}) {
  const { t } = useTranslation();
  const list = slots ?? [];
  if (themeName) {
    return (
      <span className="inline-flex flex-wrap gap-1" data-testid="booking-composition">
        <Tag>{`${t("admin.composition.theme")} · ${themeName}`}</Tag>
      </span>
    );
  }
  if (list.length === 0) return <span className="text-ink-soft">—</span>;
  return (
    <span className="inline-flex flex-wrap gap-1" data-testid="booking-composition">
      {list.map((s, i) => {
        const kind =
          s.slot_type === "activity"
            ? t("admin.bookingDetail.activitySlot")
            : t("admin.bookingDetail.restaurantSlot");
        const pick = s.chosen_category
          ? prettyCategory(s.chosen_category)
          : t("admin.composition.surprise");
        return <Tag key={`${s.slot_type}-${i}`}>{`${kind} · ${pick}`}</Tag>;
      })}
    </span>
  );
}

// ─── Booking detail panel types ───────────────────────────────────────────────

type BookingSlot = {
  slot_id: number;
  slot_type: string;
  chosen_category: string | null;
  matched_entity_id: number | null;
  slot_status: string;
  confirmed_time?: string | null;
};

/** ISO timestamp → value for <input type="datetime-local"> in local time. */
function toDatetimeLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Per-slot arrival-time editor (comm-flow Phase 4). */
function SlotTimeRow({
  slot,
  saving,
  onSave,
}: {
  slot: BookingSlot;
  saving: boolean;
  onSave: (confirmedTime: string | null) => void;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState(toDatetimeLocal(slot.confirmed_time));
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm" data-testid={`slot-time-${slot.slot_id}`}>
      <span className="w-24 text-xs uppercase tracking-wide text-ink-soft">{slot.slot_type}</span>
      <input
        type="datetime-local"
        className="rounded-novel border border-cream-deep px-2 py-1 text-xs"
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <Button
        variant="outline"
        size="sm"
        disabled={saving}
        data-testid={`slot-time-save-${slot.slot_id}`}
        onClick={() => onSave(value === "" ? null : new Date(value).toISOString())}
      >
        {t("admin.bookingDetail.setTime")}
      </Button>
    </div>
  );
}

type BookingDetailData = {
  booking: {
    booking_id: number;
    user_id: number;
    status: string;
    type: string;
    group_size: number;
    budget_tier: number;
    date: string;
    start_time_pref: string | null;
    occasion: string | null;
    notes: string | null;
    max_distance_km: number | null;
    language: string;
    theme_id: number | null;
    theme_name: string | null;
    first_name: string | null;
    last_name: string | null;
    email: string | null;
    axis_active_calm: number | null;
    axis_handson_spectator: number | null;
    axis_novelty_comfort: number | null;
    axis_heady_sensory: number | null;
    axis_lively_intimate: number | null;
    preferred_theme_tags: string[] | null;
    restrictions: string[];
    cuisineBlocklist: string[];
    slots: BookingSlot[];
  };
};

type ScoreBreakdown = {
  tasteCosine?: number;
  axisAlignmentVal?: number;
  distanceFactor?: number;
  categoryStrength?: number;
  freshnessBonus?: number;
  occasionBonusVal?: number;
  ratingBonusVal?: number;
  total?: number;
};

type Candidate = {
  id: number;
  slot_type: string;
  entity_id: number;
  score: number;
  rank: number;
  breakdown: ScoreBreakdown | null;
  excluded_reason: string | null;
  name: string | null;
  partner_name: string | null;
  price_tier: number | null;
  distance_km: number | null;
};

type CandidatesData = {
  bookingId: number;
  candidates: Candidate[];
};

// ─── Booking detail panel ─────────────────────────────────────────────────────

const TASTE_AXES = [
  "axis_active_calm",
  "axis_handson_spectator",
  "axis_novelty_comfort",
  "axis_heady_sensory",
  "axis_lively_intimate",
] as const;

const SCORE_KEYS: (keyof ScoreBreakdown)[] = [
  "tasteCosine",
  "axisAlignmentVal",
  "distanceFactor",
  "categoryStrength",
  "freshnessBonus",
  "occasionBonusVal",
  "ratingBonusVal",
];

function ScoreBar({ value }: { value: number }) {
  const pct = Math.round(Math.min(Math.max(value, 0), 1) * 100);
  return (
    <div className="flex items-center gap-2 min-w-[80px]">
      <div className="flex-1 h-1.5 bg-cream-deep rounded-full overflow-hidden">
        <div
          className="h-full bg-periwinkle rounded-full"
          style={{ width: `${pct}%` }}
          aria-hidden="true"
        />
      </div>
      <span className="text-xs font-mono text-ink-soft w-8 text-right">{pct}%</span>
    </div>
  );
}

function CandidateCard({
  candidate,
  slot,
  onAttach,
  isAttaching,
}: {
  candidate: Candidate;
  slot: BookingSlot | undefined;
  onAttach: (entityId: number) => void;
  isAttaching: boolean;
}) {
  const { t } = useTranslation();
  const isAttached = slot?.matched_entity_id === candidate.entity_id;
  const bd = candidate.breakdown;

  return (
    <div
      className={`rounded-novel border p-3 space-y-2 transition-colors ${
        isAttached ? "border-periwinkle bg-violet-50" : "border-cream-deep bg-white"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-mono text-ink-soft/60 w-5">#{candidate.rank}</span>
            <span className="font-semibold text-ink text-sm truncate">
              {candidate.name ?? "—"}
            </span>
          </div>
          <div className="ml-6 text-xs text-ink-soft truncate">
            {candidate.partner_name ?? "—"}
            {candidate.price_tier ? ` · ${"€".repeat(candidate.price_tier)}` : ""}
            {candidate.distance_km != null
              ? ` · ${candidate.distance_km} ${t("admin.bookingDetail.km")}`
              : ""}
          </div>
        </div>
        <div className="flex-shrink-0 flex items-center gap-2">
          <span className="font-mono text-sm font-semibold text-ink">
            {candidate.score.toFixed(2)}
          </span>
          <Button
            variant={isAttached ? "secondary" : "outline"}
            size="sm"
            loading={isAttaching}
            disabled={isAttached}
            onClick={() => onAttach(candidate.entity_id)}
          >
            {isAttached
              ? t("admin.bookingDetail.attached")
              : t("admin.bookingDetail.attach")}
          </Button>
        </div>
      </div>

      {bd && (
        <div className="ml-6 flex flex-wrap gap-x-3 gap-y-1">
          {SCORE_KEYS.filter((k) => bd[k] != null && (bd[k] as number) > 0).map((k) => (
            <div key={k} className="flex items-center gap-1">
              <span className="text-xs text-ink-soft/70">
                {t(`admin.bookingDetail.scoreLabels.${k}`)}
              </span>
              <ScoreBar value={bd[k] as number} />
            </div>
          ))}
        </div>
      )}

      {candidate.excluded_reason && (
        <p className="ml-6 text-xs text-red-500 italic">
          {t("admin.bookingDetail.excluded")}: {candidate.excluded_reason}
        </p>
      )}
    </div>
  );
}

function BookingDetailPanel({
  bookingId,
  onClose,
  testModeOn,
}: {
  bookingId: number;
  onClose: () => void;
  /** Ops-console date-rules bypass state — gates the simulate-dayof action. */
  testModeOn: boolean;
}) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const [actionFeedback, setActionFeedback] = useState<{ msg: string; ok: boolean } | null>(null);

  const detailQuery = useQuery<BookingDetailData>({
    queryKey: ["admin", "booking-detail", bookingId],
    queryFn: () => api.get<BookingDetailData>(`/admin/bookings/${bookingId}/detail`),
  });

  const candidatesQuery = useQuery<CandidatesData>({
    queryKey: ["admin", "candidates", bookingId],
    queryFn: () => api.get<CandidatesData>(`/admin/bookings/${bookingId}/candidates`),
  });

  const attachMutation = useMutation<
    { ok: boolean; slotId: number; entityId: number },
    Error,
    { slotId: number; entityId: number }
  >({
    mutationFn: ({ slotId, entityId }) =>
      api.post(`/admin/bookings/${bookingId}/slots/${slotId}/attach`, { entityId }),
    onSuccess: () => {
      setActionFeedback(null);
      void qc.invalidateQueries({ queryKey: ["admin", "booking-detail", bookingId] });
    },
    // A failed attach used to die silently — the one bug report we got was
    // simply "the button doesn't work". Always surface the outcome.
    onError: () => {
      setActionFeedback({ msg: t("admin.bookingDetail.actionError"), ok: false });
    },
  });

  const slotTimeMutation = useMutation<
    { ok: boolean },
    Error,
    { slotId: number; confirmedTime: string | null }
  >({
    mutationFn: ({ slotId, confirmedTime }) =>
      api.patch(`/admin/bookings/${bookingId}/slots/${slotId}/time`, { confirmedTime }),
    onSuccess: () => {
      setActionFeedback({ msg: t("admin.bookingDetail.actionSuccess"), ok: true });
      void qc.invalidateQueries({ queryKey: ["admin", "booking-detail", bookingId] });
    },
    onError: () => {
      setActionFeedback({ msg: t("admin.bookingDetail.actionError"), ok: false });
    },
  });

  const requestMutation = useMutation<{ ok: boolean; status: string }, Error, void>({
    mutationFn: () =>
      api.post(`/admin/bookings/${bookingId}/request-availability`, {}),
    onSuccess: () => {
      setActionFeedback({ msg: t("admin.bookingDetail.actionSuccess"), ok: true });
      void qc.invalidateQueries({ queryKey: ["admin", "booking-detail", bookingId] });
      void qc.invalidateQueries({ queryKey: ["admin", "queue"] });
    },
    onError: () => {
      setActionFeedback({ msg: t("admin.bookingDetail.actionError"), ok: false });
    },
  });

  const confirmMutation = useMutation<{ ok: boolean; status: string }, Error, void>({
    mutationFn: () =>
      api.post(`/admin/bookings/${bookingId}/send-confirmation`, {}),
    onSuccess: () => {
      setActionFeedback({ msg: t("admin.bookingDetail.actionSuccess"), ok: true });
      void qc.invalidateQueries({ queryKey: ["admin", "booking-detail", bookingId] });
      void qc.invalidateQueries({ queryKey: ["admin", "queue"] });
    },
    onError: () => {
      setActionFeedback({ msg: t("admin.bookingDetail.actionError"), ok: false });
    },
  });

  const bk = detailQuery.data?.booking;
  const candidates = candidatesQuery.data?.candidates ?? [];
  const activityCandidates = candidates.filter((c) => c.slot_type === "activity");
  const restaurantCandidates = candidates.filter((c) => c.slot_type === "restaurant");

  // Adhoc game start (admin action "start_flow") — active flows only.
  const flowsQuery = useQuery<{ flows: Array<{ id: string; name: string; active: boolean }> }>({
    queryKey: ["admin", "flows"],
    queryFn: () => api.get("/admin/flows"),
  });
  const activeFlows = (flowsQuery.data?.flows ?? []).filter((f) => f.active);
  const [flowToStart, setFlowToStart] = useState("");
  const startFlowMutation = useMutation<{ ok: boolean; started: boolean }, Error, string>({
    mutationFn: (flowId) => api.post(`/admin/flows/${flowId}/start`, { bookingId }),
    onSuccess: (r) => {
      setActionFeedback({
        msg: r.started
          ? t("admin.bookingDetail.startFlowStarted")
          : t("admin.bookingDetail.startFlowAlready"),
        ok: r.started,
      });
      void qc.invalidateQueries({ queryKey: ["admin", "booking-messages", bookingId] });
    },
    onError: () => {
      setActionFeedback({ msg: t("admin.bookingDetail.actionError"), ok: false });
    },
  });

  useEffect(() => {
    if (detailQuery.isError)
      notifyCritical("admin/detail-fetch", `Failed to load detail for booking ${bookingId}`);
  }, [detailQuery.isError, bookingId]);

  return (
    <div
      className="rounded-novel shadow-novel bg-white border border-cream-deep mt-4 overflow-hidden"
      data-testid="booking-detail-panel"
    >
      {/* Panel header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-cream-deep bg-cream">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-ink">#{bookingId}</span>
          {bk && (
            <>
              <span className="text-ink-soft text-sm">·</span>
              <BookingComposition themeName={bk.theme_name} slots={bk.slots} />
              <span className="text-ink-soft text-sm">·</span>
              <span className="text-sm text-ink-soft">
                {formatBookingDate(bk.date, i18n.language)}
              </span>
              <span className="text-ink-soft text-sm">·</span>
              <span className="text-sm text-ink-soft">{bk.group_size}p</span>
              {/* Ops needs the REAL machine state (admin.state) — the
                  customer-facing home.status labels collapse the pre-confirmed
                  states into brand copy ("Being planned"). */}
              <Tag>{t(`admin.state.${bk.status}`)}</Tag>
            </>
          )}
        </div>
        <button
          onClick={onClose}
          className="text-ink-soft hover:text-ink text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle rounded"
          aria-label={t("admin.closeDetail")}
        >
          {t("admin.closeDetail")}
        </button>
      </div>

      {detailQuery.isLoading ? (
        <AdminDetailSkeleton />
      ) : detailQuery.isError ? (
        <div className="p-4">
          <QueryError onRetry={() => void detailQuery.refetch()} />
        </div>
      ) : bk ? (
        <div className="p-4 space-y-6 max-h-[600px] overflow-y-auto">
          {/* Couple context */}
          <section aria-label={t("admin.bookingDetail.coupleContext")}>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-soft mb-3">
              {t("admin.bookingDetail.coupleContext")}
            </h3>
            <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
              <div>
                <span className="text-ink-soft">{bk.first_name ?? "—"} {bk.last_name ?? ""}</span>
                {bk.email && <span className="text-ink-soft/60 ml-1">({bk.email})</span>}
              </div>
              <div>
                <span className="text-ink-soft uppercase text-xs">{bk.language}</span>
                {bk.budget_tier > 0 && (
                  <span className="ml-2 text-ink-soft">{"€".repeat(bk.budget_tier)}</span>
                )}
              </div>
              <div>
                <span className="text-ink-soft/60 text-xs">{t("admin.bookingDetail.occasion")}: </span>
                <span className="text-ink">{bk.occasion || t("admin.bookingDetail.none")}</span>
              </div>
              <div>
                <span className="text-ink-soft/60 text-xs">{t("admin.bookingDetail.maxDistance")}: </span>
                <span className="text-ink">
                  {bk.max_distance_km != null
                    ? `${bk.max_distance_km} ${t("admin.bookingDetail.km")}`
                    : t("admin.bookingDetail.none")}
                </span>
              </div>
              {(bk.preferred_theme_tags?.length ?? 0) > 0 && (
                <div className="col-span-2">
                  <span className="text-ink-soft/60 text-xs">{t("admin.bookingDetail.themes")}: </span>
                  {(bk.preferred_theme_tags ?? []).map((tag) => (
                    <Tag key={tag} className="mr-1">{tag}</Tag>
                  ))}
                </div>
              )}
              {bk.restrictions.length > 0 && (
                <div className="col-span-2">
                  <span className="text-ink-soft/60 text-xs">{t("admin.bookingDetail.dietary")}: </span>
                  {bk.restrictions.map((r) => (
                    <Tag key={r} className="mr-1">{r}</Tag>
                  ))}
                </div>
              )}
              {bk.cuisineBlocklist.length > 0 && (
                <div className="col-span-2">
                  <span className="text-ink-soft/60 text-xs">{t("admin.bookingDetail.cuisineAvoid")}: </span>
                  {bk.cuisineBlocklist.map((r) => (
                    <Tag key={r} className="mr-1">{r}</Tag>
                  ))}
                </div>
              )}
              {bk.notes && (
                <div className="col-span-2">
                  <span className="text-ink-soft/60 text-xs">{t("admin.bookingDetail.notes")}: </span>
                  <span className="text-ink italic">{bk.notes}</span>
                </div>
              )}
            </div>

            {/* Taste axes */}
            <div className="mt-3 space-y-1.5">
              <p className="text-xs font-semibold text-ink-soft/60 uppercase tracking-wider">
                {t("admin.bookingDetail.tasteProfile")}
              </p>
              {TASTE_AXES.map((axis) => {
                const raw = bk[axis as keyof typeof bk] as number | null;
                const val = raw ?? 0;
                return (
                  <div key={axis} className="flex items-center gap-3">
                    <span className="text-xs text-ink-soft/70 w-44 truncate">
                      {t(`admin.bookingDetail.axisLabels.${axis}`)}
                    </span>
                    <ScoreBar value={(val + 1) / 2} />
                    <span className="text-xs font-mono text-ink-soft w-10 text-right">
                      {val.toFixed(2)}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Arrival times (comm-flow Phase 4): booking_slots.confirmed_time
              is the anchor every day-of "arrival at location N" trigger reads.
              Without it the sweep guesses from start_time_pref + defaults. */}
          <section aria-label={t("admin.bookingDetail.arrivalTimes")}>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-soft mb-1">
              {t("admin.bookingDetail.arrivalTimes")}
            </h3>
            <p className="text-xs text-ink-soft/70 mb-2">{t("admin.bookingDetail.arrivalTimesHint")}</p>
            <div className="space-y-2">
              {bk.slots.map((slot) => (
                <SlotTimeRow
                  key={slot.slot_id}
                  slot={slot}
                  saving={slotTimeMutation.isPending}
                  onSave={(confirmedTime) => slotTimeMutation.mutate({ slotId: slot.slot_id, confirmedTime })}
                />
              ))}
            </div>
          </section>

          {/* Candidates */}
          <section aria-label={t("admin.bookingDetail.candidates")}>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-soft mb-3">
              {t("admin.bookingDetail.candidates")}
            </h3>
            {candidatesQuery.isLoading ? (
              <div role="status" aria-label={t("common.loading")} className="space-y-2 py-2">
                <Skeleton radius="sm" className="h-10 w-full" />
                <Skeleton radius="sm" className="h-10 w-full" />
                <Skeleton radius="sm" className="h-10 w-3/4" />
              </div>
            ) : candidates.length === 0 ? (
              <p className="text-sm text-ink-soft">{t("admin.bookingDetail.noCandidates")}</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Activity slot */}
                {activityCandidates.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-ink-soft/60 uppercase tracking-wider">
                      {t("admin.bookingDetail.activitySlot")}
                    </p>
                    {activityCandidates.slice(0, 5).map((c) => {
                      const slot = bk.slots.find((s) => s.slot_type === "activity");
                      return (
                        <CandidateCard
                          key={c.id}
                          candidate={c}
                          slot={slot}
                          onAttach={(entityId) => {
                            if (slot) attachMutation.mutate({ slotId: slot.slot_id, entityId });
                          }}
                          isAttaching={attachMutation.isPending}
                        />
                      );
                    })}
                  </div>
                )}

                {/* Restaurant slot */}
                {restaurantCandidates.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-ink-soft/60 uppercase tracking-wider">
                      {t("admin.bookingDetail.restaurantSlot")}
                    </p>
                    {restaurantCandidates.slice(0, 5).map((c) => {
                      const slot = bk.slots.find((s) => s.slot_type === "restaurant");
                      return (
                        <CandidateCard
                          key={c.id}
                          candidate={c}
                          slot={slot}
                          onAttach={(entityId) => {
                            if (slot) attachMutation.mutate({ slotId: slot.slot_id, entityId });
                          }}
                          isAttaching={attachMutation.isPending}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Actions */}
          <section aria-label="Booking actions">
            <div className="flex flex-wrap gap-3 pt-2 border-t border-cream-deep">
              {bk.status === "approved" && (
                <Button
                  variant="primary"
                  size="sm"
                  loading={requestMutation.isPending}
                  onClick={() => {
                    setActionFeedback(null);
                    requestMutation.mutate();
                  }}
                >
                  {t("admin.bookingDetail.requestAvailability")}
                </Button>
              )}
              {bk.status === "contacting" && (
                <Button
                  variant="primary"
                  size="sm"
                  loading={confirmMutation.isPending}
                  onClick={() => {
                    setActionFeedback(null);
                    confirmMutation.mutate();
                  }}
                >
                  {t("admin.bookingDetail.sendConfirmation")}
                </Button>
              )}
              {activeFlows.length > 0 && (
                <div className="flex items-center gap-2">
                  <select
                    className="rounded-novel border border-cream-deep px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-periwinkle"
                    value={flowToStart}
                    aria-label={t("admin.bookingDetail.startFlow")}
                    data-testid="start-flow-select"
                    onChange={(e) => setFlowToStart(e.target.value)}
                  >
                    <option value="">{t("admin.bookingDetail.startFlowPick")}</option>
                    {activeFlows.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={!flowToStart}
                    loading={startFlowMutation.isPending}
                    data-testid="start-flow-btn"
                    onClick={() => {
                      setActionFeedback(null);
                      if (flowToStart) startFlowMutation.mutate(flowToStart);
                    }}
                  >
                    {t("admin.bookingDetail.startFlow")}
                  </Button>
                </div>
              )}
              {actionFeedback && (
                <p
                  className={`self-center text-sm ${
                    actionFeedback.ok ? "text-green-600" : "text-red-600"
                  }`}
                >
                  {actionFeedback.msg}
                </p>
              )}
            </div>
          </section>

          <BookingMessagesPreview
            bookingId={bookingId}
            status={bk.status}
            testModeOn={testModeOn}
          />
        </div>
      ) : null}
    </div>
  );
}


// ─── Berichten — outbound WhatsApp preview (test tooling) ────────────────────
// Shows the booking's whatsapp_messages thread as WhatsApp-style bubbles so
// the operator can test communication flows locally without any WhatsApp
// account (capture/stub transports record instead of sending). The
// "Simulate day-of" action runs the worker sweeps pinned to the booking's own
// evening; the server gates it on the Ops-console date-rules bypass.

interface WaPreviewMessage {
  id: number;
  stepKey: string | null;
  body: string | null;
  templateId: string | null;
  scheduledFor: string | null;
  sentAt: string | null;
  deliveryStatus: string;
}

function BookingMessagesPreview({
  bookingId,
  status,
  testModeOn,
}: {
  bookingId: number;
  status: string;
  testModeOn: boolean;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [simFeedback, setSimFeedback] = useState<{ msg: string; ok: boolean } | null>(null);

  const messagesQuery = useQuery<{ messages: WaPreviewMessage[] }>({
    queryKey: ["admin", "booking-messages", bookingId],
    queryFn: () => api.get<{ messages: WaPreviewMessage[] }>(`/admin/bookings/${bookingId}/messages`),
  });

  const simulateMutation = useMutation<{ ok: boolean }, Error, void>({
    mutationFn: () => api.post(`/admin/bookings/${bookingId}/simulate-dayof`, {}),
    onSuccess: () => {
      setSimFeedback({ msg: t("admin.bookingDetail.simulateSuccess"), ok: true });
      void qc.invalidateQueries({ queryKey: ["admin", "booking-messages", bookingId] });
      void qc.invalidateQueries({ queryKey: ["admin", "booking-detail", bookingId] });
      void qc.invalidateQueries({ queryKey: ["admin", "queue"] });
    },
    onError: (err) => {
      const wrongState = err.message.includes("test_mode_off");
      setSimFeedback({
        msg: wrongState
          ? t("admin.bookingDetail.simulateNeedsTestMode")
          : t("admin.bookingDetail.actionError"),
        ok: false,
      });
    },
  });

  const msgs = messagesQuery.data?.messages ?? [];
  const canSimulate = ["confirmed", "day_of"].includes(status);
  const statusLabel = (m: WaPreviewMessage) =>
    m.sentAt || m.deliveryStatus === "sent"
      ? t("admin.bookingDetail.msgSent")
      : m.deliveryStatus === "failed"
        ? t("admin.bookingDetail.msgFailed")
        : t("admin.bookingDetail.msgQueued");

  return (
    <section className="space-y-3" data-testid="booking-messages-preview">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-ink">{t("admin.bookingDetail.messagesTitle")}</h3>
        {canSimulate && (
          <Button
            variant="secondary"
            size="sm"
            loading={simulateMutation.isPending}
            disabled={!testModeOn}
            title={testModeOn ? undefined : t("admin.bookingDetail.simulateNeedsTestMode")}
            data-testid="simulate-dayof-btn"
            onClick={() => {
              setSimFeedback(null);
              simulateMutation.mutate();
            }}
          >
            {t("admin.bookingDetail.simulateDayof")}
          </Button>
        )}
      </div>
      <p className="text-xs text-ink-soft">{t("admin.bookingDetail.messagesHint")}</p>
      {simFeedback && (
        <p className={`text-sm ${simFeedback.ok ? "text-green-600" : "text-red-600"}`}>
          {simFeedback.msg}
        </p>
      )}
      {messagesQuery.isLoading ? (
        <Skeleton className="h-24 w-full" />
      ) : msgs.length === 0 ? (
        <p className="font-hand text-ink-soft">{t("admin.bookingDetail.messagesEmpty")}</p>
      ) : (
        <div
          className="max-h-80 space-y-2 overflow-y-auto rounded-novel px-3 py-3"
          style={{ background: "#EFEAE2" }}
          data-testid="booking-messages-thread"
        >
          {msgs.map((m) => (
            <div key={m.id} className="flex justify-end">
              <div
                className="max-w-[85%] rounded-2xl rounded-br-md px-3 py-2 text-[13.5px] leading-snug text-ink shadow-sm"
                style={{ background: "#D9FDD3" }}
              >
                {m.stepKey && (
                  <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink-soft/80">
                    {m.stepKey}
                  </p>
                )}
                <p className="whitespace-pre-line">{m.body ?? m.templateId ?? "—"}</p>
                <p className="mt-0.5 text-right text-[10px] text-ink-soft/70">
                  {(m.sentAt ?? m.scheduledFor ?? "").slice(0, 16).replace("T", " ")}
                  {" · "}
                  {statusLabel(m)}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

// ─── Conversations tab ────────────────────────────────────────────────────────

type ConversationSummary = {
  key: string;
  user_id: number | null;
  conversation_id: number | null;
  name: string | null;
  phone: string | null;
  last_body: string | null;
  last_at: string | null;
  last_direction: "inbound" | "outbound" | null;
  outbound_count: number;
  inbound_count: number;
  window_expires_at: string | null;
};

type ThreadMessage = {
  id: string;
  direction: "inbound" | "outbound";
  body: string | null;
  ts: string | null;
  stepKey?: string | null;
  bookingId?: number;
  deliveryStatus?: string;
  buttonId?: string | null;
};

function ConversationsPanel() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [selected, setSelected] = useState<ConversationSummary | null>(null);
  const [draft, setDraft] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [sendFeedback, setSendFeedback] = useState<{ msg: string; ok: boolean } | null>(null);

  const listQuery = useQuery<{ conversations: ConversationSummary[] }>({
    queryKey: ["admin", "conversations"],
    queryFn: () => api.get<{ conversations: ConversationSummary[] }>("/admin/conversations"),
  });

  // Merged two-way thread: automatic outbound (confirmations, day-of steps,
  // game flows) + the couple's replies, oldest first.
  const threadQuery = useQuery<{
    messages: ThreadMessage[];
    conversation: { id: number; window_expires_at: string } | null;
  }>({
    queryKey: ["admin", "conversations", "thread", selected?.key ?? ""],
    queryFn: () => {
      const params = new URLSearchParams();
      if (selected?.user_id != null) params.set("userId", String(selected.user_id));
      if (selected?.phone) params.set("phone", selected.phone);
      return api.get(`/admin/conversations/thread?${params.toString()}`);
    },
    enabled: selected !== null,
  });

  const sendMutation = useMutation<unknown, Error, { message?: string; template_id?: string }>({
    mutationFn: (payload) =>
      api.post(`/admin/conversations/${selected?.conversation_id}/send`, payload),
    onSuccess: () => {
      setDraft("");
      setTemplateId("");
      setSendFeedback({ msg: t("admin.conversations.sendSuccess"), ok: true });
      void qc.invalidateQueries({ queryKey: ["admin", "conversations"] });
    },
    onError: () => {
      setSendFeedback({ msg: t("admin.conversations.sendError"), ok: false });
    },
  });

  const conversations = listQuery.data?.conversations ?? [];
  const msgs = threadQuery.data?.messages ?? [];
  const conv = threadQuery.data?.conversation ?? null;
  const windowOpen = conv ? new Date(conv.window_expires_at) > new Date() : false;
  // Replying needs an inbound thread (the 24h service window is anchored on
  // the couple's own message). Outbound-only threads are read-only here.
  const canReply = selected?.conversation_id != null;

  function handleSend(e: React.FormEvent) {
    e.preventDefault();
    setSendFeedback(null);
    const payload = templateId.trim()
      ? { template_id: templateId.trim(), message: draft.trim() || undefined }
      : { message: draft.trim() };
    sendMutation.mutate(payload);
  }

  if (listQuery.isLoading) {
    return (
      <div role="status" aria-label={t("common.loading")} className="space-y-2 py-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} radius="md" className="h-16 w-full" />
        ))}
      </div>
    );
  }

  if (listQuery.isError) {
    return <QueryError onRetry={() => void listQuery.refetch()} />;
  }

  if (conversations.length === 0) {
    return (
      <div className="py-20 flex flex-col items-center gap-3">
        <span className="font-marker text-2xl text-ink-soft/40">novel?</span>
        <p className="font-hand text-ink-soft text-lg">
          {t("admin.conversations.empty")}
        </p>
      </div>
    );
  }

  return (
    <div className="flex gap-4" style={{ minHeight: "520px" }}>
      {/* Conversation list */}
      <div className="w-1/3 rounded-novel shadow-novel bg-white overflow-hidden flex flex-col">
        <ul role="list" className="divide-y divide-cream-deep overflow-y-auto flex-1">
          {conversations.map((c) => {
            const active = c.window_expires_at ? new Date(c.window_expires_at) > new Date() : false;
            const isSelected = selected?.key === c.key;
            const label =
              c.name ?? (c.phone ? `···${c.phone.slice(-4)}` : `#${c.user_id ?? "?"}`);
            return (
              <li key={c.key}>
                <button
                  aria-pressed={isSelected}
                  className={`w-full text-left px-4 py-3 hover:bg-cream transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-periwinkle ${
                    isSelected ? "bg-cream" : ""
                  }`}
                  onClick={() => {
                    setSelected(c);
                    setSendFeedback(null);
                  }}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-semibold text-ink text-sm">{label}</span>
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                        c.conversation_id === null
                          ? "bg-violet-100 text-periwinkle"
                          : active
                            ? "bg-green-100 text-green-700"
                            : "bg-cream-deep text-ink-soft"
                      }`}
                    >
                      {c.conversation_id === null
                        ? t("admin.conversations.autoOnly")
                        : active
                          ? t("admin.conversations.windowActive")
                          : t("admin.conversations.windowExpired")}
                    </span>
                  </div>
                  {c.last_body && (
                    <p className="text-xs text-ink-soft truncate">{c.last_body}</p>
                  )}
                  <p className="text-xs text-ink-soft/60 mt-1">
                    {c.outbound_count + c.inbound_count} {t("admin.conversations.messagesLabel")}
                  </p>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Thread + send panel */}
      <div className="flex-1 flex flex-col rounded-novel shadow-novel bg-white overflow-hidden">
        {selected === null ? (
          <div className="flex-1 flex items-center justify-center py-16">
            <p className="font-hand text-ink-soft text-lg">
              {t("admin.conversations.selectThread")}
            </p>
          </div>
        ) : threadQuery.isLoading ? (
          <div
            role="status"
            aria-label={t("common.loading")}
            className="flex-1 p-4 space-y-3"
          >
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} radius="md" className={`h-12 ${i % 2 === 0 ? "w-3/4" : "w-2/3 ml-auto"}`} />
            ))}
          </div>
        ) : threadQuery.isError ? (
          <QueryError onRetry={() => void threadQuery.refetch()} />
        ) : (
          <>
            {/* Messages — oldest at top, newest at bottom */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {msgs.length === 0 ? (
                <p className="font-hand text-ink-soft text-center py-8">
                  {t("admin.conversations.noMessages")}
                </p>
              ) : (
                msgs.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${
                      msg.direction === "inbound" ? "justify-start" : "justify-end"
                    }`}
                  >
                    <div
                      className={`max-w-xs rounded-xl px-3 py-2 text-sm shadow-sm ${
                        msg.direction === "inbound"
                          ? "bg-cream text-ink"
                          : "bg-periwinkle text-white"
                      }`}
                    >
                      <p className="text-xs font-semibold mb-0.5 opacity-60">
                        {msg.direction === "inbound"
                          ? t("admin.conversations.inbound")
                          : t("admin.conversations.outbound")}
                        {msg.stepKey ? ` · ${msg.stepKey}` : ""}
                        {msg.bookingId ? ` · #${msg.bookingId}` : ""}
                      </p>
                      {msg.body && <p className="whitespace-pre-line">{msg.body}</p>}
                      {msg.buttonId && (
                        <p className="italic text-xs opacity-70 mt-0.5">
                          [{t("admin.conversations.interactive")}: {msg.buttonId}]
                        </p>
                      )}
                      <p className="text-xs opacity-50 mt-1 text-right">
                        {msg.ts
                          ? new Intl.DateTimeFormat("nl-BE", {
                              hour: "2-digit",
                              minute: "2-digit",
                              day: "2-digit",
                              month: "2-digit",
                            }).format(new Date(msg.ts))
                          : ""}{" "}
                        {(msg.deliveryStatus === "delivered" || msg.deliveryStatus === "sent") && "✓"}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Ad-hoc send form (admin-triggered — hard rail §15). Replying
                needs an inbound thread; outbound-only threads are read-only. */}
            {!canReply ? (
              <p className="border-t border-cream-deep p-4 text-xs text-ink-soft">
                {t("admin.conversations.noReplyChannel")}
              </p>
            ) : (
            <form
              onSubmit={handleSend}
              className="border-t border-cream-deep p-4 space-y-2"
            >
              {!windowOpen && (
                <p className="text-xs text-ink-soft">
                  {t("admin.conversations.windowNote")}
                </p>
              )}
              <div className="flex gap-2">
                <input
                  type="text"
                  className="flex-1 rounded-novel border border-cream-deep px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-periwinkle"
                  placeholder={t("admin.conversations.messagePlaceholder")}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  loading={sendMutation.isPending}
                  disabled={!draft.trim() && !templateId.trim()}
                >
                  {t("admin.conversations.send")}
                </Button>
              </div>
              <input
                type="text"
                className="w-full rounded-novel border border-cream-deep px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-periwinkle"
                placeholder={t("admin.conversations.templateLabel")}
                value={templateId}
                onChange={(e) => setTemplateId(e.target.value)}
              />
              {sendFeedback && (
                <p
                  className={`text-xs ${
                    sendFeedback.ok ? "text-green-600" : "text-red-600"
                  }`}
                >
                  {sendFeedback.msg}
                </p>
              )}
            </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ─── Main admin shell ─────────────────────────────────────────────────────────

export function AdminPage() {
  const { t, i18n } = useTranslation();
  useSeo("admin");
  const { user } = useAuth();
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState<AdminTab>("bookings");

  // Server-side admin check — GET /admin/check is gated by requireAdmin (ADMIN_UIDS).
  // A 403 response throws in api.get, making isError true → access denied UI.
  const adminCheck = useQuery<{ isAdmin: boolean }>({
    queryKey: ["admin", "check"],
    queryFn: () => api.get<{ isAdmin: boolean }>("/admin/check"),
    enabled: !!user,
    retry: false,
  });

  const { data: queueData, isLoading, isError, refetch } = useQuery<{ bookings: BookingQueueItem[] }>({
    queryKey: ["admin", "queue"],
    queryFn: () => api.get<{ bookings: BookingQueueItem[] }>("/admin/bookings"),
    enabled: adminCheck.data?.isAdmin === true,
  });

  // Runtime ops flags (Ops console switch): date-rules bypass for flow testing.
  const settingsQuery = useQuery<{ dateRulesBypassed: boolean }>({
    queryKey: ["admin", "settings"],
    queryFn: () => api.get<{ dateRulesBypassed: boolean }>("/admin/settings"),
    enabled: adminCheck.data?.isAdmin === true,
  });
  const settingsMutation = useMutation({
    mutationFn: (enabled: boolean) =>
      api.patch<{ dateRulesBypassed: boolean }>("/admin/settings", { dateRulesBypassed: enabled }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "settings"] }),
  });
  const dateRulesBypassed = settingsQuery.data?.dateRulesBypassed === true;

  const queue = queueData?.bookings ?? [];
  const [selectedBookingId, setSelectedBookingId] = useState<number | null>(null);

  const approveMutation = useMutation({
    mutationFn: (id: number) =>
      api.post(`/admin/bookings/${id}/approve`, {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "queue"] }),
  });

  const rejectMutation = useMutation({
    mutationFn: (id: number) =>
      api.post(`/admin/bookings/${id}/reject`, { action: "cancel" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "queue"] }),
  });

  useEffect(() => {
    if (isError) notifyCritical("admin/queue-fetch", "Failed to load admin booking queue");
  }, [isError]);

  if (!user || adminCheck.isLoading) {
    return <PageSkeleton />;
  }

  if (adminCheck.isError || !adminCheck.data?.isAdmin) {
    return (
      <div className="flex items-center justify-center py-24">
        <p className="font-hand text-ink-soft text-xl">{t("admin.accessDenied")}</p>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-10 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-marker text-3xl text-ink">{t("admin.title")}</h1>
          <p className="font-hand text-ink-soft">{t("admin.subtitle")}</p>
        </div>
        <label
          className={`flex max-w-xs cursor-pointer items-start gap-2.5 rounded-novel border px-3 py-2 text-sm transition-colors ${
            dateRulesBypassed ? "border-magenta bg-cream" : "border-cream-deep bg-white"
          }`}
        >
          <input
            type="checkbox"
            role="switch"
            data-testid="date-rules-bypass-toggle"
            className="mt-0.5 h-4 w-4 accent-violet"
            checked={dateRulesBypassed}
            disabled={settingsQuery.isLoading || settingsMutation.isPending}
            onChange={(e) => settingsMutation.mutate(e.target.checked)}
          />
          <span>
            <span className="block font-semibold text-ink">{t("admin.settings.dateBypassLabel")}</span>
            <span className="block text-xs text-ink-soft">{t("admin.settings.dateBypassHint")}</span>
          </span>
        </label>
      </div>

      <nav role="tablist" aria-label={t("admin.tabsLabel")} className="flex gap-1 border-b border-cream-deep">
        {TABS.map((tab) => (
          <button
            key={tab}
            role="tab"
            aria-selected={activeTab === tab}
            aria-controls={`panel-${tab}`}
            id={`tab-${tab}`}
            className={`px-4 py-2 text-sm font-semibold rounded-t-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle ${
              activeTab === tab
                ? "bg-white border border-b-white border-cream-deep text-ink -mb-px"
                : "text-ink-soft hover:text-ink"
            }`}
            onClick={() => setActiveTab(tab)}
          >
            {t(`admin.tab.${tab}`)}
          </button>
        ))}
      </nav>

      <div
        role="tabpanel"
        id={`panel-${activeTab}`}
        aria-labelledby={`tab-${activeTab}`}
      >
        {activeTab === "conversations" ? (
          <ConversationsPanel />
        ) : activeTab === "users" ? (
          <UsersTab />
        ) : activeTab === "partners" ? (
          <PartnersTab />
        ) : activeTab === "discovery" ? (
          <DiscoveryTab />
        ) : activeTab === "outreach" ? (
          <OutreachTab />
        ) : activeTab === "flows" ? (
          <FlowsTab />
        ) : activeTab === "games" ? (
          <GamesTab />
        ) : activeTab === "categories" ? (
          <CategoriesTab />
        ) : activeTab === "compliance" ? (
          <ComplianceTab />
        ) : activeTab === "bookings" ? (
          isLoading ? (
            <AdminQueueSkeleton />
          ) : isError ? (
            <QueryError onRetry={() => refetch()} />
          ) : queue.length === 0 ? (
            <p className="font-hand text-ink-soft">{t("admin.noItems")}</p>
          ) : (
            <>
              <div className="overflow-x-auto rounded-novel shadow-novel">
                <table className="w-full bg-white text-sm">
                  <thead className="bg-cream-deep">
                    <tr>
                      {(["booking", "user", "date", "type", "status", "actions"] as const).map((col) => (
                        <th
                          key={col}
                          className="px-4 py-3 text-left font-semibold text-ink-soft capitalize"
                        >
                          {t(`admin.${col}`)}
                        </th>
                      ))}
                      <th className="px-4 py-3 text-left font-semibold text-ink-soft sr-only">
                        {t("admin.openDetail")}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-deep">
                    {queue.map((item) => {
                      const isSelected = selectedBookingId === item.booking_id;
                      return (
                        <tr
                          key={item.booking_id}
                          className={`hover:bg-cream transition-colors ${isSelected ? "bg-cream" : ""}`}
                        >
                          <td className="px-4 py-3 font-semibold text-ink">#{item.booking_id}</td>
                          <td className="px-4 py-3 text-ink-soft">{item.user_id}</td>
                          <td className="px-4 py-3 whitespace-nowrap text-ink-soft">
                            {formatBookingDate(item.date, i18n.language)}
                          </td>
                          <td className="px-4 py-3">
                            <BookingComposition themeName={item.theme_name} slots={item.slots} />
                          </td>
                          <td className="px-4 py-3">
                            <Tag>{t(`admin.state.${item.status}`)}</Tag>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex gap-2">
                              <Button
                                variant="primary"
                                size="sm"
                                loading={approveMutation.isPending}
                                onClick={() => approveMutation.mutate(item.booking_id)}
                              >
                                {t("admin.approve")}
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                loading={rejectMutation.isPending}
                                onClick={() => rejectMutation.mutate(item.booking_id)}
                              >
                                {t("admin.reject")}
                              </Button>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <button
                              className="text-xs text-periwinkle underline hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle rounded"
                              onClick={() =>
                                setSelectedBookingId(isSelected ? null : item.booking_id)
                              }
                              aria-pressed={isSelected}
                            >
                              {isSelected ? t("admin.closeDetail") : t("admin.openDetail")}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {selectedBookingId !== null && (
                <BookingDetailPanel
                  testModeOn={dateRulesBypassed}
                  bookingId={selectedBookingId}
                  onClose={() => setSelectedBookingId(null)}
                />
              )}
            </>
          )
        ) : activeTab === "marketing" ? (
          <MarketingTab />
        ) : (
          <div className="py-20 flex flex-col items-center gap-3">
            <span className="font-marker text-2xl text-ink-soft/40">novel?</span>
            <p className="font-hand text-ink-soft text-lg">
              {t("admin.tabComingSoon.marketing")}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
