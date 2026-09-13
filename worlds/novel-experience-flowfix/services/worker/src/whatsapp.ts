/**
 * WhatsApp Cloud API v25 send client (NOVA-295).
 *
 * Template-only outbound rail: callers must pass body from renderTemplate() only
 * (PRD §15 — no free-form AI text ever leaves the system).
 *
 * Retry: up to 3 attempts, exponential backoff (1 s, 2 s). 4xx errors are
 * non-retryable (bad token, invalid phone). Returns the Graph API message id on
 * success, null on permanent failure.
 *
 * Never imported in tests — injected via WorkerDeps.sendWhatsApp (mocked there).
 */
import { isE2ETestMode } from "@novel/shared";
import { fetchWithTimeout, PROVIDER_TIMEOUT_MS } from "./http.js";

export interface WASendDeps {
  apiToken: string;
  phoneId: string;
  fetchImpl: typeof fetch;
}

export interface WAButton {
  id: string;
  title_nl: string;
  title_en: string;
}

/** WhatsApp Cloud API hard limit: interactive button titles max 20 chars.
 *  A longer title fails the WHOLE send with a non-retryable 400 (learned in
 *  the 2026-07-10 live test), so the client truncates defensively — the
 *  shared Zod schema caps admin input at 20, this guards legacy rows. */
export const WA_BUTTON_TITLE_MAX = 20;

/** Language-appropriate button title (falls back across languages). */
export function buttonTitle(b: WAButton, lang: "nl" | "en"): string {
  const title = (lang === "en" ? b.title_en : b.title_nl) || b.title_en || b.title_nl || "";
  return title.slice(0, WA_BUTTON_TITLE_MAX);
}

/** Flows v2 Phase 3: media attachment (image/video; GIFs are sent as looping
 *  MP4 — WhatsApp has no native GIF type). Body becomes the caption. */
export interface WAMedia {
  url: string;
  mime: string;
}

/** Options for a CTA URL interactive message (e.g. "Open in Maps" directions link). */
export interface WACtaUrlOpts {
  /** Button label shown to the user. */
  displayText: string;
  /** URL the button opens (Google Maps directions, etc.). */
  url: string;
}

/** A Meta-approved template send (business-initiated, works OUTSIDE the 24h
 *  service window — the only message shape that does). `params` fill the
 *  template body's {{1}}..{{n}} in order; values must be single-line (the
 *  Cloud API rejects newlines in parameters). */
export interface WATemplateSend {
  /** Approved template name on the WABA (e.g. "essentials_24h"). */
  name: string;
  /** Meta language code of the approved variant — "nl" | "en_US". */
  languageCode: string;
  params: string[];
}

/** Options for a location pin message (static map shared to the user). */
export interface WALocationOpts {
  latitude: number;
  longitude: number;
  /** Venue name shown above the pin (optional). */
  name?: string;
  /** Street address shown below the pin (optional). */
  address?: string;
}

/**
 * Builds a cta_url interactive payload for the WhatsApp Cloud API.
 * Pure — no network, no deps; use in tests and when constructing payloads ahead
 * of the send (e.g. batch inserts).
 */
export function buildCtaUrlPayload(
  toPhone: string,
  body: string,
  opts: WACtaUrlOpts,
): Record<string, unknown> {
  return {
    messaging_product: "whatsapp",
    to: toPhone,
    type: "interactive",
    interactive: {
      type: "cta_url",
      body: { text: body },
      action: {
        name: "cta_url",
        parameters: {
          display_text: opts.displayText,
          url: opts.url,
        },
      },
    },
  };
}

/**
 * Builds a location message payload (static map pin) for the WhatsApp Cloud API.
 * Pure — no network, no deps.
 */
export function buildLocationPayload(
  toPhone: string,
  opts: WALocationOpts,
): Record<string, unknown> {
  const location: Record<string, unknown> = {
    latitude: opts.latitude,
    longitude: opts.longitude,
  };
  if (opts.name) location["name"] = opts.name;
  if (opts.address) location["address"] = opts.address;
  return {
    messaging_product: "whatsapp",
    to: toPhone,
    type: "location",
    location,
  };
}

