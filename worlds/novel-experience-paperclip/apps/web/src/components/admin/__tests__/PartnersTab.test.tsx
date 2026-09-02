/**
 * PartnersTab unit tests (NOVA-290).
 *
 * Mocks useQuery / useMutation so the component never needs a real API.
 * Verifies: toolbar always renders (search + new-partner button), loading
 * skeleton, error state, partner list rows, empty state, and NL copy.
 */
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, fireEvent, within } from "@testing-library/react";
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

import { PartnersTab } from "../PartnersTab";

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const PARTNER_DETAIL = {
  partner_id: 1,
  company_name: "MakerSpace Antwerp",
  contact_first: "Jan",
  contact_last: "De Smet",
  email: "hello@makerspace.be",
  phone: "+32 3 000 0001",
  whatsapp: null,
  website: "https://makerspace.be",
  description: "A creative makerspace in the heart of Antwerp.",
  webhook_url: null,
  active: true,
  created_at: "2026-01-15T10:00:00Z",
  activities: [
    {
      activity_id: 10,
      name: "Laser Cutting Workshop",
      price_tier: 2,
      indoor_outdoor: "indoor",
      weather_sensitive: false,
      theme_tags: ["artsy"],
      active: true,
    },
  ],
  restaurants: [],
};

// ─── Stub helpers ─────────────────────────────────────────────────────────────

const PARTNER_LIST = {
  partners: [
    {
      partner_id: 1,
      company_name: "MakerSpace Antwerp",
      email: "hello@makerspace.be",
      phone: "+32 3 000 0001",
      active: true,
      created_at: "2026-01-15T10:00:00Z",
      activity_count: 3,
      restaurant_count: 0,
    },
    {
      partner_id: 2,
      company_name: "Archived Venue",
      email: null,
      phone: null,
      active: false,
      created_at: "2025-12-01T10:00:00Z",
      activity_count: 0,
      restaurant_count: 1,
    },
  ],
  total: 2,
  page: 1,
  limit: 20,
};

function withPartners() {
  mockUseQuery.mockReturnValue({
    data: PARTNER_LIST,
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  });
}

function withLoading() {
  mockUseQuery.mockReturnValue({
    data: undefined,
    isLoading: true,
    isError: false,
    isFetching: true,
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
    data: { partners: [], total: 0, page: 1, limit: 20 },
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  });
}

/** List query returns PARTNER_LIST; partner-detail query returns PARTNER_DETAIL. */
function withPartnersAndDetail() {
  mockUseQuery.mockImplementation(
    (opts: { queryKey?: unknown[] }) => {
      const key = opts.queryKey;
      if (
        Array.isArray(key) &&
        key[0] === "admin" &&
        key[1] === "partner-detail"
      ) {
        return {
          data: { partner: PARTNER_DETAIL },
          isLoading: false,
          isError: false,
          refetch: vi.fn(),
        };
      }
      return {
        data: PARTNER_LIST,
        isLoading: false,
        isError: false,
        isFetching: false,
        refetch: vi.fn(),
      };
    },
  );
}

type MutationOpts = {
  onSuccess?: () => void;
  onError?: () => void;
  mutationFn?: () => Promise<unknown>;
};

/** Default mutation stub: mutate is a no-op. */
function stubMutation() {
  mockUseMutation.mockImplementation((opts: MutationOpts) => ({
    mutate: vi.fn().mockImplementation(() => {
      // Call onSuccess synchronously so success-path code is exercised.
      opts.onSuccess?.();
    }),
    isPending: false,
  }));
}

