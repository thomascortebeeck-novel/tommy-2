/**
 * EmailTemplatesPanel unit tests (Task 10, Part A).
 *
 * Mocks useQuery / useMutation so the component never needs a real API —
 * follows the PartnersTab.test.tsx pattern. Covers: loading, error + retry,
 * empty state, list rendering with status chips, opening the editor for a
 * new (unsaved) template vs. an existing one (template key immutability),
 * and the voiceLint inline warning firing on an em dash.
 */
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, within } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";

const mockUseQuery = vi.fn();
const mockUseMutation = vi.fn();
const mockUseQueryClient = vi.fn(() => ({ invalidateQueries: vi.fn() }));
const mockNotifyCritical = vi.fn();
// Default: a known admin email, so the recipient input prefill can be
// covered without every test having to stub it. Individual tests override
// with mockUseAuth.mockReturnValueOnce({ user: null }) to cover the
// not-known fallback.
const mockUseAuth = vi.fn((): { user: { email: string } | null } => ({
  user: { email: "admin@novel.test" },
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: (opts: unknown) => mockUseQuery(opts),
  useMutation: (opts: unknown) => mockUseMutation(opts),
  useQueryClient: () => mockUseQueryClient(),
}));

vi.mock("../../../../lib/api", () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));

vi.mock("../../../../lib/notify", () => ({
  notifyCritical: (...args: unknown[]) => mockNotifyCritical(...args),
}));

vi.mock("../../../../auth/AuthContext", () => ({
  useAuth: () => mockUseAuth(),
}));

import { api } from "../../../../lib/api";
import { EmailTemplatesPanel } from "../EmailTemplatesPanel";

const mockApiPost = api.post as ReturnType<typeof vi.fn>;

const TEMPLATES = [
  {
    id: 1,
    template_key: "welcome_booking",
    channel: "email",
    kind: "transactional" as const,
    name: "Booking confirmed",
    subject_nl: "Je boeking staat vast",
    subject_en: "Your booking is confirmed",
    body_md_nl: "Tot snel!",
    body_md_en: "See you soon!",
    cta_label_nl: null,
    cta_label_en: null,
    cta_url: null,
    utm_campaign: null,
    goal: null,
    status: "active" as const,
    created_by: 1,
    created_at: "2026-06-01T10:00:00Z",
    updated_at: "2026-06-01T10:00:00Z",
  },
  {
    id: 2,
    template_key: "old_promo",
    channel: "email",
    kind: "marketing" as const,
    name: "Old promo",
    subject_nl: "Promo",
    subject_en: "Promo",
    body_md_nl: "Body",
    body_md_en: "Body",
    cta_label_nl: null,
    cta_label_en: null,
    cta_url: null,
    utm_campaign: null,
    goal: "purchase",
    status: "archived" as const,
    created_by: 1,
    created_at: "2026-01-01T10:00:00Z",
    updated_at: "2026-01-01T10:00:00Z",
  },
];

function withTemplates() {
  mockUseQuery.mockReturnValue({
    data: { templates: TEMPLATES },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  });
}

function withLoading() {
  mockUseQuery.mockReturnValue({ data: undefined, isLoading: true, isError: false, refetch: vi.fn() });
}

function withError() {
  mockUseQuery.mockReturnValue({ data: undefined, isLoading: false, isError: true, refetch: vi.fn() });
}

function withEmpty() {
  mockUseQuery.mockReturnValue({ data: { templates: [] }, isLoading: false, isError: false, refetch: vi.fn() });
}

/** Default mutation stub: mutate is a no-op that never calls onSuccess/onError. */
function stubMutation() {
  mockUseMutation.mockImplementation(() => ({ mutate: vi.fn(), isPending: false }));
}

/** Mutation stub whose `mutate()` actually invokes the mutationFn passed to
 *  useMutation, so tests can assert what a component posts. Used for the
 *  test-send recipient tests below (save-mutation stays inert since those
 *  tests never click "save"). */
function executingMutation() {
  mockUseMutation.mockImplementation((opts: { mutationFn: () => unknown }) => ({
    mutate: () => opts.mutationFn(),
    isPending: false,
  }));
}

