/**
 * AutomationsPanel unit tests (Task 10, Part B).
 *
 * Mocks useQuery / useMutation. Unlike EmailTemplatesPanel's tests, several
 * distinct queries fire from this tree (automations list, templates list,
 * audiences list, the run-confirm audience-detail estimate, and the run
 * history's campaign-runs list) — the useQuery mock dispatches on
 * `queryKey[2]` (+ key length for the audience list vs. detail split).
 *
 * useMutation is mocked to actually invoke the real `mutationFn` (which hits
 * the mocked `api` client) and route the resolved/rejected result to
 * onSuccess/onError, so the "Run now" confirm -> POST -> success path is
 * exercised end to end without a real network call.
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
  useMutation: (opts: {
    mutationFn: (v: unknown) => unknown;
    onSuccess?: (r: unknown) => void;
    onError?: (e: unknown) => void;
  }) => mockUseMutation(opts),
  useQueryClient: () => mockUseQueryClient(),
}));

vi.mock("../../../../lib/api", () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));

vi.mock("../../../../lib/notify", () => ({
  notifyCritical: (...args: unknown[]) => mockNotifyCritical(...args),
}));

import { AutomationsPanel } from "../AutomationsPanel";
import { api } from "../../../../lib/api";

const AUTOMATIONS = [
  {
    id: 10,
    name: "Welcome nudge",
    kind: "adhoc" as const,
    trigger_event: null,
    audience_id: 1,
    channel: "email" as const,
    template_id: "welcome_promo",
    status: "active" as const,
    created_at: "2026-06-01T10:00:00Z",
    updated_at: "2026-06-01T10:00:00Z",
  },
  {
    id: 11,
    name: "Payment follow-up",
    kind: "triggered" as const,
    trigger_event: "payment_succeeded",
    audience_id: null,
    channel: "email" as const,
    template_id: "payment_ok",
    status: "paused" as const,
    created_at: "2026-01-01T10:00:00Z",
    updated_at: "2026-01-01T10:00:00Z",
  },
];

const TEMPLATES = [
  { id: 1, template_key: "welcome_promo", name: "Welcome promo", status: "active" as const, channel: "email" as const },
  { id: 2, template_key: "old", name: "Old", status: "archived" as const, channel: "email" as const },
  { id: 3, template_key: "user_welcome_push", name: "Welcome push", status: "active" as const, channel: "push" as const },
];

const AUDIENCES = [{ id: 1, name: "Ghent bookers", estimated_size: 42 }];

const CAMPAIGN_RUNS = [
  {
    id: 100,
    automation_id: 10,
    automation_name: "Welcome nudge",
    booking_id: null,
    recipient_count: 40,
    run_status: "done" as const,
    started_at: "2026-06-02T10:00:00Z",
    completed_at: "2026-06-02T10:05:00Z",
    summary: { enqueued: 40, skipped: 2 },
    error_message: null,
  },
];

type QueryStub = { data: unknown; isLoading: boolean; isError: boolean; refetch?: () => void };

function ok(data: unknown): QueryStub {
  return { data, isLoading: false, isError: false, refetch: vi.fn() };
}

function setupQueries(overrides: Partial<Record<"automations" | "templates" | "audiences" | "campaignRuns" | "audienceDetail", QueryStub>> = {}) {
  mockUseQuery.mockImplementation((opts: { queryKey: unknown[] }) => {
    const [, , ns] = opts.queryKey;
    if (ns === "automations") return overrides.automations ?? ok({ automations: AUTOMATIONS });
    if (ns === "templates") return overrides.templates ?? ok({ templates: TEMPLATES });
    if (ns === "audiences") {
      return opts.queryKey.length === 4
        ? (overrides.audienceDetail ?? ok({ estimatedSize: 42 }))
        : (overrides.audiences ?? ok({ audiences: AUDIENCES }));
    }
    if (ns === "campaign-runs") return overrides.campaignRuns ?? ok({ runs: CAMPAIGN_RUNS });
    return ok(undefined);
  });
}

/** Real mutation behaviour on top of the mocked api client: mutate() invokes
 *  mutationFn, then routes the settled promise to onSuccess/onError. */
