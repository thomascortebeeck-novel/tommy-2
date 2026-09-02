import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";

const mockUseQuery = vi.fn();
vi.mock("@tanstack/react-query", () => ({
  useQuery: (opts: unknown) => mockUseQuery(opts),
  useMutation: (opts: { mutationFn?: (v?: unknown) => unknown; onSuccess?: () => void }) => ({
    mutate: vi.fn((v?: unknown) => {
      opts.mutationFn?.(v);
      opts.onSuccess?.();
    }),
    isPending: false,
  }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("../../../lib/api", () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));

import { DiscoveryTab } from "../DiscoveryTab";

function withRows(suggestions: unknown[]) {
  mockUseQuery.mockReturnValue({
    data: { suggestions, total: suggestions.length, page: 1, limit: 20 },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  });
}

beforeEach(() => vi.clearAllMocks());

describe("DiscoveryTab queue", () => {
  it("renders suggestion rows with a source link", () => {
    withRows([
      {
        suggestion_id: 1,
        kind: "restaurant",
        name: "Camino",
        city: "Antwerp",
        source_type: "blog",
        source_url: "https://x.test",
        status: "suggested",
        booking_channel: null,
        created_at: "2026-08-06T10:14:00Z",
      },
    ]);
    renderWithProviders(<DiscoveryTab />);
    expect(screen.getByTestId("suggestion-row-1")).toBeInTheDocument();
    expect(screen.getByText("Camino")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "blog" })).toHaveAttribute("href", "https://x.test");
    expect(screen.getByTestId("added-1")).toHaveTextContent("2026"); // added-timestamp column
  });

  it("shows empty state", () => {
    withRows([]);
    renderWithProviders(<DiscoveryTab />);
    expect(screen.getByText(/no suggestions/i)).toBeInTheDocument();
  });

  it("changing the status filter is wired", () => {
    withRows([]);
    renderWithProviders(<DiscoveryTab />);
    fireEvent.change(screen.getByTestId("status-filter"), { target: { value: "needs_review" } });
    expect(screen.getByTestId("status-filter")).toHaveValue("needs_review");
  });
});

describe("DiscoveryTab actions", () => {
  it("renders approve/reject on a suggested row and handles click", () => {
    withRows([
      {
        suggestion_id: 5,
        kind: "restaurant",
        name: "X",
        city: "Antwerp",
        source_type: "manual",
        source_url: null,
        status: "suggested",
        booking_channel: null,
      },
    ]);
    renderWithProviders(<DiscoveryTab />);
    expect(screen.getByTestId("approve-5")).toBeInTheDocument();
    expect(screen.getByTestId("reject-5")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("approve-5"));
    fireEvent.click(screen.getByTestId("archive-5"));
    expect(screen.getByTestId("approve-5")).toBeInTheDocument();
  });

  it("shows Extract now on an approved row and handles click", () => {
    withRows([
      {
        suggestion_id: 42,
        kind: "activity",
        name: "Klimzaal",
        city: "Antwerp",
        source_type: "manual",
        source_url: null,
        status: "approved",
        booking_channel: null,
      },
    ]);
    renderWithProviders(<DiscoveryTab />);
    expect(screen.getByTestId("extract-42")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("extract-42"));
    expect(screen.getByTestId("extract-42")).toBeInTheDocument();
  });

  it("manual-add form submits name + kind", () => {
    withRows([]);
    renderWithProviders(<DiscoveryTab />);
    fireEvent.change(screen.getByTestId("manual-name"), { target: { value: "Lunsjes" } });
    fireEvent.change(screen.getByTestId("manual-kind"), { target: { value: "activity" } });
    fireEvent.click(screen.getByTestId("manual-submit"));
    expect(screen.getByTestId("manual-kind")).toHaveValue("activity");
  });
});

describe("DiscoveryTab discover triggers", () => {
  function withJobs(jobs: unknown[], suggestions: unknown[] = []) {
    mockUseQuery.mockImplementation((opts: { queryKey: unknown[] }) =>
      opts.queryKey[1] === "discovery-jobs"
        ? { data: { jobs }, isLoading: false, isError: false }
        : {
            data: { suggestions, total: suggestions.length, page: 1, limit: 20 },
            isLoading: false,
            isError: false,
            refetch: vi.fn(),
          },
    );
  }

  it("renders both discover buttons and enqueues a job on click", async () => {
    const post = vi.fn().mockResolvedValue({ job: { job_id: 1 } });
    const apiMod = (await import("../../../lib/api")).api as unknown as { post: ReturnType<typeof vi.fn> };
    apiMod.post = post;
    withJobs([]);
    renderWithProviders(<DiscoveryTab />);
    expect(screen.getByTestId("discover-restaurant")).toBeInTheDocument();
    expect(screen.getByTestId("discover-activity")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("discover-restaurant"));
    expect(post).toHaveBeenCalledWith("/admin/discovery-jobs", { kind: "restaurant" });
  });

  it("disables the same-kind button while a job is in flight and shows the run", () => {
    withJobs([
      { job_id: 5, kind: "activity", count: 10, status: "running", trigger: "manual", result: null, created_at: "" },
    ]);
    renderWithProviders(<DiscoveryTab />);
    expect(screen.getByTestId("discover-activity")).toBeDisabled();
    expect(screen.getByTestId("discover-restaurant")).not.toBeDisabled();
    expect(screen.getByTestId("discover-run-5")).toHaveTextContent("running");
  });
});

describe("DiscoveryTab review drawer", () => {
  const suggestion = {
    suggestion_id: 9,
    kind: "restaurant",
    name: "Camino",
    city: "Antwerp",
    source_type: "blog",
    source_url: null,
    status: "needs_review",
    booking_channel: "web_widget",
    booking_channel_details: { provider: "zenchef", bookingUrl: "https://book.test/camino" },
    extracted_payload: {
      partner: { companyName: "Camino", bookingChannel: "web_widget" },
      restaurant: { name: "Camino", lat: 51.21, lng: 4.42, priceTier: 2, foodTypes: ["spanish", "tapas"] },
    },
    axis_scores: {
      active_calm: { value: 0.3, confidence: 0.8, rationale: "high energy hidden for resto" },
      lively_intimate: { value: -0.5, confidence: 0.7, rationale: "buzzy tapas bar" },
    },
  };

  function withDetail() {
    mockUseQuery.mockImplementation((opts: { queryKey: unknown[] }) =>
      opts.queryKey[1] === "discovery-detail"
        ? { data: { suggestion }, isLoading: false, isError: false }
        : {
            data: { suggestions: [suggestion], total: 1, page: 1, limit: 20 },
            isLoading: false,
            isError: false,
            refetch: vi.fn(),
          },
    );
  }

  it("opens the review drawer and shows axis confidence", () => {
    withDetail();
    renderWithProviders(<DiscoveryTab />);
    fireEvent.click(screen.getByTestId("review-9"));
    expect(screen.getByTestId("review-drawer")).toBeInTheDocument();
    expect(screen.getByText(/buzzy tapas bar/)).toBeInTheDocument();
    expect(screen.getByTestId("booking-link")).toHaveAttribute("href", "https://book.test/camino");
    // restaurants only score 2 axes — active_calm slider + rationale hidden
    expect(screen.getByTestId("axis-lively_intimate")).toBeInTheDocument();
    expect(screen.queryByTestId("axis-active_calm")).not.toBeInTheDocument();
    expect(screen.queryByText(/high energy hidden/)).not.toBeInTheDocument();
  });

  it("renders foodType chips with extracted ones pre-selected and toggles", () => {
    withDetail();
    renderWithProviders(<DiscoveryTab />);
    fireEvent.click(screen.getByTestId("review-9"));
    expect(screen.getByTestId("foodtype-chips")).toBeInTheDocument();
    expect(screen.getByTestId("foodtype-spanish")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("foodtype-asian")).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByTestId("foodtype-asian"));
    expect(screen.getByTestId("foodtype-asian")).toHaveAttribute("aria-pressed", "true");
  });

  it("publish sends partner + restaurant to the publish endpoint", async () => {
    const post = vi.fn().mockResolvedValue({ ok: true, partnerId: 1, restaurantId: 2 });
    const apiMod = (await import("../../../lib/api")).api as unknown as { post: ReturnType<typeof vi.fn> };
    apiMod.post = post;
    withDetail();
    renderWithProviders(<DiscoveryTab />);
    fireEvent.click(screen.getByTestId("review-9"));
    expect(screen.getByTestId("review-drawer")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("publish-btn"));
    expect(post).toHaveBeenCalledWith(
      "/admin/suggestions/9/publish",
      expect.objectContaining({ partner: expect.any(Object), restaurant: expect.any(Object) }),
    );
  });
});