describe("EmailTemplatesPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubMutation();
  });

  it("shows a loading skeleton while the list is fetching", () => {
    withLoading();
    renderWithProviders(<EmailTemplatesPanel />);
    expect(screen.getByRole("status", { name: /loading/i })).toBeInTheDocument();
  });

  it("shows an error state with retry when the list fails", () => {
    withError();
    renderWithProviders(<EmailTemplatesPanel />);
    expect(screen.getByRole("button", { name: /try again/i })).toBeInTheDocument();
  });

  it("calls notifyCritical when the list query errors", () => {
    withError();
    renderWithProviders(<EmailTemplatesPanel />);
    expect(mockNotifyCritical).toHaveBeenCalledWith(
      "admin/marketing-templates-fetch",
      expect.any(String),
    );
  });

  it("shows the on-voice empty state when there are no templates", () => {
    withEmpty();
    renderWithProviders(<EmailTemplatesPanel />);
    expect(screen.getByText("No templates yet. Create the first one.")).toBeInTheDocument();
  });

  it("renders the template list with status chips, archived templates hidden until Include archived is checked", () => {
    withTemplates();
    renderWithProviders(<EmailTemplatesPanel />);
    const list = screen.getByTestId("templates-list");
    expect(within(list).getByText("Booking confirmed")).toBeInTheDocument();
    expect(within(list).getByText("Active")).toBeInTheDocument();
    expect(within(list).queryByText("Old promo")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("marketing-filter-include-archived"));
    expect(within(list).getByText("Old promo")).toBeInTheDocument();
    expect(within(list).getByText("Archived")).toBeInTheDocument();
  });

  it("filter bar (§5): free-text search matches name and template_key; kind filter narrows the list", () => {
    withTemplates();
    renderWithProviders(<EmailTemplatesPanel />);

    fireEvent.change(screen.getByTestId("marketing-filter-search"), { target: { value: "welcome_booking" } });
    expect(screen.getByText("Booking confirmed")).toBeInTheDocument();
    fireEvent.change(screen.getByTestId("marketing-filter-search"), { target: { value: "" } });

    fireEvent.click(screen.getByTestId("marketing-filter-include-archived"));
    fireEvent.change(screen.getByTestId("marketing-filter-kind"), { target: { value: "marketing" } });
    expect(screen.queryByText("Booking confirmed")).not.toBeInTheDocument();
    expect(screen.getByText("Old promo")).toBeInTheDocument();
  });

  it("clicking 'New template' opens an editor with an editable template key", () => {
    withTemplates();
    renderWithProviders(<EmailTemplatesPanel />);
    fireEvent.click(screen.getByTestId("new-template-btn"));
    expect(screen.getByTestId("template-editor")).toBeInTheDocument();
    expect(screen.getByTestId("template-key-input")).not.toBeDisabled();
  });

  it("clicking an existing template opens the editor pre-filled with an immutable template key", () => {
    withTemplates();
    renderWithProviders(<EmailTemplatesPanel />);
    fireEvent.click(screen.getByTestId("edit-template-1"));
    expect(screen.getByTestId("template-editor")).toBeInTheDocument();
    const keyInput = screen.getByTestId("template-key-input") as HTMLInputElement;
    expect(keyInput.value).toBe("welcome_booking");
    expect(keyInput).toBeDisabled();
    expect(screen.getByDisplayValue("Your booking is confirmed")).toBeInTheDocument();
  });

  it("does not show the test-send button for a new (unsaved) template", () => {
    withTemplates();
    renderWithProviders(<EmailTemplatesPanel />);
    fireEvent.click(screen.getByTestId("new-template-btn"));
    expect(screen.queryByTestId("test-send-btn")).not.toBeInTheDocument();
  });

  it("does not show the test-send button for an archived template", () => {
    withTemplates();
    renderWithProviders(<EmailTemplatesPanel />);
    fireEvent.click(screen.getByTestId("marketing-filter-include-archived"));
    fireEvent.click(screen.getByTestId("edit-template-2"));
    expect(screen.queryByTestId("test-send-btn")).not.toBeInTheDocument();
  });

  it("shows the test-send button for a saved, non-archived template", () => {
    withTemplates();
    renderWithProviders(<EmailTemplatesPanel />);
    fireEvent.click(screen.getByTestId("edit-template-1"));
    expect(screen.getByTestId("test-send-btn")).toBeInTheDocument();
  });

  it("remounts the editor with the new record's data when switching templates without saving", () => {
    // Regression guard (Task 10 review — Critical): the editor element carries a
    // `key={editingTemplate.id}`. Without it, clicking template 2 while template 1's
    // editor is open reuses the same instance — fields keep showing template 1 but
    // saveMutation closes over template 2's id, so Save silently PATCHes 2 with 1's
    // content. Opening 1, then 2, must show 2's data in the immutable key field.
    withTemplates();
    renderWithProviders(<EmailTemplatesPanel />);
    fireEvent.click(screen.getByTestId("marketing-filter-include-archived"));
    fireEvent.click(screen.getByTestId("edit-template-1"));
    expect((screen.getByTestId("template-key-input") as HTMLInputElement).value).toBe("welcome_booking");
    fireEvent.click(screen.getByTestId("edit-template-2"));
    // The remount re-initialized form state from template 2 (not the stale template 1).
    expect((screen.getByTestId("template-key-input") as HTMLInputElement).value).toBe("old_promo");
    expect(screen.getByDisplayValue("Old promo")).toBeInTheDocument();
    // And the selected row carries the active-row marker.
    expect(screen.getByTestId("edit-template-2")).toHaveAttribute("aria-current", "true");
    expect(screen.getByTestId("edit-template-1")).toHaveAttribute("aria-current", "false");
  });

  it("flags an em dash in the NL subject with the voice-lint warning, non-blocking", () => {
    withTemplates();
    renderWithProviders(<EmailTemplatesPanel />);
    fireEvent.click(screen.getByTestId("new-template-btn"));
    const subjectNl = screen.getByLabelText("Subject (NL)") as HTMLInputElement;
    fireEvent.change(subjectNl, { target: { value: "Book tonight—we handle the rest" } });
    // renderWithProviders loads the real en.json, so the warning renders the
    // translated copy for the "admin.marketing.lint.dash" key, not the key itself.
    expect(screen.getByText("Try writing this without a dash.")).toBeInTheDocument();
    // Non-blocking: the field keeps the typed value and the save button stays enabled.
    expect(subjectNl.value).toBe("Book tonight—we handle the rest");
    expect(screen.getByTestId("save-template-btn")).not.toBeDisabled();
  });

  describe("test-send recipient", () => {
    it("prefills the recipient input with the admin's own email when known", () => {
      withTemplates();
      renderWithProviders(<EmailTemplatesPanel />);
      fireEvent.click(screen.getByTestId("edit-template-1"));
      const toInput = screen.getByTestId("test-send-to-input") as HTMLInputElement;
      expect(toInput.value).toBe("admin@novel.test");
    });

    it("leaves the recipient input blank with a placeholder when the admin's email is not known", () => {
      withTemplates();
      mockUseAuth.mockReturnValueOnce({ user: null });
      renderWithProviders(<EmailTemplatesPanel />);
      fireEvent.click(screen.getByTestId("edit-template-1"));
      const toInput = screen.getByTestId("test-send-to-input") as HTMLInputElement;
      expect(toInput.value).toBe("");
      expect(toInput.placeholder).not.toBe("");
    });

    it("posts test-send with `to` set to the filled-in recipient", () => {
      withTemplates();
      executingMutation();
      renderWithProviders(<EmailTemplatesPanel />);
      fireEvent.click(screen.getByTestId("edit-template-1"));
      fireEvent.change(screen.getByTestId("test-send-to-input"), {
        target: { value: "friend@example.com" },
      });
      fireEvent.click(screen.getByTestId("test-send-btn"));
      expect(mockApiPost).toHaveBeenCalledWith(
        "/admin/templates/1/test-send",
        expect.objectContaining({ to: "friend@example.com", nonce: expect.any(String) }),
      );
    });

    it("omits `to` from the test-send payload when the recipient input is empty", () => {
      withTemplates();
      mockUseAuth.mockReturnValueOnce({ user: null }); // no prefill -> input starts empty
      executingMutation();
      renderWithProviders(<EmailTemplatesPanel />);
      fireEvent.click(screen.getByTestId("edit-template-1"));
      fireEvent.click(screen.getByTestId("test-send-btn"));
      const call = mockApiPost.mock.calls.find((c: unknown[]) => c[0] === "/admin/templates/1/test-send");
      expect(call).toBeDefined();
      const body = call![1] as Record<string, unknown>;
      expect(body).not.toHaveProperty("to");
      expect(body["nonce"]).toEqual(expect.any(String));
    });

    it("surfaces the no_recipient error inline", () => {
      withTemplates();
      mockUseMutation.mockImplementation((opts: { onError?: (err: Error) => void }) => ({
        mutate: () =>
          opts.onError?.(new Error('API 400: {"error":"no_recipient","message":"No recipient."}')),
        isPending: false,
      }));
      renderWithProviders(<EmailTemplatesPanel />);
      fireEvent.click(screen.getByTestId("edit-template-1"));
      fireEvent.click(screen.getByTestId("test-send-btn"));
      expect(
        screen.getByText("No recipient email available. Enter an email address to send a test."),
      ).toBeInTheDocument();
    });
  });
});