function realMutations() {
  mockUseMutation.mockImplementation(
    (opts: { mutationFn: (v: unknown) => unknown; onSuccess?: (r: unknown) => void; onError?: (e: unknown) => void }) => ({
      mutate: (variables?: unknown) => {
        Promise.resolve()
          .then(() => opts.mutationFn(variables))
          .then(
            (result) => opts.onSuccess?.(result),
            (err) => opts.onError?.(err),
          );
      },
      isPending: false,
      variables: undefined,
    }),
  );
}

const noop = () => {};

describe("AutomationsPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    realMutations();
  });

  it("shows a loading skeleton while the list is fetching", () => {
    setupQueries({ automations: { data: undefined, isLoading: true, isError: false } });
    renderWithProviders(<AutomationsPanel onNavigateToOverview={noop} />);
    expect(screen.getByRole("status", { name: /loading/i })).toBeInTheDocument();
  });

  it("shows an error state with retry and reports it when the list fails", () => {
    setupQueries({ automations: { data: undefined, isLoading: false, isError: true } });
    renderWithProviders(<AutomationsPanel onNavigateToOverview={noop} />);
    expect(screen.getByRole("button", { name: /try again/i })).toBeInTheDocument();
    expect(mockNotifyCritical).toHaveBeenCalledWith(
      "admin/marketing-automations-fetch",
      expect.any(String),
    );
  });

  it("shows the on-voice empty state when there are no automations", () => {
    setupQueries({ automations: ok({ automations: [] }) });
    renderWithProviders(<AutomationsPanel onNavigateToOverview={noop} />);
    expect(screen.getByText("No automations yet. Create the first one.")).toBeInTheDocument();
  });

  it("renders the list with status chips and a Pause/Activate toggle per status", () => {
    setupQueries();
    renderWithProviders(<AutomationsPanel onNavigateToOverview={noop} />);
    expect(screen.getByText("Welcome nudge")).toBeInTheDocument();
    expect(screen.getByText("Payment follow-up")).toBeInTheDocument();
    expect(screen.getByTestId("toggle-automation-10")).toHaveTextContent("Pause");
    expect(screen.getByTestId("toggle-automation-11")).toHaveTextContent("Activate");
  });

  it("toggling status PATCHes the automation with the flipped status", async () => {
    setupQueries();
    renderWithProviders(<AutomationsPanel onNavigateToOverview={noop} />);
    fireEvent.click(screen.getByTestId("toggle-automation-10"));
    await vi.waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith("/admin/automations/10", { status: "paused" }),
    );
  });

  it("'New automation' opens a create form defaulting to adhoc with an audience select", () => {
    setupQueries();
    renderWithProviders(<AutomationsPanel onNavigateToOverview={noop} />);
    fireEvent.click(screen.getByTestId("new-automation-btn"));
    expect(screen.getByTestId("automation-editor")).toBeInTheDocument();
    expect(screen.getByTestId("automation-audience-select")).toBeInTheDocument();
  });

  describe("trigger event picker (§4)", () => {
    it("on create, switching to Triggered shows an enabled select with the three wired triggers and submits the chosen value", async () => {
      setupQueries();
      renderWithProviders(<AutomationsPanel onNavigateToOverview={noop} />);
      fireEvent.click(screen.getByTestId("new-automation-btn"));
      fireEvent.click(screen.getByLabelText("Triggered (fires automatically)"));

      const select = screen.getByTestId("automation-trigger-select") as HTMLSelectElement;
      expect(select).not.toBeDisabled();
      const optionLabels = Array.from(select.options).map((o) => o.value).filter(Boolean);
      expect(optionLabels).toEqual(["account_created", "payment_succeeded", "booking_confirmed"]);
      // Helper hint about governance (new event types need engineering).
      expect(
        screen.getByText("New event types need engineering work before they can be selected here."),
      ).toBeInTheDocument();

      fireEvent.change(screen.getByTestId("automation-name-input"), { target: { value: "Payment nudge" } });
      fireEvent.change(select, { target: { value: "payment_succeeded" } });
      fireEvent.change(screen.getByTestId("automation-template-select"), { target: { value: "welcome_promo" } });
      fireEvent.click(screen.getByTestId("save-automation-btn"));

      await vi.waitFor(() =>
        expect(api.post).toHaveBeenCalledWith(
          "/admin/automations",
          expect.objectContaining({ kind: "triggered", triggerEvent: "payment_succeeded" }),
        ),
      );
    });

    it("on edit, the trigger select is enabled, pre-filled, and keeps the governance helper", () => {
      setupQueries();
      renderWithProviders(<AutomationsPanel onNavigateToOverview={noop} />);
      fireEvent.click(screen.getByTestId("edit-automation-11"));

      const select = screen.getByTestId("automation-trigger-select") as HTMLSelectElement;
      expect(select).not.toBeDisabled();
      expect(select.value).toBe("payment_succeeded");
      // Governance helper stays visible in edit mode now that the value is editable.
      expect(
        screen.getByText("New event types need engineering work before they can be selected here."),
      ).toBeInTheDocument();
    });

    it("on edit, changing the trigger event submits the new value in the PATCH", async () => {
      setupQueries();
      vi.mocked(api.patch).mockResolvedValueOnce({ id: 11 });
      renderWithProviders(<AutomationsPanel onNavigateToOverview={noop} />);
      fireEvent.click(screen.getByTestId("edit-automation-11"));

      // Automation 11's stored template ("payment_ok") is not among the usable
      // (non-archived) options, so pick a valid one to satisfy the required
      // template select before submitting.
      fireEvent.change(screen.getByTestId("automation-template-select"), {
        target: { value: "welcome_promo" },
      });
      fireEvent.change(screen.getByTestId("automation-trigger-select"), {
        target: { value: "booking_confirmed" },
      });
      fireEvent.click(screen.getByTestId("save-automation-btn"));

      await vi.waitFor(() =>
        expect(api.patch).toHaveBeenCalledWith(
          "/admin/automations/11",
          expect.objectContaining({ triggerEvent: "booking_confirmed" }),
        ),
      );
    });
  });

  it("opening an existing triggered automation shows it cannot be run manually", () => {
    setupQueries();
    renderWithProviders(<AutomationsPanel onNavigateToOverview={noop} />);
    fireEvent.click(screen.getByTestId("edit-automation-11"));
    expect(screen.queryByTestId("run-now-btn")).not.toBeInTheDocument();
    expect(
      screen.getByText("This automation fires automatically on its trigger event; it cannot be run manually."),
    ).toBeInTheDocument();
  });

  it("opening an existing adhoc automation shows its run history", () => {
    setupQueries();
    renderWithProviders(<AutomationsPanel onNavigateToOverview={noop} />);
    fireEvent.click(screen.getByTestId("edit-automation-10"));
    expect(screen.getByTestId("run-history-table")).toBeInTheDocument();
    expect(screen.getByText("enqueued: 40, skipped: 2")).toBeInTheDocument();
  });

  it("remounts the editor with the new record's data when switching automations without saving", () => {
    // Regression guard: the editor element carries a `key={editingAutomation.id}` so
    // switching records re-initializes form state (and clears the pending auto-close
    // timer) — the browser proof caught the un-keyed instance surviving a switch.
    setupQueries();
    renderWithProviders(<AutomationsPanel onNavigateToOverview={noop} />);
    fireEvent.click(screen.getByTestId("edit-automation-10"));
    expect((screen.getByTestId("automation-name-input") as HTMLInputElement).value).toBe("Welcome nudge");
    fireEvent.click(screen.getByTestId("edit-automation-11"));
    expect((screen.getByTestId("automation-name-input") as HTMLInputElement).value).toBe("Payment follow-up");
    expect(screen.getByTestId("edit-automation-11").closest("[aria-current]")).toHaveAttribute("aria-current", "true");
  });

  it("Run now shows a confirm dialog with the audience's estimated recipient count before enqueueing", () => {
    setupQueries();
    renderWithProviders(<AutomationsPanel onNavigateToOverview={noop} />);
    fireEvent.click(screen.getByTestId("edit-automation-10"));
    fireEvent.click(screen.getByTestId("run-now-btn"));
    expect(screen.getByTestId("run-confirm-dialog")).toBeInTheDocument();
    expect(screen.getByTestId("run-estimate-text")).toHaveTextContent("estimated 42 recipients");
  });

  describe("filter bar (§5)", () => {
    it("free-text search narrows the list by name", () => {
      setupQueries();
      renderWithProviders(<AutomationsPanel onNavigateToOverview={noop} />);
      fireEvent.change(screen.getByTestId("marketing-filter-search"), { target: { value: "payment" } });
      expect(screen.queryByText("Welcome nudge")).not.toBeInTheDocument();
      expect(screen.getByText("Payment follow-up")).toBeInTheDocument();
    });

    it("kind filter narrows the list to triggered or adhoc", () => {
      setupQueries();
      renderWithProviders(<AutomationsPanel onNavigateToOverview={noop} />);
      fireEvent.change(screen.getByTestId("marketing-filter-kind"), { target: { value: "triggered" } });
      expect(screen.queryByText("Welcome nudge")).not.toBeInTheDocument();
      expect(screen.getByText("Payment follow-up")).toBeInTheDocument();
    });

    it("archived automations are hidden by default and shown once Include archived is checked", () => {
      setupQueries({
        automations: ok({
          automations: [...AUTOMATIONS, { ...AUTOMATIONS[1], id: 12, name: "Old flow", status: "archived" as const }],
        }),
      });
      renderWithProviders(<AutomationsPanel onNavigateToOverview={noop} />);
      expect(screen.queryByText("Old flow")).not.toBeInTheDocument();
      fireEvent.click(screen.getByTestId("marketing-filter-include-archived"));
      expect(screen.getByText("Old flow")).toBeInTheDocument();
    });
  });

  it("confirming Run now POSTs /automations/:id/run and offers to jump to Overview", async () => {
    setupQueries();
    vi.mocked(api.post).mockResolvedValueOnce({ ok: true, runId: 5, enqueued: 40, skipped: 2, recipientCount: 40 });
    const onNavigateToOverview = vi.fn();
    renderWithProviders(<AutomationsPanel onNavigateToOverview={onNavigateToOverview} />);
    fireEvent.click(screen.getByTestId("edit-automation-10"));
    fireEvent.click(screen.getByTestId("run-now-btn"));
    fireEvent.click(screen.getByTestId("run-confirm-btn"));

    const viewOverviewBtn = await screen.findByText("View in Overview");
    expect(api.post).toHaveBeenCalledWith("/admin/automations/10/run", {});
    fireEvent.click(viewOverviewBtn);
    expect(onNavigateToOverview).toHaveBeenCalled();
  });

  // ─── Task 8: push channel ─────────────────────────────────────────────────

  it("offers the push channel and submits a triggered push automation", async () => {
    setupQueries();
    renderWithProviders(<AutomationsPanel onNavigateToOverview={noop} />);
    fireEvent.click(screen.getByTestId("new-automation-btn"));
    fireEvent.change(screen.getByTestId("automation-name-input"), { target: { value: "Welcome push" } });
    fireEvent.change(screen.getByTestId("automation-channel-select"), { target: { value: "push" } });
    // switch to a triggered automation
    fireEvent.click(screen.getByLabelText("Triggered (fires automatically)"));
    fireEvent.change(screen.getByTestId("automation-trigger-select"), { target: { value: "account_created" } });
    fireEvent.change(screen.getByTestId("automation-template-select"), { target: { value: "user_welcome_push" } });
    fireEvent.click(screen.getByTestId("save-automation-btn"));

    await vi.waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/admin/automations",
        expect.objectContaining({
          channel: "push",
          kind: "triggered",
          triggerEvent: "account_created",
          templateId: "user_welcome_push",
        }),
      ),
    );
  });

  it("the push channel only lists push templates in the template picker", () => {
    setupQueries();
    renderWithProviders(<AutomationsPanel onNavigateToOverview={noop} />);
    fireEvent.click(screen.getByTestId("new-automation-btn"));
    fireEvent.change(screen.getByTestId("automation-channel-select"), { target: { value: "push" } });
    const select = screen.getByTestId("automation-template-select") as HTMLSelectElement;
    const optionValues = Array.from(select.options).map((o) => o.value);
    expect(optionValues).toContain("user_welcome_push");
    expect(optionValues).not.toContain("welcome_promo");
  });
});
