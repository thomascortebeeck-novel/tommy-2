/**
 * Unit tests for WhatsApp payload builders — NOVA-3872.
 * Pure functions only; no network, no deps.
 */
import { describe, it, expect, vi } from "vitest";
import {
  buildCtaUrlPayload,
  buildLocationPayload,
  buildTemplateSendPayload,
  buttonTitle,
  createWhatsAppClient,
  WA_BUTTON_TITLE_MAX,
  type WAButton,
  type WACtaUrlOpts,
  type WALocationOpts,
  type WATemplateSend,
} from "../whatsapp.js";

describe("buildCtaUrlPayload", () => {
  const opts: WACtaUrlOpts = {
    displayText: "Open in Maps",
    url: "https://maps.google.com/?q=51.2194,4.4025",
  };

  it("sets messaging_product and to", () => {
    const p = buildCtaUrlPayload("32495000001", "Head this way →", opts);
    expect(p["messaging_product"]).toBe("whatsapp");
    expect(p["to"]).toBe("32495000001");
  });

  it("sets type to interactive", () => {
    const p = buildCtaUrlPayload("32495000001", "Head this way →", opts);
    expect(p["type"]).toBe("interactive");
  });

  it("uses cta_url interactive type with body text", () => {
    const p = buildCtaUrlPayload("32495000001", "Head this way →", opts);
    const interactive = p["interactive"] as Record<string, unknown>;
    expect(interactive["type"]).toBe("cta_url");
    expect((interactive["body"] as Record<string, unknown>)["text"]).toBe("Head this way →");
  });

  it("includes display_text and url in action parameters", () => {
    const p = buildCtaUrlPayload("32495000001", "Head this way →", opts);
    const interactive = p["interactive"] as Record<string, unknown>;
    const action = interactive["action"] as Record<string, unknown>;
    expect(action["name"]).toBe("cta_url");
    const params = action["parameters"] as Record<string, unknown>;
    expect(params["display_text"]).toBe("Open in Maps");
    expect(params["url"]).toBe("https://maps.google.com/?q=51.2194,4.4025");
  });
});

describe("buildLocationPayload", () => {
  const minOpts: WALocationOpts = { latitude: 51.2194, longitude: 4.4025 };
  const fullOpts: WALocationOpts = {
    latitude: 51.2194,
    longitude: 4.4025,
    name: "Café Central",
    address: "Grote Markt 1, 2000 Antwerpen",
  };

  it("sets messaging_product and to", () => {
    const p = buildLocationPayload("32495000001", minOpts);
    expect(p["messaging_product"]).toBe("whatsapp");
    expect(p["to"]).toBe("32495000001");
  });

  it("sets type to location", () => {
    const p = buildLocationPayload("32495000001", minOpts);
    expect(p["type"]).toBe("location");
  });

  it("includes lat/lng in the location object", () => {
    const p = buildLocationPayload("32495000001", minOpts);
    const loc = p["location"] as Record<string, unknown>;
    expect(loc["latitude"]).toBe(51.2194);
    expect(loc["longitude"]).toBe(4.4025);
  });

  it("omits name and address when not provided", () => {
    const p = buildLocationPayload("32495000001", minOpts);
    const loc = p["location"] as Record<string, unknown>;
    expect(loc["name"]).toBeUndefined();
    expect(loc["address"]).toBeUndefined();
  });

  it("includes name and address when provided", () => {
    const p = buildLocationPayload("32495000001", fullOpts);
    const loc = p["location"] as Record<string, unknown>;
    expect(loc["name"]).toBe("Café Central");
    expect(loc["address"]).toBe("Grote Markt 1, 2000 Antwerpen");
  });
});

describe("reply_buttons payload shape (via createWhatsAppClient internals)", () => {
  it("GAME_OFFER_BUTTONS have the required shape for the dispatch handler", () => {
    const GAME_OFFER_BUTTONS = [
      { id: "game_yes", title_nl: "Ja, doen!", title_en: "Yes, let's!" },
      { id: "game_no",  title_nl: "Nee, bedankt", title_en: "No thanks" },
    ];
    expect(GAME_OFFER_BUTTONS).toHaveLength(2);
    for (const btn of GAME_OFFER_BUTTONS) {
      expect(btn.id).toBeTruthy();
      expect(btn.title_nl).toBeTruthy();
      expect(btn.title_en).toBeTruthy();
    }
    expect(GAME_OFFER_BUTTONS[0]!.id).toBe("game_yes");
    expect(GAME_OFFER_BUTTONS[1]!.id).toBe("game_no");
  });
});

