/**
 * Meta WhatsApp template catalog reconciler (ops script, operator-run).
 *
 * WHY: business-initiated WhatsApp sends outside the 24h customer-service
 * window MUST use a Meta-approved template (see
 * docs/superpowers/specs/2026-07-23-sweep-cost-whatsapp-essentials-design.md §2).
 * This script is the single source of truth for which Meta templates exist:
 * the catalog below is declarative; the script audits the live WABA against it
 * and (with --apply) creates whatever is missing. Never hand-create templates
 * in WhatsApp Manager — extend the catalog instead (operator-approved copy
 * only; adding an entry is a governance change like the messaging allowlist).
 *
 * Usage (dry-run audit is the DEFAULT — it never writes):
 *   $env:WHATSAPP_API_TOKEN = (gcloud secrets versions access latest --secret=whatsapp-api-token --project=novel-experience-c405f)
 *   $env:WHATSAPP_WABA_ID = "<WABA id — verify in WhatsApp Manager, never guess>"
 *   npx tsx services/worker/src/scripts/whatsapp-templates-setup.ts           # audit
 *   npx tsx services/worker/src/scripts/whatsapp-templates-setup.ts --apply   # create missing
 *   Remove-Item Env:WHATSAPP_API_TOKEN
 *
 * The token needs the `whatsapp_business_management` permission (the runtime
 * send token only carries `whatsapp_business_messaging`). Creation returns
 * status PENDING — Meta reviews asynchronously; re-run the audit to see
 * APPROVED/REJECTED. Template *parameter values* may not contain newlines at
 * send time (template BODY text may) — composers must join lines with " • ".
 */

/** Keep in sync with services/worker/src/whatsapp.ts. */
const GRAPH_VERSION = "v25.0";

/** Meta hard limit for QUICK_REPLY button labels. */
export const TEMPLATE_BUTTON_MAX = 25;

export interface TemplateSpec {
  /** Meta template name — equals the messaging-policy templateId so the
   *  enqueue side never needs a mapping table. */
  name: string;
  /** Meta language code. `en_US` matches the existing verify_code_1 convention. */
  language: "nl" | "en_US";
  /** All catalog entries are UTILITY: strictly factual service copy. */
  category: "UTILITY";
  /** Body with {{1}}..{{n}} params. May contain newlines; must not start or
   *  end with a param (Meta rejects "floating" params). */
  bodyText: string;
  /** One sample value per param, required by Meta review. Single-line only. */
  examples: string[];
  /** Optional quick-reply buttons. A tap counts as an INBOUND message and
   *  opens the 24h service window — the whole point of the essentials button. */
  quickReplies?: string[];
}

/**
 * THE CATALOG. Copy mirrors services/worker/src/templates.ts (the internal
 * renderer) with rendered values lifted into {{n}} params; essentials_24h
 * copy comes from the 2026-07-23 design doc; user_dayof_reminder copy is new
 * (drafted 2026-07-24, operator reviews it on Meta submission).
 */