/** Mutation stub that calls onError instead. */
function stubMutationError() {
  mockUseMutation.mockImplementation((opts: MutationOpts) => ({
    mutate: vi.fn().mockImplementation(() => {
      opts.onError?.();
    }),
    isPending: false,
  }));
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("PartnersTab", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubMutation();
  });

  it("toolbar renders immediately even while loading", () => {
    withLoading();
    renderWithProviders(<PartnersTab />);
    expect(screen.getByTestId("partners-search")).toBeInTheDocument();
    expect(screen.getByTestId("new-partner-btn")).toBeInTheDocument();
  });

  it("shows loading skeleton while data is being fetched", () => {
    withLoading();
    renderWithProviders(<PartnersTab />);
    expect(
      screen.getByRole("status", { name: /loading/i }),
    ).toBeInTheDocument();
  });

  it("renders the partner table with rows when data is available", () => {
    withPartners();
    renderWithProviders(<PartnersTab />);
    expect(screen.getByTestId("partners-table")).toBeInTheDocument();
    expect(screen.getByText("MakerSpace Antwerp")).toBeInTheDocument();
    expect(screen.getByText("Archived Venue")).toBeInTheDocument();
  });

  it("shows email in the table row", () => {
    withPartners();
    renderWithProviders(<PartnersTab />);
    expect(screen.getByText("hello@makerspace.be")).toBeInTheDocument();
  });

  it("shows active/archived badges correctly", () => {
    withPartners();
    renderWithProviders(<PartnersTab />);
    const actives = screen.getAllByText("Active");
    const archived = screen.getAllByText("Archived");
    expect(actives.length).toBeGreaterThanOrEqual(1);
    expect(archived.length).toBeGreaterThanOrEqual(1);
  });

  it("renders activity and restaurant counts", () => {
    withPartners();
    renderWithProviders(<PartnersTab />);
    expect(screen.getByText("3")).toBeInTheDocument(); // activity_count for partner 1
    expect(screen.getByText("1")).toBeInTheDocument(); // restaurant_count for partner 2
  });

  it("view buttons have correct data-testids", () => {
    withPartners();
    renderWithProviders(<PartnersTab />);
    expect(screen.getByTestId("view-partner-1")).toBeInTheDocument();
    expect(screen.getByTestId("view-partner-2")).toBeInTheDocument();
  });

  it("shows empty state with brand copy when list is empty and no search", () => {
    withEmpty();
    renderWithProviders(<PartnersTab />);
    expect(
      screen.getByText("No partners yet. Add your first venue."),
    ).toBeInTheDocument();
  });

  it("shows error state with retry button when query fails", () => {
    withError();
    renderWithProviders(<PartnersTab />);
    // QueryError renders a retry button
    expect(screen.getByRole("button", { name: /try again/i })).toBeInTheDocument();
  });

  it("calls notifyCritical when query errors", async () => {
    withError();
    renderWithProviders(<PartnersTab />);
    await waitFor(() => {
      expect(mockNotifyCritical).toHaveBeenCalledWith(
        "admin/partners-list",
        expect.any(String),
      );
    });
  });

  it("renders NL search placeholder in Dutch", () => {
    withPartners();
    renderWithProviders(<PartnersTab />, { lang: "nl" });
    expect(
      screen.getByPlaceholderText("Zoek op naam of e-mail…"),
    ).toBeInTheDocument();
  });

  it("renders NL 'Nieuwe partner' button in Dutch", () => {
    withPartners();
    renderWithProviders(<PartnersTab />, { lang: "nl" });
    expect(screen.getByTestId("new-partner-btn")).toHaveTextContent(
      "Nieuwe partner",
    );
  });

  it("toggles create form when New partner button is clicked", async () => {
    withPartners();
    renderWithProviders(<PartnersTab />);
    expect(screen.queryByTestId("partner-company-name")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("new-partner-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("partner-company-name")).toBeInTheDocument();
    });
  });

  it("create form shows a booking-channel select", async () => {
    withPartners();
    renderWithProviders(<PartnersTab />);
    fireEvent.click(screen.getByTestId("new-partner-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("booking-channel")).toBeInTheDocument();
    });
    fireEvent.change(screen.getByTestId("booking-channel"), { target: { value: "web_widget" } });
    expect(screen.getByTestId("booking-channel")).toHaveValue("web_widget");
  });
});

