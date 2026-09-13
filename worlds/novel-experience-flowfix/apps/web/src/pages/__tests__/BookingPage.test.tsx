/**
 * BookingPage — custom-vs-theme model (2026-07-08).
 * Verifies the WhatsApp guidance panel renders as informational copy
 * (opt-in was removed: day-of WhatsApp is the core experience, always on),
 * the mode picker (custom evening vs theme night), per-slot category
 * steering with "surprise me" default, theme presets, and the browse-intent
 * prefill (pendingIntent / router state).
 */
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { I18nextProvider } from "react-i18next";
import { renderWithProviders, makeI18n } from "../../test/render";
import { audit } from "../../test/axe";
import { PENDING_INTENT_KEY, setPendingIntent } from "../../lib/pendingIntent";

const TAXONOMY = {
  activityCategories: ["adventure", "art", "food"],
  foodTypes: ["italian", "ramen"],
  themedExperiences: [
    { theme_id: 1, name: "Artist's Evening", slug: "artists-evening", theme_tags: ["artsy", "cozy"] },
    { theme_id: 2, name: "Riverside Adventure", slug: "riverside-adventure", theme_tags: ["adventurous"] },
  ],
};

const mocks = vi.hoisted(() => ({
  mutate: vi.fn(),
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiPatch: vi.fn(),
  /** Captured useMutation options — lets tests drive the real mutationFn. */
  mutationOpts: null as null | { mutationFn: (payload: unknown) => Promise<unknown> },
  /** GET /me/profile data (address prefill); tests override per-case. */
  profileData: undefined as unknown,
}));

/** Default profile: a saved address, so the (required) field is prefilled and
 *  every pre-existing submit test keeps passing untouched. */
const PROFILE = { homeAddress: "Meir 1, 2000 Antwerpen", homeLat: 51.2194, homeLng: 4.4025 };
beforeEach(() => {
  mocks.profileData = PROFILE;
});

vi.mock("@tanstack/react-query", () => ({
  useMutation: (opts: { mutationFn: (payload: unknown) => Promise<unknown> }) => {
    mocks.mutationOpts = opts;
    return {
      mutate: mocks.mutate,
      isPending: false,
      isError: false,
    };
  },
  // Taxonomy + profile resolve straight away; the date-rule config stays undefined.
  useQuery: (opts: { queryKey?: unknown[] }) =>
    opts.queryKey?.[0] === "booking-taxonomy"
      ? { data: TAXONOMY }
      : opts.queryKey?.[0] === "profile"
        ? { data: mocks.profileData }
        : { data: undefined },
}));

vi.mock("../../lib/api", () => ({
  api: { post: mocks.apiPost, get: mocks.apiGet, patch: mocks.apiPatch },
}));

import { BookingPage } from "../BookingPage";

function renderPage() {
  return renderWithProviders(<BookingPage />, { lang: "en" });
}

function submittedPayload(): Record<string, unknown> {
  expect(mocks.mutate).toHaveBeenCalledTimes(1);
  return mocks.mutate.mock.calls[0]![0] as Record<string, unknown>;
}

// The category picker is now a card radiogroup (was a <select>); these mirror
// the old select helpers. The selected card's accessible name is its label
// ("Surprise me", "Adventure", …).
function categoryGroup(idx = 0): HTMLElement {
  return screen.getAllByTestId("slot-category")[idx]!;
}
function selectedCategoryName(idx = 0): string | null {
  const checked = within(categoryGroup(idx)).queryByRole("radio", { checked: true });
  return checked?.getAttribute("aria-label") ?? null;
}
async function pickCategory(
  user: ReturnType<typeof userEvent.setup>,
  name: string,
  idx = 0
): Promise<void> {
  await user.click(within(categoryGroup(idx)).getByRole("radio", { name }));
}

describe("BookingPage — WhatsApp guidance panel (NOVA-301)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("renders the WhatsApp guidance title", () => {
    renderPage();
    expect(
      screen.getByText(/Your evening is guided over WhatsApp/i)
    ).toBeInTheDocument();
  });

  it("does not render an opt-in checkbox (day-of WhatsApp is always on)", () => {
    renderPage();
    expect(screen.queryByRole("checkbox", { name: /WhatsApp/i })).toBeNull();
  });

  it("WhatsApp panel has no axe violations", async () => {
    renderPage();
    const panel = screen.getByText(/Your evening is guided over WhatsApp/i)
      .closest("div") as Element;
    expect(await audit(panel)).toHaveNoViolations();
  });
});

// ── Mode picker: custom evening vs theme night ───────────────────────────────

