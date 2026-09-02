# Slice 3b — AIOS Intake + Admin CRM Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the form placeholder on `/aios` with a working intake form. POST persists to `aios_intake_submissions` table. Admin gains an "AIOS Intake" sidebar tab with list + detail view + status updates. Prospect gets a Dutch thank-you email immediately. Thomas gets a summary email. No GitHub automation in this slice — that's slice 3c.

**Architecture:** Form schema constants live in `packages/shared/intake-form.ts` so admin and agency-site stay in sync. Agency-site renders the form fields from those constants. POST hits an Astro endpoint (`apps/agency-site/src/pages/api/intake/submit.ts`), which validates, inserts into Postgres, fires two emails (prospect thank-you + Thomas notify). Admin reads the same table.

**Tech Stack:** Astro 5 SSR endpoint (Cloudflare Pages Function), Drizzle, Zod (validation), the existing admin Gmail send pattern (`apps/admin/lib/gmail.ts`), Cloudflare Turnstile for spam protection.

**Workspace note:** Changes touch four packages:
- `packages/db/` — schema + migration.
- `packages/shared/` — form constants + Zod schema.
- `apps/agency-site/` — form UI + POST handler.
- `apps/admin/` — Intake sidebar tab + list + detail.

**Reference doc:** `aiwebatelier-spec/docs/superpowers/specs/2026-06-01-agency-site-blog-aios-intake-design.md` (sections 5 row 4, section 7 "Intake form schema").

---

## Task 1: `aios_intake_submissions` schema

**Files:**
- Modify: `aiwebatelier/packages/db/schema.ts`

- [ ] **Step 1: Append the table**

```ts
export const aiosIntakeStatus = pgEnum("aios_intake_status", [
  "new",
  "github_delivered",
  "zip_delivered",
  "contacted",
  "bouwdag_booked",
  "converted",
  "declined",
]);

export const aiosIntakeSubmissions = pgTable("aios_intake_submissions", {
  id: uuid("id").primaryKey().defaultRandom(),

  // Meta
  firstName: text("first_name").notNull(),
  lastName: text("last_name"),
  email: text("email").notNull(),
  githubUsername: text("github_username"),
  noGithub: boolean("no_github").notNull().default(false),
  company: text("company"),
  referralSource: text("referral_source"),

  // 7 questions (free-text)
  q1Identity:    text("q1_identity").notNull(),
  q2VoiceSampleA: text("q2_voice_sample_a").notNull(),
  q2VoiceSampleB: text("q2_voice_sample_b"),
  q2VoicePasted:  boolean("q2_voice_pasted").notNull().default(false),
  q3Priorities:   text("q3_priorities").notNull(),
  q4Revenue:      text("q4_revenue").notNull(),
  q5Comms:        text("q5_comms").notNull(),
  q6Knowledge:    text("q6_knowledge").notNull(),
  q7Tasks:        text("q7_tasks").notNull(),

  // System
  status: aiosIntakeStatus("status").notNull().default("new"),
  githubRepoUrl: text("github_repo_url"),       // populated by slice 3c
  githubInstallationId: integer("github_installation_id"), // populated by slice 3c
  zipDownloadUrl: text("zip_download_url"),     // populated by slice 3c
  zipExpiresAt: timestamp("zip_expires_at", { withTimezone: true }),
  notes: text("notes"),                          // operator notes from admin
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
```

(Add `boolean`, `integer` to the existing `drizzle-orm/pg-core` import if not present.)

- [ ] **Step 2: Generate + apply migration**

```bash
cd "C:/Users/ThomasCortebeeck/aiwebatelier"
pnpm db:generate
pnpm db:migrate
```

Expected: a new SQL migration file under `packages/db/drizzle/migrations/`, table visible in Supabase Studio.

- [ ] **Step 3: Commit**

```bash
git add packages/db
git commit -m "db: add aios_intake_submissions table"
```

---

