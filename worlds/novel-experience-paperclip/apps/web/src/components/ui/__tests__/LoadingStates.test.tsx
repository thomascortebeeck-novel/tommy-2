/**
 * Unit tests for Mystery-styled loading skeletons, empty states, and error states
 * introduced in NOVA-251: BrowsePageSkeleton, AdminQueueSkeleton, AdminDetailSkeleton,
 * EmptyState, and QueryError (verifying each state renders with proper a11y semantics
 * in both NL and EN).
 */
import React from "react";
import { describe, it, expect } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import { BrowsePageSkeleton } from "../BrowsePageSkeleton";
import { AdminQueueSkeleton, AdminDetailSkeleton } from "../../admin/AdminQueueSkeleton";
import { EmptyState } from "../EmptyState";
import { QueryError } from "../QueryError";

describe("BrowsePageSkeleton", () => {
  it("renders a labelled status region in EN", () => {
    renderWithProviders(<BrowsePageSkeleton />, { lang: "en" });
    expect(
      screen.getByRole("status", { name: "Loading tonight's surprises…" }),
    ).toBeInTheDocument();
  });

  it("renders a labelled status region in NL", () => {
    renderWithProviders(<BrowsePageSkeleton />, { lang: "nl" });
    expect(
      screen.getByRole("status", { name: "Avonden van vanavond worden geladen…" }),
    ).toBeInTheDocument();
  });

  it("renders 6 skeleton card placeholders (aria-hidden)", () => {
    const { container } = renderWithProviders(<BrowsePageSkeleton />);
    const cards = container.querySelectorAll('[aria-hidden="true"]');
    expect(cards.length).toBeGreaterThanOrEqual(6);
  });

  it("includes a screen-reader-only hint text", () => {
    renderWithProviders(<BrowsePageSkeleton />, { lang: "en" });
    const srText = screen.getByText("Loading tonight's surprises…");
    expect(srText).toBeInTheDocument();
  });
});

describe("AdminQueueSkeleton", () => {
  it("renders a labelled status region in EN", () => {
    renderWithProviders(<AdminQueueSkeleton />, { lang: "en" });
    expect(
      screen.getByRole("status", { name: "Loading the approval queue…" }),
    ).toBeInTheDocument();
  });

  it("renders a labelled status region in NL", () => {
    renderWithProviders(<AdminQueueSkeleton />, { lang: "nl" });
    expect(
      screen.getByRole("status", { name: "Wachtrij wordt geladen…" }),
    ).toBeInTheDocument();
  });

  it("renders the correct number of skeleton rows (default 5)", () => {
    const { container } = renderWithProviders(<AdminQueueSkeleton rows={5} />);
    const rows = container.querySelectorAll("tbody tr[aria-hidden='true']");
    expect(rows).toHaveLength(5);
  });

  it("accepts a custom row count", () => {
    const { container } = renderWithProviders(<AdminQueueSkeleton rows={3} />);
    const rows = container.querySelectorAll("tbody tr[aria-hidden='true']");
    expect(rows).toHaveLength(3);
  });

  it("renders the table column headers", () => {
    renderWithProviders(<AdminQueueSkeleton />, { lang: "en" });
    expect(screen.getByText("Booking")).toBeInTheDocument();
    expect(screen.getByText("User")).toBeInTheDocument();
    expect(screen.getByText("Date")).toBeInTheDocument();
  });
});

describe("AdminDetailSkeleton", () => {
  it("renders a labelled status region in EN", () => {
    renderWithProviders(<AdminDetailSkeleton />, { lang: "en" });
    expect(
      screen.getByRole("status", { name: "Loading booking detail…" }),
    ).toBeInTheDocument();
  });

  it("renders a labelled status region in NL", () => {
    renderWithProviders(<AdminDetailSkeleton />, { lang: "nl" });
    expect(
      screen.getByRole("status", { name: "Boekingsdetail wordt geladen…" }),
    ).toBeInTheDocument();
  });
});

describe("EmptyState", () => {
  it("renders the title", () => {
    renderWithProviders(
      <EmptyState title="Nothing lined up yet" body="Check back Friday." />,
    );
    expect(screen.getByText("Nothing lined up yet")).toBeInTheDocument();
  });

  it("renders the body when provided", () => {
    renderWithProviders(
      <EmptyState title="Empty" body="No results found." />,
    );
    expect(screen.getByText("No results found.")).toBeInTheDocument();
  });

  it("omits the body when not provided", () => {
    const { queryByText } = renderWithProviders(
      <EmptyState title="Empty" />,
    );
    expect(queryByText(/No results/)).toBeNull();
  });

  it("forwards the data-testid prop", () => {
    renderWithProviders(
      <EmptyState title="Empty" data-testid="browse-empty" />,
    );
    expect(screen.getByTestId("browse-empty")).toBeInTheDocument();
  });

  it("renders a custom icon when provided", () => {
    renderWithProviders(
      <EmptyState title="Empty" icon={<span data-testid="custom-icon">★</span>} />,
    );
    expect(screen.getByTestId("custom-icon")).toBeInTheDocument();
  });

  it("renders the default mystery '?' icon when no icon is provided", () => {
    renderWithProviders(<EmptyState title="Empty" />);
    expect(screen.getByText("?")).toBeInTheDocument();
  });

  it("renders the action slot when provided", () => {
    renderWithProviders(
      <EmptyState title="Empty" action={<button>Retry</button>} />,
    );
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});

describe("QueryError (error state)", () => {
  it("renders with role='alert' for screen readers", () => {
    renderWithProviders(<QueryError />);
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("shows the generic error message in EN", () => {
    renderWithProviders(<QueryError />, { lang: "en" });
    expect(screen.getByText("Something went wrong.")).toBeInTheDocument();
  });

  it("shows the generic error message in NL", () => {
    renderWithProviders(<QueryError />, { lang: "nl" });
    expect(screen.getByText("Er ging iets mis.")).toBeInTheDocument();
  });

  it("shows a custom message when provided", () => {
    renderWithProviders(
      <QueryError message="Couldn't load tonight's options. Give it another try." />,
    );
    expect(
      screen.getByText("Couldn't load tonight's options. Give it another try."),
    ).toBeInTheDocument();
  });

  it("renders a retry button when onRetry is provided", () => {
    renderWithProviders(<QueryError onRetry={() => undefined} />, { lang: "en" });
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("omits the retry button when onRetry is not provided", () => {
    renderWithProviders(<QueryError />, { lang: "en" });
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });
});