export const WHATSAPP_TEMPLATE_CATALOG: readonly TemplateSpec[] = [
  // ── T-24h essentials (spec H4/§2): {{1}} first name, {{2}} start time,
  //    {{3}} composed venue-anonymous essentials block (single line, "•"-joined).
  //    The button tap opens the 24h window covering the experience day.
  {
    name: "essentials_24h",
    language: "nl",
    category: "UTILITY",
    bodyText:
      "Hoi {{1}}! Nog 24 uur tot jullie ervaring (morgen om {{2}}). De essentials: {{3}} Tot morgen! 🎉",
    examples: [
      "Sam",
      "20:00",
      "Stop 1: sportief, dichte schoenen • kom 10 min vroeger • minimumleeftijd 16",
    ],
    quickReplies: ["Helder!"],
  },
  {
    name: "essentials_24h",
    language: "en_US",
    category: "UTILITY",
    bodyText:
      "Hi {{1}}! 24 hours until your experience (tomorrow at {{2}}). The essentials: {{3}} See you tomorrow! 🎉",
    examples: [
      "Sam",
      "8:00 pm",
      "Stop 1: sporty, closed shoes • arrive 10 min early • minimum age 16",
    ],
    quickReplies: ["Got it!"],
  },
  // ── Booking approved: {{1}} first name, {{2}} booking date. ─────────────
  {
    name: "user_booking_approved",
    language: "nl",
    category: "UTILITY",
    bodyText:
      "Hoi {{1}}! ✨ Jouw novel? ervaring op {{2}} wordt nu gepland. Wij regelen alles in stilte, jij hoeft niets te doen. Zodra alles vastligt hoor je van ons. Tot dan blijft het een verrassing.",
    examples: ["Sam", "vrijdag 31 juli"],
  },
  {
    name: "user_booking_approved",
    language: "en_US",
    category: "UTILITY",
    bodyText:
      "Hey {{1}}! ✨ Your novel? experience on {{2}} is now being planned. We're quietly locking everything in, nothing for you to do. You'll hear from us once it's all set. Until then, it stays a surprise.",
    examples: ["Sam", "Friday 31 July"],
  },
  // ── Booking confirmed: {{1}} booking date. The button tap opens a window
  //    so the confirmed-flow game offer can follow as a free session message.
  {
    name: "user_booking_confirmed",
    language: "nl",
    category: "UTILITY",
    bodyText:
      "Goed nieuws! Jouw novel? ervaring op {{1}} is bevestigd. Waar je heen gaat, houden we nog even voor onszelf. Op de dag zelf onthullen we alles. Tot dan!",
    examples: ["vrijdag 31 juli"],
    quickReplies: ["Top!"],
  },
  {
    name: "user_booking_confirmed",
    language: "en_US",
    category: "UTILITY",
    bodyText:
      "Good news! Your novel? experience on {{1}} is confirmed. Where you're going stays our secret for now. We'll reveal everything on the day itself.",
    examples: ["Friday 31 July"],
    quickReplies: ["Can't wait!"],
  },
  // ── Booking declined (a venue fell through): {{1}} booking date. ────────
  {
    name: "user_booking_declined",
    language: "nl",
    category: "UTILITY",
    bodyText:
      "Kleine hobbel: één van de locaties voor je ervaring op {{1}} kan toch niet. Geen zorgen, wij zoeken iets beters. Je hoort snel van ons.",
    examples: ["vrijdag 31 juli"],
  },
  {
    name: "user_booking_declined",
    language: "en_US",
    category: "UTILITY",
    bodyText:
      "Small bump: one of the venues for your experience on {{1}} fell through. No worries, we're already finding you something better. You'll hear from us soon.",
    examples: ["Friday 31 July"],
  },
  // ── Pre-start reminder: {{1}} start time. Button = second window-opener
  //    chance for couples who ignored the essentials button. ────────────────
  {
    name: "user_dayof_reminder",
    language: "nl",
    category: "UTILITY",
    bodyText:
      "Vanavond is het zover! Om {{1}} start jullie novel? ervaring. Hou je telefoon in de buurt — wij sturen alles stap voor stap door. Tot straks! ✨",
    examples: ["20:00"],
    quickReplies: ["Er zin in!"],
  },
  {
    name: "user_dayof_reminder",
    language: "en_US",
    category: "UTILITY",
    bodyText:
      "Tonight's the night! Your novel? experience starts at {{1}}. Keep your phone close — we'll guide you step by step. See you soon! ✨",
    examples: ["8:00 pm"],
    quickReplies: ["Can't wait!"],
  },
  // ── Partner availability request: {{1}} partner name, {{2}} group size,
  //    {{3}} date, {{4}} time, {{5}} activity, {{6}} restaurant, {{7}} booking id.
  {
    name: "partner_outreach_whatsapp",
    language: "nl",
    category: "UTILITY",
    bodyText:
      "Beste {{1}},\n\nWij hebben een boeking voor {{2}} personen op {{3}} om {{4}}.\n\nActiviteit: {{5}}\nRestaurant: {{6}}\n\nBoekingsnummer: #{{7}}\n\nGelieve te bevestigen via WhatsApp. Dank u!",
    examples: ["Brasserie Zuid", "2", "vrijdag 31 juli 2026", "20:00", "Keramiek workshop", "nvt", "123"],
  },
  {
    name: "partner_outreach_whatsapp",
    language: "en_US",
    category: "UTILITY",
    bodyText:
      "Dear {{1}},\n\nWe have a booking for {{2}} guests on {{3}} at {{4}}.\n\nActivity: {{5}}\nRestaurant: {{6}}\n\nBooking reference: #{{7}}\n\nPlease confirm via WhatsApp. Thank you!",
    examples: ["Brasserie Zuid", "2", "Friday 31 July 2026", "8:00 pm", "Ceramics workshop", "N/A", "123"],
  },
] as const;

/**
 * Templates the audit reports on but NEVER creates: authentication templates
 * carry Meta's special OTP button component and are managed case-by-case
 * (the 2026-07-22 `(#132018) Button must be of type Url` incident — always
 * verify the live component shape, never guess).
 */
export const AUDIT_ONLY_TEMPLATES: readonly { name: string; language: string }[] = [
  { name: "verify_code_1", language: "nl" },
  { name: "verify_code_1", language: "en_US" },
];

