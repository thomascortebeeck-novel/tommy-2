import { describe, it, expect } from "vitest";
import { buildOtpTemplatePayload } from "../lib/whatsappOtpPayload";

describe("buildOtpTemplatePayload", () => {
  it("builds a URL-type button (not copy_code) — the 2026-07-22 regression", () => {
    const payload = buildOtpTemplatePayload("+32470123456", "verify_code_1", "nl", "123456");
    const button = payload.template.components.find((c) => c.type === "button");
    expect(button?.sub_type).toBe("url");
    expect(button?.parameters).toEqual([{ type: "text", text: "123456" }]);
    // The bug this guards: sending "copy_code"/"coupon_code" against a
    // template whose approved button component is actually type URL.
    expect(button?.sub_type).not.toBe("copy_code");
  });

  it("puts the code in the body parameter too", () => {
    const payload = buildOtpTemplatePayload("+32470123456", "verify_code_1", "en_US", "654321");
    const body = payload.template.components.find((c) => c.type === "body");
    expect(body?.parameters).toEqual([{ type: "text", text: "654321" }]);
  });

  it("sets the recipient, template name, and language code from the arguments", () => {
    const payload = buildOtpTemplatePayload("+32499999999", "verify_code_1", "nl", "111111");
    expect(payload.to).toBe("+32499999999");
    expect(payload.template.name).toBe("verify_code_1");
    expect(payload.template.language.code).toBe("nl");
    expect(payload.messaging_product).toBe("whatsapp");
    expect(payload.type).toBe("template");
  });
});
