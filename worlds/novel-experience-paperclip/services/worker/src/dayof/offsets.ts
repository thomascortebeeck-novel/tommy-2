/**
 * Day-of sequence offsets — the SINGLE config object every scheduled_for gap in
 * the day-of message sequence derives from (J6, spec D7/D8).
 *
 * Production timings are the defaults (identical to the pre-J6 constants in
 * schedule.ts). Setting DAYOF_OFFSETS_COMPRESSED=1 switches to seconds-scale
 * offsets so test mode / the E2E journey can step through the whole timeline
 * with a pinned `asOf` in seconds instead of hours. Tests can also inject a
 * custom object via WorkerDeps.dayofOffsets.
 */
import { isE2ETestMode } from "@novel/shared";
import {
  MORNING_REVEAL_HOUR,
  DEFAULT_ACTIVITY_DURATION_MIN,
  TRANSIT_GAP_MIN,
  SEATED_BUFFER_MIN,
} from "./schedule.js";

const MINUTE_MS = 60_000;
const SECOND_MS = 1_000;

export interface DayofOffsets {
  /** Clock hour (Brussels) at which the leg-1 reveal/handover fires. */
  revealHour: number;
  /** Fallback leg duration (ms) when the venue carries no duration_min. */
  defaultLegDurationMs: number;
  /** Gap (ms) between a leg ending and the next handover message firing. */
  transitGapMs: number;
  /** Buffer (ms) after arriving/being seated before the game offer fires. */
  seatedBufferMs: number;
  /** Spacing (ms) between consecutive interstitial fact messages. */
  interstitialGapMs: number;
}

/** Production defaults — identical timings to the pre-J6 fixed constants. */
export const PROD_DAYOF_OFFSETS: DayofOffsets = {
  revealHour: MORNING_REVEAL_HOUR,
  defaultLegDurationMs: DEFAULT_ACTIVITY_DURATION_MIN * MINUTE_MS,
  transitGapMs: TRANSIT_GAP_MIN * MINUTE_MS,
  seatedBufferMs: SEATED_BUFFER_MIN * MINUTE_MS,
  interstitialGapMs: 10 * MINUTE_MS,
};

/** Seconds-scale offsets for test mode (DAYOF_OFFSETS_COMPRESSED=1). */
export const COMPRESSED_DAYOF_OFFSETS: DayofOffsets = {
  revealHour: MORNING_REVEAL_HOUR,
  defaultLegDurationMs: 30 * SECOND_MS,
  transitGapMs: 10 * SECOND_MS,
  seatedBufferMs: 5 * SECOND_MS,
  interstitialGapMs: 2 * SECOND_MS,
};

/** Resolve the effective offsets from the environment (prod defaults).
 *  J7 (spec D8): E2E_TEST_MODE=1 compresses by default — as if
 *  DAYOF_OFFSETS_COMPRESSED=1 — without needing the individual var. An
 *  explicitly set DAYOF_OFFSETS_COMPRESSED still wins either way. */
export function loadDayofOffsets(
  env: Record<string, string | undefined> = process.env,
): DayofOffsets {
  const flag = env["DAYOF_OFFSETS_COMPRESSED"];
  if (flag !== undefined && flag !== "") {
    return flag === "1" ? COMPRESSED_DAYOF_OFFSETS : PROD_DAYOF_OFFSETS;
  }
  return isE2ETestMode(env) ? COMPRESSED_DAYOF_OFFSETS : PROD_DAYOF_OFFSETS;
}