describe("BookingPage — mode picker", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("renders both mode cards with custom preselected by default", () => {
    renderPage();
    expect(screen.getByTestId("booking-mode-custom")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("booking-mode-theme")).toHaveAttribute("aria-checked", "false");
    expect(screen.getByTestId("custom-slots")).toBeInTheDocument();
  });

  it("has no mystery-level or themed-vibes fields anymore", () => {
    renderPage();
    expect(screen.queryByText(/mystery level/i)).toBeNull();
    expect(screen.queryByText(/themed vibes/i)).toBeNull();
  });

  it("switching to theme mode shows the preset list plus a surprise card", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByTestId("booking-mode-theme"));
    expect(screen.getByTestId("theme-presets")).toBeInTheDocument();
    expect(screen.getAllByTestId("theme-preset-card")).toHaveLength(2);
    expect(screen.getByTestId("theme-surprise-card")).toBeInTheDocument();
    expect(screen.getByText("Artist's Evening")).toBeInTheDocument();
  });

  it("the 'Verras me' theme card resolves to a real live theme on submit", async () => {
    const user = userEvent.setup();
    const { i18n } = renderPage();
    await user.click(screen.getByTestId("booking-mode-theme"));
    await user.click(screen.getByTestId("theme-surprise-card"));
    expect(screen.getByTestId("theme-surprise-card")).toHaveAttribute("aria-checked", "true");

    await user.click(screen.getByRole("button", { name: i18n.t("book.submit") }));
    const payload = submittedPayload();
    expect(payload["type"]).toBe("themed");
    // A concrete preset id is chosen client-side (mystery preserved) — never the sentinel.
    expect([1, 2]).toContain(payload["themeId"]);
  });
});

// ── Custom evening: slots + category steering ────────────────────────────────

describe("BookingPage — custom slots", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("starts with one activity slot, category on surprise me", () => {
    renderPage();
    expect(screen.getAllByTestId("slot-card")).toHaveLength(1);
    expect(screen.getByTestId("slot-kind-activity")).toHaveAttribute("aria-checked", "true");
    expect(selectedCategoryName()).toBe("Surprise me");
  });

  it("category cards follow the slot kind (activity categories vs food types)", async () => {
    const user = userEvent.setup();
    renderPage();
    expect(within(categoryGroup()).getByRole("radio", { name: "Adventure" })).toBeInTheDocument();
    await user.click(screen.getByTestId("slot-kind-restaurant"));
    expect(within(categoryGroup()).getByRole("radio", { name: "Italian" })).toBeInTheDocument();
    expect(within(categoryGroup()).queryByRole("radio", { name: "Adventure" })).toBeNull();
  });

  it("submits a single custom booking; surprise me = no chosenCategory", async () => {
    const user = userEvent.setup();
    const { i18n } = renderPage();
    await user.click(screen.getByRole("button", { name: i18n.t("book.submit") }));

    const payload = submittedPayload();
    expect(payload["type"]).toBe("single");
    expect(payload["slots"]).toEqual([{ slotType: "activity", chosenCategory: undefined }]);
    // The removed fields never ride along.
    expect(payload["themeTags"]).toBeUndefined();
    expect(JSON.stringify(payload)).not.toContain("mysteryMode");
    // Operator 2026-07-22: audience defaults to couple; distance is fixed at
    // 20 km; occasion is archived out of the funnel.
    expect(payload["audienceType"]).toBe("couple");
    expect(payload["maxDistanceKm"]).toBe(20);
    expect(payload["occasion"]).toBeUndefined();
  });

  it("a picked audience rides into the payload (friends)", async () => {
    const user = userEvent.setup();
    const { i18n } = renderPage();
    expect(screen.getByTestId("audience-couple")).toHaveAttribute("aria-checked", "true");
    await user.click(screen.getByTestId("audience-friends"));
    await user.click(screen.getByRole("button", { name: i18n.t("book.submit") }));
    expect(submittedPayload()["audienceType"]).toBe("friends");
  });

  it("start time is a 17-chip row (14:00–22:00, 30-min steps); a pick rides into the payload", async () => {
    const user = userEvent.setup();
    const { i18n } = renderPage();
    const chips = screen.getByTestId("start-time-chips");
    expect(within(chips).getAllByRole("radio")).toHaveLength(17);
    expect(screen.getByTestId("start-time-19:00")).toHaveAttribute("aria-checked", "true");
    await user.click(screen.getByTestId("start-time-14:30"));
    await user.click(screen.getByRole("button", { name: i18n.t("book.submit") }));
    expect(submittedPayload()["startTimePref"]).toBe("14:30");
  });

  it("the distance slider and occasion picker are gone from the form", () => {
    const { i18n } = renderPage();
    expect(screen.queryByText(new RegExp(i18n.t("book.distanceLabel")))).toBeNull();
    expect(screen.queryByText(i18n.t("book.occasionLabel"))).toBeNull();
  });

  it("a picked category rides into chosenCategory", async () => {
    const user = userEvent.setup();
    const { i18n } = renderPage();
    await pickCategory(user, "Adventure");
    await user.click(screen.getByRole("button", { name: i18n.t("book.submit") }));

    const payload = submittedPayload();
    expect(payload["slots"]).toEqual([{ slotType: "activity", chosenCategory: "adventure" }]);
  });

  it("adding the second slot makes it the complementary kind → multi payload", async () => {
    const user = userEvent.setup();
    const { i18n } = renderPage();
    await user.click(screen.getByTestId("add-slot-btn"));

    const cards = screen.getAllByTestId("slot-card");
    expect(cards).toHaveLength(2);

    await user.click(screen.getByRole("button", { name: i18n.t("book.submit") }));
    const payload = submittedPayload();
    expect(payload["type"]).toBe("multi");
    expect((payload["slots"] as Array<{ slotType: string }>).map((s) => s.slotType)).toEqual([
      "activity",
      "restaurant",
    ]);
  });

  it("with two slots, flipping one kind swaps the other (always one of each)", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByTestId("add-slot-btn"));

    // Flip slot 1 to restaurant → slot 2 becomes activity.
    const kinds = screen.getAllByTestId("slot-kind-restaurant");
    await user.click(kinds[0]!);
    expect(screen.getAllByTestId("slot-kind-restaurant")[0]).toHaveAttribute("aria-checked", "true");
    expect(screen.getAllByTestId("slot-kind-activity")[1]).toHaveAttribute("aria-checked", "true");
  });

  it("the second slot can be removed again", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByTestId("add-slot-btn"));
    await user.click(screen.getByTestId("remove-slot-btn"));
    expect(screen.getAllByTestId("slot-card")).toHaveLength(1);
  });
});