## Task 2: Shared form schema constants

**Files:**
- Create or modify: `aiwebatelier/packages/shared/intake-form.ts`

- [ ] **Step 1: Author the constants**

```ts
// packages/shared/intake-form.ts
import { z } from "zod";

export const INTAKE_META_FIELDS = [
  { id: "first_name",      label: "Voornaam",                          type: "text",     required: true },
  { id: "last_name",       label: "Achternaam",                        type: "text",     required: false },
  { id: "email",           label: "E-mail",                            type: "email",    required: true },
  { id: "github_username", label: "GitHub-gebruikersnaam",             type: "text",     required: false },
  { id: "no_github",       label: "Ik heb geen GitHub-account",        type: "checkbox", required: false },
  { id: "company",         label: "Bedrijfsnaam (optioneel)",          type: "text",     required: false },
  { id: "referral_source", label: "Hoe ben je hier terechtgekomen?",   type: "select",
    options: ["LinkedIn", "Blog van AI Web Atelier", "Via een vriend", "Google", "Anders"],
    required: false },
] as const;

export const INTAKE_QUESTIONS = [
  { id: "q1_identity", label: "Wie ben je, wat verkoop je en aan wie?",
    help: "Identiteit, aanbod en het type klant dat je bedient. Eén paragraaf per stuk is genoeg.",
    rows: 6, required: true },
  { id: "q2_voice_sample_a", label: "Plak iets dat je recent geschreven hebt — niet bewerken.",
    help: "Een mail aan een klant, een LinkedIn-post, een interne update. Plak echt uit een ander tabblad. Dit is dé vraag waar de stem van je AIOS later op gekalibreerd wordt.",
    rows: 6, required: true, voicePasteCheck: true },
  { id: "q2_voice_sample_b", label: "Nog een tweede voorbeeld (optioneel)",
    help: "Een tweede paste-sample maakt de stem-kalibratie sterker.",
    rows: 6, required: false, voicePasteCheck: true },
  { id: "q3_priorities", label: "Wat zijn je 2-3 grootste prioriteiten voor de komende 90 dagen?",
    help: "Concreet: een getal, een deadline of een te leveren resultaat. 'Mijn business laten groeien' telt niet.",
    rows: 4, required: true },
  { id: "q4_revenue", label: "Waar landt je omzet vandaag, en waar wordt die bijgehouden?",
    help: "Stripe, je boekhouder, een Excel, Shopify, een community-platform. Mag meerdere antwoorden zijn.",
    rows: 3, required: true },
  { id: "q5_comms", label: "Waar praat je dagelijks met klanten, je team en de buitenwereld?",
    help: "Gmail of Outlook, Slack of Teams, WhatsApp, Discord. Welke combinatie?",
    rows: 3, required: true },
  { id: "q6_knowledge", label: "Waar leven meeting-opnames, notities en belangrijke documenten?",
    help: "Notion, Google Drive, SharePoint, lokaal op je laptop, Fireflies. Wees specifiek.",
    rows: 3, required: true },
  { id: "q7_tasks", label: "Welke ene taak vreet elke week jouw tijd op, en waar volg je je werk?",
    help: "De taak waar je elke week tegenop ziet. En het systeem dat je tasks bijhoudt: ClickUp, Asana, Linear, een notitieboekje.",
    rows: 4, required: true },
] as const;

// Server-side validation schema (Zod)
export const intakeSubmissionSchema = z.object({
  first_name:      z.string().min(1).max(80),
  last_name:       z.string().max(80).optional(),
  email:           z.string().email(),
  github_username: z.string().max(40).optional(),
  no_github:       z.boolean().default(false),
  company:         z.string().max(120).optional(),
  referral_source: z.string().max(40).optional(),

  q1_identity:        z.string().min(20).max(4000),
  q2_voice_sample_a:  z.string().min(20).max(8000),
  q2_voice_sample_b:  z.string().max(8000).optional(),
  q2_voice_pasted:    z.boolean().default(false),
  q3_priorities:      z.string().min(10).max(2000),
  q4_revenue:         z.string().min(5).max(2000),
  q5_comms:           z.string().min(5).max(2000),
  q6_knowledge:       z.string().min(5).max(2000),
  q7_tasks:           z.string().min(10).max(2000),

  // Cloudflare Turnstile token
  turnstile_token: z.string().min(1),
}).refine(
  (d) => d.no_github || (d.github_username && d.github_username.length > 0),
  { message: "GitHub-gebruikersnaam of 'geen GitHub-account' is verplicht", path: ["github_username"] }
);
```

