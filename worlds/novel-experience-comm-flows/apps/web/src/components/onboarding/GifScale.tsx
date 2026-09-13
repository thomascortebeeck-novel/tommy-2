import React, { useId } from "react";
import type { DoodleAxisKey } from "./doodleScenes";
import { GIF_SCENES, gifSrc } from "./gifScenes";
import { POSITION_VALUES } from "./DoodleScale";

/**
 * GifScale — the GIF-variant of DoodleScale (comparison prototype; see
 * gifScenes.ts for the legal/GDPR caveats). Identical semantics: 5-position
 * radio group, caption per position, pole labels. Only the stage differs:
 * an iconic GIF per position instead of a crayon scene. GIFs crossfade via
 * the same .doodle-state classes; they are decorative (radios carry the
 * accessible names), so images render with empty alt inside aria-hidden.
 */
const closestIndex = (v: number): number => {
  const vals: readonly number[] = POSITION_VALUES;
  let best = 0;
  for (let i = 1; i < vals.length; i++) {
    if (Math.abs((vals[i] ?? 0) - v) < Math.abs((vals[best] ?? 0) - v)) best = i;
  }
  return best;
};

export function GifScale({
  axisKey,
  question,
  poleL,
  poleR,
  copy,
  value,
  onChange,
  reducedMotion = false,
}: {
  axisKey: DoodleAxisKey;
  question: string;
  poleL: string;
  poleR: string;
  copy: string[];
  value: number;
  onChange: (v: number) => void;
  reducedMotion?: boolean;
}) {
  const name = useId();
  const active = closestIndex(value);
  const scenes = GIF_SCENES[axisKey];

  return (
    <fieldset className="w-full select-none border-0 p-0 m-0">
      <legend className="sr-only">{question}</legend>

      {/* No crop: each GIF renders object-contain (fully visible) over a blurred,
          zoomed copy of itself filling the stage — same URL, so one fetch.
          Attribution mark removed per operator direction; NOTE: GIPHY API terms
          require "Powered by GIPHY" before any public/production use. */}
      <div
        className="relative h-[260px] rounded-novel-lg overflow-hidden shadow-novel-long bg-ink"
        data-testid="gif-stage"
      >
        {scenes.map((scene, i) => (
          <div
            key={scene.id}
            className={[
              "doodle-state absolute inset-0",
              i === active ? "on" : "",
              reducedMotion ? "no-motion" : "",
            ].join(" ")}
            aria-hidden="true"
          >
            <img
              src={gifSrc(scene.id)}
              alt=""
              loading="lazy"
              className="absolute inset-0 h-full w-full scale-110 object-cover opacity-50 blur-xl"
            />
            <img
              src={gifSrc(scene.id)}
              alt=""
              loading="lazy"
              className="relative h-full w-full object-contain"
              data-testid={i === active ? "gif-active" : undefined}
            />
          </div>
        ))}
      </div>

      <p
        data-testid="doodle-caption"
        className="mt-3 min-h-[28px] text-center font-hand text-xl text-ink"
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
