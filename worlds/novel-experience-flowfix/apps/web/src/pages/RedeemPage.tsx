import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMutation } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useSeo } from "../components/Seo";
import { Button } from "../components/ui/Button";
import { ButtonLink } from "../components/ui/ButtonLink";
import { Card } from "../components/ui/Card";
import { Sparkle } from "../components/ui/Sparkle";
import { useAuth } from "../auth/AuthContext";

function redeemErrorKey(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  if (msg.includes('"voucher_not_found"')) return "redeem.errorNotFound";
  if (msg.includes('"voucher_already_redeemed"') || msg.includes("API 409")) return "redeem.errorAlreadyRedeemed";
  if (msg.includes('"voucher_not_paid"') || msg.includes("API 402")) return "redeem.errorNotPaid";
  if (msg.includes('"cannot_redeem_own_voucher"')) return "redeem.errorOwnVoucher";
  return "redeem.error";
}

export function RedeemPage() {
  const { t } = useTranslation();
  useSeo("redeem");

  const { user } = useAuth();
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [redeemed, setRedeemed] = useState<{ bookingType: "single" | "multi" | "themed" } | null>(null);

  const mutation = useMutation({
    mutationFn: () =>
      api.post<{ bookingType: "single" | "multi" | "themed" }>("/vouchers/redeem", {
        code: code.trim().toUpperCase(),
      }),
    onSuccess: (data) => {
      setRedeemed(data);
    },
  });

  if (!user) {
    return (
      <div className="min-h-screen bg-cream flex items-center justify-center px-4">
        <Card variant="cream" padding="lg" className="max-w-sm w-full text-center flex flex-col gap-5 items-center">
          <Sparkle size={32} />
          <p className="font-hand text-lg text-ink">{t("redeem.signInPrompt")}</p>
          <ButtonLink to="/signin" variant="primary" size="md" shape="pill">
            {t("redeem.signInCta")}
          </ButtonLink>
        </Card>
      </div>
    );
  }

  if (redeemed) {
    return (
      <div className="min-h-screen bg-cream flex items-center justify-center px-4">
        <Card variant="gradient" padding="lg" className="max-w-md w-full text-center flex flex-col gap-6 items-center">
          <Sparkle size={40} />
          <h1 className="font-marker text-3xl text-ink">{t("redeem.successTitle")}</h1>
          <p className="font-hand text-lg text-ink-soft">{t("redeem.successBody")}</p>
          <Button
            variant="primary"
            size="lg"
            shape="pill"
            // G4: type-aware deep link into the booking form (the old
            // /quiz?budgetTier= target was removed 2026-07-07).
            onClick={() => navigate(`/book?type=${redeemed.bookingType}`)}
          >
            {t("redeem.successCta")}
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-cream flex items-center justify-center px-4">
      <div className="max-w-md w-full flex flex-col gap-8">
        <div className="text-center flex flex-col gap-3">
          <Sparkle size={32} className="mx-auto" />
          <h1 className="font-marker text-4xl text-ink">{t("redeem.title")}</h1>
          <p className="font-hand text-xl text-ink-soft">{t("redeem.subtitle")}</p>
        </div>

        <Card variant="cream" padding="lg" className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <label htmlFor="voucher-code" className="font-marker text-base text-ink">
              {t("redeem.codeLabel")}
            </label>
            <input
              id="voucher-code"
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder={t("redeem.codePlaceholder")}
              maxLength={20}
              className="w-full rounded-novel border border-cream-deep bg-white px-4 py-3 font-mono text-xl text-center text-ink tracking-widest placeholder:tracking-normal placeholder:font-hand focus:outline-none focus:ring-2 focus:ring-periwinkle"
            />
          </div>

          {mutation.isError && (
            <p className="font-hand text-sm text-red-600">{t(redeemErrorKey(mutation.error))}</p>
          )}

          <Button
            variant="primary"
            size="lg"
            shape="pill"
            className="w-full"
            disabled={mutation.isPending || !code.trim()}
            onClick={() => mutation.mutate()}
          >
            {mutation.isPending ? t("redeem.submitting") : t("redeem.submit")}
          </Button>
        </Card>
      </div>
    </div>
  );
}