- [ ] **Step 2: Update package exports**

In `packages/shared/index.ts` (or wherever the package entry is), export the new file:

```ts
export * from "./intake-form";
```

- [ ] **Step 3: Add `zod` as a dep**

```bash
pnpm --filter @atelier/shared add zod
```

- [ ] **Step 4: Commit**

```bash
git add packages/shared
git commit -m "shared: add aios intake form constants + zod schema"
```

---

## Task 3: Intake form UI on `/aios`

**Files:**
- Modify: `apps/agency-site/src/pages/aios.astro`
- Create: `apps/agency-site/src/components/IntakeForm.astro`

- [ ] **Step 1: Replace the form placeholder on `/aios`**

Replace the `<section class="aios-form-placeholder">...` block (added in slice 3a) with:

```astro
import IntakeForm from "../components/IntakeForm.astro";
// ...
<IntakeForm />
```

- [ ] **Step 2: Build `IntakeForm.astro`**

The component renders the meta fields + 7 questions from the shared constants, plus a Cloudflare Turnstile widget, plus a submit button "Bouw mijn AIOS-skelet".

```astro
---
import { INTAKE_META_FIELDS, INTAKE_QUESTIONS } from "@atelier/shared";
const turnstileSiteKey = import.meta.env.PUBLIC_TURNSTILE_SITE_KEY;
---

<section class="intake-form-section" id="intake">
  <h2>Bouw jouw AIOS-skelet</h2>
  <p class="lead">Gratis. Geen creditcard. Het skelet komt onder jouw GitHub-account terecht, gepersonaliseerd met je antwoorden.</p>

  <form id="intake-form" method="POST" action="/api/intake/submit">
    <fieldset>
      <legend>Wie ben jij?</legend>
      {INTAKE_META_FIELDS.map((f) => (
        <div class={`field field-${f.type}`}>
          <label for={f.id}>{f.label}{f.required ? <span class="req">*</span> : null}</label>
          {f.type === "text" || f.type === "email" ? (
            <input id={f.id} name={f.id} type={f.type} required={f.required} />
          ) : f.type === "checkbox" ? (
            <input id={f.id} name={f.id} type="checkbox" />
          ) : f.type === "select" ? (
            <select id={f.id} name={f.id}>
              <option value="">— kies —</option>
              {(f as any).options.map((o: string) => <option value={o}>{o}</option>)}
            </select>
          ) : null}
        </div>
      ))}
    </fieldset>

    <fieldset>
      <legend>De zeven vragen</legend>
      {INTAKE_QUESTIONS.map((q) => (
        <div class="field field-textarea">
          <label for={q.id}>{q.label}{q.required ? <span class="req">*</span> : null}</label>
          <p class="help">{q.help}</p>
          <textarea id={q.id} name={q.id} rows={q.rows} required={q.required} data-paste-check={q.voicePasteCheck ? "true" : null} />
        </div>
      ))}
    </fieldset>

    <fieldset class="submit-row">
      <div class="cf-turnstile" data-sitekey={turnstileSiteKey}></div>
      <button type="submit" class="btn btn-primary">Bouw mijn AIOS-skelet</button>
      <p class="fine-print">Geen creditcard. Geen abonnement. Je krijgt een GitHub-repo onder jouw account, gepersonaliseerd met de antwoorden hierboven. Daarna ben je vrij om er zelf mee verder te gaan, of we doen het samen op een Bouwdag.</p>
    </fieldset>
  </form>
</section>

<!-- Cloudflare Turnstile -->
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>

<!-- localStorage save + paste-check + submit handler -->
<script>
  const form = document.getElementById("intake-form") as HTMLFormElement | null;
  if (form) {
    const STORAGE_KEY = "aios-intake-draft-v1";
    // Restore from localStorage
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      for (const [k, v] of Object.entries(saved)) {
        const el = form.elements.namedItem(k) as HTMLInputElement | null;
        if (el && typeof v === "string") el.value = v;
        if (el && el.type === "checkbox" && typeof v === "boolean") el.checked = v;
      }
    } catch {}

    // Save on every blur
    form.addEventListener("blur", (e) => {
      const t = e.target as HTMLInputElement | null;
      if (!t || !t.name) return;
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      saved[t.name] = t.type === "checkbox" ? t.checked : t.value;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    }, true);

    // Paste detection for voice samples
    const pasteFlags: Record<string, boolean> = {};
    form.querySelectorAll<HTMLTextAreaElement>("textarea[data-paste-check='true']").forEach((ta) => {
      ta.addEventListener("paste", () => { pasteFlags[ta.name] = true; });
    });

    // Submit handler
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const data: Record<string, unknown> = {};
      for (const [k, v] of fd.entries()) data[k] = v;
      data.no_github = (form.elements.namedItem("no_github") as HTMLInputElement | null)?.checked ?? false;
      data.q2_voice_pasted = Boolean(pasteFlags["q2_voice_sample_a"] || pasteFlags["q2_voice_sample_b"]);
      data.turnstile_token = (form.querySelector("[name='cf-turnstile-response']") as HTMLInputElement | null)?.value ?? "";

      const res = await fetch("/api/intake/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (res.ok) {
        localStorage.removeItem(STORAGE_KEY);
        const json = await res.json();
        // Redirect: to GitHub OAuth if !no_github, else to thank-you page
        window.location.href = json.next_url || "/aios/bedankt";
      } else {
        const err = await res.json().catch(() => ({}));
        alert("Er ging iets mis: " + (err.error || res.statusText));
      }
    });
  }
</script>
```