/** Graph API create payload for one catalog entry. */
export function buildCreateTemplatePayload(spec: TemplateSpec): Record<string, unknown> {
  const components: Record<string, unknown>[] = [
    {
      type: "BODY",
      text: spec.bodyText,
      ...(spec.examples.length > 0 ? { example: { body_text: [spec.examples] } } : {}),
    },
  ];
  if (spec.quickReplies?.length) {
    components.push({
      type: "BUTTONS",
      buttons: spec.quickReplies.map((text) => ({ type: "QUICK_REPLY", text })),
    });
  }
  return { name: spec.name, language: spec.language, category: spec.category, components };
}

export interface LiveTemplate {
  name: string;
  language: string;
  status: string;
  category?: string;
}

export interface CatalogDiff {
  /** Catalog entries present on the WABA, with their live status. */
  present: { spec: TemplateSpec; status: string }[];
  /** Catalog entries the WABA does not have — creation candidates. */
  missing: TemplateSpec[];
  /** Audit-only entries and whether/how they exist. */
  auditOnly: { name: string; language: string; status: string | null }[];
}

/** Pure reconciliation of the catalog against the live template list. */
export function diffTemplates(live: LiveTemplate[]): CatalogDiff {
  const byKey = new Map(live.map((t) => [`${t.name}:${t.language}`, t]));
  const present: CatalogDiff["present"] = [];
  const missing: TemplateSpec[] = [];
  for (const spec of WHATSAPP_TEMPLATE_CATALOG) {
    const hit = byKey.get(`${spec.name}:${spec.language}`);
    if (hit) present.push({ spec, status: hit.status });
    else missing.push(spec);
  }
  const auditOnly = AUDIT_ONLY_TEMPLATES.map((a) => ({
    ...a,
    status: byKey.get(`${a.name}:${a.language}`)?.status ?? null,
  }));
  return { present, missing, auditOnly };
}

/* ------------------------------- main ------------------------------------ */

async function fetchAllTemplates(waba: string, token: string): Promise<LiveTemplate[]> {
  const out: LiveTemplate[] = [];
  let url = `https://graph.facebook.com/${GRAPH_VERSION}/${waba}/message_templates?fields=name,language,status,category&limit=100`;
  while (url) {
    const resp = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!resp.ok) {
      throw new Error(`GET message_templates failed: HTTP ${resp.status} — ${await resp.text()}`);
    }
    const json = (await resp.json()) as { data?: LiveTemplate[]; paging?: { next?: string } };
    out.push(...(json.data ?? []));
    url = json.paging?.next ?? "";
  }
  return out;
}

async function createTemplate(waba: string, token: string, spec: TemplateSpec): Promise<string> {
  const resp = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${waba}/message_templates`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(buildCreateTemplatePayload(spec)),
  });
  const body = await resp.text();
  if (!resp.ok) {
    throw new Error(`CREATE ${spec.name}/${spec.language} failed: HTTP ${resp.status} — ${body}`);
  }
  const json = JSON.parse(body) as { id?: string; status?: string };
  return json.status ?? "PENDING";
}

async function main(): Promise<void> {
  const token = process.env["WHATSAPP_API_TOKEN"];
  const waba = process.env["WHATSAPP_WABA_ID"];
  if (!token || !waba) {
    console.error("Set WHATSAPP_API_TOKEN (whatsapp_business_management permission) and WHATSAPP_WABA_ID.");
    process.exit(1);
  }
  const apply = process.argv.includes("--apply");

  const live = await fetchAllTemplates(waba, token);
  const diff = diffTemplates(live);

  for (const p of diff.present) console.log(`[ok]      ${p.spec.name} ${p.spec.language} — ${p.status}`);
  for (const a of diff.auditOnly) {
    console.log(a.status ? `[audit]   ${a.name} ${a.language} — ${a.status}` : `[audit]   ${a.name} ${a.language} — NOT ON WABA`);
  }
  for (const m of diff.missing) console.log(`[missing] ${m.name} ${m.language}`);

  let created = 0;
  if (apply) {
    for (const spec of diff.missing) {
      const status = await createTemplate(waba, token, spec);
      created += 1;
      console.log(`[created] ${spec.name} ${spec.language} — ${status}`);
    }
  } else if (diff.missing.length > 0) {
    console.log(`Dry-run: ${diff.missing.length} to create — re-run with --apply.`);
  }
  console.log(JSON.stringify({ ok: true, present: diff.present.length, missing: diff.missing.length, created }));
}

// Run only when executed directly (tsx); tests import the pure exports above.
if (process.argv[1] && /whatsapp-templates-setup/.test(process.argv[1])) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
