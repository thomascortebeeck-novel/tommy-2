/**
 * UsersTab — CRM user list + detail drawer (NOVA-288).
 * Covers: list render, search, empty/error states, drawer open/close.
 */
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../test/render";

const mockUseQuery = vi.fn();

vi.mock("@tanstack/react-query", () => ({
  useQuery: (opts: unknown) => mockUseQuery(opts),
}));

vi.mock("../../lib/api", () => ({
  api: { get: vi.fn() },
}));

vi.mock("../../lib/notify", () => ({
  notifyCritical: vi.fn(),
}));

import { UsersTab } from "../../components/admin/UsersTab";

const USERS_FIXTURE = [
  {
    user_id: 1,
    first_name: "Jane",
    last_name: "Doe",
    email: "jane@example.com",
    language: "nl",
    created_at: "2026-01-15T10:00:00Z",
    booking_count: 2,
    taste_done: true,
  },
  {
    user_id: 2,
    first_name: null,
    last_name: null,
    email: "anon@example.com",
    language: "en",
    created_at: "2026-02-01T10:00:00Z",
    booking_count: 0,
    taste_done: false,
  },
];

const DETAIL_FIXTURE = {
  user_id: 1,
  first_name: "Jane",
  last_name: "Doe",
  email: "jane@example.com",
  language: "nl",
  created_at: "2026-01-15T10:00:00Z",
  anonymized_at: null,
  taste: {
    axis_active_calm: 0.5,
    axis_handson_spectator: 0.2,
    axis_novelty_comfort: -0.3,
    axis_heady_sensory: 0.1,
    axis_lively_intimate: 0.8,
    category_vector: { art: 0.8 },
    preferred_occasion: "anniversary",
    preferred_theme_tags: ["cozy"],
    updated_at: "2026-01-16T00:00:00Z",
  },
  restrictions: ["heights"],
  cuisine_blocklist: [],
  experience_history: [
    { id: 1, entity_type: "activity", entity_id: 10, category: "art", done_at: "2026-02-01T00:00:00Z" },
  ],
  bookings: [
    {
      booking_id: 7,
      type: "single",
      status: "confirmed",
      date: "2026-08-01",
      group_size: 2,
      budget_tier: 2,
      created_at: "2026-03-01T00:00:00Z",
    },
  ],
  billing: [
    {
      id: 1,
      booking_id: 7,
      type: "charge",
      amount_eur: "3.99",
      provider_ref: "cs_test_abc",
      created_at: "2026-03-01T00:00:00Z",
    },
  ],
};

function withList() {
  mockUseQuery.mockImplementation((opts: { queryKey: unknown[] }) => {
    const key = opts.queryKey;
    if (Array.isArray(key) && key[1] === "users") {
      return {
        data: { users: USERS_FIXTURE, total: 2, page: 1, limit: 20 },
        isLoading: false,
        isError: false,
        isFetching: false,
        refetch: vi.fn(),
      };
    }
    return { data: undefined, isLoading: false, isError: false, isFetching: false, refetch: vi.fn() };
  });
}

function withDetail() {
  mockUseQuery.mockImplementation((opts: { queryKey: unknown[] }) => {
    const key = opts.queryKey;
    if (Array.isArray(key) && key[1] === "users") {
      return {
        data: { users: USERS_FIXTURE, total: 2, page: 1, limit: 20 },
        isLoading: false,
        isError: false,
        isFetching: false,
        refetch: vi.fn(),
      };
    }
    if (Array.isArray(key) && key[1] === "user-detail") {
      return {
        data: { user: DETAIL_FIXTURE },
        isLoading: false,
        isError: false,
        refetch: vi.fn(),
      };
    }
    return { data: undefined, isLoading: false, isError: false, refetch: vi.fn() };
  });
}

function withLoading() {
  mockUseQuery.mockReturnValue({
    data: undefined,
    isLoading: true,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  });
}

function withError() {
  mockUseQuery.mockReturnValue({
    data: undefined,
    isLoading: false,
    isError: true,
    isFetching: false,
    refetch: vi.fn(),
  });
}

