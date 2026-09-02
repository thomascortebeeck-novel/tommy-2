import React, { useId } from "react";
import { DOODLE_SCENES, type DoodleAxisKey } from "./doodleScenes";

export const POSITION_VALUES = [-1, -0.5, 0, 0.5, 1] as const;

/** Stage tint per position — calm cream drifting toward warm magenta. */
const POSITION_BG = ["#FBF2E2", "#FAECDF", "#F8E3E0", "#F6D9E5", "#F3CBE3"];

const closestIndex = (v: number): number => {
  const vals: readonly number[] = POSITION_VALUES;
  let best = 0;
  for (let i = 1; i < vals.length; i++) {
    if (Math.abs((vals[i] ?? 0) - v) < Math.abs((vals[best] ?? 0) - v)) best = i;
  }
  return best;
};

/**
 * DoodleScale — discrete 5-point taste axis (spec §8). Five authored crayon
 * scenes crossfade per position; input is a real radio group (WAI-ARIA APG
 * pattern): arrow keys + tap, each position announced by its copy line.
 * Scenes are decorative (aria-hidden); reducedMotion swaps states without
 * transitions (and the CSS is additionally gated on prefers-reduced-motion).
 *
 * `compact` drops the crayon stage (profile scale editor): the same radio
 * group + caption in a dense row that stacks five-up on the profile page.
 */
export function DoodleScale({
  axisKey,
  question,
  poleL,
  poleR,
  copy,
  value,
  onChange,
  reducedMotion = false,
  compact = false,
}: {
  axisKey: DoodleAxisKey;
  question: string;
  poleL: string;
  poleR: string;
  copy: string[];
  value: number;
  onChange: (v: number) => void;
  reducedMotion?: boolean;
  compact?: boolean;
}) {
  const name = useId();
  const active = closestIndex(value);
  const scenes = DOODLE_SCENES[axisKey];

  return (
    // min-w-0: see GifScale.tsx's identical fix (2026-07-22) — <fieldset> has
    // an implicit min-width: min-content that `w-full` alone can't override,
    // so the radio row's label text pushed this past its intended column
    // width on narrow viewports.
    <fieldset className="w-full min-w-0 select-none border-0 p-0 m-0">
      <legend className="sr-only">{question}</legend>

      {!compact && (
        <div
          className="relative h-[230px] rounded-novel-lg overflow-hidden shadow-novel-long"
          style={{
            background: POSITION_BG[active],
            transition: reducedMotion ? "none" : "background .4s ease",
          }}
          data-testid="doodle-stage"
        >
          {scenes.map((SceneComp, i) => (
            <div
              key={i}
              className={[
                "doodle-state absolute inset-0 flex items-center justify-center p-3",
                i === active ? "on" : "",
                reducedMotion ? "no-motion" : "",
              ].join(" ")}
              aria-hidden="true"
            >
              <SceneComp />
            </div>
          ))}
        </div>
      )}

      <p
        data-testid="doodle-caption"
        className={
          compact
            ? "min-h-[24px] text-center font-hand text-base text-ink"
            : "mt-3 min-h-[28px] text-center font-hand text-xl text-ink"
        }
        aria-hidden="true"
      >
        {copy[active]}
      </p>

      <div className="mt-2 flex items-center justify-center gap-3 sm:gap-4">
        <span className="font-hand text-sm text-ink-soft w-20 sm:w-24 text-right shrink-0">{poleL}</span>
        <div className="flex items-center gap-3.5 sm:gap-4">
          {POSITION_VALUES.map((pv, i) => (
            <label key={pv} className="cursor-pointer p-1 -m-1">
              <input
                type="radio"
                name={name}
                className="sr-only peer"
                checked={i === active}
                onChange={() => onChange(pv)}
                aria-label={copy[i]}
              />
              <span
                aria-hidden="true"
                className={[
                  "block h-7 w-7 rounded-full border-2 border-cream-deep bg-white",
                  "peer-checked:bg-magenta peer-checked:border-magenta peer-checked:scale-125",
                  "peer-focus-visible:ring-2 peer-focus-visible:ring-periwinkle peer-focus-visible:ring-offset-2",
                  reducedMotion ? "" : "transition-transform duration-200",
                ].join(" ")}
              />
            </label>
          ))}
        </div>
        <span className="font-hand text-sm text-ink-soft w-20 sm:w-24 shrink-0">{poleR}</span>
      </div>
    </fieldset>
  );
}