const GRAPH_VERSION = "v25.0";
const MAX_ATTEMPTS = 3;
const BASE_DELAY_MS = 1_000;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function graphPost(
  url: string,
  serialized: string,
  apiToken: string,
  fetchImpl: typeof fetch
): Promise<string | null> {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const resp = await fetchWithTimeout(
        url,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiToken}`,
            "Content-Type": "application/json",
          },
          body: serialized,
        },
        PROVIDER_TIMEOUT_MS,
        fetchImpl,
      );

      if (resp.ok) {
        const data = (await resp.json()) as { messages?: Array<{ id: string }> };
        return data.messages?.[0]?.id ?? null;
      }

      if (resp.status >= 400 && resp.status < 500) {
        console.error(`[whatsapp] non-retryable ${resp.status} sending to ${url}`);
        return null;
      }

      console.error(`[whatsapp] attempt ${attempt}/${MAX_ATTEMPTS} server error ${resp.status}`);
    } catch (err) {
      console.error(`[whatsapp] attempt ${attempt}/${MAX_ATTEMPTS} threw:`, err);
    }

    if (attempt < MAX_ATTEMPTS) {
      await sleep(BASE_DELAY_MS * 2 ** (attempt - 1));
    }
  }

  return null;
}

export type WhatsAppTransportMode = "capture" | "real" | "stub";

/**
 * Resolve which WhatsApp send client index.ts should wire (J4 + J7 spec D8).
 *
 * Cascade: E2E test mode → always 'capture' (a non-capture explicit
 * WHATSAPP_TRANSPORT is forced back with a loud warning — tests never send
 * real messages, and real credentials are ignored). Outside test mode:
 * explicit WHATSAPP_TRANSPORT=capture wins over credentials; otherwise 'real'
 * when credentials are present, 'stub' (logged-not-sent) when absent.
 */
export function resolveWhatsAppTransportMode(
  env: Record<string, string | undefined> = process.env,
): WhatsAppTransportMode {
  const transport = env["WHATSAPP_TRANSPORT"];
  if (isE2ETestMode(env)) {
    if (transport !== undefined && transport !== "" && transport !== "capture") {
      console.warn(
        `[test-mode] WHATSAPP_TRANSPORT=${transport} is FORBIDDEN while ` +
          "E2E_TEST_MODE=1 — forcing capture transport; NO real WhatsApp " +
          "message will be sent.",
      );
    }
    return "capture";
  }
  if (transport === "capture") return "capture";
  return env["WHATSAPP_API_TOKEN"] && env["WHATSAPP_PHONE_ID"] ? "real" : "stub";
}

/**
 * J4 (spec D6): capture transport — a rails-safe "send" that never touches the
 * network. It resolves with a synthetic provider message id (`captured:<n>`),
 * so every caller takes its normal success path: the dispatch sweep in app.ts
 * sets `sent_at` + `delivery_status='sent'` on the whatsapp_messages row (whose
 * `body` column already holds the final rendered template body, persisted at
 * insert time), and partner sends mark partner_messages 'sent' the same way.
 * Selected via WHATSAPP_TRANSPORT=capture in index.ts. Signature matches
 * WorkerDeps.sendWhatsApp.
 */
export function createCaptureWhatsAppClient() {
  let seq = 0;
  return (
    toPhone: string,
    body: string,
    _buttons?: WAButton[],
    media?: WAMedia,
    _lang?: "nl" | "en",
    cta?: WACtaUrlOpts,
    template?: WATemplateSend
  ): Promise<string | null> => {
    seq += 1;
    console.log(
      `[worker/wa] capture transport — recorded send to ${toPhone}: ${body.slice(0, 60)}` +
        (media ? ` [media ${media.mime} ${media.url}]` : "") +
        (cta ? ` [cta ${cta.displayText} ${cta.url}]` : "") +
        (template ? ` [template ${template.name}/${template.languageCode} params:${template.params.length}]` : "")
    );
    return Promise.resolve(`captured:${Date.now()}-${seq}`);
  };
}

/**
 * Builds a template message payload (Cloud API `type: "template"`). Quick-reply
 * buttons defined on the approved template render automatically — no send-time
 * button component is needed for static quick replies. Pure — exported for tests.
 */
export function buildTemplateSendPayload(
  toPhone: string,
  tpl: WATemplateSend,
): Record<string, unknown> {
  return {
    messaging_product: "whatsapp",
    to: toPhone,
    type: "template",
    template: {
      name: tpl.name,
      language: { code: tpl.languageCode },
      ...(tpl.params.length > 0
        ? {
            components: [
              {
                type: "body",
                parameters: tpl.params.map((text) => ({ type: "text", text })),
              },
            ],
          }
        : {}),
    },
  };
}

/**
 * Builds the media message payload (image or video with the body as caption).
 * Pure — exported for tests.
 */
export function buildMediaPayload(
  toPhone: string,
  body: string,
  media: WAMedia,
): Record<string, unknown> {
  const kind = media.mime.startsWith("video/") ? "video" : "image";
  return {
    messaging_product: "whatsapp",
    to: toPhone,
    type: kind,
    [kind]: { link: media.url, caption: body },
  };
}

/**
 * Factory: returns a sendWhatsApp function bound to the given credentials.
 * The signature matches WorkerDeps.sendWhatsApp so it can be passed directly.
 */
export function createWhatsAppClient(deps: WASendDeps) {
  const { apiToken, phoneId, fetchImpl } = deps;
  const endpoint = `https://graph.facebook.com/${GRAPH_VERSION}/${phoneId}/messages`;

  return async (
    toPhone: string,
    body: string,
    buttons?: WAButton[],
    media?: WAMedia,
    lang: "nl" | "en" = "nl",
    cta?: WACtaUrlOpts,
    template?: WATemplateSend
  ): Promise<string | null> => {
    // A Meta-approved template send wins over every session-message shape —
    // it is the only form deliverable outside the 24h service window.
    if (template) {
      return graphPost(endpoint, JSON.stringify(buildTemplateSendPayload(toPhone, template)), apiToken, fetchImpl);
    }
    // One interactive per message: reply buttons win over a cta link, a cta
    // link wins over media (Phase 5 — directions nodes carry no buttons).
    if (cta && (!buttons || buttons.length === 0)) {
      return graphPost(endpoint, JSON.stringify(buildCtaUrlPayload(toPhone, body, cta)), apiToken, fetchImpl);
    }
    // Buttons and media cannot combine in one Cloud API message — interactive
    // wins (the reply routing matters more than the visual).
    if (media && (!buttons || buttons.length === 0)) {
      return graphPost(endpoint, JSON.stringify(buildMediaPayload(toPhone, body, media)), apiToken, fetchImpl);
    }

    const payload: Record<string, unknown> = {
      messaging_product: "whatsapp",
      to: toPhone,
    };

    if (buttons && buttons.length > 0) {
      payload["type"] = "interactive";
      payload["interactive"] = {
        type: "button",
        body: { text: body },
        action: {
          buttons: buttons.map((b) => ({
            type: "reply",
            reply: { id: b.id, title: buttonTitle(b, lang) },
          })),
        },
      };
    } else {
      payload["type"] = "text";
      payload["text"] = { body, preview_url: false };
    }

    return graphPost(endpoint, JSON.stringify(payload), apiToken, fetchImpl);
  };
}