describe("PartnersTab — partner detail drawer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubMutation();
  });

  it("opens drawer when view button is clicked", async () => {
    withPartnersAndDetail();
    renderWithProviders(<PartnersTab />);
    fireEvent.click(screen.getByTestId("view-partner-1"));
    await waitFor(() => {
      expect(screen.getByTestId("partner-detail-drawer")).toBeInTheDocument();
    });
  });

  it("drawer shows partner company name as heading", async () => {
    withPartnersAndDetail();
    renderWithProviders(<PartnersTab />);
    fireEvent.click(screen.getByTestId("view-partner-1"));
    await waitFor(() => {
      // company name appears in the drawer header
      const drawer = screen.getByTestId("partner-detail-drawer");
      expect(drawer).toHaveTextContent("MakerSpace Antwerp");
    });
  });

  it("drawer shows contact details section", async () => {
    withPartnersAndDetail();
    renderWithProviders(<PartnersTab />);
    fireEvent.click(screen.getByTestId("view-partner-1"));
    await waitFor(() => {
      expect(
        screen.getByRole("region", { name: /contact details/i }),
      ).toBeInTheDocument();
    });
  });

  it("drawer shows partner email", async () => {
    withPartnersAndDetail();
    renderWithProviders(<PartnersTab />);
    fireEvent.click(screen.getByTestId("view-partner-1"));
    await waitFor(() => {
      const drawer = screen.getByTestId("partner-detail-drawer");
      expect(drawer).toHaveTextContent("hello@makerspace.be");
    });
  });

  it("drawer shows activities section with activity name", async () => {
    withPartnersAndDetail();
    renderWithProviders(<PartnersTab />);
    fireEvent.click(screen.getByTestId("view-partner-1"));
    await waitFor(() => {
      expect(
        screen.getByRole("region", { name: /activities/i }),
      ).toBeInTheDocument();
      expect(screen.getByText("Laser Cutting Workshop")).toBeInTheDocument();
    });
  });

  it("drawer shows 'Add activity' button", async () => {
    withPartnersAndDetail();
    renderWithProviders(<PartnersTab />);
    fireEvent.click(screen.getByTestId("view-partner-1"));
    await waitFor(() => {
      expect(screen.getByTestId("new-activity-btn")).toBeInTheDocument();
    });
  });

  it("drawer shows 'Add restaurant' button", async () => {
    withPartnersAndDetail();
    renderWithProviders(<PartnersTab />);
    fireEvent.click(screen.getByTestId("view-partner-1"));
    await waitFor(() => {
      expect(screen.getByTestId("new-restaurant-btn")).toBeInTheDocument();
    });
  });

  it("clicking 'Add activity' in drawer shows activity form", async () => {
    withPartnersAndDetail();
    renderWithProviders(<PartnersTab />);
    fireEvent.click(screen.getByTestId("view-partner-1"));
    await waitFor(() =>
      expect(screen.getByTestId("new-activity-btn")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByTestId("new-activity-btn"));
    await waitFor(() => {
      // Drawer title changes to "Add activity" when the form view is active
      const drawer = screen.getByTestId("partner-detail-drawer");
      expect(drawer).toHaveTextContent("Add activity");
    });
  });

  it("activity form carries the T-24h essentials fields (spec H4)", async () => {
    withPartnersAndDetail();
    renderWithProviders(<PartnersTab />);
    fireEvent.click(screen.getByTestId("view-partner-1"));
    await waitFor(() =>
      expect(screen.getByTestId("new-activity-btn")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByTestId("new-activity-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("essentials-dress-code")).toBeInTheDocument();
    });
    expect(screen.getByTestId("essentials-min-age")).toBeInTheDocument();
    expect(screen.getByTestId("essentials-nl")).toBeInTheDocument();
    expect(screen.getByTestId("essentials-en")).toBeInTheDocument();
  });

  it("clicking 'Edit partner' in drawer shows partner edit form", async () => {
    withPartnersAndDetail();
    renderWithProviders(<PartnersTab />);
    fireEvent.click(screen.getByTestId("view-partner-1"));
    await waitFor(() =>
      expect(screen.getByRole("region", { name: /contact details/i })).toBeInTheDocument(),
    );
    // Click the "Edit partner" button inside the contact section
    const editBtns = screen.getAllByText("Edit partner");
    fireEvent.click(editBtns[0]!);
    await waitFor(() => {
      // Edit form pre-fills company name
      expect(screen.getByDisplayValue("MakerSpace Antwerp")).toBeInTheDocument();
    });
  });

  it("pressing Escape closes the drawer", async () => {
    withPartnersAndDetail();
    renderWithProviders(<PartnersTab />);
    fireEvent.click(screen.getByTestId("view-partner-1"));
    await waitFor(() =>
      expect(screen.getByTestId("partner-detail-drawer")).toBeInTheDocument(),
    );
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() =>
      expect(
        screen.queryByTestId("partner-detail-drawer"),
      ).not.toBeInTheDocument(),
    );
  });

  it("clicking the backdrop closes the drawer", async () => {
    withPartnersAndDetail();
    renderWithProviders(<PartnersTab />);
    fireEvent.click(screen.getByTestId("view-partner-1"));
    await waitFor(() =>
      expect(screen.getByTestId("partner-detail-drawer")).toBeInTheDocument(),
    );
    // The dim overlay is the element before the aside
    const backdrop = document
      .querySelector("[aria-hidden='true']") as HTMLElement;
    if (backdrop) fireEvent.click(backdrop);
    await waitFor(() =>
      expect(
        screen.queryByTestId("partner-detail-drawer"),
      ).not.toBeInTheDocument(),
    );
  });

  it("archive button in drawer calls the archive mutation", async () => {
    withPartnersAndDetail();
    const mutateSpy = vi.fn();
    mockUseMutation.mockImplementation(() => ({
      mutate: mutateSpy,
      isPending: false,
    }));
    renderWithProviders(<PartnersTab />);
    fireEvent.click(screen.getByTestId("view-partner-1"));
    await waitFor(() =>
      expect(screen.getByRole("region", { name: /contact details/i })).toBeInTheDocument(),
    );
    // Archive button is inside the contact details section
    const contactRegion = screen.getByRole("region", { name: /contact details/i });
    fireEvent.click(within(contactRegion).getByText("Archive"));
    expect(mutateSpy).toHaveBeenCalledWith(false);
  });

  it("mutation onSuccess navigates back to detail view after edit", async () => {
    withPartnersAndDetail();
    stubMutation(); // calls onSuccess synchronously
    renderWithProviders(<PartnersTab />);
    fireEvent.click(screen.getByTestId("view-partner-1"));
    await waitFor(() =>
      expect(screen.getByRole("region", { name: /contact details/i })).toBeInTheDocument(),
    );
    // Open edit form
    fireEvent.click(screen.getAllByText("Edit partner")[0]!);
    await waitFor(() =>
      expect(screen.getByDisplayValue("MakerSpace Antwerp")).toBeInTheDocument(),
    );
    // Submit the form (mutation calls onSuccess immediately → back to detail)
    fireEvent.submit(screen.getByDisplayValue("MakerSpace Antwerp").closest("form")!);
    await waitFor(() =>
      expect(screen.getByRole("region", { name: /contact details/i })).toBeInTheDocument(),
    );
  });
});

