import { describe, expect, it } from "vitest";
import {
  AUDIT_ONLY_TEMPLATES,
  buildCreateTemplatePayload,
  diffTemplates,
  TEMPLATE_BUTTON_MAX,
  WHATSAPP_TEMPLATE_CATALOG,
} from "../scripts/whatsapp-templates-setup";

/** {{n}} params referenced by a template body, as sorted numbers. */
function paramsOf(body: string): number[] {
  return [...body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1])).sort((a, b) => a - b);
}

describe("WhatsApp template catalog (Meta acceptance invariants)", () => {
  it("every entry is UTILITY with a valid Meta name and known language", () => {
    for (const spec of WHATSAPP_TEMPLATE_CATALOG) {
      expect(spec.category).toBe("UTILITY");
      expect(spec.name).toMatch(/^[a-z0-9_]+$/);
      expect(["nl", "en_US"]).toContain(spec.language);
    }
  });

  it("params are sequential from {{1}} and each has exactly one sample", () => {
    for (const spec of WHATSAPP_TEMPLATE_CATALOG) {
      const params = paramsOf(spec.bodyText);
      expect(params, `${spec.name}/${spec.language}`).toEqual(
        Array.from({ length: params.length }, (_, i) => i + 1),
      );
      expect(spec.examples, `${spec.name}/${spec.language}`).toHaveLength(params.length);
    }
  });

  it("bodies never start or end with a param (Meta rejects floating params)", () => {
    for (const spec of WHATSAPP_TEMPLATE_CATALOG) {
      expect(spec.bodyText.startsWith("{{"), `${spec.name}/${spec.language}`).toBe(false);
      expect(spec.bodyText.trimEnd().endsWith("}}"), `${spec.name}/${spec.language}`).toBe(false);
    }
  });

  it("sample values are single-line (param values may not contain newlines)", () => {
    for (const spec of WHATSAPP_TEMPLATE_CATALOG) {
      for (const sample of spec.examples) expect(sample).not.toMatch(/\n/);
    }
  });

  it("quick-reply labels respect Meta's 25-char template button limit", () => {
    for (const spec of WHATSAPP_TEMPLATE_CATALOG) {
      for (const label of spec.quickReplies ?? []) {
        expect(label.length, `${spec.name}/${spec.language} "${label}"`).toBeLessThanOrEqual(
          TEMPLATE_BUTTON_MAX,
        );
      }
    }
  });

  it("quick-reply labels carry no emoji/newlines (Meta #2388060: buttons reject them)", () => {
    for (const spec of WHATSAPP_TEMPLATE_CATALOG) {
      for (const label of spec.quickReplies ?? []) {
        expect(label, `${spec.name}/${spec.language}`).not.toMatch(/\p{Extended_Pictographic}/u);
        expect(label).not.toMatch(/\n/);
      }
    }
  });

  it("essentials_24h exists in nl + en_US, each with a window-opening button", () => {
    const langs = WHATSAPP_TEMPLATE_CATALOG.filter((s) => s.name === "essentials_24h");
    expect(langs.map((s) => s.language).sort()).toEqual(["en_US", "nl"]);
    for (const spec of langs) expect(spec.quickReplies?.length).toBe(1);
  });
});

describe("buildCreateTemplatePayload", () => {
  it("emits BODY with samples plus a BUTTONS component when quick replies exist", () => {
    const essentials = WHATSAPP_TEMPLATE_CATALOG.find(
      (s) => s.name === "essentials_24h" && s.language === "nl",
    )!;
    const payload = buildCreateTemplatePayload(essentials) as {
      name: string;
      language: string;
      category: string;
      components: Record<string, unknown>[];
    };
    expect(payload.name).toBe("essentials_24h");
    expect(payload.language).toBe("nl");
    expect(payload.category).toBe("UTILITY");
    expect(payload.components[0]).toMatchObject({
      type: "BODY",
      example: { body_text: [essentials.examples] },
    });
    expect(payload.components[1]).toMatchObject({
      type: "BUTTONS",
      buttons: [{ type: "QUICK_REPLY", text: "Helder!" }],
    });
  });

  it("omits BUTTONS for button-less templates", () => {
    const declined = WHATSAPP_TEMPLATE_CATALOG.find(
      (s) => s.name === "user_booking_declined" && s.language === "nl",
    )!;
    const payload = buildCreateTemplatePayload(declined) as { components: unknown[] };
    expect(payload.components).toHaveLength(1);
  });
});

describe("diffTemplates", () => {
  it("splits catalog into present/missing and reports audit-only status", () => {
    const live = [
      { name: "essentials_24h", language: "nl", status: "APPROVED" },
      { name: "verify_code_1", language: "nl", status: "APPROVED" },
    ];
    const diff = diffTemplates(live);
    expect(diff.present).toHaveLength(1);
    expect(diff.present[0]!.status).toBe("APPROVED");
    expect(diff.missing).toHaveLength(WHATSAPP_TEMPLATE_CATALOG.length - 1);
    expect(diff.auditOnly).toEqual([
      { name: "verify_code_1", language: "nl", status: "APPROVED" },
      { name: "verify_code_1", language: "en_US", status: null },
    ]);
    expect(AUDIT_ONLY_TEMPLATES).toHaveLength(2);
  });
});
