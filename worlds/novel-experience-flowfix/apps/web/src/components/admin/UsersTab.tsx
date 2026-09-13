import React, { useState, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { notifyCritical } from "../../lib/notify";
import { Button } from "../ui/Button";
import { Tag } from "../ui/Tag";
import { QueryError } from "../ui/QueryError";
import { Skeleton } from "../ui/Skeleton";

// ─── Types ────────────────────────────────────────────────────────────────────

interface UserListItem {
  user_id: number;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  language: string;
  created_at: string;
  booking_count: number;
  taste_done: boolean;
}

interface UserListData {
  users: UserListItem[];
  total: number;
  page: number;
  limit: number;
}

interface UserTaste {
  axis_active_calm: number;
  axis_handson_spectator: number;
  axis_novelty_comfort: number;
  axis_heady_sensory: number;
  axis_lively_intimate: number;
  category_vector: Record<string, number>;
  preferred_occasion: string | null;
  preferred_theme_tags: string[];
  updated_at: string;
}

interface UserExperienceHistory {
  id: number;
  entity_type: string;
  entity_id: number;
  category: string | null;
  done_at: string;
}

interface UserBooking {
  booking_id: number;
  type: string;
  status: string;
  date: string;
  group_size: number;
  budget_tier: number;
  created_at: string;
}

interface UserBilling {
  id: number;
  booking_id: number;
  type: string;
  amount_eur: string;
  provider_ref: string | null;
  created_at: string;
}

interface UserDetail {
  user_id: number;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  language: string;
  created_at: string;
  anonymized_at: string | null;
  taste: UserTaste | null;
  restrictions: string[];
  cuisine_blocklist: string[];
  experience_history: UserExperienceHistory[];
  bookings: UserBooking[];
  billing: UserBilling[];
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

const TASTE_AXES = [
  "axis_active_calm",
  "axis_handson_spectator",
  "axis_novelty_comfort",
  "axis_heady_sensory",
  "axis_lively_intimate",
] as const;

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

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("nl-BE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(iso));
}

function displayName(u: { first_name: string | null; last_name: string | null }): string {
  const parts = [u.first_name, u.last_name].filter(Boolean);
  return parts.length > 0 ? parts.join(" ") : "—";
}

// ─── Detail drawer ────────────────────────────────────────────────────────────

function UserDetailDrawer({
  userId,
  onClose,
}: {
  userId: number;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const closeRef = useRef<HTMLButtonElement>(null);

  const detailQuery = useQuery<{ user: UserDetail }>({
    queryKey: ["admin", "user-detail", userId],
    queryFn: () => api.get<{ user: UserDetail }>(`/admin/users/${userId}`),
  });

  useEffect(() => {
    if (detailQuery.isError)
      notifyCritical("admin/user-detail-fetch", `Failed to load detail for user ${userId}`);
  }, [detailQuery.isError, userId]);

  // Close on Escape
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Focus the close button when drawer opens
  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  const u = detailQuery.data?.user;

  return (
    <>
      {/* Overlay */}
      <div
        className="fixed inset-0 bg-black/30 z-40"
        aria-hidden="true"
        onClick={onClose}
      />

      {/* Drawer */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={t("admin.users.drawerTitle")}
        className="fixed inset-y-0 right-0 z-50 w-full max-w-lg bg-white shadow-xl flex flex-col overflow-hidden"
        data-testid="user-detail-drawer"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-cream-deep bg-cream flex-shrink-0">
          <div>
            <p className="font-semibold text-ink text-base">
              {u ? displayName(u) : "—"}
            </p>
            <p className="text-xs text-ink-soft mt-0.5">{u?.email ?? ""}</p>
          </div>
          <button
            ref={closeRef}
            onClick={onClose}
            className="text-ink-soft hover:text-ink text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle rounded px-2 py-1"
            aria-label={t("admin.users.closeDrawer")}
          >
            {t("admin.users.closeDrawer")}
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {detailQuery.isLoading ? (
            <div role="status" aria-label={t("common.loading")} className="space-y-3">
              {Array.from({ length: 6 }, (_, i) => (
                <Skeleton key={i} radius="md" className="h-8 w-full" />
              ))}
            </div>
          ) : detailQuery.isError ? (
            <QueryError onRetry={() => void detailQuery.refetch()} />
          ) : u ? (
            <>
              {/* User meta */}
              <section>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
                  <div>
                    <span className="text-ink-soft/60 text-xs">{t("admin.users.language")}: </span>
                    <span className="text-ink uppercase">{u.language}</span>
                  </div>
                  <div>
                    <span className="text-ink-soft/60 text-xs">{t("admin.users.joined")}: </span>
                    <span className="text-ink">{formatDate(u.created_at)}</span>
                  </div>
                </div>
              </section>

              {/* Taste profile */}
              <section aria-label={t("admin.users.tasteSection")}>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-soft mb-3">
                  {t("admin.users.tasteSection")}
                </h3>
                {u.taste ? (
                  <div className="space-y-2">
                    {TASTE_AXES.map((axis) => {
                      const val = u.taste![axis as keyof UserTaste] as number;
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
                    {u.taste.preferred_occasion && (
                      <div className="pt-1">
                        <span className="text-ink-soft/60 text-xs">{t("admin.bookingDetail.occasion")}: </span>
                        <span className="text-ink text-sm">{u.taste.preferred_occasion}</span>
                      </div>
                    )}
                    {u.taste.preferred_theme_tags.length > 0 && (
                      <div>
                        <span className="text-ink-soft/60 text-xs">{t("admin.bookingDetail.themes")}: </span>
                        {u.taste.preferred_theme_tags.map((tag) => (
                          <Tag key={tag} className="mr-1">{tag}</Tag>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-sm text-ink-soft">{t("admin.users.noTaste")}</p>
                )}
              </section>

              {/* Restrictions */}
              {(u.restrictions.length > 0 || u.cuisine_blocklist.length > 0) && (
                <section aria-label={t("admin.bookingDetail.dietary")}>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-soft mb-2">
                    {t("admin.bookingDetail.dietary")}
                  </h3>
                  {u.restrictions.length > 0 && (
                    <div className="mb-1">
                      <span className="text-ink-soft/60 text-xs">{t("admin.bookingDetail.dietary")}: </span>
                      {u.restrictions.map((r) => (
                        <Tag key={r} className="mr-1">{r}</Tag>
                      ))}
                    </div>
                  )}
                  {u.cuisine_blocklist.length > 0 && (
                    <div>
                      <span className="text-ink-soft/60 text-xs">{t("admin.bookingDetail.cuisineAvoid")}: </span>
                      {u.cuisine_blocklist.map((r) => (
                        <Tag key={r} className="mr-1">{r}</Tag>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* Experience history */}
              {u.experience_history.length > 0 && (
                <section aria-label={t("admin.users.experienceSection")}>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-soft mb-2">
                    {t("admin.users.experienceSection")}
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {u.experience_history.map((h) => (
                      <Tag key={h.id} className="text-xs">
                        {h.entity_type} #{h.entity_id}{h.category ? ` · ${h.category}` : ""}
                      </Tag>
                    ))}
                  </div>
                </section>
              )}

              {/* Bookings */}
              <section aria-label={t("admin.users.historySection")}>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-soft mb-3">
                  {t("admin.users.historySection")}
                </h3>
                {u.bookings.length === 0 ? (
                  <p className="text-sm text-ink-soft">{t("admin.users.noBookings")}</p>
                ) : (
                  <div className="overflow-x-auto rounded-novel border border-cream-deep">
                    <table className="w-full text-xs">
                      <thead className="bg-cream-deep">
                        <tr>
                          <th className="px-3 py-2 text-left font-semibold text-ink-soft">#</th>
                          <th className="px-3 py-2 text-left font-semibold text-ink-soft">{t("admin.type")}</th>
                          <th className="px-3 py-2 text-left font-semibold text-ink-soft">{t("admin.date")}</th>
                          <th className="px-3 py-2 text-left font-semibold text-ink-soft">{t("admin.status")}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-cream-deep">
                        {u.bookings.map((b) => (
                          <tr key={b.booking_id} className="hover:bg-cream transition-colors">
                            <td className="px-3 py-2 font-semibold text-ink">#{b.booking_id}</td>
                            <td className="px-3 py-2 capitalize text-ink">{b.type}</td>
                            <td className="px-3 py-2 text-ink-soft">{b.date}</td>
                            <td className="px-3 py-2">
                              <Tag>{b.status}</Tag>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Billing */}
              <section aria-label={t("admin.users.billingSection")}>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-soft mb-3">
                  {t("admin.users.billingSection")}
                </h3>
                {u.billing.length === 0 ? (
                  <p className="text-sm text-ink-soft">{t("admin.users.noBilling")}</p>
                ) : (
                  <div className="overflow-x-auto rounded-novel border border-cream-deep">
                    <table className="w-full text-xs">
                      <thead className="bg-cream-deep">
                        <tr>
                          <th className="px-3 py-2 text-left font-semibold text-ink-soft">{t("admin.users.billingType")}</th>
                          <th className="px-3 py-2 text-left font-semibold text-ink-soft">{t("admin.users.amount")}</th>
                          <th className="px-3 py-2 text-left font-semibold text-ink-soft">{t("admin.users.stripe")}</th>
                          <th className="px-3 py-2 text-left font-semibold text-ink-soft">{t("admin.date")}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-cream-deep">
                        {u.billing.map((b) => (
                          <tr key={b.id} className="hover:bg-cream transition-colors">
                            <td className="px-3 py-2 capitalize text-ink">{b.type}</td>
                            <td className="px-3 py-2 font-mono text-ink">€{b.amount_eur}</td>
                            <td className="px-3 py-2 text-ink-soft font-mono truncate max-w-[120px]">
                              {b.provider_ref ?? "—"}
                            </td>
                            <td className="px-3 py-2 text-ink-soft">{formatDate(b.created_at)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          ) : null}
        </div>
      </aside>
    </>
  );
}

// ─── Main UsersTab export ─────────────────────────────────────────────────────

const PAGE_LIMIT = 20;

export function UsersTab() {
  const { t } = useTranslation();
  const [rawSearch, setRawSearch] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function handleSearchChange(v: string) {
    setRawSearch(v);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setSearch(v.trim());
      setPage(1);
    }, 300);
  }

  const listQuery = useQuery<UserListData>({
    queryKey: ["admin", "users", search, page],
    queryFn: () =>
      api.get<UserListData>(
        `/admin/users?q=${encodeURIComponent(search)}&page=${page}&limit=${PAGE_LIMIT}`
      ),
  });

  useEffect(() => {
    if (listQuery.isError)
      notifyCritical("admin/users-fetch", "Failed to load users list");
  }, [listQuery.isError]);

  const users = listQuery.data?.users ?? [];
  const total = listQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT));

  if (listQuery.isLoading) {
    return (
      <div role="status" aria-label={t("common.loading")} className="space-y-2 py-4">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} radius="md" className="h-12 w-full" />
        ))}
      </div>
    );
  }

  if (listQuery.isError) {
    return <QueryError onRetry={() => void listQuery.refetch()} />;
  }

  return (
    <div className="space-y-4">
      {/* Search */}
      <div className="flex items-center gap-3">
        <input
          type="search"
          value={rawSearch}
          onChange={(e) => handleSearchChange(e.target.value)}
          placeholder={t("admin.users.searchPlaceholder")}
          className="flex-1 max-w-sm rounded-novel border border-cream-deep px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-periwinkle"
          aria-label={t("admin.users.searchPlaceholder")}
          data-testid="users-search"
        />
        {listQuery.isFetching && (
          <span className="text-xs text-ink-soft">{t("common.loading")}</span>
        )}
      </div>

      {/* Table */}
      {users.length === 0 ? (
        <div className="py-16 flex flex-col items-center gap-3">
          <span className="font-marker text-2xl text-ink-soft/40">novel?</span>
          <p className="font-hand text-ink-soft text-lg">
            {search ? t("admin.users.noResults") : t("admin.users.empty")}
          </p>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-novel shadow-novel">
            <table className="w-full bg-white text-sm" data-testid="users-table">
              <thead className="bg-cream-deep">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold text-ink-soft">{t("admin.users.name")}</th>
                  <th className="px-4 py-3 text-left font-semibold text-ink-soft">{t("admin.users.emailCol")}</th>
                  <th className="px-4 py-3 text-left font-semibold text-ink-soft">{t("admin.users.language")}</th>
                  <th className="px-4 py-3 text-left font-semibold text-ink-soft">{t("admin.users.joined")}</th>
                  <th className="px-4 py-3 text-left font-semibold text-ink-soft">{t("admin.users.bookingsCol")}</th>
                  <th className="px-4 py-3 text-left font-semibold text-ink-soft">{t("admin.users.tasteCol")}</th>
                  <th className="sr-only">{t("admin.users.viewDetail")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-deep">
                {users.map((u) => {
                  const isSelected = selectedUserId === u.user_id;
                  return (
                    <tr
                      key={u.user_id}
                      className={`hover:bg-cream transition-colors ${isSelected ? "bg-cream" : ""}`}
                    >
                      <td className="px-4 py-3 font-semibold text-ink">{displayName(u)}</td>
                      <td className="px-4 py-3 text-ink-soft">{u.email ?? "—"}</td>
                      <td className="px-4 py-3 text-ink-soft uppercase">{u.language}</td>
                      <td className="px-4 py-3 text-ink-soft">{formatDate(u.created_at)}</td>
                      <td className="px-4 py-3 text-ink font-mono">{u.booking_count}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                            u.taste_done
                              ? "bg-green-100 text-green-700"
                              : "bg-cream-deep text-ink-soft"
                          }`}
                        >
                          {u.taste_done ? t("admin.users.tasteDone") : t("admin.users.tastePending")}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          className="text-xs text-periwinkle underline hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle rounded"
                          onClick={() => setSelectedUserId(isSelected ? null : u.user_id)}
                          aria-pressed={isSelected}
                        >
                          {isSelected ? t("admin.users.closeDrawer") : t("admin.users.viewDetail")}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between text-sm">
              <span className="text-ink-soft">
                {t("admin.users.page", { page, total: totalPages })}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  {t("admin.users.prev")}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  {t("admin.users.next")}
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Detail drawer */}
      {selectedUserId !== null && (
        <UserDetailDrawer
          userId={selectedUserId}
          onClose={() => setSelectedUserId(null)}
        />
      )}
    </div>
  );
}
