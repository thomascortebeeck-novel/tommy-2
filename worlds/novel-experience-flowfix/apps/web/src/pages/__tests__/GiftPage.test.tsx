/**
 * GiftPage — voucher purchase event wiring (marketing-attribution-gtm, Task 8).
 *
 * On the voucher payment-success screen (?payment=success&code=…) the page fires
 * the GTM `purchase` event once (plan 'voucher', keyed on the voucher code);
 * firePurchase itself is consent-gated + once-per-transaction, so this only
 * asserts the call is made with the right shape. Without the success params it
 * never fires.
 */
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../test/render";

vi.mock("../../components/Seo", () => ({ useSeo: vi.fn() }));
// The success screen never invokes the mutation; a light stub avoids needing a
// QueryClientProvider in this focused render.
vi.mock("@tanstack/react-query", () => ({
  useMutation: () => ({ mutate: vi.fn(), isPending: false, isError: false }),
}));
vi.mock("../../lib/api", () => ({ api: { post: vi.fn() } }));
vi.mock("../../lib/attribution", () => ({ getAttribution: vi.fn() }));
vi.mock("../../lib/purchaseEvent", () => ({ firePurchase: vi.fn() }));
vi.mock("../../auth/AuthContext", () => ({
  useAuth: () => ({ user: { uid: "u_9", email: "gifter@example.com" } }),
}));

import { GiftPage } from "../GiftPage";
import { firePurchase } from "../../lib/purchaseEvent";

const mockedFirePurchase = vi.mocked(firePurchase);

function renderPage(route: string) {
  return renderWithProviders(<GiftPage />, { lang: "en", route });
}

describe("GiftPage — voucher purchase event (Task 8)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("fires the purchase event once on voucher success with plan 'voucher' + code", () => {
    mockedFirePurchase.mockResolvedValue(true);
    renderPage("/gift?payment=success&code=ABC123");
    // The success confirmation renders (code shown), and the event is fired.
    expect(screen.getByText("ABC123")).toBeInTheDocument();
    expect(mockedFirePurchase).toHaveBeenCalledTimes(1);
    expect(mockedFirePurchase).toHaveBeenCalledWith(
      expect.objectContaining({
        transactionId: "ABC123",
        plan: "voucher",
        currency: "EUR",
        userId: "u_9",
        email: "gifter@example.com",
      }),
    );
  });

  it("does not fire the purchase event on the normal gift form", () => {
    renderPage("/gift");
    expect(mockedFirePurchase).not.toHaveBeenCalled();
  });
});
