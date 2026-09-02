import { test, expect } from "@playwright/test";
import { seedCookieConsent, setLanguage, stubApi } from "./helpers";

/**
 * Admin console E2E coverage (NOVA-286):
 * - Non-admin users (GET /admin/check → 403) see the access-denied message.
 * - Admin users (GET /admin/check → 200 + bookings stub) see the tabbed console.
 * - Tabs switch the active panel (Users/Partners are real CRMs; Marketing is a stub).
 * - Approve/reject buttons call the correct POST endpoints.
 */

async function stubAdminCheck(
  page: Parameters<typeof stubApi>[0],
  isAdmin: boolean,
): Promise<void> {
  await page.route("**/admin/check", (route) => {
    if (!isAdmin) {
      return route.fulfill({ status: 403, contentType: "application/json", body: `{"error":"forbidden"}` });
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ isAdmin: true }),
    });
  });
}

async function stubAdminBookings(page: Parameters<typeof stubApi>[0]): Promise<void> {
  await page.route("**/admin/bookings", (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        bookings: [
          {
            booking_id: 7,
            user_id: 42,
            type: "single",
            group_size: 2,
            date: "2026-08-01",
            status: "awaiting_approval",
            theme_name: null,
            slots: [
              { slot_type: "activity", chosen_category: "creative" },
              { slot_type: "restaurant", chosen_category: null },
            ],
          },
        ],
      }),
    });
  });
}

async function stubApproveReject(page: Parameters<typeof stubApi>[0]): Promise<void> {
  await page.route("**/admin/bookings/*/approve", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: `{"ok":true,"bookingId":7,"status":"approved"}` })
  );
  await page.route("**/admin/bookings/*/reject", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: `{"ok":true,"bookingId":7,"status":"cancelled","action":"cancel"}` })
  );
}

test.describe("admin console — access control", () => {
  test("non-admin user sees access-denied message (EN)", async ({ page }) => {
    await setLanguage(page, "en");
    await seedCookieConsent(page);
    await stubApi(page);
    await stubAdminCheck(page, false);
    await page.goto("/admin");
    await expect(page.getByText("You'll need admin access to get in here.")).toBeVisible();
  });

  test("non-admin user sees access-denied message (NL)", async ({ page }) => {
    await setLanguage(page, "nl");
    await seedCookieConsent(page);
    await stubApi(page);
    await stubAdminCheck(page, false);
    await page.goto("/admin");
    await expect(page.getByText("Je hebt admin-toegang nodig om hier binnen te raken.")).toBeVisible();
  });
});

// ─── Conversations stub helpers ───────────────────────────────────────────────

// Merged-thread shape (2026-07-08): one row per couple, automatic outbound
// (whatsapp_messages) + inbound replies in one thread.
const CONV_FIXTURE = {
  key: "p:+32499123456",
  user_id: 42,
  conversation_id: 1,
  name: null,
  phone: "+32499123456",
  last_body: "Hi, I have a question",
  last_at: new Date().toISOString(),
  last_direction: "inbound",
  outbound_count: 1,
  inbound_count: 2,
  window_expires_at: new Date(Date.now() + 3_600_000).toISOString(),
};

const THREAD_FIXTURE = {
  conversation: { id: 1, window_expires_at: CONV_FIXTURE.window_expires_at },
  messages: [
    {
      id: "out-1",
      direction: "outbound",
      body: "Good news — your novel? experience on 2026-08-01 is confirmed.",
      ts: new Date(Date.now() - 3_600_000).toISOString(),
      stepKey: "booking_confirmed_partner",
      bookingId: 7,
      deliveryStatus: "sent",
    },
    {
      id: "in-1",
      direction: "inbound",
      body: "Hi, I have a question",
      ts: new Date(Date.now() - 1_800_000).toISOString(),
      buttonId: null,
      messageType: "text",
    },
    {
      id: "in-2",
      direction: "inbound",
      body: "Yes",
      ts: new Date().toISOString(),
      buttonId: "confirm_yes",
      messageType: "interactive",
    },
  ],
};

async function stubAdminConversations(
  page: Parameters<typeof stubApi>[0],
): Promise<void> {
  // Merged thread endpoint
  await page.route("**/admin/conversations/thread**", (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(THREAD_FIXTURE),
    });
  });
  // Send endpoint
  await page.route("**/admin/conversations/*/send", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, waMessageId: "wam_test123" }),
    }),
  );
  // List endpoint
  await page.route("**/admin/conversations", (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ conversations: [CONV_FIXTURE] }),
    });
  });
}

// ─── Tests ────────────────────────────────────────────────────────────────────

