/**
 * Offline eval CLI (NOVA-19). Prints precision/coverage for the shipped weights
 * and for any `MATCH_W_*` env overrides, so an operator can see the impact of a
 * weight change before adopting it. Read-only; no DB/network.
 *
 *   pnpm --filter @novel/worker eval
 *   MATCH_W_TASTE_COSINE=0.1 pnpm --filter @novel/worker eval   # see degradation
 */
import { evaluate, formatReport } from "./harness.js";
import { EVAL_POOL, EVAL_CASES } from "./fixtures.js";
import {
  DEFAULT_MATCH_WEIGHTS,
  loadMatchWeights
} from "../match-weights.js";
import { MATCH_EVAL_TARGETS } from "@novel/shared";

const k = MATCH_EVAL_TARGETS.k;

const shipped = evaluate(EVAL_CASES, EVAL_POOL, DEFAULT_MATCH_WEIGHTS, { k });
console.log(formatReport("shipped (§6.2 defaults)", shipped));

const tuned = loadMatchWeights();
const sameAsDefault =
  JSON.stringify(tuned) === JSON.stringify(DEFAULT_MATCH_WEIGHTS);
if (!sameAsDefault) {
  const tunedReport = evaluate(EVAL_CASES, EVAL_POOL, tuned, { k });
  console.log("\n" + formatReport("tuned (MATCH_W_* env overrides)", tunedReport));
}

console.log(
  `\ntargets: precision@1≥${MATCH_EVAL_TARGETS.minPrecisionAt1} ` +
    `precision@${k}≥${MATCH_EVAL_TARGETS.minPrecisionAtK} ` +
    `coverage≥${MATCH_EVAL_TARGETS.minCoverage}`
);