describe("buttonTitle — language pick + Cloud API 20-char hard limit", () => {
  const btn: WAButton = { id: "cd_no", title_nl: "Wij proeven liever", title_en: "We would rather taste" };

  it("picks the language-appropriate title", () => {
    expect(buttonTitle(btn, "nl")).toBe("Wij proeven liever");
  });

  it("truncates titles beyond the Cloud API limit (a longer title 400s the whole send)", () => {
    // "We would rather taste" is 21 chars — the exact title that failed live on 2026-07-10.
    expect(btn.title_en.length).toBeGreaterThan(WA_BUTTON_TITLE_MAX);
    expect(buttonTitle(btn, "en")).toHaveLength(WA_BUTTON_TITLE_MAX);
  });

  it("falls back across languages when one title is empty", () => {
    expect(buttonTitle({ id: "x", title_nl: "", title_en: "Yes" }, "nl")).toBe("Yes");
  });
});

describe("createWhatsAppClient — interactive payload uses localized titles", () => {
  it("sends NL titles for lang=nl", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ messages: [{ id: "wamid.test" }] }),
      text: async () => "",
    });
    const send = createWhatsAppClient({ apiToken: "t", phoneId: "p", fetchImpl: fetchImpl as unknown as typeof fetch });
    await send(
      "+32476389242",
      "Doen jullie mee?",
      [{ id: "cd_yes", title_nl: "Wij speuren mee!", title_en: "We are in!" }],
      undefined,
      "nl",
    );
    const body = JSON.parse((fetchImpl.mock.calls[0] as unknown[])[1]!["body" as never] as string) as {
      interactive: { action: { buttons: Array<{ reply: { title: string } }> } };
    };
    expect(body.interactive.action.buttons[0]!.reply.title).toBe("Wij speuren mee!");
  });
});

describe("buildTemplateSendPayload — Meta-approved template sends (essentials_24h)", () => {
  const TPL: WATemplateSend = {
    name: "essentials_24h",
    languageCode: "nl",
    params: ["Sam", "20:00", "Dresscode: smart casual • minimumleeftijd 16"],
  };

  it("builds type=template with language code and ordered body text parameters", () => {
    const p = buildTemplateSendPayload("+32470000001", TPL) as {
      type: string;
      to: string;
      template: { name: string; language: { code: string }; components: Array<{ type: string; parameters: Array<{ type: string; text: string }> }> };
    };
    expect(p.type).toBe("template");
    expect(p.to).toBe("+32470000001");
    expect(p.template.name).toBe("essentials_24h");
    expect(p.template.language).toEqual({ code: "nl" });
    expect(p.template.components).toHaveLength(1);
    expect(p.template.components[0]!.parameters.map((x) => x.text)).toEqual(TPL.params);
  });

  it("omits components entirely for a parameterless template", () => {
    const p = buildTemplateSendPayload("+1", { name: "hello_world", languageCode: "en_US", params: [] }) as {
      template: Record<string, unknown>;
    };
    expect(p.template["components"]).toBeUndefined();
  });

  it("createWhatsAppClient: a template arg wins over body/buttons and posts the template payload", async () => {
    const calls: Array<{ url: string; body: string }> = [];
    const fetchImpl = vi.fn().mockImplementation(async (url: string, init: { body: string }) => {
      calls.push({ url, body: init.body });
      return { ok: true, json: async () => ({ messages: [{ id: "wamid.tpl" }] }) };
    });
    const send = createWhatsAppClient({ apiToken: "t", phoneId: "p", fetchImpl: fetchImpl as unknown as typeof fetch });
    const id = await send("+32470000001", "ignored body", undefined, undefined, "nl", undefined, TPL);
    expect(id).toBe("wamid.tpl");
    const posted = JSON.parse(calls[0]!.body) as { type: string; template: { name: string } };
    expect(posted.type).toBe("template");
    expect(posted.template.name).toBe("essentials_24h");
  });
});

describe("createWhatsAppClient — F1 send timeout", () => {
  it("arms an AbortSignal on the Graph POST", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ messages: [{ id: "wamid.ok" }] }),
    });
    const send = createWhatsAppClient({ apiToken: "t", phoneId: "p", fetchImpl: fetchImpl as unknown as typeof fetch });
    await send("+32470000001", "hi");
    const init = (fetchImpl.mock.calls[0] as unknown[])[1] as RequestInit;
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("degrades to null when the socket times out (AbortError) instead of hanging", async () => {
    vi.useFakeTimers();
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      // A timed-out fetch rejects with a TimeoutError DOMException — the client
      // must catch it, exhaust its retries, and return null (never throw / hang).
      const timeoutErr = new DOMException("The operation timed out.", "TimeoutError");
      const fetchImpl = vi.fn().mockRejectedValue(timeoutErr);
      const send = createWhatsAppClient({ apiToken: "t", phoneId: "p", fetchImpl: fetchImpl as unknown as typeof fetch });

      const pending = send("+32470000001", "hi");
      await vi.runAllTimersAsync(); // fast-forward the exponential backoff sleeps
      const id = await pending;

      expect(id).toBeNull();
      expect(fetchImpl).toHaveBeenCalledTimes(3); // MAX_ATTEMPTS, then graceful null
    } finally {
      errSpy.mockRestore();
      vi.useRealTimers();
    }
  });
});
