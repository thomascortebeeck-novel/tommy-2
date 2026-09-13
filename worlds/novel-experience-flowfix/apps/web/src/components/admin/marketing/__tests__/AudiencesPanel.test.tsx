/**
 * AudiencesPanel unit tests (Task 10, Part B).
 *
 * Mocks useQuery / useMutation so the component never needs a real API —
 * follows the EmailTemplatesPanel.test.tsx pattern. Since this panel fires
 * TWO distinct useQuery calls (the list, and the per-audience detail query
 * the editor opens for a fresh estimatedSize), the mock dispatches on
 * queryKey shape: a 3-element key is the list, a 4-element key (with an id)
 * is the detail fetch.
 */
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";

const mockUseQuery = vi.fn();
const mockUseMutation = vi.fn();
const mockUseQueryClient = vi.fn(() => ({ invalidateQueries: vi.fn() }));
const mockNotifyCritical = vi.fn();

vi.mock("@tanstack/react-query", () => ({
  useQuery: (opts: { queryKey: unknown[] }) => mockUseQuery(opts),
  useMutation: (opts: unknown) => mockUseMutation(opts),
  useQueryClient: () => mockUseQueryClient(),
}));

vi.mock("../../../../lib/api", () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));

vi.mock("../../../../lib/notify", () => ({
  notifyCritical: (...args: unknown[]) => mockNotifyCritical(...args),
}));

import { AudiencesPanel } from "../AudiencesPanel";

const AUDIENCES = [
  {
    id: 1,
    name: "Ghent NL bookers",
    description: "NL speakers in Ghent who already booked",
    filter_expr: { language: "nl", city: "Ghent", hasBooked: true },
    estimated_size: 42,
    created_at: "2026-06-01T10:00:00Z",
    updated_at: "2026-06-01T10:00:00Z",
  },
  {
    id: 2,
    name: "Everyone opted in",
    description: null,
    filter_expr: {},
    estimated_size: null,
    created_at: "2026-01-01T10:00:00Z",
    updated_at: "2026-01-01T10:00:00Z",
  },
];

function listResult(overrides: Record<string, unknown> = {}) {
  return { data: { audiences: AUDIENCES }, isLoading: false, isError: false, refetch: vi.fn(), ...overrides };
}

function detailResult(overrides: Record<string, unknown> = {}) {
  return { data: { estimatedSize: 42 }, isLoading: false, isError: false, ...overrides };
}

function setupQueries(opts: { list?: Record<string, unknown>; detail?: Record<string, unknown> } = {}) {
  mockUseQuery.mockImplementation((queryOpts: { queryKey: unknown[] }) => {
    const isDetail = queryOpts.queryKey.length === 4;
    return isDetail ? (opts.detail ?? detailResult()) : (opts.list ?? listResult());
  });
}

function stubMutation() {
  mockUseMutation.mockImplementation(() => ({ mutate: vi.fn(), isPending: false }));
}

describe("AudiencesPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubMutation();
  });

  it("shows a loading skeleton while the list is fetching", () => {
    setupQueries({ list: listResult({ data: undefined, isLoading: true }) });
    renderWithProviders(<AudiencesPanel />);
    expect(screen.getByRole("status", { name: /loading/i })).toBeInTheDocument();
  });

  it("shows an error state with retry when the list fails", () => {
    setupQueries({ list: listResult({ data: undefined, isLoading: false, isError: true }) });
    renderWithProviders(<AudiencesPanel />);
    expect(screen.getByRole("button", { name: /try again/i })).toBeInTheDocument();
    expect(mockNotifyCritical).toHaveBeenCalledWith(
      "admin/marketing-audiences-fetch",
      expect.any(String),
    );
  });

  it("shows the on-voice empty state when there are no audiences", () => {
    setupQueries({ list: listResult({ data: { audiences: [] } }) });
    renderWithProviders(<AudiencesPanel />);
    expect(screen.getByText("No audiences yet. Create the first one.")).toBeInTheDocument();
  });

  it("renders the audience list with estimated-size badges", () => {
    setupQueries();
    renderWithProviders(<AudiencesPanel />);
    expect(screen.getByTestId("audiences-list")).toBeInTheDocument();
    expect(screen.getByText("Ghent NL bookers")).toBeInTheDocument();
    expect(screen.getByText("~42")).toBeInTheDocument();
    expect(screen.getByText("Not yet estimated")).toBeInTheDocument();
  });

  it("filter bar (§5): free-text search narrows the list by name, with no kind/status controls (audiences have neither)", () => {
    setupQueries();
    renderWithProviders(<AudiencesPanel />);
    expect(screen.queryByTestId("marketing-filter-kind")).not.toBeInTheDocument();
    expect(screen.queryByTestId("marketing-filter-status")).not.toBeInTheDocument();
    expect(screen.queryByTestId("marketing-filter-include-archived")).not.toBeInTheDocument();

    fireEvent.change(screen.getByTestId("marketing-filter-search"), { target: { value: "everyone" } });
    expect(screen.queryByText("Ghent NL bookers")).not.toBeInTheDocument();
    expect(screen.getByText("Everyone opted in")).toBeInTheDocument();
  });

  it("clicking 'New audience' opens an empty editor and defers the estimate until save", () => {
    setupQueries();
    renderWithProviders(<AudiencesPanel />);
    fireEvent.click(screen.getByTestId("new-audience-btn"));
    expect(screen.getByTestId("audience-editor")).toBeInTheDocument();
    expect((screen.getByTestId("audience-name-input") as HTMLInputElement).value).toBe("");
    expect(screen.getByText("Save the audience to see its estimated size.")).toBeInTheDocument();
  });

  it("clicking an existing audience opens the editor pre-filled and shows the fresh estimate", () => {
    setupQueries();
    renderWithProviders(<AudiencesPanel />);
    fireEvent.click(screen.getByTestId("edit-audience-1"));
    expect(screen.getByTestId("audience-editor")).toBeInTheDocument();
    expect((screen.getByTestId("audience-name-input") as HTMLInputElement).value).toBe("Ghent NL bookers");
    // Fresh estimatedSize (from GET /admin/audiences/:id) rendered inside the estimate box.
    expect(screen.getByTestId("audience-estimate")).toHaveTextContent("~42");
  });

  it("remounts the editor with the new record's data when switching audiences without saving", () => {
    // Regression guard: the editor element carries a `key={editingAudience.id}` so
    // switching records re-initializes form state (and clears any pending auto-close
    // timer) instead of reusing the prior instance's stale state.
    setupQueries();
    renderWithProviders(<AudiencesPanel />);
    fireEvent.click(screen.getByTestId("edit-audience-1"));
    expect((screen.getByTestId("audience-name-input") as HTMLInputElement).value).toBe("Ghent NL bookers");
    fireEvent.click(screen.getByTestId("edit-audience-2"));
    expect((screen.getByTestId("audience-name-input") as HTMLInputElement).value).toBe("Everyone opted in");
    expect(screen.getByTestId("edit-audience-2")).toHaveAttribute("aria-current", "true");
    expect(screen.getByTestId("edit-audience-1")).toHaveAttribute("aria-current", "false");
  });
});