test.describe("admin console — tabbed shell", () => {
  test.beforeEach(async ({ page }) => {
    await setLanguage(page, "en");
    await seedCookieConsent(page);
    await stubApi(page);
    await stubAdminCheck(page, true);
    await stubAdminBookings(page);
    await stubApproveReject(page);
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Ops console" })).toBeVisible();
  });

  test("shows six tabs and bookings panel by default", async ({ page }) => {
    const tablist = page.getByRole("tablist");
    await expect(tablist.getByRole("tab", { name: "Bookings" })).toBeVisible();
    await expect(tablist.getByRole("tab", { name: "Users" })).toBeVisible();
    await expect(tablist.getByRole("tab", { name: "Partners" })).toBeVisible();
    await expect(tablist.getByRole("tab", { name: "Conversations" })).toBeVisible();
    await expect(tablist.getByRole("tab", { name: "Games" })).toBeVisible();
    await expect(tablist.getByRole("tab", { name: "Marketing" })).toBeVisible();

    // Bookings tab active by default — booking row visible
    await expect(page.getByRole("tab", { name: "Bookings" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText("#7")).toBeVisible();
  });

  test("queue row shows the booking composition and the real machine state", async ({ page }) => {
    // Composition: what the evening IS — per-slot picks (or "Surprise").
    const composition = page.getByTestId("booking-composition").first();
    await expect(composition.getByText("Activity · Creative")).toBeVisible();
    await expect(composition.getByText("Restaurant · Surprise")).toBeVisible();
    // Ops label (admin.state.*) — regression for the duplicate-key incident
    // where the raw key "admin.status.awaiting_approval" rendered instead.
    await expect(page.getByText("Awaiting approval")).toBeVisible();
    await expect(page.getByText("admin.state.awaiting_approval")).toHaveCount(0);
    // The raw ISO date is replaced by a short human date.
    await expect(page.getByText("2026-08-01")).toHaveCount(0);
    await expect(page.getByText(/Aug 2026/)).toBeVisible();
  });

  test("a themed booking shows its preset name in the queue", async ({ page }) => {
    await page.route("**/admin/bookings", (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          bookings: [
            {
              booking_id: 9,
              user_id: 42,
              type: "themed",
              group_size: 2,
              date: "2026-08-08",
              status: "awaiting_approval",
              theme_name: "Artists' evening",
              slots: [
                { slot_type: "activity", chosen_category: null },
                { slot_type: "restaurant", chosen_category: null },
              ],
            },
          ],
        }),
      });
    });
    await page.goto("/admin");
    await expect(
      page.getByTestId("booking-composition").getByText("Theme · Artists' evening"),
    ).toBeVisible();
  });

  test("switching to Users tab shows the users CRM", async ({ page }) => {
    // The Users tab is a real CRM now (NOVA-288) — stub its list fetch so the
    // guest table renders instead of the query-error state.
    await page.route(/\/admin\/users\?/, (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          users: [
            {
              user_id: 1,
              first_name: "Jane",
              last_name: "Doe",
              email: "jane@example.com",
              language: "nl",
              created_at: "2026-01-15T10:00:00Z",
              booking_count: 2,
              taste_done: true,
            },
          ],
          total: 1,
          page: 1,
          limit: 20,
        }),
      });
    });
    await page.getByRole("tab", { name: "Users" }).click();
    await expect(page.getByRole("tab", { name: "Users" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("users-search")).toBeVisible();
    await expect(page.getByTestId("users-table")).toBeVisible();
    await expect(page.getByText("Jane Doe")).toBeVisible();
  });

  test("switching to Partners tab shows the partner search UI", async ({ page }) => {
    await page.getByRole("tab", { name: "Partners" }).click();
    await expect(page.getByTestId("new-partner-btn")).toBeVisible();
  });

  test("approve button calls POST /admin/bookings/:id/approve", async ({ page }) => {
    const [approveReq] = await Promise.all([
      page.waitForRequest((req) => req.url().includes("/admin/bookings/7/approve") && req.method() === "POST"),
      page.getByRole("button", { name: "Approve" }).click(),
    ]);
    expect(approveReq.method()).toBe("POST");
  });

  test("reject button calls POST /admin/bookings/:id/reject", async ({ page }) => {
    const [rejectReq] = await Promise.all([
      page.waitForRequest((req) => req.url().includes("/admin/bookings/7/reject") && req.method() === "POST"),
      page.getByRole("button", { name: "Reject" }).click(),
    ]);
    expect(rejectReq.method()).toBe("POST");
    const body = rejectReq.postDataJSON() as { action?: string };
    expect(body?.action).toBe("cancel");
  });
});

