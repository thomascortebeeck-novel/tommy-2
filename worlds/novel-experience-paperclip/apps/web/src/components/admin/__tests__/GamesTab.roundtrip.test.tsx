/**
 * GamesTab editor payload round-trip (review 2026-07-10): toEditorNodes /
 * toPayloadNodes encode the exact server flow payload — step orders, button
 * routing, pinned game families, day-of segments and media. A silent
 * regression here corrupts saved flows, so the pair gets direct coverage.
 */
import { describe, it, expect } from "vitest";
import { toEditorNodes, toPayloadNodes } from "../GamesTab";

type FlowDetail = Parameters<typeof toEditorNodes>[0];

const DETAIL: FlowDetail = {
  id: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
  name: "Round trip",
  trigger: "adhoc",
  active: true,
  kind: "dayof_custom",
  nodes: [
    {
      stepOrder: 1,
      type: "message",
      contentNl: "Goedemorgen {{user_name}}!",
      contentEn: "Good morning {{user_name}}!",
      buttons: [],
      nextRules: [{ condition: "default", match: null, nextStepOrder: 2 }],
      segment: "reveal",
      offsetMin: 0,
      mediaAssetId: "11111111-2222-4333-8444-555555555555",
      mediaUrl: "http://x/y.jpg",
      mediaMime: "image/jpeg",
      mediaSpoilerSafe: true,
    },
    {
      stepOrder: 2,
      type: "buttons",
      contentNl: "Zin in een spel?",
      contentEn: "Up for a game?",
      buttons: [
        { id: "b_yes", titleNl: "Ja!", titleEn: "Yes!", sentiment: "positive" },
        { id: "b_no", titleNl: "Nee", titleEn: "No" },
      ],
      nextRules: [
        { condition: "button_id", match: "b_yes", nextStepOrder: 3 },
        { condition: "button_id", match: "b_no", nextStepOrder: null },
      ],
      segment: "during_activity",
      offsetMin: 25,
    },
    {
      stepOrder: 3,
      type: "game_slot",
      contentNl: null,
      contentEn: null,
      buttons: [],
      nextRules: [],
      segment: "during_restaurant",
      offsetMin: 30,
      slotMode: "pinned",
      pinnedFlowFamilyId: "99999999-8888-4777-8666-555555555555",
    },
  ],
};

