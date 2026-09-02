import { describe, expect, it } from "vitest";
import {
  AUTOMATED_MESSAGE_ALLOWLIST,
  ADMIN_ONLY_ACTIONS,
  assertOutboundAllowed,
  assertAdminActionAllowed,
  assertAudienceSendAllowed,
  assertCategoryOptInAllowed,
  canSendCategoryToUser,
  hasAcceptedTerms,
  dayOfSequence,
  FEEDBACK_TRIGGERS,
  feedbackAsksForBooking,
  findAllowedOutbound,
  isOutboundAllowed,
  isTransactionalCategory,
  MESSAGE_INITIATORS,
  OUTBOUND_TRIGGERS,
  TRANSACTIONAL_CATEGORY_KEYS,
} from "../messaging-policy";

describe("messaging governance policy (operator directive 2026-07-01)", () => {
  it("permits exactly the operator's five customer lifecycle touchpoints", () => {
    const customer = AUTOMATED_MESSAGE_ALLOWLIST.filter(
      (a) => a.audience === "customer" && a.initiator === "system_event",
    ).map((a) => `${a.trigger}:${a.channel}`);
    expect(customer).toEqual(
      expect.arrayContaining([
        "account_created:email",
        "booking_created:email",
        "booking_confirmed:email",
        "booking_confirmed_whatsapp:whatsapp",
        "day_of_reveal:whatsapp",
      ]),
    );
  });

  it("allowlisted sends resolve; anything else is rejected", () => {
    expect(isOutboundAllowed("day_of_reveal", "whatsapp")).toBe(true);
    expect(isOutboundAllowed("account_created", "email")).toBe(true);
    // Not on the list — the kinds of thing an autonomous agent must never invent:
    expect(isOutboundAllowed("re_engagement", "email")).toBe(false);
    expect(isOutboundAllowed("winback", "push")).toBe(false);
    expect(isOutboundAllowed("cart_abandon", "whatsapp")).toBe(false);
    expect(isOutboundAllowed("newsletter", "email")).toBe(false);
  });

  it("throws on any non-allowlisted trigger (no autonomous marketing/nurture)", () => {
    expect(() =>
      assertOutboundAllowed({ trigger: "re_engagement", channel: "email" }),
    ).toThrow(/Messaging policy violation/);
    expect(() =>
      assertOutboundAllowed({ trigger: "promo", channel: "push" }),
    ).toThrow(/Messaging policy violation/);
  });

  it("forbids free-form customer/partner automated sends (template-only)", () => {
    expect(() =>
      assertOutboundAllowed({ trigger: "day_of_reveal", channel: "whatsapp", freeform: true }),
    ).toThrow(/template-only/);
  });

  it("rejects a mismatched template for an allowed trigger", () => {
    expect(() =>
      assertOutboundAllowed({
        trigger: "day_of_reveal",
        channel: "whatsapp",
        templateId: "some_other_template",
      }),
    ).toThrow(/must use template/);
    expect(
      assertOutboundAllowed({
        trigger: "day_of_reveal",
        channel: "whatsapp",
        templateId: "user_dayof_whatsapp",
      }).templateId,
    ).toBe("user_dayof_whatsapp");
  });

  it("has no autonomous/agent initiator — only system_event or admin", () => {
    expect([...MESSAGE_INITIATORS]).toEqual(["system_event", "admin"]);
    for (const row of AUTOMATED_MESSAGE_ALLOWLIST) {
      expect(MESSAGE_INITIATORS).toContain(row.initiator);
    }
  });

  it("every allowlisted automated send is transactional (no automated marketing)", () => {
    for (const row of AUTOMATED_MESSAGE_ALLOWLIST) {
      expect(row.category).toBe("transactional");
      expect(row.templateId.length).toBeGreaterThan(0);
    }
  });

  it("admin escape hatch: broadcast is marketing+opt-in, cs_reply/start_flow are transactional", () => {
    const actions = Object.fromEntries(ADMIN_ONLY_ACTIONS.map((a) => [a.action, a]));
    // start_flow added 2026-07-08 (operator): an admin manually starts an
    // admin-authored WhatsApp game on a booking from the Ops console.
    expect(Object.keys(actions).sort()).toEqual([
      "audience_broadcast", "cs_reply", "partner_pitch", "start_flow",
    ]);
    expect(actions["audience_broadcast"]!.category).toBe("marketing");
    expect(actions["audience_broadcast"]!.requiresMarketingConsent).toBe(true);
    expect(actions["cs_reply"]!.requiresMarketingConsent).toBe(false);
    expect(actions["start_flow"]!.category).toBe("transactional");
    expect(actions["start_flow"]!.requiresMarketingConsent).toBe(false);
    // partner_pitch (2026-08-07): marketing, because the venue is not a partner
    // yet. requiresMarketingConsent is false because a VENUE has no
    // marketingOptIn flag — the opt-out obligation is met by
    // outreach_suppressions instead. It must NOT appear in the automated
    // allowlist; automated marketing stays forbidden.
    expect(actions["partner_pitch"]!.category).toBe("marketing");
    expect(actions["partner_pitch"]!.requiresMarketingConsent).toBe(false);
    expect(AUTOMATED_MESSAGE_ALLOWLIST.some((r) => r.templateId === "partner_pitch_email")).toBe(false);
  });

  it("assertAdminActionAllowed governs cs_reply free-form by the 24h window", () => {
    // free-form permitted inside the window; template-only outside.
    expect(() => assertAdminActionAllowed("cs_reply", { freeform: true, withinServiceWindow: true })).not.toThrow();
    expect(() => assertAdminActionAllowed("cs_reply", { freeform: true, withinServiceWindow: false })).toThrow(
      /service\s+window/,
    );
    // template send (not free-form) is always fine, window or not.
    expect(() => assertAdminActionAllowed("cs_reply", { freeform: false, withinServiceWindow: false })).not.toThrow();
    // unknown action is rejected.
    expect(() => assertAdminActionAllowed("blast_everyone")).toThrow(/not an admin-only action/);
    // a real action returns its row.
    expect(assertAdminActionAllowed("audience_broadcast").category).toBe("marketing");
  });

  it("findAllowedOutbound returns the row with its audience + initiator", () => {
    const row = findAllowedOutbound("partner_outreach", "email");
    expect(row?.audience).toBe("partner");
    expect(row?.initiator).toBe("admin");
  });

  // ── categories + consent (operator directive part 2) ────────────────────
  describe("transactional vs marketing consent", () => {
    it("transactional always sends, regardless of marketing opt-in", () => {
      expect(canSendCategoryToUser("transactional", { marketingOptIn: false })).toBe(true);
      expect(canSendCategoryToUser("transactional", { marketingOptIn: true })).toBe(true);
    });

    it("marketing sends only to opted-in users", () => {
      expect(canSendCategoryToUser("marketing", { marketingOptIn: true })).toBe(true);
      expect(canSendCategoryToUser("marketing", { marketingOptIn: false })).toBe(false);
    });

    it("assertAudienceSendAllowed throws for a non-opted-in recipient", () => {
      expect(() =>
        assertAudienceSendAllowed("marketing", { marketingOptIn: false }),
      ).toThrow(/without marketing/);
      expect(() =>
        assertAudienceSendAllowed("marketing", { marketingOptIn: true }),
      ).not.toThrow();
      // booking confirmation etc. never blocked by opt-in:
      expect(() =>
        assertAudienceSendAllowed("transactional", { marketingOptIn: false }),
      ).not.toThrow();
    });

    it("hasAcceptedTerms reflects the T&C timestamp", () => {
      expect(hasAcceptedTerms({ termsAcceptedAt: null })).toBe(false);
      expect(hasAcceptedTerms({ termsAcceptedAt: "" })).toBe(false);
      expect(hasAcceptedTerms({ termsAcceptedAt: "2026-07-01T10:00:00Z" })).toBe(true);
    });
  });

  // ── day-of experience sequence ──────────────────────────────────────────
  describe("day-of experience sequence", () => {
    it("is an ordered sequence (reveal → post-activity → game offer → game)", () => {
      const seq = dayOfSequence().map((a) => a.trigger);
      expect(seq).toEqual([
        "day_of_reveal",
        "dayof_post_activity",
        "dayof_dinner_game_offer",
        "dayof_dinner_game",
      ]);
    });

    it("the game only fires in reply to a user button (reply-gated)", () => {
      const game = findAllowedOutbound("dayof_dinner_game", "whatsapp");
      expect(game?.replyGated).toBe(true);
    });

    it("the game offer uses interactive reply buttons; directions use a CTA/map", () => {
      expect(findAllowedOutbound("dayof_dinner_game_offer", "whatsapp")?.whatsapp).toEqual({
        type: "interactive",
        interactive: "reply_buttons",
      });
      expect(findAllowedOutbound("day_of_reveal", "whatsapp")?.whatsapp?.interactive).toBe(
        "cta_url",
      );
    });
  });

  // ── transactional category enforcement (NOVA-3866) ──────────────────────
  describe("transactional category enforcement", () => {
    it("TRANSACTIONAL_CATEGORY_KEYS covers all booking + day-of categories", () => {
      expect(TRANSACTIONAL_CATEGORY_KEYS).toContain("booking_confirmation");
      expect(TRANSACTIONAL_CATEGORY_KEYS).toContain("day_of_reminder");
      expect(TRANSACTIONAL_CATEGORY_KEYS).toContain("day_of_reveal");
      expect(TRANSACTIONAL_CATEGORY_KEYS).toContain("dayof_post_activity");
      expect(TRANSACTIONAL_CATEGORY_KEYS).toContain("dayof_dinner_game_offer");
      expect(TRANSACTIONAL_CATEGORY_KEYS).toContain("dayof_dinner_game");
    });

    it("isTransactionalCategory identifies transactional categories", () => {
      for (const key of TRANSACTIONAL_CATEGORY_KEYS) {
        expect(isTransactionalCategory(key)).toBe(true);
      }
    });

    it("isTransactionalCategory returns false for non-transactional categories", () => {
      expect(isTransactionalCategory("general")).toBe(false);
      expect(isTransactionalCategory("review_request")).toBe(false);
      expect(isTransactionalCategory("marketing_newsletter")).toBe(false);
      expect(isTransactionalCategory("")).toBe(false);
    });

    it("assertCategoryOptInAllowed allows opting IN to any category", () => {
      for (const key of TRANSACTIONAL_CATEGORY_KEYS) {
        expect(() => assertCategoryOptInAllowed(key, true)).not.toThrow();
      }
      expect(() => assertCategoryOptInAllowed("general", true)).not.toThrow();
    });

    it("assertCategoryOptInAllowed allows opting OUT of non-transactional categories", () => {
      expect(() => assertCategoryOptInAllowed("general", false)).not.toThrow();
      expect(() => assertCategoryOptInAllowed("review_request", false)).not.toThrow();
      expect(() => assertCategoryOptInAllowed("marketing_newsletter", false)).not.toThrow();
    });

    it("assertCategoryOptInAllowed throws when opting out of any transactional category", () => {
      for (const key of TRANSACTIONAL_CATEGORY_KEYS) {
        expect(() => assertCategoryOptInAllowed(key, false)).toThrow(
          /transactional category/,
        );
      }
    });

    it("assertCategoryOptInAllowed error message names the category and references governance doc", () => {
      expect(() => assertCategoryOptInAllowed("booking_confirmation", false)).toThrow(
        /booking_confirmation/,
      );
      expect(() => assertCategoryOptInAllowed("booking_confirmation", false)).toThrow(
        /messaging-governance\.md/,
      );
    });
  });

  // ── post-experience feedback (operator directive 2026-07-01, part 3) ─────
  describe("post-experience feedback asks", () => {
    it("all three feedback asks are allowlisted transactional WhatsApp 1–5 buttons", () => {
      for (const trigger of FEEDBACK_TRIGGERS) {
        const row = findAllowedOutbound(trigger, "whatsapp");
        expect(row?.category).toBe("transactional");
        expect(row?.initiator).toBe("system_event");
        expect(row?.whatsapp).toEqual({ type: "interactive", interactive: "reply_buttons" });
      }
    });

    it("feedback asks are NOT part of the day-of experience sequence", () => {
      const seq = dayOfSequence().map((a) => a.trigger);
      for (const trigger of FEEDBACK_TRIGGERS) expect(seq).not.toContain(trigger);
    });

    it("always asks overall; asks activity/restaurant only when that slot was there", () => {
      expect(feedbackAsksForBooking({ hadActivity: true, hadRestaurant: true })).toEqual([
        "dayof_feedback_activity",
        "dayof_feedback_restaurant",
        "dayof_feedback_overall",
      ]);
      expect(feedbackAsksForBooking({ hadActivity: true, hadRestaurant: false })).toEqual([
        "dayof_feedback_activity",
        "dayof_feedback_overall",
      ]);
      expect(feedbackAsksForBooking({ hadActivity: false, hadRestaurant: true })).toEqual([
        "dayof_feedback_restaurant",
        "dayof_feedback_overall",
      ]);
      expect(feedbackAsksForBooking({ hadActivity: false, hadRestaurant: false })).toEqual([
        "dayof_feedback_overall",
      ]);
    });
  });
});