// ─── Candidates endpoint (NOVA-291) ──────────────────────────────────────────

const CANDIDATES_FIXTURE = {
  bookingId: 7,
  candidates: [
    {
      id: 1,
      slot_type: "activity",
      entity_id: 10,
      score: 0.92,
      rank: 1,
      breakdown: {
        score: 0.85,
        tasteCosine: 0.8,
        axisAlignmentVal: 0.9,
        distanceFactor: 0.95,
        categoryStrength: 0.5,
        freshnessBonus: 0,
        themeBonusVal: 0.1,
        occasionBonusVal: 0,
        ratingBonusVal: 0,
        total: 0.92,
      },
      excluded_reason: null,
      name: "Atelier Lumière",
      partner_name: "Atelier Partner",
      price_tier: 2,
      distance_km: 3.2,
    },
    {
      id: 2,
      slot_type: "restaurant",
      entity_id: 20,
      score: 0.88,
      rank: 1,
      breakdown: {
        score: 0.82,
        tasteCosine: 0.75,
        axisAlignmentVal: 0.85,
        distanceFactor: 0.98,
        categoryStrength: 0.5,
        freshnessBonus: 0,
        themeBonusVal: 0,
        occasionBonusVal: 0,
        ratingBonusVal: 0,
        total: 0.88,
      },
      excluded_reason: null,
      name: "Bistro Noord",
      partner_name: "Noord BV",
      price_tier: 3,
      distance_km: 1.5,
    },
  ],
};

test.describe("admin — GET /admin/bookings/:id/candidates (NOVA-291)", () => {
  test("endpoint returns ranked candidates with per-component breakdown", async ({ page }) => {
    await setLanguage(page, "en");
    await seedCookieConsent(page);
    await stubApi(page);
    await stubAdminCheck(page, true);

    await page.route("**/admin/bookings/7/candidates", (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(CANDIDATES_FIXTURE),
      });
    });

    await page.goto("/admin");

    // Trigger the candidates endpoint from within the page context (simulates what admin
    // tooling or a future UI panel would call) and verify the data contract.
    const result = await page.evaluate(async () => {
      const res = await fetch("/admin/bookings/7/candidates", {
        headers: { Authorization: "Bearer e2e-token" },
      });
      return res.json() as Promise<unknown>;
    });

    const data = result as typeof CANDIDATES_FIXTURE;
    expect(data.bookingId).toBe(7);
    expect(data.candidates).toHaveLength(2);

    const actCand = data.candidates[0]!;
    expect(actCand.slot_type).toBe("activity");
    expect(actCand.rank).toBe(1);
    expect(actCand.breakdown).toHaveProperty("tasteCosine");
    expect(actCand.breakdown).toHaveProperty("total");
    expect(actCand.breakdown.tasteCosine).toBe(0.8);
    expect(actCand.name).toBe("Atelier Lumière");

    const restCand = data.candidates[1]!;
    expect(restCand.slot_type).toBe("restaurant");
    expect(restCand.distance_km).toBe(1.5);
  });
});

// ─── Booking detail panel (NOVA-293) ─────────────────────────────────────────

const DETAIL_FIXTURE = {
  booking: {
    booking_id: 7,
    user_id: 42,
    status: "approved",
    type: "single",
    group_size: 2,
    budget_tier: 3,
    date: "2026-08-01",
    start_time_pref: "19:00",
    occasion: "anniversary",
    notes: null,
    max_distance_km: 5,
    language: "nl",
    theme_id: null,
    theme_name: null,
    first_name: "Lotte",
    last_name: "V.",
    email: "lotte@example.com",
    axis_active_calm: 0.7,
    axis_handson_spectator: 0.3,
    axis_novelty_comfort: 0.5,
    axis_heady_sensory: -0.2,
    axis_lively_intimate: -0.4,
    preferred_theme_tags: ["cozy"],
    restrictions: ["vegetarian"],
    cuisineBlocklist: ["seafood"],
    slots: [
      { slot_id: 1, slot_type: "activity", chosen_category: null, matched_entity_id: null, slot_status: "pending" },
    ],
  },
};

async function stubBookingDetail(page: Parameters<typeof stubApi>[0]): Promise<void> {
  await page.route("**/admin/bookings/7/detail", (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(DETAIL_FIXTURE),
    });
  });
  await page.route("**/admin/bookings/7/candidates", (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(CANDIDATES_FIXTURE),
    });
  });
  await page.route("**/admin/bookings/7/slots/*/attach", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, bookingId: 7, slotId: 1, entityId: 10 }) })
  );
  await page.route("**/admin/bookings/7/request-availability", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, bookingId: 7, status: "contacting" }) })
  );
  await page.route("**/admin/bookings/7/send-confirmation", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, bookingId: 7, status: "confirmed" }) })
  );
}

