import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";

const mockUseQuery = vi.fn();
const mockUseMutation = vi.fn();
const mockMutate = vi.fn();
vi.mock("@tanstack/react-query", () => ({
  useQuery: (o: unknown) => mockUseQuery(o),
  useMutation: (o: unknown) => mockUseMutation(o),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("../../../lib/api", () => ({ api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn(), postRaw: vi.fn() } }));

import { ThemesPanel } from "../ThemesPanel";
import { api } from "../../../lib/api";

beforeEach(() => {
  vi.clearAllMocks();
  mockUseMutation.mockImplementation((o: { mutationFn: unknown }) => ({ mutate: (v: unknown) => mockMutate(o, v), isPending: false }));
  mockUseQuery.mockReturnValue({ data: { themes: [] }, isLoading: false, isError: false, refetch: vi.fn() });
});

describe("ThemesPanel uses TaxonEditForm", () => {
  it("renders the bilingual SEO form when creating", () => {
    renderWithProviders(<ThemesPanel />);
    fireEvent.click(screen.getByText(/New/i));
    expect(screen.getByTestId("taxon-seo-title")).toBeInTheDocument();
    expect(screen.getByTestId("taxon-image")).toBeInTheDocument();
  });

  it("restores activity/restaurant linking inputs when creating", () => {
    renderWithProviders(<ThemesPanel />);
    fireEvent.click(screen.getByText(/New/i));
    expect(screen.getByTestId("theme-activity-id")).toBeInTheDocument();
    expect(screen.getByTestId("theme-restaurant-id")).toBeInTheDocument();
  });

  it("persists both NL and EN names on create (does not discard the NL name)", () => {
    renderWithProviders(<ThemesPanel />);
    fireEvent.click(screen.getByText(/New/i));

    // Default tab is EN — type the English name first.
    fireEvent.change(screen.getByTestId("taxon-name"), { target: { value: "Midnight Jazz" } });
    // Switch to NL and type the Dutch name.
    fireEvent.click(screen.getByTestId("taxon-lang-nl"));
    fireEvent.change(screen.getByTestId("taxon-name"), { target: { value: "Middernacht Jazz" } });

    fireEvent.click(screen.getByTestId("taxon-submit"));

    expect(mockMutate).toHaveBeenCalled();
    const [options, draft] = mockMutate.mock.calls[0]! as [
      { mutationFn: (d: unknown) => unknown },
      unknown,
    ];
    void options.mutationFn(draft); // triggers api.post so we can inspect the body it built
    const postCall = (api.post as ReturnType<typeof vi.fn>).mock.calls[0]!;
    const body = postCall[1] as { name: string; nameEn: string };
    expect(body.name).toBe("Middernacht Jazz");
    expect(body.nameEn).toBe("Midnight Jazz");
  });
});