function withEmpty() {
  mockUseQuery.mockReturnValue({
    data: { users: [], total: 0, page: 1, limit: 20 },
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  });
}

describe("UsersTab — list (EN)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("renders a loading skeleton while fetching", () => {
    withLoading();
    renderWithProviders(<UsersTab />, { lang: "en" });
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("renders an error state with a retry control", () => {
    withError();
    renderWithProviders(<UsersTab />, { lang: "en" });
    expect(screen.getByRole("button", { name: /try again/i })).toBeInTheDocument();
  });

  it("renders empty state when no users exist (EN)", () => {
    withEmpty();
    renderWithProviders(<UsersTab />, { lang: "en" });
    expect(screen.getByText("No guests yet.")).toBeInTheDocument();
  });

  it("renders empty state when no users exist (NL)", () => {
    withEmpty();
    renderWithProviders(<UsersTab />, { lang: "nl" });
    expect(screen.getByText("Nog geen gasten.")).toBeInTheDocument();
  });

  it("renders the users table with correct rows (EN)", () => {
    withList();
    renderWithProviders(<UsersTab />, { lang: "en" });
    expect(screen.getByTestId("users-table")).toBeInTheDocument();
    expect(screen.getByText("Jane Doe")).toBeInTheDocument();
    expect(screen.getByText("jane@example.com")).toBeInTheDocument();
    expect(screen.getByText("Done")).toBeInTheDocument();
    expect(screen.getByText("Pending")).toBeInTheDocument();
  });

  it("renders the users table in NL", () => {
    withList();
    renderWithProviders(<UsersTab />, { lang: "nl" });
    expect(screen.getByText("Ingevuld")).toBeInTheDocument();
    expect(screen.getByText("Nog niet")).toBeInTheDocument();
  });

  it("renders the search input", () => {
    withList();
    renderWithProviders(<UsersTab />, { lang: "en" });
    expect(screen.getByTestId("users-search")).toBeInTheDocument();
  });
});

describe("UsersTab — detail drawer", () => {
  beforeEach(() => vi.clearAllMocks());

  it("opens the drawer when View is clicked and shows user detail", async () => {
    withDetail();
    renderWithProviders(<UsersTab />, { lang: "en" });

    const viewButtons = screen.getAllByRole("button", { name: /view/i });
    await userEvent.click(viewButtons[0]!);

    const drawer = await screen.findByTestId("user-detail-drawer");
    expect(drawer).toBeInTheDocument();

    expect(within(drawer).getByText("Taste axes")).toBeInTheDocument();
    expect(within(drawer).getByText("Booking history")).toBeInTheDocument();
    expect(within(drawer).getByText("Billing")).toBeInTheDocument();
    expect(within(drawer).getByText("#7")).toBeInTheDocument();
    expect(within(drawer).getByText("€3.99")).toBeInTheDocument();
  });

  it("closes the drawer via the Close button", async () => {
    withDetail();
    renderWithProviders(<UsersTab />, { lang: "en" });

    const viewButtons = screen.getAllByRole("button", { name: /view/i });
    await userEvent.click(viewButtons[0]!);

    const drawer = await screen.findByTestId("user-detail-drawer");
    expect(drawer).toBeInTheDocument();

    const closeBtn = within(drawer).getByRole("button", { name: /close/i });
    await userEvent.click(closeBtn);

    await waitFor(() => {
      expect(screen.queryByTestId("user-detail-drawer")).not.toBeInTheDocument();
    });
  });

  it("shows the drawer in NL with translated section titles", async () => {
    withDetail();
    renderWithProviders(<UsersTab />, { lang: "nl" });

    const viewButtons = screen.getAllByRole("button", { name: /bekijk/i });
    await userEvent.click(viewButtons[0]!);

    const nlDrawer = await screen.findByTestId("user-detail-drawer");
    expect(nlDrawer).toBeInTheDocument();

    expect(within(nlDrawer).getByText("Smaakassen")).toBeInTheDocument();
    expect(within(nlDrawer).getByText("Boekingsgeschiedenis")).toBeInTheDocument();
    expect(within(nlDrawer).getByText("Betalingen")).toBeInTheDocument();
  });
});
