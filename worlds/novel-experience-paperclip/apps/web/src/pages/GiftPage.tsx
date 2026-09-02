import React, { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMutation } from "@tanstack/react-query";
import { api } from "../lib/api";
import { getAttribution } from "../lib/attribution";
import { firePurchase } from "../lib/purchaseEvent";
import { useSeo } from "../components/Seo";
import { Button } from "../components/ui/Button";
import { ButtonLink } from "../components/ui/ButtonLink";
import { Card } from "../components/ui/Card";
import { Sparkle } from "../components/ui/Sparkle";
import { useAuth } from "../auth/AuthContext";
import { SERVICE_FEE_EUR } from "@novel/shared";

// G4 (2026-07-23): a gift IS one of the three Novel products — same trio and
// prices as the booking fees, one Stripe catalog across the board.
const PRODUCTS = ["single", "multi", "themed"] as const;
type GiftProduct = (typeof PRODUCTS)[number];

export function GiftPage() {
  const { t } = useTranslation();
  useSeo("gift");

  const { user } = useAuth();
  const [params] = useSearchParams();
  const paymentResult = params.get("payment");
  const successCode = params.get("code");

  const [selectedProduct, setSelectedProduct] = useState<GiftProduct>("multi");
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);

  const mutation = useMutation({
    mutationFn: () => {
      // Last-touch UTM attribution (marketing-attribution-gtm) → voucher checkout,
      // so the Stripe webhook can attribute the purchase; only sent when captured.
      const attribution = getAttribution();
      return api.post<{ code: string; url: string | null }>("/vouchers", {
        bookingType: selectedProduct,
        giftMessage: message.trim() || undefined,
        ...(attribution ? { attribution } : {}),
      });
    },
    onSuccess: (data) => {
      if (data.url) {
        window.location.href = data.url;
      }
    },
  });

  // GTM `purchase` event on voucher payment success (marketing-attribution-gtm,
  // spec §5). firePurchase is a no-op without advertising consent and guards
  // once-per-transaction, so re-render / StrictMode never double-counts.
  useEffect(() => {
    if (paymentResult === "success" && successCode) {
      void firePurchase({
        transactionId: successCode,
        currency: "EUR",
        plan: "voucher",
        userId: user?.uid,
        email: user?.email,
      });
    }
  }, [paymentResult, successCode, user?.uid, user?.email]);

  function copyCode(code: string) {
    void navigator.clipboard.writeText(code).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  // Payment success — show code confirmation
  if (paymentResult === "success" && successCode) {
    return (
      <div className="min-h-screen bg-cream flex items-center justify-center px-4">
        <Card variant="gradient" padding="lg" className="max-w-md w-full text-center flex flex-col gap-6 items-center">
          <Sparkle size={40} />
          <h1 className="font-marker text-3xl text-ink">{t("gift.successTitle")}</h1>
          <p className="font-hand text-lg text-ink-soft">{t("gift.successBody")}</p>
          <div className="flex items-center gap-3 bg-white rounded-novel px-5 py-3 shadow-novel w-full justify-center">
            <code className="font-mono text-xl font-bold text-ink tracking-widest">{successCode}</code>
          </div>
          <p className="font-hand text-sm text-ink-soft">{t("gift.successHint")}</p>
          <Button
            variant="secondary"
            size="sm"
            shape="pill"
            onClick={() => copyCode(successCode)}
          >
            {copied ? t("gift.codeCopied") : t("gift.copyCode")}
          </Button>
          <ButtonLink to="/" variant="primary" size="sm" shape="pill">
            {t("nav.home")}
          </ButtonLink>
        </Card>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-cream flex items-center justify-center px-4">
        <Card variant="cream" padding="lg" className="max-w-sm w-full text-center flex flex-col gap-5 items-center">
          <Sparkle size={32} />
          <p className="font-hand text-lg text-ink">{t("gift.signInPrompt")}</p>
          <ButtonLink to="/signin" variant="primary" size="md" shape="pill">
            {t("gift.signInCta")}
          </ButtonLink>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-cream">
      <div className="max-w-2xl mx-auto px-4 py-12 flex flex-col gap-8">
        <div className="text-center flex flex-col gap-3">
          <Sparkle size={32} className="mx-auto" />
          <h1 className="font-marker text-4xl text-ink">{t("gift.title")}</h1>
          <p className="font-hand text-xl text-ink-soft">{t("gift.subtitle")}</p>
        </div>

        {paymentResult === "cancelled" && (
          <p className="text-center font-hand text-ink-soft">{t("payment.cancelled")}</p>
        )}

        <div className="flex flex-col gap-3">
          <p className="font-marker text-lg text-ink">{t("gift.chooseProduct")}</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {PRODUCTS.map((product) => (
              <button
                key={product}
                type="button"
                onClick={() => setSelectedProduct(product)}
                data-testid={`gift-product-${product}`}
                className={[
                  "rounded-novel p-4 flex flex-col items-center gap-1 border-2 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle",
                  selectedProduct === product
                    ? "border-magenta-deep bg-novel-01 shadow-novel-glow"
                    : "border-cream-deep bg-white hover:border-periwinkle",
                ].join(" ")}
              >
                <span className="font-marker text-lg text-ink">{t(`gift.product${product}Label`)}</span>
                <span className="font-hand text-sm text-ink-soft text-center">{t(`gift.product${product}Hint`)}</span>
              </button>
            ))}
          </div>
          {/* The price comes from the same constant the fee checkout charges. */}
          <p className="font-hand text-sm text-ink-soft text-right" data-testid="gift-amount">
            €{SERVICE_FEE_EUR[selectedProduct].toFixed(2)}
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="gift-message" className="font-marker text-base text-ink">
            {t("gift.messageLabel")}
          </label>
          <textarea
            id="gift-message"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={500}
            rows={3}
            placeholder={t("gift.messagePlaceholder")}
            className="w-full rounded-novel border border-cream-deep bg-white px-4 py-3 font-hand text-ink placeholder:text-ink-soft focus:outline-none focus:ring-2 focus:ring-periwinkle resize-none"
          />
        </div>

        {mutation.isError && (
          <p className="font-hand text-sm text-red-600">{t("gift.error")}</p>
        )}

        <Button
          variant="primary"
          size="lg"
          shape="pill"
          className="w-full"
          disabled={mutation.isPending}
          onClick={() => mutation.mutate()}
        >
          {mutation.isPending ? t("gift.submitting") : t("gift.submit")}
        </Button>

        <p className="font-hand text-xs text-ink-soft text-center">
          <Link to="/" className="underline hover:text-ink">{t("nav.home")}</Link>
        </p>
      </div>
    </div>
  );
}
