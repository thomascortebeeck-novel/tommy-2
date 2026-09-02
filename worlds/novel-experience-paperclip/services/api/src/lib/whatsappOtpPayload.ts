/**
 * WhatsApp Cloud API send-message payload for the OTP Authentication
 * template — pulled out as a pure function (2026-07-22) after the inline
 * version shipped an unverified button shape twice in a row (first
 * `sub_type: "copy_code"`/`coupon_code` against a template that doesn't use
 * that component type; Meta's real error: "Button at index 0 must be of
 * type Url"). The approved `verify_code_1` template uses Meta's one-tap
 * autofill button — a `type: "URL"` component whose own URL embeds a
 * `{{1}}` placeholder — verified directly via the Graph API's
 * `message_templates` edge (`button.type === "URL"`). For a URL-type
 * button, the send API only needs the dynamic value as a plain `text`
 * parameter; Meta substitutes it into the button's own URL template
 * server-side.
 */
export interface OtpTemplatePayload {
  messaging_product: "whatsapp";
  to: string;
  type: "template";
  template: {
    name: string;
    language: { code: string };
    components: Array<{
      type: string;
      sub_type?: string;
      index?: string;
      parameters: Array<{ type: string; text: string }>;
    }>;
  };
}

export function buildOtpTemplatePayload(
  toPhone: string,
  templateName: string,
  languageCode: string,
  code: string
): OtpTemplatePayload {
  return {
    messaging_product: "whatsapp",
    to: toPhone,
    type: "template",
    template: {
      name: templateName,
      language: { code: languageCode },
      components: [
        { type: "body", parameters: [{ type: "text", text: code }] },
        {
          type: "button",
          sub_type: "url",
          index: "0",
          parameters: [{ type: "text", text: code }],
        },
      ],
    },
  };
}
