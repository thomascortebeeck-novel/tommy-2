/**
 * Flows v2 Phase 3: media through the WhatsApp transport.
 * GIFs travel as looping MP4 (no native GIF type on the Cloud API).
 */
import { describe, it, expect, vi } from "vitest";
import {
  buildMediaPayload,
  createWhatsAppClient,
  createCaptureWhatsAppClient,
} from "../whatsapp.js";

describe("buildMediaPayload", () => {
  it("images become type=image with link + caption", () => {
    expect(buildMediaPayload("+32470000001", "Kijk!", { url: "https://x/a.jpg", mime: "image/jpeg" })).toEqual({
      messaging_product: "whatsapp",
      to: "+32470000001",
      type: "image",
      image: { link: "https://x/a.jpg", caption: "Kijk!" },
    });
  });

  it("MP4 (incl. GIF-as-MP4) becomes type=video", () => {
    const p = buildMediaPayload("+32470000001", "loop", { url: "https://x/a.mp4", mime: "video/mp4" });
    expect(p["type"]).toBe("video");
    expect(p["video"]).toEqual({ link: "https://x/a.mp4", caption: "loop" });
  });
});

describe("real client media sends", () => {
  it("sends the media payload when media present and no buttons", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ messages: [{ id: "wamid.1" }] }),
    });
    const send = createWhatsAppClient({ apiToken: "t", phoneId: "p", fetchImpl: fetchImpl as unknown as typeof fetch });
    const id = await send("+32470000001", "caption", undefined, { url: "https://x/a.jpg", mime: "image/jpeg" });
    expect(id).toBe("wamid.1");
    const sentBody = JSON.parse((fetchImpl.mock.calls[0]![1] as { body: string }).body) as Record<string, unknown>;
    expect(sentBody["type"]).toBe("image");
  });

  it("buttons win over media — interactive payload, media dropped", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ messages: [{ id: "wamid.2" }] }),
    });
    const send = createWhatsAppClient({ apiToken: "t", phoneId: "p", fetchImpl: fetchImpl as unknown as typeof fetch });
    await send("+32470000001", "pick one", [{ id: "a", title_nl: "A", title_en: "A" }], { url: "https://x/a.jpg", mime: "image/jpeg" });
    const sentBody = JSON.parse((fetchImpl.mock.calls[0]![1] as { body: string }).body) as Record<string, unknown>;
    expect(sentBody["type"]).toBe("interactive");
    expect(sentBody["image"]).toBeUndefined();
  });
});

describe("capture transport", () => {
  it("records media sends without touching the network (rails intact)", async () => {
    const send = createCaptureWhatsAppClient();
    const id = await send("+32470000001", "hi", undefined, { url: "https://x/a.mp4", mime: "video/mp4" });
    expect(id).toMatch(/^captured:/);
  });
});
