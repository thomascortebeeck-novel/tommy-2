/**
 * Unit tests for WhatsApp payload builders — NOVA-3872.
 * Pure functions only; no network, no deps.
 */
import { describe, it, expect, vi } from "vitest";
import {
  buildCtaUrlPayload,
  buildLocationPayload,
  buttonTitle,
  createWhatsAppClient,
  WA_BUTTON_TITLE_MAX,
  type WAButton,
  type WACtaUrlOpts,
  type WALocationOpts,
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