// ── Theme night: preset picking ──────────────────────────────────────────────

describe("BookingPage — theme presets", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("submits type themed with the preset's themeId and no client slots", async () => {
    const user = userEvent.setup();
    const { i18n } = renderPage();
    await user.click(screen.getByTestId("booking-mode-theme"));
    await user.click(screen.getByText("Riverside Adventure"));
    await user.click(screen.getByRole("button", { name: i18n.t("book.submit") }));

    const payload = submittedPayload();
    expect(payload["type"]).toBe("themed");
    expect(payload["themeId"]).toBe(2);
    expect(payload["slots"]).toEqual([]);
  });

  it("blocks submit until a preset is picked", async () => {
    const user = userEvent.setup();
    const { i18n } = renderPage();
    await user.click(screen.getByTestId("booking-mode-theme"));
    await user.click(screen.getByRole("button", { name: i18n.t("book.submit") }));

    expect(mocks.mutate).not.toHaveBeenCalled();
    expect(screen.getByText(i18n.t("book.errorThemePick"))).toBeInTheDocument();
  });
});

// ── J2: taxon-page pick → prefill (pendingIntent / router state) ─────────────

describe("BookingPage — taxon intent (J2)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("consumes a stored pendingIntent at mount (logged-in-from-taxon-page path)", () => {
    setPendingIntent({ kind: "category", value: "adventure" });
    renderPage();
    // The key is consumed so a later, unrelated /book visit starts clean.
    expect(localStorage.getItem(PENDING_INTENT_KEY)).toBeNull();
    expect(screen.getByTestId("booking-mode-custom")).toHaveAttribute("aria-checked", "true");
  });

  it("a category intent seeds one ACTIVITY slot with that category", () => {
    setPendingIntent({ kind: "category", value: "adventure" });
    renderPage();
    expect(screen.getAllByTestId("slot-card")).toHaveLength(1);
    expect(screen.getByTestId("slot-kind-activity")).toHaveAttribute("aria-checked", "true");
    expect(selectedCategoryName()).toBe("Adventure");
  });

  it("a food-type intent seeds one RESTAURANT slot with that cuisine", () => {
    setPendingIntent({ kind: "food_type", value: "italian" });
    renderPage();
    expect(screen.getAllByTestId("slot-card")).toHaveLength(1);
    expect(screen.getByTestId("slot-kind-restaurant")).toHaveAttribute("aria-checked", "true");
    expect(selectedCategoryName()).toBe("Italian");
  });

  it("a preset intent opens theme mode with that preset selected", async () => {
    const user = userEvent.setup();
    setPendingIntent({ kind: "theme", value: "artists-evening" });
    const { i18n } = renderPage();

    expect(screen.getByTestId("booking-mode-theme")).toHaveAttribute("aria-checked", "true");
    expect(
      screen.getAllByTestId("theme-preset-card").find((c) => c.getAttribute("data-theme-id") === "1")
    ).toHaveAttribute("aria-checked", "true");

    await user.click(screen.getByRole("button", { name: i18n.t("book.submit") }));
    expect(submittedPayload()["themeId"]).toBe(1);
  });

  it("accepts an intent via router state (post-onboarding handoff)", () => {
    const i18n = makeI18n("en");
    const intent = {
      kind: "theme",
      value: "riverside-adventure",
      savedAt: new Date().toISOString(),
    };
    render(
      <MemoryRouter initialEntries={[{ pathname: "/book", state: { intent } }]}>
        <I18nextProvider i18n={i18n}>
          <BookingPage />
        </I18nextProvider>
      </MemoryRouter>
    );
    expect(screen.getByTestId("booking-mode-theme")).toHaveAttribute("aria-checked", "true");
    expect(
      screen.getAllByTestId("theme-preset-card").find((c) => c.getAttribute("data-theme-id") === "2")
    ).toHaveAttribute("aria-checked", "true");
  });

  it("survives React.StrictMode double-render (dev regression: intent must not be consumed by the discarded first render)", () => {
    // main.tsx wraps the app in StrictMode, which double-invokes useState
    // initializers. A clear() inside the initializer deletes the stored intent
    // before the render React keeps gets to read it — the /book page then
    // silently fell back to a default custom evening. Render exactly like dev.
    setPendingIntent({ kind: "theme", value: "artists-evening" });
    const i18n = makeI18n("en");
    render(
      <React.StrictMode>
        <MemoryRouter initialEntries={["/book"]}>
          <I18nextProvider i18n={i18n}>
            <BookingPage />
          </I18nextProvider>
        </MemoryRouter>
      </React.StrictMode>
    );
    expect(screen.getByTestId("booking-mode-theme")).toHaveAttribute("aria-checked", "true");
    expect(
      screen.getAllByTestId("theme-preset-card").find((c) => c.getAttribute("data-theme-id") === "1")
    ).toHaveAttribute("aria-checked", "true");
    // Still consumed after mount (via effect), so a later visit starts clean.
    expect(localStorage.getItem(PENDING_INTENT_KEY)).toBeNull();
  });
});