- [ ] **Step 3: Add basic styles** in the same component (`<style>` block) — labels, fields, fieldsets. Match agency-site's existing typography.

- [ ] **Step 4: Create the `/aios/bedankt` thank-you page** (simple static page; slice 3c replaces with the GitHub-delivered URL info)

`apps/agency-site/src/pages/aios/bedankt.astro`:

```astro
---
import Base from "../../layouts/Base.astro";
---
<Base title="Bedankt — AI Web Atelier" description="Je intake is binnen. Je AIOS-skelet komt onderweg.">
  <section class="thank-you">
    <h1>Bedankt!</h1>
    <p>Je intake is binnen. Je AIOS-skelet komt onderweg in je inbox binnen enkele minuten. Loopt het mis? Mail me direct: <a href="mailto:thomas@aiwebatelier.com">thomas@aiwebatelier.com</a>.</p>
  </section>
</Base>
```

- [ ] **Step 5: Add Turnstile site key as a Cloudflare Pages env var** (manual)

Cloudflare Dashboard → `aiwebatelier-prod` + `aiwebatelier-dev` projects → Environment variables → add `PUBLIC_TURNSTILE_SITE_KEY` with the public key from Cloudflare Turnstile (create a Turnstile site in CF dashboard first; free).

---

## Task 4: POST handler at `/api/intake/submit`

**Files:**
- Create: `apps/agency-site/src/pages/api/intake/submit.ts`

- [ ] **Step 1: Author the endpoint**