describe("PartnersTab — activity form interaction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubMutation();
  });

  /** Open drawer → click "Add activity" to show ActivityForm */
  async function openActivityForm() {
    withPartnersAndDetail();
    renderWithProviders(<PartnersTab />);
    fireEvent.click(screen.getByTestId("view-partner-1"));
    await waitFor(() =>
      expect(screen.getByTestId("new-activity-btn")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByTestId("new-activity-btn"));
    await waitFor(() => {
      const drawer = screen.getByTestId("partner-detail-drawer");
      expect(drawer).toHaveTextContent("Add activity");
    });
  }

  it("activity form renders the activity name field", async () => {
    await openActivityForm();
    // The "Activity name" FieldRow label is visible
    expect(screen.getByText("Activity name")).toBeInTheDocument();
  });

  it("activity form onChange handlers update field values", async () => {
    await openActivityForm();
    // Find all empty text inputs in the drawer and fire changes on several
    const inputs = screen
      .getByTestId("partner-detail-drawer")
      .querySelectorAll("input[type=text], input:not([type])");
    // Fire onChange on the first input (activity name)
    if (inputs[0]) {
      fireEvent.change(inputs[0], { target: { value: "Pottery Class" } });
      expect((inputs[0] as HTMLInputElement).value).toBe("Pottery Class");
    }
  });

  it("activity form submission triggers mutation", async () => {
    withPartnersAndDetail();
    const mutateSpy = vi.fn();
    mockUseMutation.mockImplementation(() => ({ mutate: mutateSpy, isPending: false }));
    renderWithProviders(<PartnersTab />);
    fireEvent.click(screen.getByTestId("view-partner-1"));
    await waitFor(() =>
      expect(screen.getByTestId("new-activity-btn")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByTestId("new-activity-btn"));
    await waitFor(() => {
      const drawer = screen.getByTestId("partner-detail-drawer");
      expect(drawer).toHaveTextContent("Add activity");
    });
    // Fill required fields and submit
    const inputs = screen
      .getByTestId("partner-detail-drawer")
      .querySelectorAll("input");
    // Fill lat and lng (number inputs) and submit
    inputs.forEach((inp) => {
      const type = inp.getAttribute("type");
      if (type === "number") fireEvent.change(inp, { target: { value: "1" } });
    });
    fireEvent.submit(
      screen.getByTestId("partner-detail-drawer").querySelector("form")!,
    );
    expect(mutateSpy).toHaveBeenCalled();
  });

  it("clicking Edit on an activity opens the edit-activity view", async () => {
    withPartnersAndDetail();
    // Mock activity detail query
    mockUseQuery.mockImplementation((opts: { queryKey?: unknown[] }) => {
      const key = opts.queryKey;
      if (Array.isArray(key) && key[1] === "activity-detail") {
        return { data: undefined, isLoading: true, isError: false, refetch: vi.fn() };
      }
      if (Array.isArray(key) && key[1] === "partner-detail") {
        return { data: { partner: PARTNER_DETAIL }, isLoading: false, isError: false, refetch: vi.fn() };
      }
      return { data: PARTNER_LIST, isLoading: false, isError: false, isFetching: false, refetch: vi.fn() };
    });
    stubMutation();
    renderWithProviders(<PartnersTab />);
    fireEvent.click(screen.getByTestId("view-partner-1"));
    await waitFor(() =>
      expect(screen.getByText("Laser Cutting Workshop")).toBeInTheDocument(),
    );
    // Click "Edit" on the activity
    fireEvent.click(screen.getAllByText("Edit")[0]!);
    await waitFor(() => {
      const drawer = screen.getByTestId("partner-detail-drawer");
      expect(drawer).toHaveTextContent("Edit activity");
    });
  });

  it("back button in sub-view returns to detail", async () => {
    await openActivityForm();
    fireEvent.click(screen.getByText(/← back/i));
    await waitFor(() => {
      expect(screen.getByRole("region", { name: /contact details/i })).toBeInTheDocument();
    });
  });
});

