import type { Answer, Banner, BannerId, Bottle, BottleId, ScoreResult } from '../types';

export const ROUND_COUNT = 5;
export const ROUND_DURATION_MS = 20_000;

export function shuffle<T>(arr: readonly T[], rng: () => number = Math.random): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function pickRoundBanners<T extends { id: BannerId }>(
  pool: readonly T[],
  count: number = ROUND_COUNT,
  rng: () => number = Math.random,
): T[] {
  if (pool.length < count) {
    throw new Error(`Need at least ${count} banners, got ${pool.length}`);
  }
  return shuffle(pool, rng).slice(0, count);
}

// For each banner in the round, pick one correct product (random from that
// part's product set) plus 2 distractors from parts other than the current one.
// Result is 5 arrays of exactly 3 bottles, one triplet per round.
export function pickRoundBottles(
  banners: readonly Banner[],
  matches: Record<BannerId, BottleId[]>,
  bottles: readonly Bottle[],
  rng: () => number = Math.random,
): Bottle[][] {
  return banners.map((banner) => {
    const correctIds = matches[banner.id];
    const correctId = correctIds[Math.floor(rng() * correctIds.length)];
    const correct = bottles.find((b) => b.id === correctId);
    if (!correct) throw new Error(`Bottle ${correctId} not in pool`);
    const distractorPool = bottles.filter((b) => !correctIds.includes(b.id));
    const distractors = shuffle(distractorPool, rng).slice(0, 2);
    return shuffle([correct, ...distractors], rng);
  });
}

export function score(
  banners: { id: BannerId }[],
  answers: Answer[],
  matches: Record<BannerId, BottleId[]>,
): ScoreResult {
  let correct = 0;
  let wrong = 0;
  let unanswered = 0;
  for (let i = 0; i < banners.length; i++) {
    const a = answers[i];
    if (a == null) {
      unanswered++;
    } else if (matches[banners[i].id].includes(a)) {
      correct++;
    } else {
      wrong++;
    }
  }
  return { correct, wrong, unanswered };
}
