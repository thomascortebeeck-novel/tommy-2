/**
 * ComplianceTab unit tests (restriction revalidation Wave 2, §5).
 *
 * Mocks useQuery / useMutation so the component never needs a real API.
 * Verifies: loading skeleton, error state, empty state, a flag row with its
 * reasons + venue, and that clicking "Mark resolved" fires the resolve
 * mutation with the flag id.
 */
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";

// ─── Mocks ───────────────────────────────────────────────────────────────────

const mockUseQuery = vi.fn();
const mockUseMutation = vi.fn();
const mockUseQueryClient = vi.fn(() => ({ invalidateQueries: vi.fn() }));
const mockNotifyCritical = vi.fn();

vi.mock("@tanstack/react-query", () => ({
  useQuery: (opts: unknown) => mockUseQuery(opts),
  useMutation: (opts: unknown) => mockUseMutation(opts),
  useQueryClient: () => mockUseQueryClient(),
}));

vi.mock("../../../lib/api", () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));

vi.mock("../../../lib/notify", () => ({
  notifyCritical: (...args: unknown[]) => mockNotifyCritical(...args),
}));

import { ComplianceTab } from "../ComplianceTab";

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const FLAG = {
  id: 3,
  booking_id: 7,
  slot_id: 12,
  entity_type: "restaurant",
  entity_id: 88,
  venue_name: "Bistro Lumen",
  reasons: ["missing dietary option: vegetarian"],
  trigger: "venue",
  detected_at: "2026-07-24T10:00:00Z",
  user_id: 42,
  user_email: "couple@example.com",
  booking_date: "2026-08-01T00:00:00Z",
  booking_status: "confirmed",
};

function withFlags() {
  mockUseQuery.mockReturnValue({
    data: { flags: [FLAG] },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  });
}

function withLoading() {
  mockUseQuery.mockReturnValue({
    data: undefined,
    isLoading: true,
    isError: false,
    refetch: vi.fn(),
  });
}

function withError() {
  mockUseQuery.mockReturnValue({
    data: undefined,
    isLoading: false,
    isError: true,
    refetch: vi.fn(),
  });
}

function withEmpty() {
  mockUseQuery.mockReturnValue({
    data: { flags: [] },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  });
}

type MutationOpts = { onSuccess?: () => void; onError?: () => void };

/** Default mutation stub: mutate is a no-op that records its arg. */
function stubMutation() {
  mockUseMutation.mockImplementation((opts: MutationOpts) => ({
    mutate: vi.fn().mockImplementation(() => opts.onSuccess?.()),
    isPending: false,
  }));
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("ComplianceTab", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubMutation();
  });

  it("shows the loading skeleton while fetching", () => {
    withLoading();
    renderWithProviders(<ComplianceTab />);
    expect(
      screen.getByRole("status", { name: /loading/i }),
    ).toBeInTheDocument();
  });

  it("shows the error state with a retry button when the query fails", () => {
    withError();
    renderWithProviders(<ComplianceTab />);
    expect(
      screen.getByRole("button", { name: /try again/i }),
    ).toBeInTheDocument();
  });

  it("calls notifyCritical when the query errors", async () => {
    withError();
    renderWithProviders(<ComplianceTab />);
    await waitFor(() => {
      expect(mockNotifyCritical).toHaveBeenCalledWith(
        "admin/compliance-flags",
        expect.any(String),
      );
    });
  });

  it("shows the empty state when there are no open conflicts", () => {
    withEmpty();
    renderWithProviders(<ComplianceTab />);
    expect(
      screen.getByText("No open compliance conflicts."),
    ).toBeInTheDocument();
  });

  it("renders a flag row with the booking id, venue name and reasons", () => {
    withFlags();
    renderWithProviders(<ComplianceTab />);
    expect(screen.getByTestId("compliance-flag-3")).toBeInTheDocument();
    expect(screen.getByText("#7")).toBeInTheDocument();
    expect(screen.getByText("Bistro Lumen")).toBeInTheDocument();
    expect(
      screen.getByText("missing dietary option: vegetarian"),
    ).toBeInTheDocument();
  });

  it("fires the resolve mutation with the flag id when the button is clicked", () => {
    withFlags();
    const mutateSpy = vi.fn();
    mockUseMutation.mockImplementation(() => ({
      mutate: mutateSpy,
      isPending: false,
    }));
    renderWithProviders(<ComplianceTab />);
    fireEvent.click(screen.getByTestId("resolve-flag-3"));
    expect(mutateSpy).toHaveBeenCalledWith(3);
  });

  it("renders the NL resolve label in Dutch", () => {
    withFlags();
    renderWithProviders(<ComplianceTab />, { lang: "nl" });
    expect(screen.getByTestId("resolve-flag-3")).toHaveTextContent(
      "Markeer opgelost",
    );
  });
});