```ts
export const prerender = false;
import type { APIRoute } from "astro";
import { db } from "../../../lib/db";
import { aiosIntakeSubmissions } from "@atelier/db/schema";
import { intakeSubmissionSchema } from "@atelier/shared";

export const POST: APIRoute = async ({ request, locals }) => {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON" }), { status: 400 });
  }

  const parsed = intakeSubmissionSchema.safeParse(payload);
  if (!parsed.success) {
    return new Response(JSON.stringify({ error: "Validation failed", details: parsed.error.flatten() }), { status: 400 });
  }
  const data = parsed.data;

  // Verify Turnstile token
  const cfSecret = (locals as any).runtime?.env?.TURNSTILE_SECRET_KEY ?? import.meta.env.TURNSTILE_SECRET_KEY;
  const tsRes = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ secret: cfSecret, response: data.turnstile_token }),
  });
  const tsJson = await tsRes.json() as { success: boolean };
  if (!tsJson.success) {
    return new Response(JSON.stringify({ error: "Turnstile verification failed" }), { status: 403 });
  }

  // Insert
  const [row] = await db.insert(aiosIntakeSubmissions).values({
    firstName: data.first_name,
    lastName: data.last_name,
    email: data.email,
    githubUsername: data.github_username,
    noGithub: data.no_github,
    company: data.company,
    referralSource: data.referral_source,
    q1Identity: data.q1_identity,
    q2VoiceSampleA: data.q2_voice_sample_a,
    q2VoiceSampleB: data.q2_voice_sample_b,
    q2VoicePasted: data.q2_voice_pasted,
    q3Priorities: data.q3_priorities,
    q4Revenue: data.q4_revenue,
    q5Comms: data.q5_comms,
    q6Knowledge: data.q6_knowledge,
    q7Tasks: data.q7_tasks,
    status: "new",
  }).returning();

  // Fire emails (best-effort; do not block on email failure)
  try {
    await fetch(`${import.meta.env.ADMIN_BASE_URL}/api/notify/intake`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${import.meta.env.WORKER_AUTH_SECRET}`,
      },
      body: JSON.stringify({ submissionId: row.id }),
    });
  } catch (e) {
    console.error("notify/intake failed", e);
  }

  // Decide next URL
  // Slice 3b: just redirect to thank-you. Slice 3c will rewrite this to a GitHub OAuth URL.
  return new Response(JSON.stringify({ id: row.id, next_url: "/aios/bedankt" }), {
    status: 201,
    headers: { "Content-Type": "application/json" },
  });
};
```

- [ ] **Step 2: Add env vars to Cloudflare Pages**

Both prod + dev projects:
- `TURNSTILE_SECRET_KEY` — the Turnstile site secret.
- `ADMIN_BASE_URL` — `https://admin.aiwebatelier.com` for prod, same for dev (admin is single-instance for now).
- `WORKER_AUTH_SECRET` — same value as the existing admin secret. Used to authenticate the agency-site → admin call.

- [ ] **Step 3: Verify locally**

```bash
SUPABASE_DATABASE_URL=<pooler> TURNSTILE_SECRET_KEY=<secret> ADMIN_BASE_URL=http://localhost:3000 WORKER_AUTH_SECRET=<secret> pnpm --filter agency-site dev
# fill the form, submit
# verify row appears in aios_intake_submissions table
```

---

## Task 5: Admin Gmail notification endpoint

**Files:**
- Create: `apps/admin/app/api/notify/intake/route.ts`

- [ ] **Step 1: Author the handler**

