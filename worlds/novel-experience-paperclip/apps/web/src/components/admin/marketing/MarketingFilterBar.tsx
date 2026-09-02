import React from "react";

/**
 * Shared filter/search bar for the Marketing tab's list panels (§5,
 * marketing-email-ux spec + Task 8 channel filter, NOVA-313). Purely
 * presentational + a pure filter function — callers own the filter state
 * (useState) and pass already i18n-resolved labels/options, so this file needs
 * no useTranslation of its own and the i18n:check static scanner sees every
 * `t(...)` call at the panel call site where the real key literals live.
 *
 * Filtering is client side over the already-fetched list (Emails,
 * Automations, Audiences are all small admin-curated lists — no pagination
 * or server-side search exists or is needed here).
 */

const INPUT =
  "w-full rounded-novel border border-cream-deep px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-periwinkle";

/** Channel scope for the segmented channel control (Task 8). "all" clears it. */
export type ChannelFilter = "all" | "email" | "push";

export const CHANNEL_FILTERS: ChannelFilter[] = ["all", "email", "push"];

export interface MarketingFilterOption {
  value: string;
  label: string;
}

/** Controlled filter state a panel keeps in useState and feeds to both
 *  <MarketingFilterBar> (as the value) and filterMarketingRows (as the
 *  predicate input). `kind`/`status` of `""` mean "any"; `channel` of "all"
 *  means "any channel". */
export interface MarketingFilterState {
  search: string;
  kind: string;
  status: string;
  includeArchived: boolean;
  channel: ChannelFilter;
}

export const DEFAULT_MARKETING_FILTER_STATE: MarketingFilterState = {
  search: "",
  kind: "",
  status: "",
  includeArchived: false,
  channel: "all",
};

export interface MarketingFilterConfig<T> {
  /** Fields matched against the search text (case-insensitive contains). For
   *  templates this is [name, template_key]; for automations/audiences just
   *  [name]. */
  getSearchText: (row: T) => Array<string | null | undefined>;
  /** Omit entirely for entities with no kind concept (audiences). */
  getKind?: (row: T) => string | null | undefined;
  /** Omit entirely for entities with no status concept (audiences). */
  getStatus?: (row: T) => string | null | undefined;
  /** Omit entirely for entities with no channel concept. Values other than
   *  "push" are normalized to "email" so a legacy/whatsapp row never hides a
   *  channel filter it can't match. */
  getChannel?: (row: T) => string | null | undefined;
  /** Status value treated as "archived" for the include-archived toggle.
   *  Defaults to "archived" (true for both templates and automations). */
  archivedStatus?: string;
}

/**
 * Pure filter — no React involved, so it is unit-testable directly against
 * plain row arrays. Precedence: an explicit status filter always wins (if an
 * admin picks "Archived" from the status dropdown they see archived rows
 * regardless of the toggle); the include-archived toggle only governs the
 * "any status" default view.
 */
export function filterMarketingRows<T>(
  rows: readonly T[],
  filters: MarketingFilterState,
  config: MarketingFilterConfig<T>,
): T[] {
  const archivedStatus = config.archivedStatus ?? "archived";
  const q = filters.search.trim().toLowerCase();

  return rows.filter((row) => {
    if (q) {
      const haystacks = config.getSearchText(row);
      const isMatch = haystacks.some((h) => (h ?? "").toLowerCase().includes(q));
      if (!isMatch) return false;
    }

    if (filters.channel !== "all" && config.getChannel) {
      const channel = config.getChannel(row) === "push" ? "push" : "email";
      if (channel !== filters.channel) return false;
    }

    if (filters.kind && config.getKind) {
      if ((config.getKind(row) ?? "") !== filters.kind) return false;
    }

    if (config.getStatus) {
      const status = config.getStatus(row) ?? "";
      if (filters.status) {
        if (status !== filters.status) return false;
      } else if (!filters.includeArchived && status === archivedStatus) {
        return false;
      }
    }

    return true;
  });
}