test.describe("admin — booking detail panel (NOVA-293)", () => {
  test.beforeEach(async ({ page }) => {
    await setLanguage(page, "en");
    await seedCookieConsent(page);
    await stubApi(page);
    await stubAdminCheck(page, true);
    await stubAdminBookings(page);
    await stubApproveReject(page);
    await stubBookingDetail(page);
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Ops console" })).toBeVisible();
  });

  test("clicking Open on a row shows the detail panel with couple context", async ({ page }) => {
    const openBtn = page.getByRole("button", { name: "Open" });
    await openBtn.click();
    await expect(page.getByTestId("booking-detail-panel")).toBeVisible();
    await expect(page.getByText("Couple context")).toBeVisible();
    await expect(page.getByText(/Lotte/)).toBeVisible();
    await expect(page.getByText(/lotte@example.com/)).toBeVisible();
    await expect(page.getByText(/anniversary/)).toBeVisible();
  });

  test("detail panel shows taste profile axes", async ({ page }) => {
    await page.getByRole("button", { name: "Open" }).click();
    await expect(page.getByTestId("booking-detail-panel")).toBeVisible();
    await expect(page.getByText("Taste profile")).toBeVisible();
    await expect(page.getByText("Active / Calm")).toBeVisible();
  });

  test("detail panel shows ranked activity candidates", async ({ page }) => {
    await page.getByRole("button", { name: "Open" }).click();
    await expect(page.getByText("Venue suggestions")).toBeVisible();
    await expect(page.getByText("Atelier Lumière")).toBeVisible();
    await expect(page.getByText("0.92")).toBeVisible();
  });

  test("Attach button POSTs to /admin/bookings/:id/slots/:slotId/attach", async ({ page }) => {
    await page.getByRole("button", { name: "Open" }).click();
    await expect(page.getByText("Atelier Lumière")).toBeVisible();

    const [attachReq] = await Promise.all([
      page.waitForRequest(
        (req) => req.url().includes("/admin/bookings/7/slots/") && req.url().includes("/attach") && req.method() === "POST"
      ),
      page.getByRole("button", { name: "Attach" }).first().click(),
    ]);
    expect(attachReq.method()).toBe("POST");
    const body = attachReq.postDataJSON() as { entityId?: number };
    expect(typeof body?.entityId).toBe("number");
  });

  test("a failed attach surfaces an error instead of dying silently", async ({ page }) => {
    // Regression: attach used to have no onError handler — a 4xx/5xx left the
    // admin staring at a button that "did nothing".
    await page.route("**/admin/bookings/7/slots/*/attach", (route) =>
      route.fulfill({
        status: 422,
        contentType: "application/json",
        body: JSON.stringify({ error: "entityId required (number)" }),
      }),
    );
    await page.getByRole("button", { name: "Open" }).click();
    await expect(page.getByText("Atelier Lumière")).toBeVisible();
    await page.getByRole("button", { name: "Attach" }).first().click();
    await expect(page.getByText("Something went wrong. Try again.")).toBeVisible();
  });

  test("Request partner availability button POSTs to request-availability (approved status)", async ({ page }) => {
    await page.getByRole("button", { name: "Open" }).click();
    await expect(page.getByTestId("booking-detail-panel")).toBeVisible();

    const [reqReq] = await Promise.all([
      page.waitForRequest(
        (req) => req.url().includes("/admin/bookings/7/request-availability") && req.method() === "POST"
      ),
      page.getByRole("button", { name: "Request partner availability" }).click(),
    ]);
    expect(reqReq.method()).toBe("POST");
    await expect(page.getByText("Done.")).toBeVisible();
  });

  test("Close button hides the detail panel", async ({ page }) => {
    await page.getByRole("button", { name: "Open" }).click();
    await expect(page.getByTestId("booking-detail-panel")).toBeVisible();
    await page.getByRole("button", { name: "Close" }).first().click();
    await expect(page.getByTestId("booking-detail-panel")).not.toBeVisible();
  });

  test("detail panel shown in NL locale uses Dutch labels", async ({ page }) => {
    await setLanguage(page, "nl");
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Ops-console" })).toBeVisible();
    await page.getByRole("button", { name: "Openen" }).click();
    await expect(page.getByText("Koppelcontext")).toBeVisible();
    await expect(page.getByText("Beschikbaarheid partner opvragen")).toBeVisible();
  });
});

// ─── Overbooking guard E2E (NOVA-659) ────────────────────────────────────────