```ts
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { aiosIntakeSubmissions } from "@atelier/db/schema";
import { eq } from "drizzle-orm";
import { sendGmail } from "@/lib/gmail"; // existing pattern

export async function POST(req: Request) {
  // Verify bearer
  const auth = req.headers.get("authorization");
  if (auth !== `Bearer ${process.env.WORKER_AUTH_SECRET}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const { submissionId } = await req.json();
  const [row] = await db.select().from(aiosIntakeSubmissions).where(eq(aiosIntakeSubmissions.id, submissionId)).limit(1);
  if (!row) return new NextResponse("Not found", { status: 404 });

  // Email 1: Thank-you to prospect (Dutch)
  await sendGmail({
    to: row.email,
    subject: "Je AIOS-skelet komt onderweg — AI Web Atelier",
    body: `Beste ${row.firstName},

Bedankt voor het invullen van het AIOS-intakeformulier. Ik ga je antwoorden door en stuur je binnen enkele minuten een aparte mail met:

• De link naar jouw gepersonaliseerde AIOS-repo op GitHub (of een ZIP-download als je geen GitHub-account hebt opgegeven).
• Een kort startersgidsje in het Nederlands.
• Een uitnodiging voor een AIOS Bouwdag, als je wil dat we samen de tools en skills wiren.

Loopt er iets mis of heb je een vraag? Antwoord op deze mail.

Met een glimlach,
Thomas
AI Web Atelier
https://aiwebatelier.com

— Framework: Vier C's en Drie M's van Nate Herk (https://youtu.be/bCljOfCH8Ms).`,
  });

  // Email 2: Notify Thomas
  await sendGmail({
    to: "thomas@aiwebatelier.com",
    subject: `[AIOS Intake] ${row.firstName} ${row.lastName ?? ""} — ${row.company ?? "—"}`,
    body: `Nieuwe intake binnen.

Naam:    ${row.firstName} ${row.lastName ?? ""}
E-mail:  ${row.email}
GitHub:  ${row.githubUsername ?? "(geen)"}
Bedrijf: ${row.company ?? "—"}
Bron:    ${row.referralSource ?? "—"}

Bekijk volledig in admin:
https://admin.aiwebatelier.com/intake/${row.id}

Q7 (de pijn die elke week tijd vreet):
${row.q7Tasks}`,
  });

  return NextResponse.json({ ok: true });
}
```

- [ ] **Step 2: Verify**

Trigger a test submission. Confirm both emails arrive (prospect on a test address, Thomas on his own).

---

## Task 6: Admin "AIOS Intake" sidebar tab + list page

**Files:**
- Modify: `apps/admin/app/(admin)/_components/Sidebar.tsx`
- Create: `apps/admin/app/(admin)/intake/page.tsx`
- Create: `apps/admin/app/(admin)/intake/[id]/page.tsx`
- Create: `apps/admin/app/api/intake/[id]/route.ts`

- [ ] **Step 1: Sidebar entry**

Add to the sidebar items array:

```ts
{ label: "AIOS Intake", href: "/intake", icon: InboxIcon },
```

- [ ] **Step 2: List page**

`apps/admin/app/(admin)/intake/page.tsx`:

```tsx
import Link from "next/link";
import { db } from "@/lib/db";
import { aiosIntakeSubmissions } from "@atelier/db/schema";
import { desc } from "drizzle-orm";