// ─── Task 8: channel selector + push composer + channel filter ──────────────

/** Real mutation on top of the mocked api client (like AutomationsPanel's). */
function realTemplateMutations() {
  mockUseMutation.mockImplementation(
    (opts: {
      mutationFn: (v: unknown) => unknown;
      onSuccess?: (r: unknown) => void;
      onError?: (e: unknown) => void;
    }) => ({
      mutate: (variables?: unknown) => {
        Promise.resolve()
          .then(() => opts.mutationFn(variables))
          .then(
            (r) => opts.onSuccess?.(r),
            (e) => opts.onError?.(e),
          );
      },
      isPending: false,
    }),
  );
}

const PUSH_TEMPLATE = {
  id: 3,
  template_key: "welcome_push",
  channel: "push" as const,
  kind: "transactional" as const,
  name: "Push welcome",
  subject_nl: "Welkom",
  subject_en: "Welcome",
  body_md_nl: "Tot snel",
  body_md_en: "See you soon",
  cta_label_nl: null,
  cta_label_en: null,
  cta_url: "https://novel-experience.com/app",
  utm_campaign: null,
  goal: null,
  status: "active" as const,
  created_by: 1,
  created_at: "2026-06-01T10:00:00Z",
  updated_at: "2026-06-01T10:00:00Z",
};