export interface MarketingFilterBarProps {
  filters: MarketingFilterState;
  onChange: (next: MarketingFilterState) => void;
  searchLabel: string;
  searchPlaceholder?: string;
  /** Omit to hide the kind select entirely (audiences have no kind). */
  kindOptions?: MarketingFilterOption[];
  kindLabel?: string;
  kindAllLabel?: string;
  /** Omit to hide the status select + include-archived toggle (audiences
   *  have no status). */
  statusOptions?: MarketingFilterOption[];
  statusLabel?: string;
  statusAllLabel?: string;
  includeArchivedLabel?: string;
  /** Omit to hide the channel segmented control (Task 8). When present, the
   *  bar shows an "all" button plus one button per option; the panel wires
   *  filterMarketingRows with a matching getChannel to do the filtering. */
  channelOptions?: MarketingFilterOption[];
  channelLabel?: string;
  channelAllLabel?: string;
  /** Optional extra class on the outer wrapper. */
  className?: string;
}

export function MarketingFilterBar({
  filters,
  onChange,
  searchLabel,
  searchPlaceholder,
  kindOptions,
  kindLabel,
  kindAllLabel,
  statusOptions,
  statusLabel,
  statusAllLabel,
  includeArchivedLabel,
  channelOptions,
  channelLabel,
  channelAllLabel,
  className,
}: MarketingFilterBarProps) {
  const patch = (p: Partial<MarketingFilterState>) => onChange({ ...filters, ...p });

  return (
    <div
      data-testid="marketing-filter-bar"
      className={`space-y-2 rounded-novel bg-white p-3 shadow-novel ${className ?? ""}`}
    >
      <label className="block text-sm">
        <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
          {searchLabel}
        </span>
        <input
          type="search"
          className={INPUT}
          value={filters.search}
          placeholder={searchPlaceholder}
          data-testid="marketing-filter-search"
          onChange={(e) => patch({ search: e.target.value })}
        />
      </label>

      {channelOptions && (
        <div
          role="group"
          aria-label={channelLabel}
          className="inline-flex rounded-novel border border-cream-deep bg-white p-0.5 text-xs"
          data-testid="marketing-filter-channel"
        >
          {[{ value: "all", label: channelAllLabel ?? "" }, ...channelOptions].map((opt) => {
            const selected = filters.channel === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={selected}
                data-testid={`marketing-filter-${opt.value}`}
                className={`rounded-novel px-2.5 py-1 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle ${
                  selected ? "bg-periwinkle/20 text-ink" : "text-ink-soft hover:text-ink"
                }`}
                onClick={() => patch({ channel: opt.value as ChannelFilter })}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      )}

      {(kindOptions || statusOptions) && (
        <div className="grid grid-cols-2 gap-2">
          {kindOptions && (
            <label className="block text-sm">
              <span className="mb-1 block text-xs text-ink-soft/70">{kindLabel}</span>
              <select
                className={INPUT}
                value={filters.kind}
                data-testid="marketing-filter-kind"
                onChange={(e) => patch({ kind: e.target.value })}
              >
                <option value="">{kindAllLabel}</option>
                {kindOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {statusOptions && (
            <label className="block text-sm">
              <span className="mb-1 block text-xs text-ink-soft/70">{statusLabel}</span>
              <select
                className={INPUT}
                value={filters.status}
                data-testid="marketing-filter-status"
                onChange={(e) => patch({ status: e.target.value })}
              >
                <option value="">{statusAllLabel}</option>
                {statusOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}

      {statusOptions && (
        <label className="flex items-center gap-1.5 text-sm">
          <input
            type="checkbox"
            checked={filters.includeArchived}
            data-testid="marketing-filter-include-archived"
            onChange={(e) => patch({ includeArchived: e.target.checked })}
          />
          {includeArchivedLabel}
        </label>
      )}
    </div>
  );
}