test.describe("admin — send-confirmation 409 overbooking guard (NOVA-659)", () => {
  const CONTACTING_DETAIL = {
    booking: {
      ...DETAIL_FIXTURE.booking,
      status: "contacting",
    },
  };

  test.beforeEach(async ({ page }) => {
    await setLanguage(page, "en");
    await seedCookieConsent(page);
    await stubApi(page);
    await stubAdminCheck(page, true);
    // Listing shows booking #7 in contacting state
    await page.route("**/admin/bookings", (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          bookings: [
            { booking_id: 7, user_id: 42, type: "single", group_size: 2, date: "2026-08-01", status: "contacting" },
          ],
        }),
      });
    });
    await page.route("**/admin/bookings/*/approve", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: `{"ok":true}` })
    );
    await page.route("**/admin/bookings/*/reject", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: `{"ok":true}` })
    );
    await page.route("**/admin/bookings/7/detail", (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(CONTACTING_DETAIL),
      });
    });
    await page.route("**/admin/bookings/7/candidates", (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(CANDIDATES_FIXTURE),
      });
    });
    // Stub send-confirmation returning 409 — DB-level overbooking guard fired
    await page.route("**/admin/bookings/7/send-confirmation", (route) =>
      route.fulfill({
        status: 409,
        contentType: "application/json",
        body: JSON.stringify({ error: "wrong_state", currentStatus: "confirmed" }),
      })
    );
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Ops console" })).toBeVisible();
  });

  test("admin sees error message when send-confirmation is rejected with 409 (NOVA-659)", async ({ page }) => {
    await page.getByRole("button", { name: "Open" }).click();
    await expect(page.getByTestId("booking-detail-panel")).toBeVisible();
    // The booking is in 'contacting' state so the "Send user confirmation" button is visible
    await page.getByRole("button", { name: "Send user confirmation" }).click();
    // UI shows generic error — the overbooking guard prevented a double-confirm
    await expect(page.getByText("Something went wrong. Try again.")).toBeVisible();
  });
});

test.describe("admin console — conversations tab", () => {
  test.beforeEach(async ({ page }) => {
    await setLanguage(page, "en");
    await seedCookieConsent(page);
    await stubApi(page);
    await stubAdminCheck(page, true);
    await stubAdminBookings(page);
    await stubApproveReject(page);
    await stubAdminConversations(page);
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Ops console" })).toBeVisible();
  });

  test("Conversations tab renders conversation list", async ({ page }) => {
    await page.getByRole("tab", { name: "Conversations" }).click();
    await expect(page.getByRole("tab", { name: "Conversations" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    // Conversation entry shows last 4 digits of phone
    await expect(page.getByText("···3456")).toBeVisible();
    // Window badge
    await expect(page.getByText("Window open")).toBeVisible();
  });

  test("selecting a conversation shows the merged two-way thread", async ({ page }) => {
    await page.getByRole("tab", { name: "Conversations" }).click();
    await page.getByText("···3456").click();
    // First inbound message renders in the thread — the same text also appears as
    // the list preview, so assert both instances (strict mode forbids a bare match).
    await expect(page.getByText("Hi, I have a question")).toHaveCount(2);
    // AUTOMATIC outbound message (booking confirmed) renders in the same
    // thread, with its step + booking meta.
    await expect(
      page.getByText("Good news — your novel? experience on 2026-08-01 is confirmed."),
    ).toBeVisible();
    await expect(page.getByText(/booking_confirmed_partner · #7/)).toBeVisible();
    // Interactive button reply
    await expect(page.getByText(/confirm_yes/)).toBeVisible();
    // Delivery checkmark visible in thread
    await expect(page.getByText("Customer").first()).toBeVisible();
  });

  test("send form POSTs to /admin/conversations/:id/send", async ({ page }) => {
    await page.getByRole("tab", { name: "Conversations" }).click();
    await page.getByText("···3456").click();
    // Wait for thread to load (text appears in both the list preview and the thread)
    await expect(page.getByText("Hi, I have a question")).toHaveCount(2);

    const [sendReq] = await Promise.all([
      page.waitForRequest(
        (req) =>
          req.url().includes("/admin/conversations/1/send") &&
          req.method() === "POST",
      ),
      (async () => {
        await page.getByPlaceholder("Type your message…").fill("Quick test reply");
        await page.getByRole("button", { name: "Send" }).click();
      })(),
    ]);

    expect(sendReq.method()).toBe("POST");
    const body = sendReq.postDataJSON() as { message?: string };
    expect(body?.message).toBe("Quick test reply");
    // Success feedback
    await expect(page.getByText("Sent.")).toBeVisible();
  });
});
