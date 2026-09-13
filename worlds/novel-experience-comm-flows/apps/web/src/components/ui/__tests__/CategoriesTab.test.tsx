import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";

const mockUseQuery = vi.fn();
const mockUseMutation = vi.fn();
vi.mock("@tanstack/react-query", () => ({
  useQuery: (opts: unknown) => mockUseQuery(opts),
  useMutation: (opts: unknown) => mockUseMutation(opts),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("../../../lib/api", () => ({ api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn(), postRaw: vi.fn() } }));

import { CategoriesTab } from "../CategoriesTab";

beforeEach(() => {
  vi.clearAllMocks();
  mockUseMutation.mockReturnValue({ mutate: vi.fn(), isPending: false });
});

describe("CategoriesTab", () => {
  it("renders the list rows with associated count", () => {
    mockUseQuery.mockReturnValue({
      data: { items: [{ categoryId: 1, key: "adventurous", slug: "adventurous", nameEn: "Adventurous", nameNl: "Avontuurlijk", tags: [], active: true, associatedCount: 14 }] },
      isLoading: false, isError: false, refetch: vi.fn(),
    });
    renderWithProviders(<CategoriesTab />);
    expect(screen.getByText("Adventurous")).toBeInTheDocument();
    expect(screen.getByText(/14 linked/)).toBeInTheDocument();
  });

  it("shows the empty state when there are no items", () => {
    mockUseQuery.mockReturnValue({ data: { items: [] }, isLoading: false, isError: false, refetch: vi.fn() });
    renderWithProviders(<CategoriesTab />);
    expect(screen.getByText(/Nothing here yet/)).toBeInTheDocument();
  });
});
