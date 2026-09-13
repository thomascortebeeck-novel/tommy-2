/**
 * OverviewPanel unit tests.
 *
 * Phase 2 (Task 9): conversions-per-campaign columns (count + EUR value).
 * Phase 3 (Task 8): push rows — sent/failed are real counts from push_messages,
 * the email-only engagement columns (open/click, bounce, delivered) dash for
 * push rows, and email rows keep their open/click percentages.
 *
 * Mocks useQuery so the panel renders a fixed overview payload (follows the
 * EmailTemplatesPanel.test.tsx pattern).
 */
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";

const mockUseQuery = vi.fn();
const mockNotifyCritical = vi.fn();

vi.mock("@tanstack/react-query", () => ({
  useQuery: (opts: unknown) => mockUseQuery(opts),
}));

vi.mock("../../../../lib/api", () => ({
  api: { get: vi.fn() },
}));

vi.mock("../../../../lib/notify", () => ({
  notifyCritical: (...args: unknown[]) => mockNotifyCritical(...args),
}));

import { OverviewPanel } from "../OverviewPanel";

const TEMPLATE = {
  template_key: "welcome",
  name: "Welcome",
  kind: "marketing",
  channel: "email",
  status: "active",
  queued: 0,
  sent: 3,
  failed: 0,
  suppressed: 0,
  delivered: 1,
  bounced: 0,
  complained: 0,
  opened: 0,
  clicked: 0,
  conversions: 2,
  conversion_value: 78.5,
};

const NO_CONV = {
  ...TEMPLATE,
  template_key: "cold",
  name: "Cold",
  conversions: 0,
  conversion_value: 0,
};

const EMAIL_ROW = {
  template_key: "welcome_back",
  name: "Welcome back",
  kind: "marketing",
  channel: "email",
  status: "active",
  queued: 0,
  sent: 5,
  failed: 0,
  suppressed: 0,
  delivered: 4,
  bounced: 0,
  complained: 0,
  opened: 2,
  clicked: 1,
  conversions: 0,
  conversion_value: 0,
};

const PUSH_ROW = {
  template_key: "welcome_push",
  name: "Welcome push",
  kind: "transactional",
  channel: "push",
  status: "active",
  queued: 0,
  sent: 3,
  failed: 1,
  suppressed: 0,
  delivered: 0,
  bounced: 0,
  complained: 0,
  opened: 0,
  clicked: 0,
  conversions: 0,
  conversion_value: 0,
};

function withData() {
  mockUseQuery.mockReturnValue({
    data: { templates: [TEMPLATE, NO_CONV], runs: [] },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  });
}

describe("OverviewPanel — conversions per campaign", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders the conversions and conversion value column headers", () => {
    withData();
    renderWithProviders(<OverviewPanel />);
    expect(screen.getByText("Conversions")).toBeInTheDocument();
    expect(screen.getByText("Conversion value")).toBeInTheDocument();
  });

  it("renders the conversions count and EUR-formatted value for a template with conversions", () => {
    withData();
    renderWithProviders(<OverviewPanel />);
    expect(screen.getByTestId("tpl-conv-welcome").textContent).toContain("2");
    // Formatted as EUR — locale spacing/symbol varies, so assert the amount digits.
    expect(screen.getByTestId("tpl-conv-value-welcome").textContent).toMatch(/78[.,]5/);
  });

  it("renders 0 and a zero EUR value for a template with no conversions", () => {
    withData();
    renderWithProviders(<OverviewPanel />);
    expect(screen.getByTestId("tpl-conv-cold").textContent).toContain("0");
    expect(screen.getByTestId("tpl-conv-value-cold").textContent).toContain("0");
  });
});

describe("OverviewPanel — push rows", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders a push row's sent + failed counts and dashes the email-only columns", () => {
    mockUseQuery.mockReturnValue({
      data: { templates: [EMAIL_ROW, PUSH_ROW], runs: [] },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    renderWithProviders(<OverviewPanel />);

    const row = screen.getByTestId("overview-template-welcome_push");
    // sent = 3, failed = 1 (from push_messages)
    expect(within(row).getByText("3")).toBeInTheDocument();
    expect(within(row).getByText("1")).toBeInTheDocument();
    // Push has no delivery/open/click analytics — those cells are dashed.
    expect(within(row).getAllByText("—").length).toBeGreaterThanOrEqual(2);
  });

  it("keeps the email row's open/click percentages intact", () => {
    mockUseQuery.mockReturnValue({
      data: { templates: [EMAIL_ROW, PUSH_ROW], runs: [] },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    renderWithProviders(<OverviewPanel />);
    const row = screen.getByTestId("overview-template-welcome_back");
    // opened 2 / delivered 4 = 50%
    expect(within(row).getByText("50%")).toBeInTheDocument();
  });
});