describe("EmailTemplatesPanel — push channel + channel filter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("switching the channel to push swaps the email editor for title/body/deep-link fields", () => {
    stubMutation();
    withTemplates();
    renderWithProviders(<EmailTemplatesPanel />);
    fireEvent.click(screen.getByTestId("new-template-btn"));
    // Email default: the live-preview iframe is part of the email composer.
    expect(screen.getByTestId("preview-iframe-nl")).toBeInTheDocument();

    fireEvent.change(screen.getByTestId("template-channel-select"), { target: { value: "push" } });

    // Push: title / body / deep-link, and NO email markdown preview.
    expect(screen.getByTestId("push-title-nl-input")).toBeInTheDocument();
    expect(screen.getByTestId("push-body-nl-input")).toBeInTheDocument();
    expect(screen.getByTestId("push-deeplink-input")).toBeInTheDocument();
    expect(screen.queryByTestId("preview-iframe-nl")).not.toBeInTheDocument();
  });

  it("submitting a push template posts channel:'push' with title/body/deep-link", async () => {
    realTemplateMutations();
    withTemplates();
    renderWithProviders(<EmailTemplatesPanel />);
    fireEvent.click(screen.getByTestId("new-template-btn"));
    fireEvent.change(screen.getByTestId("template-channel-select"), { target: { value: "push" } });
    fireEvent.change(screen.getByTestId("template-key-input"), { target: { value: "welcome_push" } });
    fireEvent.change(screen.getByTestId("template-name-input"), { target: { value: "Welcome push" } });
    fireEvent.change(screen.getByTestId("push-title-nl-input"), { target: { value: "Welkom" } });
    fireEvent.change(screen.getByTestId("push-title-en-input"), { target: { value: "Welcome" } });
    fireEvent.change(screen.getByTestId("push-body-nl-input"), { target: { value: "Tot snel" } });
    fireEvent.change(screen.getByTestId("push-body-en-input"), { target: { value: "See you soon" } });
    fireEvent.change(screen.getByTestId("push-deeplink-input"), {
      target: { value: "https://novel-experience.com/app" },
    });
    fireEvent.click(screen.getByTestId("save-template-btn"));

    await vi.waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/admin/templates",
        expect.objectContaining({ channel: "push", subjectNl: "Welkom", bodyMdNl: "Tot snel", ctaUrl: "https://novel-experience.com/app" }),
      ),
    );
  });

  it("the channel filter narrows the list to the selected channel", () => {
    stubMutation();
    mockUseQuery.mockReturnValue({
      data: { templates: [TEMPLATES[0], PUSH_TEMPLATE] },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    renderWithProviders(<EmailTemplatesPanel />);
    expect(screen.getByText("Booking confirmed")).toBeInTheDocument();
    expect(screen.getByText("Push welcome")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("marketing-filter-push"));
    expect(screen.queryByText("Booking confirmed")).not.toBeInTheDocument();
    expect(screen.getByText("Push welcome")).toBeInTheDocument();
  });
});
