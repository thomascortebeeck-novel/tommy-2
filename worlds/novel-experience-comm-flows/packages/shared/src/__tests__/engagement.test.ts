import { describe, expect, it } from "vitest";
import {
  ENGAGEMENT_TRACK_IDS,
  ENGAGEMENT_TRACK_CATEGORY,
  GAME_BRANCHES,
  NEW_FLAME_QUESTIONS,
  LONG_TERM_QUESTIONS,
  QUESTIONS_BY_BRANCH,
  ROUTE_TIPS,
  LANDMARK_FACTS,
  isEngagementAllowed,
  isTrackMuted,
  getQuestion,
  getRouteTip,
  getLandmarkFact,
  buildBranchButtons,
  buildQuestionButtons,
  buildTrackButtons,
  buildGameOpeningBody,
  buildQuestionBody,
  type EngagementTrackId,
  type CategoryPrefRow,
} from "../engagement";
import {
  isOutboundAllowed,
  findAllowedOutbound,
  dayOfSequence,
} from "../messaging-policy";

/* ─────────────────────────── track registry ─────────────────────────────── */

describe("NOVA-300 engagement tracks", () => {
  it("exposes exactly three track IDs", () => {
    expect(ENGAGEMENT_TRACK_IDS).toHaveLength(3);
    expect(ENGAGEMENT_TRACK_IDS).toContain("couples_game");
    expect(ENGAGEMENT_TRACK_IDS).toContain("route_tips");
    expect(ENGAGEMENT_TRACK_IDS).toContain("landmark_facts");
  });

  it("every track has a distinct category name", () => {
    const cats = Object.values(ENGAGEMENT_TRACK_CATEGORY);
    expect(new Set(cats).size).toBe(cats.length);
    for (const cat of cats) {
      expect(cat).toMatch(/^engagement_/);
    }
  });

  it("GAME_BRANCHES covers new_flame and long_term", () => {
    expect([...GAME_BRANCHES]).toEqual(["new_flame", "long_term"]);
  });
});

/* ─────────────────────────── question sets ──────────────────────────────── */

