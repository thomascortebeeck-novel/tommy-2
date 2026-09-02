import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { VenueExtraction, AxisScoreMap } from "@novel/shared";
import { api } from "../../lib/api";
import { Button } from "./Button";
import { QueryError } from "./QueryError";
import { Skeleton } from "./Skeleton";
import { AxisSliders, toAxisValues, type AxisValues } from "./AxisSliders";

const INPUT =
  "w-full rounded-novel border border-cream-deep px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-periwinkle";

const STATUSES = ["", "suggested", "approved", "needs_review", "published", "rejected", "archived"] as const;

// Broad food_type taxonomy (docs/design-reference/venue-flag-vocabulary.md) — click to toggle.
const FOOD_TYPE_OPTIONS = [
  "belgian", "french", "italian", "spanish", "mediterranean", "middle_eastern",
  "asian", "indian", "american", "latin_american", "african",
  "seafood", "tapas", "fine_dining", "street_food",
  "vegetarian", "vegan", "halal", "kosher",
] as const;

// Restaurants only score these 2 axes (operator decision 2026-07-27); the other
// three barely discriminate for dining and stay neutral.
const RESTAURANT_AXES = ["lively_intimate", "novelty_comfort"] as const;

interface SuggestionRow {
  suggestion_id: number;
  kind: "restaurant" | "activity";
  name: string;
  city: string;
  source_type: string;
  source_url: string | null;
  status: string;
  booking_channel: string | null;
  created_at: string;
}
interface SuggestionListData {
  suggestions: SuggestionRow[];
  total: number;
  page: number;
  limit: number;
}

interface DiscoveryJobRow {
  job_id: number;
  kind: "restaurant" | "activity";
  count: number;
  status: "pending" | "running" | "done" | "failed";
  trigger: "manual" | "cron";
  result: { created?: number; deduped?: number; error?: string } | null;
  created_at: string;
}