describe("GamesTab editor payload round-trip", () => {
  it("detail → editor → payload preserves every load-bearing field", () => {
    const payload = toPayloadNodes(toEditorNodes(DETAIL));

    expect(payload).toEqual([
      {
        stepOrder: 1,
        type: "message",
        contentNl: "Goedemorgen {{user_name}}!",
        contentEn: "Good morning {{user_name}}!",
        segment: "reveal",
        offsetMin: 0,
        mediaAssetId: "11111111-2222-4333-8444-555555555555",
        mediaSpoilerSafe: true,
        nextRules: [{ condition: "default", match: null, nextStepOrder: 2 }],
      },
      {
        stepOrder: 2,
        type: "buttons",
        contentNl: "Zin in een spel?",
        contentEn: "Up for a game?",
        segment: "during_activity",
        offsetMin: 25,
        buttons: [
          { id: "b_yes", titleNl: "Ja!", titleEn: "Yes!", sentiment: "positive" },
          { id: "b_no", titleNl: "Nee", titleEn: "No" },
        ],
        nextRules: [
          { condition: "button_id", match: "b_yes", nextStepOrder: 3 },
          { condition: "button_id", match: "b_no", nextStepOrder: null },
        ],
      },
      {
        stepOrder: 3,
        type: "game_slot",
        contentNl: undefined,
        contentEn: undefined,
        segment: "during_restaurant",
        offsetMin: 30,
        slotMode: "pinned",
        pinnedFlowFamilyId: "99999999-8888-4777-8666-555555555555",
        nextRules: [],
      },
    ]);
  });

  it("is stable: a second round-trip produces the identical payload", () => {
    const once = toPayloadNodes(toEditorNodes(DETAIL));
    // Rebuild a detail from the first payload and round-trip again.
    const detail2: FlowDetail = {
      ...DETAIL,
      nodes: once.map((n) => ({
        stepOrder: n.stepOrder,
        type: n.type,
        contentNl: n.contentNl ?? null,
        contentEn: n.contentEn ?? null,
        buttons: (n as { buttons?: FlowDetail["nodes"][number]["buttons"] }).buttons ?? [],
        nextRules: n.nextRules,
        segment: (n as { segment?: string }).segment ?? null,
        offsetMin: (n as { offsetMin?: number }).offsetMin ?? 0,
        slotMode: (n as { slotMode?: string }).slotMode ?? null,
        pinnedFlowFamilyId: (n as { pinnedFlowFamilyId?: string }).pinnedFlowFamilyId ?? null,
        mediaAssetId: (n as { mediaAssetId?: string }).mediaAssetId ?? null,
        mediaSpoilerSafe: (n as { mediaSpoilerSafe?: boolean }).mediaSpoilerSafe ?? false,
      })),
    };
    expect(toPayloadNodes(toEditorNodes(detail2))).toEqual(once);
  });

  it("directions nodes round-trip target + caption (Phase 5)", () => {
    const detail: FlowDetail = {
      ...DETAIL,
      nodes: [{
        stepOrder: 1,
        type: "directions",
        contentNl: "Tijd om te vertrekken!",
        contentEn: "Time to head out!",
        buttons: [],
        nextRules: [],
        segment: "before_first",
        offsetMin: -10,
        directionsTarget: "first_venue",
      }],
    };
    const [node] = toPayloadNodes(toEditorNodes(detail)) as Array<Record<string, unknown>>;
    expect(node!["type"]).toBe("directions");
    expect(node!["directionsTarget"]).toBe("first_venue");
    expect(node!["offsetMin"]).toBe(-10);
    expect(node!["contentNl"]).toBe("Tijd om te vertrekken!");
    // A directions row missing its target defaults to the node's own leg.
    const detail2: FlowDetail = {
      ...DETAIL,
      nodes: [{ ...detail.nodes[0]!, directionsTarget: null }],
    };
    const [fallback] = toPayloadNodes(toEditorNodes(detail2)) as Array<Record<string, unknown>>;
    expect(fallback!["directionsTarget"]).toBe("next_venue");
  });

  it("mediaSource round-trips on any node type and is omitted when unset (NOVA-315)", () => {
    const detail: FlowDetail = {
      ...DETAIL,
      nodes: [{
        stepOrder: 1,
        type: "message",
        contentNl: "Kijk eens wat een mooie plek!",
        contentEn: "Look at this lovely spot!",
        buttons: [],
        nextRules: [{ condition: "default", match: null, nextStepOrder: null }],
        segment: "during_first_leg",
        offsetMin: 5,
        mediaSource: "first_venue",
      }],
    };
    const [node] = toPayloadNodes(toEditorNodes(detail)) as Array<Record<string, unknown>>;
    expect(node!["mediaSource"]).toBe("first_venue");
    expect(node!["contentNl"]).toBe("Kijk eens wat een mooie plek!");
    // Unset mediaSource is omitted from the payload entirely, not sent as "".
    const detail2: FlowDetail = {
      ...DETAIL,
      nodes: [{ ...detail.nodes[0]!, mediaSource: null }],
    };
    const [bare] = toPayloadNodes(toEditorNodes(detail2)) as Array<Record<string, unknown>>;
    expect(bare!["mediaSource"]).toBeUndefined();
  });

  it("a game slot without explicit mode defaults to matched and drops the pinned family", () => {
    const detail: FlowDetail = {
      ...DETAIL,
      nodes: [{
        stepOrder: 1,
        type: "game_slot",
        contentNl: null,
        contentEn: null,
        buttons: [],
        nextRules: [],
        segment: "between",
        offsetMin: 5,
        slotMode: null,
        pinnedFlowFamilyId: "99999999-8888-4777-8666-555555555555",
      }],
    };
    const [slot] = toPayloadNodes(toEditorNodes(detail)) as Array<Record<string, unknown>>;
    expect(slot!["slotMode"]).toBe("matched");
    expect(slot!["pinnedFlowFamilyId"]).toBeUndefined();
  });
});