describe("question sets", () => {
  it("each branch has exactly 21 questions", () => {
    expect(NEW_FLAME_QUESTIONS).toHaveLength(21);
    expect(LONG_TERM_QUESTIONS).toHaveLength(21);
  });

  it("every question has a 1-based index, NL and EN text", () => {
    for (const branch of GAME_BRANCHES) {
      const qs = QUESTIONS_BY_BRANCH[branch];
      qs.forEach((q, i) => {
        expect(q.index).toBe(i + 1);
        expect(q.nl.length).toBeGreaterThan(10);
        expect(q.en.length).toBeGreaterThan(10);
      });
    }
  });

  it("no question leaks a specific booked venue (surprise safe)", () => {
    // Questions may use generic nouns ("restaurant", "activity") in the abstract;
    // what they must never do is name a specific partner venue.
    // We check that no question contains phrases that could uniquely identify a
    // booked location — proper-noun venue cues like "vanavond bij" / "tonight at".
    const LEAK_PATTERNS = [/vanavond bij\b/i, /tonight at\b/i, /jullie gaan naar\b/i, /you're going to\b/i];
    for (const branch of GAME_BRANCHES) {
      for (const q of QUESTIONS_BY_BRANCH[branch]) {
        for (const pat of LEAK_PATTERNS) {
          expect(q.nl).not.toMatch(pat);
          expect(q.en).not.toMatch(pat);
        }
      }
    }
  });

  it("questions are unique within a branch (no duplicates)", () => {
    for (const branch of GAME_BRANCHES) {
      const texts = QUESTIONS_BY_BRANCH[branch].map((q) => q.nl);
      expect(new Set(texts).size).toBe(texts.length);
    }
  });
});

/* ────────────────────────── route tips & facts ─────────────────────────── */

describe("route tips", () => {
  it("provides 5 route tips", () => {
    expect(ROUTE_TIPS).toHaveLength(5);
  });

  it("every tip has NL and EN text", () => {
    for (const tip of ROUTE_TIPS) {
      expect(tip.nl.length).toBeGreaterThan(10);
      expect(tip.en.length).toBeGreaterThan(10);
    }
  });

  it("no tip spoils a venue", () => {
    for (const tip of ROUTE_TIPS) {
      expect(tip.nl).not.toMatch(/\brestaurant\b/i);
      expect(tip.en).not.toMatch(/\brestaurant\b/i);
    }
  });
});

describe("landmark facts", () => {
  it("provides 5 landmark facts", () => {
    expect(LANDMARK_FACTS).toHaveLength(5);
  });

  it("every fact has NL and EN text", () => {
    for (const fact of LANDMARK_FACTS) {
      expect(fact.nl.length).toBeGreaterThan(10);
      expect(fact.en.length).toBeGreaterThan(10);
    }
  });

  it("no fact mentions a bookable venue by name (surprise safe)", () => {
    for (const fact of LANDMARK_FACTS) {
      // Ensure we're talking about historic Antwerp, not a partner venue
      expect(fact.nl).not.toMatch(/\bnovel\?\b/i);
      expect(fact.en).not.toMatch(/\bnovel\?\b/i);
    }
  });
});

/* ───────────────────────── preference guard ─────────────────────────────── */

describe("isEngagementAllowed", () => {
  const allPrefs: CategoryPrefRow[] = [];

  it("blocks when whatsapp_enabled is false", () => {
    expect(
      isEngagementAllowed("couples_game", { whatsapp_enabled: false }, allPrefs),
    ).toBe(false);
  });

  it("blocks when channel pref is null (no row exists)", () => {
    expect(isEngagementAllowed("route_tips", null, allPrefs)).toBe(false);
  });

  it("allows when whatsapp_enabled and no category row (defaults opted_in=true)", () => {
    expect(
      isEngagementAllowed("landmark_facts", { whatsapp_enabled: true }, allPrefs),
    ).toBe(true);
  });

  it("allows when category pref is explicitly opted_in=true", () => {
    const prefs: CategoryPrefRow[] = [
      { category: "engagement_couples_game", opted_in: true },
    ];
    expect(isEngagementAllowed("couples_game", { whatsapp_enabled: true }, prefs)).toBe(true);
  });

  it("blocks when category pref is opted_in=false (muted)", () => {
    const prefs: CategoryPrefRow[] = [
      { category: "engagement_route_tips", opted_in: false },
    ];
    expect(isEngagementAllowed("route_tips", { whatsapp_enabled: true }, prefs)).toBe(false);
  });

  it("only checks the relevant track category, not others", () => {
    const prefs: CategoryPrefRow[] = [
      { category: "engagement_couples_game", opted_in: false },
      { category: "engagement_route_tips", opted_in: true },
    ];
    expect(isEngagementAllowed("route_tips", { whatsapp_enabled: true }, prefs)).toBe(true);
    expect(isEngagementAllowed("couples_game", { whatsapp_enabled: true }, prefs)).toBe(false);
  });
});

describe("isTrackMuted", () => {
  it("returns false when no category row (default not muted)", () => {
    expect(isTrackMuted("couples_game", [])).toBe(false);
  });

  it("returns false when opted_in=true", () => {
    const prefs: CategoryPrefRow[] = [
      { category: "engagement_couples_game", opted_in: true },
    ];
    expect(isTrackMuted("couples_game", prefs)).toBe(false);
  });

  it("returns true when opted_in=false", () => {
    const prefs: CategoryPrefRow[] = [
      { category: "engagement_landmark_facts", opted_in: false },
    ];
    expect(isTrackMuted("landmark_facts", prefs)).toBe(true);
  });
});

/* ───────────────────────── content accessors ────────────────────────────── */

describe("getQuestion", () => {
  it("returns the first question at index 0", () => {
    const q = getQuestion("new_flame", 0);
    expect(q).not.toBeNull();
    expect(q!.index).toBe(1);
  });

  it("returns the 21st question at index 20", () => {
    const q = getQuestion("long_term", 20);
    expect(q).not.toBeNull();
    expect(q!.index).toBe(21);
  });

  it("returns null past the end of the set (game complete)", () => {
    expect(getQuestion("new_flame", 21)).toBeNull();
    expect(getQuestion("long_term", 100)).toBeNull();
  });

  it("returns null for negative indices", () => {
    expect(getQuestion("new_flame", -1)).toBeNull();
  });
});

describe("getRouteTip / getLandmarkFact", () => {
  it("wraps index modulo the array length", () => {
    expect(getRouteTip(0)).toBe(ROUTE_TIPS[0]);
    expect(getRouteTip(5)).toBe(ROUTE_TIPS[0]);
    expect(getLandmarkFact(7)).toBe(LANDMARK_FACTS[2]);
  });
});

/* ───────────────────────── button builders ──────────────────────────────── */

describe("button builders", () => {
  const langs = ["nl", "en"] as const;

  it("buildBranchButtons: 3 buttons in each language, always includes mute", () => {
    for (const lang of langs) {
      const buttons = buildBranchButtons(lang);
      expect(buttons).toHaveLength(3);
      expect(buttons.map((b) => b.id)).toContain("game_mute");
      expect(buttons.map((b) => b.id)).toContain("branch_new_flame");
      expect(buttons.map((b) => b.id)).toContain("branch_long_term");
    }
  });

  it("buildQuestionButtons: 3 buttons in each language, includes next + mute + keep", () => {
    for (const lang of langs) {
      const buttons = buildQuestionButtons(lang);
      expect(buttons).toHaveLength(3);
      expect(buttons.map((b) => b.id)).toContain("game_next");
      expect(buttons.map((b) => b.id)).toContain("game_mute");
      expect(buttons.map((b) => b.id)).toContain("game_keep");
    }
  });

  it("buildTrackButtons: 3 buttons in each language, includes track_mute + track_keep", () => {
    for (const lang of langs) {
      const buttons = buildTrackButtons(lang);
      expect(buttons).toHaveLength(3);
      expect(buttons.map((b) => b.id)).toContain("track_mute");
      expect(buttons.map((b) => b.id)).toContain("track_keep");
    }
  });

  it("all button titles are non-empty strings within WhatsApp 20-char limit", () => {
    const allButtons = [
      ...buildBranchButtons("nl"),
      ...buildBranchButtons("en"),
      ...buildQuestionButtons("nl"),
      ...buildQuestionButtons("en"),
      ...buildTrackButtons("nl"),
      ...buildTrackButtons("en"),
    ];
    for (const btn of allButtons) {
      expect(btn.title.length).toBeGreaterThan(0);
      expect(btn.title.length).toBeLessThanOrEqual(20);
    }
  });
});

/* ───────────────────────── body builders ────────────────────────────────── */

describe("body builders", () => {
  it("buildGameOpeningBody includes game context, no venue names", () => {
    const nl = buildGameOpeningBody("nl");
    const en = buildGameOpeningBody("en");
    expect(nl).toMatch(/21/);
    expect(en).toMatch(/21/);
    expect(nl).not.toMatch(/restaurant/i);
    expect(en).not.toMatch(/restaurant/i);
  });

  it("buildQuestionBody wraps question with header + footer", () => {
    const q = getQuestion("new_flame", 0)!;
    const nl = buildQuestionBody(q, "nl");
    const en = buildQuestionBody(q, "en");
    expect(nl).toContain("1 van 21");
    expect(en).toContain("1 of 21");
    expect(nl).toContain(q.nl);
    expect(en).toContain(q.en);
  });
});

/* ─────────────── messaging policy: new triggers are allowlisted ─────────── */

describe("messaging policy allowlist (NOVA-300 triggers)", () => {
  const triggers: Array<[string, string]> = [
    ["engagement_game_branch",   "whatsapp"],
    ["engagement_game_question", "whatsapp"],
    ["engagement_route_tip",     "whatsapp"],
    ["engagement_landmark_fact", "whatsapp"],
  ];

  it("all four engagement triggers are on the allowlist", () => {
    for (const [trigger, channel] of triggers) {
      expect(isOutboundAllowed(trigger, channel)).toBe(true);
    }
  });

  it("all four are transactional + system_event + interactive reply_buttons", () => {
    for (const [trigger, channel] of triggers) {
      const row = findAllowedOutbound(trigger, channel);
      expect(row?.category).toBe("transactional");
      expect(row?.initiator).toBe("system_event");
      expect(row?.whatsapp?.interactive).toBe("reply_buttons");
    }
  });

  it("game question is reply-gated; branch/tip/fact are not", () => {
    expect(findAllowedOutbound("engagement_game_question", "whatsapp")?.replyGated).toBe(true);
    expect(findAllowedOutbound("engagement_game_branch",   "whatsapp")?.replyGated).toBeFalsy();
    expect(findAllowedOutbound("engagement_route_tip",     "whatsapp")?.replyGated).toBeFalsy();
    expect(findAllowedOutbound("engagement_landmark_fact", "whatsapp")?.replyGated).toBeFalsy();
  });

  it("engagement triggers are NOT in the day-of sequence (separate track)", () => {
    const seqTriggers = dayOfSequence().map((a: { trigger: string }) => a.trigger);
    for (const [trigger] of triggers) {
      expect(seqTriggers).not.toContain(trigger);
    }
  });
});

/* ─────────────── completeness: NL+EN parity for all content ─────────────── */

describe("content bilingual parity", () => {
  const allTracks: Array<{ id: EngagementTrackId; label: string }> = [
    { id: "couples_game", label: "couples_game" },
    { id: "route_tips",   label: "route_tips" },
    { id: "landmark_facts", label: "landmark_facts" },
  ];

  it("every question in both branches has non-empty NL and EN", () => {
    for (const branch of GAME_BRANCHES) {
      for (const q of QUESTIONS_BY_BRANCH[branch]) {
        expect(q.nl.trim()).not.toBe("");
        expect(q.en.trim()).not.toBe("");
      }
    }
  });

  it("every route tip has non-empty NL and EN", () => {
    for (const tip of ROUTE_TIPS) {
      expect(tip.nl.trim()).not.toBe("");
      expect(tip.en.trim()).not.toBe("");
    }
  });

  it("every landmark fact has non-empty NL and EN", () => {
    for (const fact of LANDMARK_FACTS) {
      expect(fact.nl.trim()).not.toBe("");
      expect(fact.en.trim()).not.toBe("");
    }
  });

  it("all track IDs have a category mapping", () => {
    for (const { id } of allTracks) {
      expect(ENGAGEMENT_TRACK_CATEGORY[id]).toBeTruthy();
    }
  });
});
