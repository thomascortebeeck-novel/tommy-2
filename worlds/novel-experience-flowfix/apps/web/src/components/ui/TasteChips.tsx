import React, { useState, useTransition } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Chip } from "./Chip";
import { Button } from "./Button";
import { Sparkle } from "./Sparkle";
import {
  TASTE_PRESETS,
  DEFAULT_TASTE_PRESETS,
  TASTE_PRESET_EMOJI,
  type TastePreset,
} from "../../lib/tastePresets";

/**
 * Landing taste-chip picker (NOVA-28). A low-commitment teaser for the mandatory
 * onboarding quiz: tap the vibes that feel like you, then hand off to sign-up —
 * the taste quiz itself runs right after account creation (/onboarding). Some
 * chips start "on" (gradient) so the section reads as a live, opinionated
 * suggestion rather than an empty form.
 *
 * Handoff states:
 *  - empty   — no chips selected → CTA disabled + a gentle hint (the matcher needs
 *              at least one signal, or tap "Surprise me").
 *  - loading — navigation is in flight (`useTransition`) → CTA spins + chips lock,
 *              so a slow route transition never looks frozen or double-fires.
 */
export function TasteChips() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [isPending, startTransition] = useTransition();
  const [selected, setSelected] = useState<TastePreset[]>([...DEFAULT_TASTE_PRESETS]);

  const isEmpty = selected.length === 0;

  function toggle(preset: TastePreset) {
    setSelected((prev) =>
      prev.includes(preset) ? prev.filter((p) => p !== preset) : [...prev, preset]
    );
  }

  function handleStart() {
    if (isEmpty || isPending) return;
    startTransition(() => {
      navigate("/signup");
    });
  }

  return (
    <div className="max-w-3xl mx-auto flex flex-col items-center text-center gap-6">
      <div className="flex flex-col items-center gap-3">
        <Sparkle size={28} color="var(--novel-periwinkle)" />
        <h2 className="font-marker text-4xl text-ink">{t("landing.taste.title")}</h2>
        <p className="font-hand text-xl text-ink-soft max-w-lg leading-relaxed">
          {t("landing.taste.subtitle")}
        </p>
      </div>

      <div
        className="flex flex-wrap justify-center gap-2.5"
        role="group"
        aria-label={t("landing.taste.title")}
      >
        {TASTE_PRESETS.map((preset) => (
          <Chip
            key={preset}
            selected={selected.includes(preset)}
            onClick={isPending ? undefined : () => toggle(preset)}
            icon={<span aria-hidden="true">{TASTE_PRESET_EMOJI[preset]}</span>}
            className={`text-base ${isPending ? "opacity-60 pointer-events-none" : ""}`}
          >
            {t(`landing.taste.chip_${preset}`)}
          </Chip>
        ))}
      </div>

      <div className="flex flex-col items-center gap-2 min-h-[2rem]" aria-live="polite">
        <Button
          type="button"
          variant="gradient"
          size="lg"
          shape="pill"
          onClick={handleStart}
          loading={isPending}
          disabled={isEmpty}
        >
          {isPending ? t("landing.taste.loading") : t("landing.taste.cta")}
        </Button>
        {isEmpty && (
          <p className="font-hand text-lg text-ink-soft">{t("landing.taste.emptyHint")}</p>
        )}
      </div>
    </div>
  );
}
