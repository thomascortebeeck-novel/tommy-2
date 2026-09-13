/**
 * MarketingFilterBar unit tests (§5, marketing-email-ux spec).
 *
 * Two things are covered: the pure `filterMarketingRows` predicate (name/
 * template_key search, kind, status, include-archived) against plain row
 * arrays with no rendering involved, and the presentational component's
 * accessible controls + onChange wiring.
 */
import React from "react";
import { describe, it, expect, vi } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import {
  filterMarketingRows,
  MarketingFilterBar,
  DEFAULT_MARKETING_FILTER_STATE,
  type MarketingFilterState,
} from "../MarketingFilterBar";

interface Row {
  name: string;
  template_key?: string;
  kind?: string;
  status?: string;
}

const TEMPLATE_ROWS: Row[] = [
  { name: "Welcome booking", template_key: "welcome_booking", kind: "transactional", status: "active" },
  { name: "Old promo", template_key: "old_promo", kind: "marketing", status: "archived" },
  { name: "Newsletter", template_key: "newsletter", kind: "marketing", status: "draft" },
];

const templateConfig = {
  getSearchText: (r: Row) => [r.name, r.template_key],
  getKind: (r: Row) => r.kind,
  getStatus: (r: Row) => r.status,
};

function state(overrides: Partial<MarketingFilterState> = {}): MarketingFilterState {
  return { ...DEFAULT_MARKETING_FILTER_STATE, ...overrides };
}

describe("filterMarketingRows", () => {
  it("with no filters set, hides archived rows by default", () => {
    const result = filterMarketingRows(TEMPLATE_ROWS, state(), templateConfig);
    expect(result.map((r) => r.name)).toEqual(["Welcome booking", "Newsletter"]);
  });

  it("matches free text against name (case-insensitive contains)", () => {
    const result = filterMarketingRows(TEMPLATE_ROWS, state({ search: "WELCOME" }), templateConfig);
    expect(result.map((r) => r.name)).toEqual(["Welcome booking"]);
  });

  it("matches free text against template_key too", () => {
    const result = filterMarketingRows(TEMPLATE_ROWS, state({ search: "promo", includeArchived: true }), templateConfig);
    expect(result.map((r) => r.name)).toEqual(["Old promo"]);
  });

  it("filters by kind", () => {
    const result = filterMarketingRows(TEMPLATE_ROWS, state({ kind: "marketing" }), templateConfig);
    expect(result.map((r) => r.name)).toEqual(["Newsletter"]);
  });

  it("filters by status, overriding the archived-hiding default", () => {
    const result = filterMarketingRows(TEMPLATE_ROWS, state({ status: "archived" }), templateConfig);
    expect(result.map((r) => r.name)).toEqual(["Old promo"]);
  });

  it("includeArchived=true surfaces archived rows in the unfiltered view", () => {
    const result = filterMarketingRows(TEMPLATE_ROWS, state({ includeArchived: true }), templateConfig);
    expect(result.map((r) => r.name)).toEqual(["Welcome booking", "Old promo", "Newsletter"]);
  });

  it("combines search + kind + status", () => {
    const result = filterMarketingRows(
      TEMPLATE_ROWS,
      state({ search: "promo", kind: "marketing", status: "archived" }),
      templateConfig,
    );
    expect(result.map((r) => r.name)).toEqual(["Old promo"]);
  });

  it("omitting getKind/getStatus (audiences) filters on search only", () => {
    const rows: Row[] = [{ name: "Ghent bookers" }, { name: "Everyone" }];
    const result = filterMarketingRows(rows, state({ search: "ghent" }), { getSearchText: (r) => [r.name] });
    expect(result.map((r) => r.name)).toEqual(["Ghent bookers"]);
  });
});

describe("MarketingFilterBar", () => {
  const kindOptions = [
    { value: "marketing", label: "Marketing" },
    { value: "transactional", label: "Transactional" },
  ];
  const statusOptions = [
    { value: "draft", label: "Draft" },
    { value: "active", label: "Active" },
    { value: "archived", label: "Archived" },
  ];

  it("renders a labeled search input and calls onChange with the new search text", () => {
    const onChange = vi.fn();
    renderWithProviders(
      <MarketingFilterBar filters={state()} onChange={onChange} searchLabel="Search by name" />,
    );
    const input = screen.getByLabelText("Search by name");
    fireEvent.change(input, { target: { value: "welcome" } });
    expect(onChange).toHaveBeenCalledWith(state({ search: "welcome" }));
  });

  it("omits the kind/status selects and archived toggle when no options are passed (audiences)", () => {
    renderWithProviders(<MarketingFilterBar filters={state()} onChange={vi.fn()} searchLabel="Search by name" />);
    expect(screen.queryByTestId("marketing-filter-kind")).not.toBeInTheDocument();
    expect(screen.queryByTestId("marketing-filter-status")).not.toBeInTheDocument();
    expect(screen.queryByTestId("marketing-filter-include-archived")).not.toBeInTheDocument();
  });

  it("renders labeled kind/status selects and an include-archived checkbox, wiring each onChange", () => {
    const onChange = vi.fn();
    renderWithProviders(
      <MarketingFilterBar
        filters={state()}
        onChange={onChange}
        searchLabel="Search by name"
        kindOptions={kindOptions}
        kindLabel="Kind"
        kindAllLabel="All kinds"
        statusOptions={statusOptions}
        statusLabel="Status"
        statusAllLabel="All statuses"
        includeArchivedLabel="Include archived"
      />,
    );

    fireEvent.change(screen.getByLabelText("Kind"), { target: { value: "marketing" } });
    expect(onChange).toHaveBeenLastCalledWith(state({ kind: "marketing" }));

    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "archived" } });
    expect(onChange).toHaveBeenLastCalledWith(state({ status: "archived" }));

    fireEvent.click(screen.getByLabelText("Include archived"));
    expect(onChange).toHaveBeenLastCalledWith(state({ includeArchived: true }));
  });
});