describe("payment_succeeded outbound trigger (Task 2)", () => {
  it("includes payment_succeeded as a valid outbound trigger", () => {
    expect(OUTBOUND_TRIGGERS).toContain("payment_succeeded");
  });

  it("payment_succeeded is allowlisted for email, transactional, template-only", () => {
    const row = findAllowedOutbound("payment_succeeded", "email");
    expect(row).toBeDefined();
    expect(row?.category).toBe("transactional");
    expect(row?.initiator).toBe("system_event");
    expect(row?.audience).toBe("customer");
    expect(row?.templateId.length).toBeGreaterThan(0);
  });

  it("payment_succeeded is not permitted on whatsapp/sms (push added web push Phase 3)", () => {
    expect(isOutboundAllowed("payment_succeeded", "whatsapp")).toBe(false);
    expect(isOutboundAllowed("payment_succeeded", "sms")).toBe(false);
  });
});

describe("web push allowlist (Phase 3, operator-approved 2026-07-12)", () => {
  const PUSH_TRIGGERS = [
    "account_created",
    "booking_created",
    "booking_confirmed",
    "payment_succeeded",
  ] as const;

  it("mirrors the four email lifecycle triggers on the push channel", () => {
    expect(isOutboundAllowed("account_created", "push")).toBe(true);
    expect(isOutboundAllowed("booking_created", "push")).toBe(true);
    expect(isOutboundAllowed("booking_confirmed", "push")).toBe(true);
    expect(isOutboundAllowed("payment_succeeded", "push")).toBe(true);
  });

  it("each push row is transactional, system_event, customer, template-only", () => {
    for (const trigger of PUSH_TRIGGERS) {
      const row = findAllowedOutbound(trigger, "push");
      expect(row).toBeDefined();
      expect(row?.category).toBe("transactional");
      expect(row?.initiator).toBe("system_event");
      expect(row?.audience).toBe("customer");
      expect(row?.templateId.length).toBeGreaterThan(0);
    }
  });

  it("uses the mirrored push template ids", () => {
    expect(findAllowedOutbound("account_created", "push")?.templateId).toBe("user_welcome_push");
    expect(findAllowedOutbound("booking_created", "push")?.templateId).toBe(
      "user_booking_received_push",
    );
    expect(findAllowedOutbound("booking_confirmed", "push")?.templateId).toBe(
      "user_booking_confirmed_push",
    );
    expect(findAllowedOutbound("payment_succeeded", "push")?.templateId).toBe(
      "user_payment_succeeded_push",
    );
  });

  it("does NOT push-allowlist day-of triggers (WhatsApp-only)", () => {
    // day_of_reveal is a WhatsApp send; there is no autonomous push for it.
    expect(() =>
      assertOutboundAllowed({ trigger: "day_of_reveal", channel: "push" }),
    ).toThrow(/Messaging policy violation/);
    expect(isOutboundAllowed("day_of_reveal", "push")).toBe(false);
  });
});

