/**
 * BookingPage — custom-vs-theme model (2026-07-08).
 * Verifies the WhatsApp guidance panel renders as informational copy
 * (opt-in was removed: day-of WhatsApp is the core experience, always on),
 * the mode picker (custom evening vs theme night), per-slot category
 * steering with "surprise me" default, theme presets, and the browse-intent
 * prefill (pendingIntent / router state).
 */
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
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
}));

vi.mock("@tanstack/react-query", () => ({
  useMutation: () => ({
    mutate: mocks.mutate,
    isPending: false,
    isError: false,
  }),
  // Taxonomy resolves straight away; the date-rule config stays undefined.
  useQuery: (opts: { queryKey?: unknown[] }) =>
    opts.queryKey?.[0] === "booking-taxonomy" ? { data: TAXONOMY } : { data: undefined },
}));

vi.mock("../../lib/api", () => ({
  api: { post: vi.fn(), get: mocks.apiGet },
}));

import { BookingPage } from "../BookingPage";

function renderPage() {
  return renderWithProviders(<BookingPage />, { lang: "en" });
}

function submittedPayload(): Record<string, unknown> {
  expect(mocks.mutate).toHaveBeenCalledTimes(1);
  return mocks.mutate.mock.calls[0]![0] as Record<string, unknown>;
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

  it("switching to theme mode shows the preset list", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByTestId("booking-mode-theme"));
    expect(screen.getByTestId("theme-presets")).toBeInTheDocument();
    expect(screen.getAllByTestId("theme-preset-card")).toHaveLength(2);
    expect(screen.getByText("Artist's Evening")).toBeInTheDocument();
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
    expect(screen.getByTestId("slot-category")).toHaveValue("");
  });

  it("category options follow the slot kind (activity categories vs food types)", async () => {
    const user = userEvent.setup();
    renderPage();
    expect(screen.getByRole("option", { name: "Adventure" })).toBeInTheDocument();
    await user.click(screen.getByTestId("slot-kind-restaurant"));
    expect(screen.getByRole("option", { name: "Italian" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Adventure" })).toBeNull();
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
  });

  it("a picked category rides into chosenCategory", async () => {
    const user = userEvent.setup();
    const { i18n } = renderPage();
    await user.selectOptions(screen.getByTestId("slot-category"), "adventure");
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
    expect(screen.getByTestId("slot-category")).toHaveValue("adventure");
  });

  it("a food-type intent seeds one RESTAURANT slot with that cuisine", () => {
    setPendingIntent({ kind: "food_type", value: "italian" });
    renderPage();
    expect(screen.getAllByTestId("slot-card")).toHaveLength(1);
    expect(screen.getByTestId("slot-kind-restaurant")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("slot-category")).toHaveValue("italian");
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

// ── Live "Your evening" preview (mirror of the picks) ────────────────────────

describe("BookingPage — mystery timeline mirrors the picks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("keeps both stops sealed while every slot is 'surprise me'", () => {
    renderPage();
    const timeline = screen.getByTestId("mystery-timeline");
    expect(timeline).toHaveTextContent("Still a surprise");
    expect(timeline).not.toHaveTextContent("Adventure");
  });

  it("un-blurs a stop with the picked category label (custom mode)", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.selectOptions(screen.getByTestId("slot-category"), "adventure");
    const timeline = screen.getByTestId("mystery-timeline");
    expect(timeline).toHaveTextContent("Adventure");
  });

  it("shows the preset name on both stops once a theme is picked", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByTestId("booking-mode-theme"));
    await user.click(
      screen.getAllByTestId("theme-preset-card").find((c) => c.getAttribute("data-theme-id") === "1")!
    );
    const timeline = screen.getByTestId("mystery-timeline");
    expect(timeline.textContent?.match(/Artist's Evening/g)?.length).toBe(2);
  });
});