export default async function IntakeListPage() {
  const rows = await db.select().from(aiosIntakeSubmissions).orderBy(desc(aiosIntakeSubmissions.createdAt));

  return (
    <div className="p-8">
      <h1 className="text-2xl font-semibold mb-6">AIOS Intake</h1>
      <table className="w-full">
        <thead>
          <tr>
            <th className="text-left">Naam</th>
            <th className="text-left">E-mail</th>
            <th className="text-left">GitHub</th>
            <th className="text-left">Status</th>
            <th>Ontvangen</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td><Link href={`/intake/${r.id}`}>{r.firstName} {r.lastName ?? ""}</Link></td>
              <td>{r.email}</td>
              <td>{r.githubUsername ?? (r.noGithub ? "(geen)" : "—")}</td>
              <td><span className={`badge badge-${r.status}`}>{r.status}</span></td>
              <td>{r.createdAt.toLocaleString("nl-BE")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
```

- [ ] **Step 3: Detail page**

`apps/admin/app/(admin)/intake/[id]/page.tsx`:

Server component that loads one row + a client form to update status + notes. Show every Q1-Q7 in a readable layout. Reuse the existing admin form pattern.

The status dropdown options: `new`, `github_delivered`, `zip_delivered`, `contacted`, `bouwdag_booked`, `converted`, `declined`.

- [ ] **Step 4: PATCH endpoint**

`apps/admin/app/api/intake/[id]/route.ts`:

```ts
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { aiosIntakeSubmissions } from "@atelier/db/schema";
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const session = await auth();
  if (!session) return new NextResponse("Unauthorized", { status: 401 });
  const body = await req.json();
  const allowed = ["status", "notes"];
  const update: Record<string, unknown> = { updatedAt: new Date() };
  for (const k of allowed) {
    if (k in body) update[k] = body[k];
  }
  const [row] = await db.update(aiosIntakeSubmissions)
    .set(update as typeof aiosIntakeSubmissions.$inferInsert)
    .where(eq(aiosIntakeSubmissions.id, params.id))
    .returning();
  if (!row) return new NextResponse("Not found", { status: 404 });
  return NextResponse.json(row);
}
```

- [ ] **Step 5: Verify locally**

```bash
pnpm admin:dev
# open /intake → list
# click a row → detail
# change status to "contacted", save
# verify DB row updated
```

- [ ] **Step 6: Commit**

```bash
git add apps/admin/app/(admin)/intake apps/admin/app/api/intake apps/admin/app/api/notify apps/admin/app/(admin)/_components/Sidebar.tsx
git commit -m "admin: add aios intake tab + list + detail + notify endpoint"
```

---

## Task 7: PR + smoke test + deploy

- [ ] **Step 1: Commit all agency-site work**

```bash
git add apps/agency-site/src packages/db packages/shared
git commit -m "agency-site + shared: aios intake form + zod schema"
```

- [ ] **Step 2: Push + PR**

```bash
git push origin feat/aios-intake-crm
gh pr create --base main --head feat/aios-intake-crm --title "Slice 3b: AIOS intake + admin CRM"
```

- [ ] **Step 3: Verify CF Pages preview**

- Fill the intake form on the preview URL.
- Confirm: row lands in DB, both emails fire.

- [ ] **Step 4: Verify admin preview** (admin auto-deploy via Firebase will trigger on merge)

- [ ] **Step 5: Merge to main**

```bash
gh pr merge --merge
```

- [ ] **Step 6: Full smoke test on prod**

1. Open `https://aiwebatelier.com/aios` in incognito.
2. Fill in all 7 questions + meta.
3. Pass Turnstile.
4. Submit.
5. Verify thank-you page, thank-you email, Thomas notify email all arrive.
6. Log into `admin.aiwebatelier.com/intake`, find the test submission.
7. Change status, add a note, save.

---

## Self-review checklist (before declaring slice 3b done)

- [ ] `aios_intake_submissions` table exists in prod.
- [ ] `/aios` shows the full form with all meta + 7 Q fields rendered from shared constants.
- [ ] Turnstile widget renders + verifies on submit.
- [ ] localStorage save-and-restore works on the form.
- [ ] Q2 voice-paste detection sets `q2_voice_pasted` correctly when the user pastes vs types.
- [ ] Form submission inserts a row.
- [ ] Prospect receives Dutch thank-you email from Thomas's Gmail.
- [ ] Thomas receives notify email with summary + admin link.
- [ ] Admin "AIOS Intake" sidebar tab appears.
- [ ] Admin list page shows all submissions sorted newest first.
- [ ] Admin detail page shows every Q1-Q7 answer in readable layout.
- [ ] Status dropdown updates the row.
- [ ] Notes field saves.
- [ ] Validation rejects: missing required fields, invalid email, GitHub username required when `no_github` not checked.
- [ ] Form is mobile-responsive (test on a real phone if possible).
