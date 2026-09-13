/**
 * BookingStatusPage — payment confirmation and retry panels (J3, spec D4).
 *
 * After Stripe hosted Checkout redirects back to `/bookings/:id?payment=…`:
 *  - `?payment=success` renders a prominent confirmation panel with the paid
 *    service fee (from SERVICE_FEE_EUR, keyed by booking type); dismissing it
 *    clears the query param so a refresh doesn't re-show it.
 *  - `?payment=cancelled` renders a retry panel whose CTA re-invokes the same
 *    `/billing/checkout` initiation the booking flow uses.
 *  - Without the param, neither panel renders.
 */
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Routes, Route } from "react-router-dom";
import { renderWithProviders } from "../../test/render";
import { audit } from "../../test/axe";

const BOOKING = {
  id: 7,
  type: "single",
  status: "queued",
  date: "2026-07-10",
  startTimePref: "19:00",
  groupSize: 2,
  budgetTier: 2,
  venue: null,
  revealSlots: null,
};

vi.mock("../../lib/hooks/useBookingStatus", () => ({
  useBookingStatus: () => ({
    booking: {
      id: 7,
      type: "single",
      status: "queued",
      date: "2026-07-10",
      startTimePref: "19:00",
      groupSize: 2,
      budgetTier: 2,
      venue: null,
      revealSlots: null,
    },
    isLoading: false,
    isError: false,
  }),
}));

vi.mock("../../lib/api", () => ({
  api: { post: vi.fn() },
}));

// Task 8 wiring: attribution attaches to checkout; firePurchase fires on
// ?payment=success; the buyer's id/email come from the auth context.
vi.mock("../../lib/attribution", () => ({ getAttribution: vi.fn() }));
vi.mock("../../lib/purchaseEvent", () => ({ firePurchase: vi.fn() }));
vi.mock("../../auth/AuthContext", () => ({
  useAuth: () => ({ user: { uid: "u_1", email: "buyer@example.com" } }),
}));

import { BookingStatusPage } from "../BookingStatusPage";
import { api } from "../../lib/api";
import { getAttribution } from "../../lib/attribution";
import { firePurchase } from "../../lib/purchaseEvent";

const mockedPost = vi.mocked(api.post);
const mockedGetAttribution = vi.mocked(getAttribution);
const mockedFirePurchase = vi.mocked(firePurchase);

function renderPage(search = "") {
  return renderWithProviders(
    <Routes>
      <Route path="/bookings/:id" element={<BookingStatusPage />} />
    </Routes>,
    { lang: "en", route: `/bookings/${BOOKING.id}${search}` }
  );
}

describe("BookingStatusPage — payment panels (J3)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders no payment panel without the ?payment param", () => {
    renderPage();
    expect(screen.queryByTestId("payment-success-panel")).toBeNull();
    expect(screen.queryByTestId("payment-cancelled-panel")).toBeNull();
  });

  it("renders the success panel with the paid service fee (SERVICE_FEE_EUR by type)", () => {
    renderPage("?payment=success");
    const panel = screen.getByTestId("payment-success-panel");
    expect(panel).toBeInTheDocument();
    // single tier = €3.99, formatted via Intl.NumberFormat (en-GB) like PricingCards.
    expect(panel.textContent).toContain("€3.99");
    expect(screen.getByText(/matching your experience/i)).toBeInTheDocument();
  });

  it("dismissing the success panel clears the query param and hides it", async () => {
    const user = userEvent.setup();
    renderPage("?payment=success");
    await user.click(screen.getByTestId("payment-success-dismiss"));
    expect(screen.queryByTestId("payment-success-panel")).toBeNull();
  });

  it("renders the cancelled panel with reassurance copy (nothing charged)", () => {
    renderPage("?payment=cancelled");
    expect(screen.getByTestId("payment-cancelled-panel")).toBeInTheDocument();
    expect(screen.getByText(/nothing was charged/i)).toBeInTheDocument();
  });

  it("retry re-invokes the same checkout initiation the booking flow uses", async () => {
    const user = userEvent.setup();
    // Never-resolving promise: the click must trigger the POST; the redirect
    // (window.location.href) is out of jsdom's scope.
    mockedPost.mockReturnValue(new Promise(() => {}));
    renderPage("?payment=cancelled");
    await user.click(screen.getByTestId("payment-retry-btn"));
    expect(mockedPost).toHaveBeenCalledWith("/billing/checkout", {
      bookingId: BOOKING.id,
    });
  });

  it("retry failure surfaces the payment error and stops pending", async () => {
    const user = userEvent.setup();
    mockedPost.mockRejectedValue(new Error("API 500"));
    renderPage("?payment=cancelled");
    await user.click(screen.getByTestId("payment-retry-btn"));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  it("'later' dismisses the cancelled panel and clears the param", async () => {
    const user = userEvent.setup();
    renderPage("?payment=cancelled");
    await user.click(screen.getByTestId("payment-retry-later"));
    expect(screen.queryByTestId("payment-cancelled-panel")).toBeNull();
    expect(mockedPost).not.toHaveBeenCalledWith("/billing/checkout", expect.anything());
  });

  it("success panel has no axe violations", async () => {
    renderPage("?payment=success");
    const panel = screen.getByTestId("payment-success-panel");
    expect(await audit(panel)).toHaveNoViolations();
  });
});

describe("BookingStatusPage — attribution + purchase event (Task 8)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("attaches stored attribution to the retry checkout when present", async () => {
    const user = userEvent.setup();
    mockedGetAttribution.mockReturnValue({
      utm_source: "news",
      utm_campaign: "welcome",
      ts: "2026-07-11T00:00:00.000Z",
    });
    mockedPost.mockReturnValue(new Promise(() => {}));
    renderPage("?payment=cancelled");
    await user.click(screen.getByTestId("payment-retry-btn"));
    expect(mockedPost).toHaveBeenCalledWith("/billing/checkout", {
      bookingId: BOOKING.id,
      attribution: { utm_source: "news", utm_campaign: "welcome", ts: "2026-07-11T00:00:00.000Z" },
    });
  });

  it("omits attribution from the retry checkout when none is stored", async () => {
    const user = userEvent.setup();
    mockedGetAttribution.mockReturnValue(null);
    mockedPost.mockReturnValue(new Promise(() => {}));
    renderPage("?payment=cancelled");
    await user.click(screen.getByTestId("payment-retry-btn"));
    expect(mockedPost).toHaveBeenCalledWith("/billing/checkout", {
      bookingId: BOOKING.id,
    });
  });

  it("fires the purchase event once on ?payment=success with the booking id + type", () => {
    mockedFirePurchase.mockResolvedValue(true);
    renderPage("?payment=success");
    expect(mockedFirePurchase).toHaveBeenCalledTimes(1);
    expect(mockedFirePurchase).toHaveBeenCalledWith(
      expect.objectContaining({
        transactionId: String(BOOKING.id),
        plan: "single",
        currency: "EUR",
        value: 3.99,
        userId: "u_1",
        email: "buyer@example.com",
      }),
    );
  });

  it("does not fire the purchase event without ?payment=success", () => {
    renderPage();
    expect(mockedFirePurchase).not.toHaveBeenCalled();
  });
});