describe("flows v2 allowlist (2026-07-09)", () => {
  it("dayof_flow is allowlisted: whatsapp, flow-node content only", () => {
    expect(() =>
      assertOutboundAllowed({
        trigger: "dayof_flow",
        channel: "whatsapp",
        templateId: "whatsapp_flow_node",
      }),
    ).not.toThrow();
  });

  it("flow_game_start is allowlisted: whatsapp, flow-node content only", () => {
    expect(() =>
      assertOutboundAllowed({
        trigger: "flow_game_start",
        channel: "whatsapp",
        templateId: "whatsapp_flow_node",
      }),
    ).not.toThrow();
  });

  it("neither new trigger permits email", () => {
    expect(() =>
      assertOutboundAllowed({ trigger: "dayof_flow", channel: "email" }),
    ).toThrow();
    expect(() =>
      assertOutboundAllowed({ trigger: "flow_game_start", channel: "email" }),
    ).toThrow();
  });
});

describe("email_verification trigger (operator-approved 2026-07-16, NOVA-316)", () => {
  it("allowlists email_verification (operator-approved 2026-07-16, NOVA-316)", () => {
    expect(OUTBOUND_TRIGGERS).toContain("email_verification");
  });
});

describe("essentials_24h trigger (spec H4, 2026-07-23)", () => {
  it("allows push + email with their templates", () => {
    expect(
      assertOutboundAllowed({
        trigger: "essentials_24h",
        channel: "push",
        templateId: "user_essentials_24h_push",
      }),
    ).toMatchObject({ category: "transactional", audience: "customer" });
    expect(
      assertOutboundAllowed({
        trigger: "essentials_24h",
        channel: "email",
        templateId: "user_essentials_24h_email",
      }),
    ).toMatchObject({ category: "transactional" });
  });

  it("allows whatsapp as a template-only send (Meta `essentials_24h` approved 2026-07-24)", () => {
    const row = assertOutboundAllowed({
      trigger: "essentials_24h",
      channel: "whatsapp",
      templateId: "essentials_24h",
    });
    expect(row).toMatchObject({
      category: "transactional",
      audience: "customer",
      whatsapp: { type: "template" },
    });
  });

  it("still rejects a mismatched whatsapp template id", () => {
    expect(() =>
      assertOutboundAllowed({
        trigger: "essentials_24h",
        channel: "whatsapp",
        templateId: "user_essentials_24h_push",
      }),
    ).toThrow(/must use template/);
  });
});