describe("PartnersTab — restaurant form interaction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubMutation();
  });

  it("clicking 'Add restaurant' shows the restaurant form", async () => {
    withPartnersAndDetail();
    renderWithProviders(<PartnersTab />);
    fireEvent.click(screen.getByTestId("view-partner-1"));
    await waitFor(() =>
      expect(screen.getByTestId("new-restaurant-btn")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByTestId("new-restaurant-btn"));
    await waitFor(() => {
      const drawer = screen.getByTestId("partner-detail-drawer");
      expect(drawer).toHaveTextContent("Add restaurant");
    });
  });

  it("restaurant form cancel returns to detail", async () => {
    withPartnersAndDetail();
    renderWithProviders(<PartnersTab />);
    fireEvent.click(screen.getByTestId("view-partner-1"));
    await waitFor(() =>
      expect(screen.getByTestId("new-restaurant-btn")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByTestId("new-restaurant-btn"));
    await waitFor(() => {
      const drawer = screen.getByTestId("partner-detail-drawer");
      expect(drawer).toHaveTextContent("Add restaurant");
    });
    fireEvent.click(screen.getByText("Cancel"));
    await waitFor(() => {
      expect(screen.getByRole("region", { name: /contact details/i })).toBeInTheDocument();
    });
  });

  it("restaurant form submission triggers mutation", async () => {
    withPartnersAndDetail();
    const mutateSpy = vi.fn();
    mockUseMutation.mockImplementation(() => ({ mutate: mutateSpy, isPending: false }));
    renderWithProviders(<PartnersTab />);
    fireEvent.click(screen.getByTestId("view-partner-1"));
    await waitFor(() =>
      expect(screen.getByTestId("new-restaurant-btn")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByTestId("new-restaurant-btn"));
    await waitFor(() => {
      const drawer = screen.getByTestId("partner-detail-drawer");
      expect(drawer).toHaveTextContent("Add restaurant");
    });
    fireEvent.submit(
      screen.getByTestId("partner-detail-drawer").querySelector("form")!,
    );
    expect(mutateSpy).toHaveBeenCalled();
  });
});

describe("PartnersTab — mutation error path", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows error feedback when create partner mutation fails", async () => {
    withPartners();
    stubMutationError();
    renderWithProviders(<PartnersTab />);
    fireEvent.click(screen.getByTestId("new-partner-btn"));
    await waitFor(() =>
      expect(screen.getByTestId("partner-company-name")).toBeInTheDocument(),
    );
    // Type a company name and submit
    fireEvent.change(screen.getByTestId("partner-company-name"), {
      target: { value: "Test Co" },
    });
    fireEvent.submit(
      screen.getByTestId("partner-company-name").closest("form")!,
    );
    await waitFor(() => {
      expect(
        screen.getByText(
          /something went wrong. check the details and try again/i,
        ),
      ).toBeInTheDocument();
    });
  });
});
