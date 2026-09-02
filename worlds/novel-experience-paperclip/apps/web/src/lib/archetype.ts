/**
 * "Jouw smaakprofiel" archetype (operator 2026-07-22): a fun, shareable label
 * derived from the five taste axes the guest set in the onboarding quiz.
 * Pure client-side mapping — no backend, recomputed whenever axes change.
 *
 * Axis polarity (mirrors the quiz sliders): +1 = the FIRST word of the axis
 * name, −1 = the second. E.g. active_calm: +1 actief, −1 kalm.
 *
 * Each archetype scores on its two signature axes; the highest wins. A profile
 * without a clear lean (best score < 0.5) stays "De Ontdekker" — balanced
 * tastes are a real archetype, not a failure case.
 */

export interface ArchetypeAxes {
  active_calm: number;
  handson_spectator: number;
  novelty_comfort: number;
  heady_sensory: number;
  lively_intimate: number;
}

export type ArchetypeKey =
  | "avonturier" // actief + nieuw: always up for the wilder card
  | "fijnproever" // zintuiglijk + intiem: taste, texture, candlelight
  | "cultuurvos" // cerebraal + toeschouwer: galleries, theatre, stories
  | "levensgenieter" // levendig + hands-on: in the middle of it, glass raised
  | "ontdekker"; // balanced: tries a bit of everything

export function tasteArchetype(axes: ArchetypeAxes): ArchetypeKey {
  const scores: Record<Exclude<ArchetypeKey, "ontdekker">, number> = {
    avonturier: axes.active_calm + axes.novelty_comfort,
    fijnproever: -axes.heady_sensory + -axes.lively_intimate,
    cultuurvos: axes.heady_sensory + -axes.handson_spectator,
    levensgenieter: axes.lively_intimate + axes.handson_spectator,
  };
  let best: Exclude<ArchetypeKey, "ontdekker"> = "avonturier";
  for (const key of Object.keys(scores) as Array<keyof typeof scores>) {
    if (scores[key] > scores[best]) best = key;
  }
  return scores[best] >= 0.5 ? best : "ontdekker";
}
