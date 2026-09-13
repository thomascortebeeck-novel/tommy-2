import { useTranslation } from "react-i18next";

/**
 * The five taste-quiz axes, shared by partner experiences AND games (flows v2):
 * everything that gets matched to a couple is scored on the same five sliders
 * the onboarding quiz asks them, so matching aligns like-for-like. Pole labels
 * reuse the quiz copy (onboarding.<axis>.poleL/R): -1 = left pole, +1 = right.
 */
export const AXIS_KEYS = [
  "active_calm",
  "handson_spectator",
  "novelty_comfort",
  "heady_sensory",
  "lively_intimate",
] as const;
export type AxisKey = (typeof AXIS_KEYS)[number];
export type AxisValues = Record<AxisKey, number>;

export const NEUTRAL_AXES: AxisValues = {
  active_calm: 0,
  handson_spectator: 0,
  novelty_comfort: 0,
  heady_sensory: 0,
  lively_intimate: 0,
};

export function toAxisValues(partial: Partial<Record<string, number>> | null | undefined): AxisValues {
  const out = { ...NEUTRAL_AXES };
  for (const key of AXIS_KEYS) {
    const v = partial?.[key];
    if (typeof v === "number" && Number.isFinite(v)) out[key] = v;
  }
  return out;
}

/** The bare slider stack (no section wrapper — callers add their own).
 *  Pass `axisKeys` to render a subset (e.g. restaurants only score 2 axes). */
export function AxisSliders({
  values,
  onChange,
  axisKeys = AXIS_KEYS,
}: {
  values: AxisValues;
  onChange: (v: AxisValues) => void;
  axisKeys?: readonly AxisKey[];
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-2 pt-1">
      {axisKeys.map((key) => (
        <div key={key} className="flex items-center gap-2">
          <span className="w-20 shrink-0 truncate text-right font-hand text-xs text-ink-soft">
            {t(`onboarding.${key}.poleL`)}
          </span>
          <input
            type="range"
            min={-1}
            max={1}
            step={0.1}
            value={values[key]}
            aria-label={t(`admin.bookingDetail.axisLabels.axis_${key}`)}
            data-testid={`axis-${key}`}
            className="flex-1 accent-violet"
            onChange={(e) =>
              onChange({ ...values, [key]: parseFloat(e.target.value) })
            }
          />
          <span className="w-20 shrink-0 truncate font-hand text-xs text-ink-soft">
            {t(`onboarding.${key}.poleR`)}
          </span>
          <span className="w-9 shrink-0 text-right font-mono text-xs text-ink-soft">
            {values[key].toFixed(1)}
          </span>
        </div>
      ))}
    </div>
  );
}