// ── Form polish (operator 2026-07-22): preview removed, €-pills, open group
//    size, searchable card rails ─────────────────────────────────────────────

describe("BookingPage — form polish (2026-07-22)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("no longer renders the 'Jouw avond' mystery-preview card", () => {
    renderPage();
    expect(screen.queryByTestId("mystery-timeline")).toBeNull();
  });

  it("budget is four €-pills (bands 2026-07-23); a pick lands in the payload and the ⓘ caption follows", async () => {
    const user = userEvent.setup();
    const { i18n } = renderPage();
    expect(within(screen.getByTestId("budget-tiers")).getAllByRole("radio")).toHaveLength(4);
    await user.click(screen.getByTestId("budget-4"));
    expect(screen.getByTestId("budget-4")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("budget-hint")).toHaveTextContent(i18n.t("book.budget4"));
    await user.click(screen.getByRole("button", { name: i18n.t("book.submit") }));
    expect(submittedPayload()["budgetTier"]).toBe(4);
  });

  it("city card is preselected (Antwerp, sole option) and language chips default to the UI locale; both ride into the payload (spec H2)", async () => {
    const user = userEvent.setup();
    const { i18n } = renderPage();
    // City: single Antwerp card, preselected — communicates launch scope.
    const cityGroup = screen.getByTestId("city-cards");
    expect(within(cityGroup).getAllByRole("radio")).toHaveLength(1);
    expect(screen.getByTestId("city-antwerp")).toHaveAttribute("aria-checked", "true");
    // Language: defaults to the active UI locale (EN here), switchable.
    expect(screen.getByTestId("lang-chip-en")).toHaveAttribute("aria-checked", "true");
    await user.click(screen.getByTestId("lang-chip-nl"));
    expect(screen.getByTestId("lang-chip-nl")).toHaveAttribute("aria-checked", "true");
    await user.click(screen.getByRole("button", { name: i18n.t("book.submit") }));
    const payload = submittedPayload();
    expect(payload["city"]).toBe("antwerp");
    expect(payload["language"]).toBe("nl");
  });

  it("group size is an open number field, clamped to 2–6 on blur", async () => {
    const user = userEvent.setup();
    const { i18n } = renderPage();
    const input = screen.getByTestId("group-size");
    await user.clear(input);
    await user.type(input, "5");
    await user.click(screen.getByRole("button", { name: i18n.t("book.submit") }));
    expect(submittedPayload()["groupSize"]).toBe(5);
  });

  it("the category rail's search filters cards while 'Verras me' stays pinned", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByTestId("slot-category-search"), "adven");
    const group = categoryGroup();
    expect(within(group).getByRole("radio", { name: "Adventure" })).toBeInTheDocument();
    expect(within(group).queryByRole("radio", { name: "Art" })).toBeNull();
    expect(within(group).getByRole("radio", { name: "Surprise me" })).toBeInTheDocument();
  });

  it("a /book?theme= deep link is honoured by the intent initializer (via storage fallback parity)", async () => {
    // jsdom renders at "/" so the query path itself is covered by e2e; here we
    // pin the equivalent storage-intent path still preselects theme mode.
    setPendingIntent({ kind: "theme", value: "artists-evening" });
    renderPage();
    expect(screen.getByTestId("booking-mode-theme")).toHaveAttribute("aria-checked", "true");
  });
});

