/**
 * Flow token manifest (comm-flow plan 2026-07-11, Phase 2): the editor's
 * picker/validation, the preview and the worker renderer all consume this
 * vocabulary — a drift or regex mismatch silently blanks tokens in sent copy.
 */
import { describe, it, expect } from "vitest";
import {
  FLOW_TOKENS,
  FLOW_TOKEN_KEYS,
  extractFlowTokens,
  unknownFlowTokens,
  flowTokenSegmentIssues,
  SEGMENT_REVEALED,
} from "../flow-tokens";
import { DAYOF_SEGMENTS } from "../constants";

describe("flow token manifest", () => {
  it("has unique keys that match the renderer's token grammar", () => {
    const keys = FLOW_TOKENS.map((t) => t.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const key of keys) expect(key).toMatch(/^[a-z0-9_]+$/);
  });

  it("covers every day-of segment in SEGMENT_REVEALED", () => {
    for (const seg of DAYOF_SEGMENTS) expect(SEGMENT_REVEALED[seg]).toBeGreaterThanOrEqual(1);
  });

  it("extracts unique tokens, tolerating whitespace", () => {
    expect(extractFlowTokens("Hoi {{user_name}}, om {{ start_time }} bij {{user_name}}")).toEqual([
      "user_name",
      "start_time",
    ]);
    expect(extractFlowTokens("no tokens here")).toEqual([]);
  });

  it("flags unknown tokens (typos would vanish silently at render time)", () => {
    expect(unknownFlowTokens("Hi {{user_naem}} at {{start_time}}")).toEqual(["user_naem"]);
    expect(unknownFlowTokens("{{arrival_time_leg1}}")).toEqual([]);
  });

  it("flags venue tokens placed before their reveal", () => {
    expect(flowTokenSegmentIssues("Naar {{second_venue_name}}!", "before_first")).toEqual([
      "second_venue_name",
    ]);
    expect(flowTokenSegmentIssues("Naar {{second_venue_name}}!", "between")).toEqual([]);
    expect(flowTokenSegmentIssues("{{first_venue_name}}", "reveal")).toEqual([]);
    // Unknown tokens are the unknown-check's job, not the segment check's.
    expect(flowTokenSegmentIssues("{{not_a_token}}", "reveal")).toEqual([]);
  });

  it("applies the stricter pre-anchor rule for negative offsets (Phase 4)", () => {
    // 10 min before the 09:00 reveal, venue 1 is still a secret.
    expect(flowTokenSegmentIssues("{{first_venue_name}}", "reveal", -10)).toEqual([
      "first_venue_name",
    ]);
    expect(flowTokenSegmentIssues("{{first_venue_name}}", "reveal", 0)).toEqual([]);
    // Before the between-legs handover, venue 2 is still a secret.
    expect(flowTokenSegmentIssues("{{second_venue_name}}", "between", -5)).toEqual([
      "second_venue_name",
    ]);
    // Before a leg start, venue 1 has long been revealed.
    expect(flowTokenSegmentIssues("{{first_venue_name}}", "during_first_leg", -10)).toEqual([]);
  });

  it("keeps every key known to itself (picker inserts must validate clean)", () => {
    for (const t of FLOW_TOKENS) {
      expect(FLOW_TOKEN_KEYS.has(t.key)).toBe(true);
      expect(unknownFlowTokens(`{{${t.key}}}`)).toEqual([]);
    }
  });
});