export function DiscoveryTab() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [status, setStatus] = useState<string>("");
  const [manualName, setManualName] = useState("");
  const [manualUrl, setManualUrl] = useState("");
  const [manualKind, setManualKind] = useState<"restaurant" | "activity">("restaurant");
  const [reviewId, setReviewId] = useState<number | null>(null);

  const listQuery = useQuery<SuggestionListData>({
    queryKey: ["admin", "discovery", status],
    queryFn: () =>
      api.get<SuggestionListData>(`/admin/suggestions?status=${encodeURIComponent(status)}`),
  });

  // Recent discovery runs — polls so the strip reflects the scheduled routine's
  // progress (pending → running → done) without a manual refresh.
  const jobsQuery = useQuery<{ jobs: DiscoveryJobRow[] }>({
    queryKey: ["admin", "discovery-jobs"],
    queryFn: () => api.get<{ jobs: DiscoveryJobRow[] }>(`/admin/discovery-jobs`),
    refetchInterval: 15000,
  });
  const jobs = jobsQuery.data?.jobs ?? [];
  const inFlight = (kind: "restaurant" | "activity") =>
    jobs.some((j) => j.kind === kind && (j.status === "pending" || j.status === "running"));

  const invalidate = () => void qc.invalidateQueries({ queryKey: ["admin", "discovery"] });

  const enqueueDiscovery = useMutation<unknown, Error, "restaurant" | "activity">({
    mutationFn: (kind) => api.post("/admin/discovery-jobs", { kind }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin", "discovery-jobs"] }),
  });

  const setStatusMutation = useMutation<unknown, Error, { id: number; status: string }>({
    mutationFn: ({ id, status: next }) => api.patch(`/admin/suggestions/${id}`, { status: next }),
    onSuccess: invalidate,
  });

  const manualAdd = useMutation<unknown, Error, void>({
    mutationFn: () =>
      api.post("/admin/suggestions", {
        kind: manualKind,
        name: manualName.trim(),
        sourceType: "manual",
        sourceUrl: manualUrl.trim() || undefined,
        status: "approved",
      }),
    onSuccess: () => {
      setManualName("");
      setManualUrl("");
      invalidate();
    },
  });

  const rows = listQuery.data?.suggestions ?? [];

  return (
    <section className="py-4 space-y-4" data-testid="discovery-tab">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-marker text-xl text-ink">{t("admin.discovery.title")}</h2>
          <p className="text-sm text-ink-soft">{t("admin.discovery.subtitle")}</p>
        </div>
        <label className="flex items-center gap-2 text-sm">
          {t("admin.discovery.statusFilter")}
          <select
            className={INPUT}
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            data-testid="status-filter"
          >
            {STATUSES.map((s) => (
              <option key={s || "all"} value={s}>
                {s ? s : t("admin.discovery.all")}
              </option>
            ))}
          </select>
        </label>
      </header>

      <div
        className="rounded-novel border border-cream-deep p-3 space-y-2"
        data-testid="discover-panel"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-ink-soft">{t("admin.discovery.discoverHint")}</span>
          <Button
            size="sm"
            variant="primary"
            data-testid="discover-restaurant"
            loading={enqueueDiscovery.isPending}
            disabled={inFlight("restaurant")}
            onClick={() => enqueueDiscovery.mutate("restaurant")}
          >
            {t("admin.discovery.discoverRestaurants")}
          </Button>
          <Button
            size="sm"
            variant="primary"
            data-testid="discover-activity"
            loading={enqueueDiscovery.isPending}
            disabled={inFlight("activity")}
            onClick={() => enqueueDiscovery.mutate("activity")}
          >
            {t("admin.discovery.discoverActivities")}
          </Button>
        </div>
        {jobs.length > 0 && (
          <ul className="flex flex-wrap gap-2" data-testid="discover-runs">
            {jobs.slice(0, 6).map((j) => (
              <li
                key={j.job_id}
                className="rounded-full bg-cream px-2 py-0.5 text-xs text-ink-soft"
                data-testid={`discover-run-${j.job_id}`}
              >
                {j.kind} · {j.status}
                {j.result?.created != null ? ` · +${j.result.created}` : ""}
                {j.trigger === "cron" ? " · ⏰" : ""}
              </li>
            ))}
          </ul>
        )}
      </div>

      <form
        className="flex flex-wrap items-end gap-2 rounded-novel bg-cream/50 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (manualName.trim()) manualAdd.mutate();
        }}
      >
        <label className="text-sm">
          {t("admin.discovery.manualName")}
          <input
            className={INPUT}
            data-testid="manual-name"
            value={manualName}
            onChange={(e) => setManualName(e.target.value)}
          />
        </label>
        <label className="text-sm">
          {t("admin.discovery.manualUrl")}
          <input
            className={INPUT}
            data-testid="manual-url"
            value={manualUrl}
            onChange={(e) => setManualUrl(e.target.value)}
          />
        </label>
        <label className="text-sm">
          {t("admin.discovery.manualKind")}
          <select
            className={INPUT}
            data-testid="manual-kind"
            value={manualKind}
            onChange={(e) => setManualKind(e.target.value as "restaurant" | "activity")}
          >
            <option value="restaurant">restaurant</option>
            <option value="activity">activity</option>
          </select>
        </label>
        <Button
          type="submit"
          variant="primary"
          size="sm"
          loading={manualAdd.isPending}
          data-testid="manual-submit"
        >
          {t("admin.discovery.manualSubmit")}
        </Button>
      </form>

      {listQuery.isLoading ? (
        <div role="status" className="space-y-2">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : listQuery.isError ? (
        <QueryError onRetry={() => void listQuery.refetch()} />
      ) : rows.length === 0 ? (
        <p className="py-16 text-center font-hand text-ink-soft text-lg">
          {t("admin.discovery.empty")}
        </p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-ink-soft border-b border-cream-deep">
              <th className="py-2">{t("admin.discovery.colName")}</th>
              <th>{t("admin.discovery.colKind")}</th>
              <th>{t("admin.discovery.colSource")}</th>
              <th>{t("admin.discovery.colChannel")}</th>
              <th>{t("admin.discovery.colStatus")}</th>
              <th>{t("admin.discovery.colAdded")}</th>
              <th>{t("admin.discovery.colActions")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.suggestion_id}
                className="border-b border-cream-deep/50"
                data-testid={`suggestion-row-${r.suggestion_id}`}
              >
                <td className="py-2 font-semibold text-ink">{r.name}</td>
                <td className="text-ink-soft">{r.kind}</td>
                <td>
                  {r.source_url ? (
                    <a
                      href={r.source_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-periwinkle underline"
                    >
                      {r.source_type}
                    </a>
                  ) : (
                    <span className="text-ink-soft">{r.source_type}</span>
                  )}
                </td>
                <td className="text-ink-soft">{r.booking_channel ?? "—"}</td>
                <td>
                  <span className="rounded-full bg-cream px-2 py-0.5 text-xs">{r.status}</span>
                </td>
                <td
                  className="text-ink-soft text-xs whitespace-nowrap"
                  data-testid={`added-${r.suggestion_id}`}
                  title={r.created_at ?? undefined}
                >
                  {r.created_at
                    ? new Date(r.created_at).toLocaleString(undefined, {
                        day: "2-digit", month: "short", year: "numeric",
                        hour: "2-digit", minute: "2-digit",
                      })
                    : "—"}
                </td>
                <td className="flex flex-wrap gap-1 py-2">
                  {r.status === "suggested" && (
                    <>
                      <Button
                        size="sm"
                        variant="primary"
                        data-testid={`approve-${r.suggestion_id}`}
                        onClick={() =>
                          setStatusMutation.mutate({ id: r.suggestion_id, status: "approved" })
                        }
                      >
                        {t("admin.discovery.approve")}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        data-testid={`reject-${r.suggestion_id}`}
                        onClick={() =>
                          setStatusMutation.mutate({ id: r.suggestion_id, status: "rejected" })
                        }
                      >
                        {t("admin.discovery.reject")}
                      </Button>
                    </>
                  )}
                  {r.status === "approved" && (
                    <Button
                      size="sm"
                      variant="primary"
                      data-testid={`extract-${r.suggestion_id}`}
                      onClick={() =>
                        setStatusMutation.mutate({ id: r.suggestion_id, status: "extracting" })
                      }
                    >
                      {t("admin.discovery.extractNow")}
                    </Button>
                  )}
                  {r.status === "extracting" && (
                    <span className="text-xs text-ink-soft italic">
                      {t("admin.discovery.extractQueued")}
                    </span>
                  )}
                  {r.status === "needs_review" && (
                    <Button
                      size="sm"
                      variant="primary"
                      data-testid={`review-${r.suggestion_id}`}
                      onClick={() => setReviewId(r.suggestion_id)}
                    >
                      {t("admin.discovery.review")}
                    </Button>
                  )}
                  {r.status !== "archived" && r.status !== "published" && (
                    <Button
                      size="sm"
                      variant="ghost"
                      data-testid={`archive-${r.suggestion_id}`}
                      onClick={() =>
                        setStatusMutation.mutate({ id: r.suggestion_id, status: "archived" })
                      }
                    >
                      {t("admin.discovery.archive")}
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {reviewId != null && (
        <ReviewDrawer suggestionId={reviewId} onClose={() => setReviewId(null)} />
      )}
    </section>
  );
}

interface SuggestionDetail extends SuggestionRow {
  extracted_payload: VenueExtraction | null;
  axis_scores: AxisScoreMap | null;
  booking_channel_details: Record<string, unknown> | null;
}

function splitTagsLocal(s: string): string[] {
  return s
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
}

function ReviewDrawer({
  suggestionId,
  onClose,
}: {
  suggestionId: number;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const detail = useQuery<{ suggestion: SuggestionDetail }>({
    queryKey: ["admin", "discovery-detail", suggestionId],
    queryFn: () =>
      api.get<{ suggestion: SuggestionDetail }>(`/admin/suggestions/${suggestionId}`),
  });

  const s = detail.data?.suggestion;
  const ex: VenueExtraction = s?.extracted_payload ?? {};
  const isRestaurant = s?.kind === "restaurant";

  // Link an admin can click to see how this partner's booking actually works.
  const bcd = (s?.booking_channel_details ?? ex.partner?.bookingChannelDetails ?? {}) as {
    bookingUrl?: string; apiBase?: string; provider?: string;
  };
  const bookingUrl = bcd.bookingUrl ?? bcd.apiBase ?? ex.partner?.website ?? s?.source_url ?? null;

  const [name, setName] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [priceTier, setPriceTier] = useState("2");
  const [foodTypes, setFoodTypes] = useState("");
  const [axes, setAxes] = useState<AxisValues>(toAxisValues({}));
  const [feedback, setFeedback] = useState<{ msg: string; ok: boolean } | null>(null);

  useEffect(() => {
    if (!s) return;
    const v = (isRestaurant ? ex.restaurant : ex.activity) ?? {};
    setName(v.name ?? s.name);
    setLat(v.lat != null ? String(v.lat) : "");
    setLng(v.lng != null ? String(v.lng) : "");
    setPriceTier(v.priceTier != null ? String(v.priceTier) : "2");
    setFoodTypes((ex.restaurant?.foodTypes ?? []).join(", "));
    const axisMap = s.axis_scores ?? {};
    setAxes(
      toAxisValues(
        Object.fromEntries(Object.entries(axisMap).map(([k, val]) => [k, val.value])),
      ),
    );
  }, [s, ex.restaurant, ex.activity, isRestaurant]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, [onClose]);

  const publish = useMutation<unknown, Error, void>({
    mutationFn: () => {
      const partner = { companyName: ex.partner?.companyName ?? name, ...ex.partner };
      const venueCommon = {
        name,
        lat: parseFloat(lat) || 0,
        lng: parseFloat(lng) || 0,
        priceTier: parseInt(priceTier, 10) || 2,
      };
      const body = isRestaurant
        ? {
            partner,
            restaurant: {
              ...venueCommon,
              foodTypes: splitTagsLocal(foodTypes),
              // Restaurants only score 2 axes; the other three stay neutral (0).
              axisActiveCalm: 0,
              axisHandsonSpectator: 0,
              axisHeadySensory: 0,
              axisNoveltyComfort: axes.novelty_comfort,
              axisLivelyIntimate: axes.lively_intimate,
            },
          }
        : { partner, activity: { ...venueCommon } };
      return api.post(`/admin/suggestions/${suggestionId}/publish`, body);
    },
    onSuccess: () => {
      setFeedback({ msg: t("admin.discovery.publishSuccess"), ok: true });
      void qc.invalidateQueries({ queryKey: ["admin", "discovery"] });
      setTimeout(onClose, 600);
    },
    onError: () => setFeedback({ msg: t("admin.discovery.publishError"), ok: false }),
  });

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
        aria-label={t("admin.discovery.review")}
        className="fixed inset-y-0 right-0 z-50 flex w-full max-w-xl flex-col overflow-y-auto bg-white p-4 shadow-xl"
        data-testid="review-drawer"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-marker text-lg">{name || s?.name}</h3>
          <Button size="sm" variant="ghost" onClick={onClose}>
            ✕
          </Button>
        </div>
        {bookingUrl && (
          <a
            href={bookingUrl}
            target="_blank"
            rel="noreferrer"
            data-testid="booking-link"
            className="mt-1 inline-flex items-center gap-1 text-sm text-periwinkle underline"
          >
            {t("admin.discovery.openBooking")}
            {bcd.provider ? ` (${bcd.provider})` : ""} ↗
          </a>
        )}
        {detail.isLoading ? (
          <Skeleton className="h-40 w-full" />
        ) : (
          <form
            className="space-y-3 py-2"
            onSubmit={(e) => {
              e.preventDefault();
              publish.mutate();
            }}
          >
            <label className="block text-sm">
              {t("admin.discovery.colName")}
              <input
                className={INPUT}
                value={name}
                onChange={(e) => setName(e.target.value)}
                data-testid="review-name"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-sm">
                lat
                <input className={INPUT} value={lat} onChange={(e) => setLat(e.target.value)} />
              </label>
              <label className="block text-sm">
                lng
                <input className={INPUT} value={lng} onChange={(e) => setLng(e.target.value)} />
              </label>
            </div>
            <label className="block text-sm">
              priceTier
              <input
                type="number"
                min="1"
                max="5"
                className={INPUT}
                value={priceTier}
                onChange={(e) => setPriceTier(e.target.value)}
              />
            </label>
            {isRestaurant && (
              <div className="text-sm">
                <span className="block mb-1">foodTypes</span>
                <div className="flex flex-wrap gap-1.5" data-testid="foodtype-chips">
                  {FOOD_TYPE_OPTIONS.map((opt) => {
                    const selected = splitTagsLocal(foodTypes).includes(opt);
                    return (
                      <button
                        key={opt}
                        type="button"
                        data-testid={`foodtype-${opt}`}
                        aria-pressed={selected}
                        onClick={() => {
                          const cur = splitTagsLocal(foodTypes);
                          const next = selected ? cur.filter((x) => x !== opt) : [...cur, opt];
                          setFoodTypes(next.join(", "));
                        }}
                        className={
                          "rounded-full px-2.5 py-1 text-xs border transition-colors " +
                          (selected
                            ? "bg-periwinkle text-white border-periwinkle"
                            : "bg-white text-ink-soft border-cream-deep hover:border-periwinkle")
                        }
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="rounded-novel bg-cream/40 p-2">
              <AxisSliders
                values={axes}
                onChange={setAxes}
                axisKeys={isRestaurant ? RESTAURANT_AXES : undefined}
              />
              <ul className="mt-2 space-y-0.5 text-[11px] text-ink-soft">
                {Object.entries(s?.axis_scores ?? {})
                  .filter(([k]) => !isRestaurant || (RESTAURANT_AXES as readonly string[]).includes(k))
                  .map(([k, val]) => (
                  <li key={k}>
                    <strong>{k}</strong>: {val.value} · {Math.round(val.confidence * 100)}%{" "}
                    {t("admin.discovery.confidence")} — {val.rationale}
                  </li>
                ))}
              </ul>
            </div>

            {(ex.funFact || ex.gameMenu || ex.openingHours) && (
              <p className="text-[11px] text-ink-soft">
                ⏳ {t("admin.discovery.deferredNote")}
              </p>
            )}

            <div className="flex items-center gap-2 pt-1">
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={publish.isPending}
                data-testid="publish-btn"
              >
                {t("admin.discovery.publish")}
              </Button>
            </div>
            {feedback && (
              <p className={feedback.ok ? "text-sm text-green-700" : "text-sm text-magenta"}>
                {feedback.msg}
              </p>
            )}
          </form>
        )}
      </aside>
    </>
  );
}