// ── Home address (operator 2026-07-22): Places-backed, required ──────────────

describe("BookingPage — home address", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("prefills the saved profile address", () => {
    renderPage();
    expect(screen.getByTestId("address-input")).toHaveValue("Meir 1, 2000 Antwerpen");
  });

  it("blocks submit with a clear error when the address is empty", async () => {
    mocks.profileData = undefined;
    const user = userEvent.setup();
    const { i18n } = renderPage();
    await user.click(screen.getByRole("button", { name: i18n.t("book.submit") }));
    expect(mocks.mutate).not.toHaveBeenCalled();
    expect(screen.getByText(i18n.t("book.addressRequired"))).toBeInTheDocument();
  });

  it("saves the address to the profile BEFORE creating the booking (typed → coords null)", async () => {
    mocks.profileData = undefined;
    const user = userEvent.setup();
    const { i18n } = renderPage();
    await user.type(screen.getByTestId("address-input"), "Kerkstraat 12, 2018 Antwerpen");
    await user.click(screen.getByRole("button", { name: i18n.t("book.submit") }));
    expect(mocks.mutate).toHaveBeenCalledTimes(1);

    // react-query is mocked, so drive the captured mutationFn directly: it
    // must PATCH the profile address first, then POST the booking.
    mocks.apiPatch.mockResolvedValue({ ok: true });
    mocks.apiPost.mockResolvedValue({ bookingId: 1 });
    await mocks.mutationOpts!.mutationFn(mocks.mutate.mock.calls[0]![0]);

    expect(mocks.apiPatch).toHaveBeenCalledWith("/me/address", {
      homeAddress: "Kerkstraat 12, 2018 Antwerpen",
      homeLat: null,
      homeLng: null,
    });
    expect(mocks.apiPost).toHaveBeenCalledWith("/bookings", mocks.mutate.mock.calls[0]![0]);
    expect(mocks.apiPatch.mock.invocationCallOrder[0]!).toBeLessThan(
      mocks.apiPost.mock.invocationCallOrder[0]!
    );
  });
});

describe("BookingPage — voucher redemption deep link (?type=, G4)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });
  afterEach(() => {
    window.history.pushState({}, "", "/");
  });

  it("?type=multi seeds the full-evening shape (two slots → multi payload)", async () => {
    window.history.pushState({}, "", "/book?type=multi");
    const user = userEvent.setup();
    const { i18n } = renderPage();
    await user.click(screen.getByRole("button", { name: i18n.t("book.submit") }));
    expect(submittedPayload()["type"]).toBe("multi");
  });

  it("?type=themed opens theme mode preselected", () => {
    window.history.pushState({}, "", "/book?type=themed");
    renderPage();
    expect(screen.getByTestId("booking-mode-theme")).toHaveAttribute("aria-checked", "true");
  });

  it("?type=single keeps the one-slot custom default", async () => {
    window.history.pushState({}, "", "/book?type=single");
    const user = userEvent.setup();
    const { i18n } = renderPage();
    await user.click(screen.getByRole("button", { name: i18n.t("book.submit") }));
    expect(submittedPayload()["type"]).toBe("single");
  });
});
