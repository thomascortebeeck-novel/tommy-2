# Slice 3c — GitHub Delivery Automation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Auto-deliver a personalized AIOS starter repo into the customer's GitHub account after they submit the intake form. ZIP fallback for customers without GitHub. Both paths fire from the existing intake submit endpoint. Admin shows delivery status and the resulting repo URL or ZIP download link.

**Architecture:** A new "AI Web Atelier" GitHub App. After the customer submits the intake (slice 3b), they're redirected to GitHub to install the App on their account with permission to create a new repo. Callback lands at `/api/github/callback`, which uses the installation token to (1) create a repo, (2) render the template files from intake answers, (3) push the initial commit via the GitHub git-data API in a single tree. Status updates flow back to admin via DB. For `no_github = true` users, the same templating runs server-side, files are zipped via `fflate`, uploaded to Supabase Storage, signed URL sent in the thank-you email.

**Tech Stack:** GitHub App + Octokit (`@octokit/auth-app`, `@octokit/rest`), JWT signing (`jose` — Workers-compatible, NOT `jsonwebtoken` which depends on Node crypto), Mustache (`mustache` package, pure JS) for templating, `fflate` for ZIP, Supabase Storage JS client.

**Workspace note:** Changes touch:
- `apps/agency-site/` — OAuth callback + delivery endpoint + templates.
- `apps/admin/` — surface delivery status on the intake detail page.
- `packages/shared/` — templating helper (optional, can live in agency-site).
- Plus a one-time GitHub App creation in Thomas's account.

**Reference doc:** `aiwebatelier-spec/docs/superpowers/specs/2026-06-01-agency-site-blog-aios-intake-design.md` (sections 6 "GitHub delivery", 8 "AIOS deliverable templating spec").

---

## Task 1: Create the "AI Web Atelier" GitHub App (one-time manual ops)

- [ ] **Step 1: GitHub → Settings → Developer settings → GitHub Apps → New GitHub App**

- App name: `AI Web Atelier`
- Homepage URL: `https://aiwebatelier.com`
- Callback URL: `https://aiwebatelier.com/api/github/callback` (also add `https://dev.aiwebatelier.com/api/github/callback` as a second callback URL — GitHub Apps support multiple)
- Setup URL: `https://aiwebatelier.com/aios/bedankt` (where users land after installation)
- Webhook URL: leave blank for v1 (no webhooks needed; we don't react to repo events)
- Webhook secret: leave blank
- **Permissions** (Repository permissions):
  - Administration: **Read & Write** (to create new repos)
  - Contents: **Read & Write** (to push files)
  - Metadata: **Read** (implied)
- **Where can this GitHub App be installed?** "Any account"
- **Request user authorization (OAuth) during installation**: enabled (so we get a user OAuth token alongside the installation token — needed to create the repo under the user's account)

- [ ] **Step 2: After creation, capture and store these as secrets**

- App ID: <numeric>
- Client ID: `Iv23li...`
- Client Secret: generate, copy, store securely
- Generate a private key (PEM file): download

- [ ] **Step 3: Add secrets to Cloudflare Pages env (both prod + dev)**

- `GITHUB_APP_ID` = the numeric ID
- `GITHUB_APP_CLIENT_ID` = the OAuth client ID
- `GITHUB_APP_CLIENT_SECRET` = the OAuth client secret
- `GITHUB_APP_PRIVATE_KEY` = the contents of the PEM file (multi-line; Cloudflare Pages accepts multi-line secrets via the "Encrypt" toggle)

- [ ] **Step 4: Document in `DEPLOY-AGENCY.md`**

Append a section "GitHub App for AIOS delivery" with the App URL, the four secret names, and a note that the App's private key must be rotated every 12 months.

---

## Task 2: GitHub App helper module

**Files:**
- Create: `apps/agency-site/src/lib/github-app.ts`

Encapsulates: JWT signing for the App, exchanging an installation ID for an installation token, exchanging an OAuth code for a user token, creating a repo, pushing a tree.

- [ ] **Step 1: Add dependencies**

```bash
pnpm --filter agency-site add @octokit/rest @octokit/auth-app jose mustache fflate
pnpm --filter agency-site add -D @types/mustache
```

- [ ] **Step 2: Implement the module**

```ts
// apps/agency-site/src/lib/github-app.ts
import { SignJWT, importPKCS8 } from "jose";
import { Octokit } from "@octokit/rest";

interface AppEnv {
  appId: string;
  privateKey: string;
  clientId: string;
  clientSecret: string;
}

export function getAppEnv(locals: any): AppEnv {
  const env = locals.runtime?.env ?? import.meta.env;
  return {
    appId:         env.GITHUB_APP_ID,
    privateKey:    env.GITHUB_APP_PRIVATE_KEY,
    clientId:      env.GITHUB_APP_CLIENT_ID,
    clientSecret:  env.GITHUB_APP_CLIENT_SECRET,
  };
}

// 1. App JWT (signed with private key; used to fetch installation tokens)
export async function appJwt(env: AppEnv): Promise<string> {
  const key = await importPKCS8(env.privateKey.replace(/\\n/g, "\n"), "RS256");
  const now = Math.floor(Date.now() / 1000);
  return await new SignJWT({})
    .setProtectedHeader({ alg: "RS256" })
    .setIssuedAt(now - 60)
    .setExpirationTime(now + 9 * 60)
    .setIssuer(env.appId)
    .sign(key);
}

// 2. Installation access token (valid 1h)
export async function installationToken(env: AppEnv, installationId: number): Promise<string> {
  const jwt = await appJwt(env);
  const res = await fetch(
    `https://api.github.com/app/installations/${installationId}/access_tokens`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${jwt}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "ai-web-atelier",
      },
    }
  );
  if (!res.ok) throw new Error(`Failed to get installation token: ${res.status}`);
  const json = await res.json() as { token: string };
  return json.token;
}

// 3. Exchange OAuth code for a user-to-server token (with the user as the actor)
export async function exchangeOAuthCode(env: AppEnv, code: string): Promise<string> {
  const res = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: env.clientId,
      client_secret: env.clientSecret,
      code,
    }),
  });
  if (!res.ok) throw new Error(`OAuth exchange failed: ${res.status}`);
  const json = await res.json() as { access_token?: string; error?: string };
  if (!json.access_token) throw new Error(`OAuth exchange returned no token: ${json.error}`);
  return json.access_token;
}

// 4. Create a repo on behalf of the authenticated user
export async function createUserRepo(userToken: string, repoName: string): Promise<{ owner: string; name: string; htmlUrl: string }> {
  const o = new Octokit({ auth: userToken });
  const { data } = await o.repos.createForAuthenticatedUser({
    name: repoName,
    private: true,
    description: "Persoonlijke AIOS-starter, gebouwd door AI Web Atelier",
    auto_init: false,
  });
  return { owner: data.owner.login, name: data.name, htmlUrl: data.html_url };
}

// 5. Push a whole file tree as a single initial commit
export async function pushInitialCommit(
  userToken: string,
  owner: string,
  repo: string,
  files: Array<{ path: string; content: string }>,
  commitMessage: string,
): Promise<string> {
  const o = new Octokit({ auth: userToken });

  // 1. Create blobs for each file
  const blobs = await Promise.all(files.map(async (f) => {
    const { data } = await o.git.createBlob({
      owner, repo, content: f.content, encoding: "utf-8",
    });
    return { path: f.path, sha: data.sha, mode: "100644" as const, type: "blob" as const };
  }));

  // 2. Create a tree containing all blobs
  const { data: tree } = await o.git.createTree({
    owner, repo, tree: blobs,
  });

  // 3. Create the commit
  const { data: commit } = await o.git.createCommit({
    owner, repo, message: commitMessage, tree: tree.sha, parents: [],
  });

  // 4. Update the default branch ref (main) to point at this commit
  // Branch needs to exist first: createRef
  await o.git.createRef({ owner, repo, ref: "refs/heads/main", sha: commit.sha });

  return commit.sha;
}
```

- [ ] **Step 3: Verify the helper builds without TypeScript errors**

```bash
pnpm --filter agency-site astro check
```

---

## Task 3: Template engine + file tree

**Files:**
- Create: `apps/agency-site/src/lib/templates/` (a folder with the templated files)
- Create: `apps/agency-site/src/lib/render-aios-repo.ts`

The templates are stored as static files. Mustache renders intake answers into them. Static files (no templating) are stored verbatim.

- [ ] **Step 1: Create the templates folder structure**

```
apps/agency-site/src/lib/templates/
├── README.md.mustache
├── CLAUDE.md.mustache
├── STARTER-GUIDE.md          (static; identical for every customer)
├── .gitignore                (static)
├── .env.example              (static)
├── aios-intake.md.mustache
├── context/
│   ├── about-me.md.mustache
│   ├── about-business.md.mustache
│   └── priorities.md.mustache
├── references/
│   ├── 3ms-framework.md      (static; copied from existing aios/references/3ms-framework.md)
│   └── voice.md.mustache
├── connections.md.mustache
├── decisions/
│   └── log.md                (static, empty body)
├── archives/.gitkeep
└── .claude/skills/
    ├── onboard/SKILL.md      (static; copied from existing aios/.claude/skills/onboard/SKILL.md)
    ├── audit/SKILL.md        (static; copied from existing aios/.claude/skills/audit/SKILL.md)
    └── level-up/SKILL.md     (static; copied from existing aios/.claude/skills/level-up/SKILL.md)
```

- [ ] **Step 2: Author each `*.mustache` template**

Each one is a Dutch markdown file with `{{ placeholder }}` for substitution. Example for `CLAUDE.md.mustache`:

```mustache
# {{ first_name }}'s AI-besturingssysteem

Je bent {{ first_name }}'s persoonlijke AIOS. Help denken, beslissen en sneller shippen op de volgende 90-dagen-prioriteiten:

{{ q3_priorities }}

## Skills

- `/onboard` — al gedraaid als je dit ziet. Hervat na intake-bewerkingen.
- `/audit` — Vier C's-gap-rapport. Run op Dag 7.
- `/level-up` — Wekelijks 3M-interview.

> *De Drie M's van AI™ en de Vier C's van een AI OS™ zijn handelsmerken van Nate Herk. © 2026 Nate Herk.*

## Wat ik weet

{{ q1_identity }}

## Voice

Plak-samples in `references/voice.md`. Schrijf nooit externe content (mails, posts) in mijn stem zonder eerst een concept te tonen.

## Connections

Volledige registry in `connections.md`. Vandaag staat alles op "not yet connected" — Dag 2 of een AIOS Bouwdag wiren we ze.

## Volgende stap

Boek een AIOS Bouwdag op https://aiwebatelier.com/aios om tools en custom skills samen te wiren.
```

Repeat the pattern for `README.md.mustache`, `about-me.md.mustache`, `about-business.md.mustache`, `priorities.md.mustache`, `voice.md.mustache`, `connections.md.mustache`, `aios-intake.md.mustache`. Keep templates tight — these are starter scaffolds, not full docs.

- [ ] **Step 3: Copy static files from `aiwebatelier-spec/aios/`**

```bash
cp "C:/Users/ThomasCortebeeck/aiwebatelier-spec/aios/references/3ms-framework.md" "apps/agency-site/src/lib/templates/references/3ms-framework.md"
cp "C:/Users/ThomasCortebeeck/aiwebatelier-spec/aios/.claude/skills/onboard/SKILL.md" "apps/agency-site/src/lib/templates/.claude/skills/onboard/SKILL.md"
cp "C:/Users/ThomasCortebeeck/aiwebatelier-spec/aios/.claude/skills/audit/SKILL.md" "apps/agency-site/src/lib/templates/.claude/skills/audit/SKILL.md"
cp "C:/Users/ThomasCortebeeck/aiwebatelier-spec/aios/.claude/skills/level-up/SKILL.md" "apps/agency-site/src/lib/templates/.claude/skills/level-up/SKILL.md"
```

- [ ] **Step 4: Author `STARTER-GUIDE.md`**

Single static Dutch quickstart, ~1 page, written by Thomas. Covers: wat zit er in deze repo, hoe installeer je Claude Code, hoe draai je `/onboard`, wat doe je daarna, hoe boek je een Bouwdag.

- [ ] **Step 5: Implement the render function**

```ts
// apps/agency-site/src/lib/render-aios-repo.ts
import Mustache from "mustache";

// Astro 5 supports `import.meta.glob` to bundle template files at build time.
const templates = import.meta.glob("./templates/**/*", { eager: true, query: "?raw", import: "default" }) as Record<string, string>;

export interface IntakeForTemplating {
  first_name: string;
  last_name?: string;
  company?: string;
  email: string;
  q1_identity: string;
  q2_voice_sample_a: string;
  q2_voice_sample_b?: string;
  q3_priorities: string;
  q4_revenue: string;
  q5_comms: string;
  q6_knowledge: string;
  q7_tasks: string;
}

export function renderAiosRepoFiles(intake: IntakeForTemplating): Array<{ path: string; content: string }> {
  const files: Array<{ path: string; content: string }> = [];

  for (const [key, content] of Object.entries(templates)) {
    // key looks like "./templates/CLAUDE.md.mustache" or "./templates/.claude/skills/onboard/SKILL.md"
    const relPath = key.replace(/^\.\/templates\//, "");
    if (relPath.endsWith(".mustache")) {
      const rendered = Mustache.render(content, intake);
      files.push({ path: relPath.replace(/\.mustache$/, ""), content: rendered });
    } else {
      files.push({ path: relPath, content });
    }
  }

  return files;
}
```

`import.meta.glob` reads all template files at Astro build time and inlines their contents as strings (`query: "?raw"`). At runtime in the Cloudflare Worker, this is a pure in-memory operation — no filesystem access needed.

- [ ] **Step 6: Verify locally**

Write a small dev-only script that calls `renderAiosRepoFiles` with sample intake data and prints the rendered file list. Spot-check 2-3 outputs for correctness.

---

## Task 4: GitHub OAuth callback endpoint

**Files:**
- Create: `apps/agency-site/src/pages/api/github/callback.ts`

After the customer is redirected to GitHub to install the App and clicks "Install", GitHub redirects back here with `code` + `installation_id` + `state` query params.

- [ ] **Step 1: Author the endpoint**

```ts
export const prerender = false;
import type { APIRoute } from "astro";
import { db } from "../../../lib/db";
import { aiosIntakeSubmissions } from "@atelier/db/schema";
import { eq } from "drizzle-orm";
import {
  getAppEnv,
  exchangeOAuthCode,
  createUserRepo,
  pushInitialCommit,
} from "../../../lib/github-app";
import { renderAiosRepoFiles } from "../../../lib/render-aios-repo";

export const GET: APIRoute = async ({ request, url, locals }) => {
  const code = url.searchParams.get("code");
  const installationId = url.searchParams.get("installation_id");
  const state = url.searchParams.get("state");

  if (!code || !installationId || !state) {
    return new Response("Missing required params", { status: 400 });
  }

  // The state should contain the intake submission ID (we sign it with a short-lived HMAC; for v1, the bare ID is acceptable since the GitHub callback is a one-shot link)
  const submissionId = state;

  const [row] = await db.select().from(aiosIntakeSubmissions).where(eq(aiosIntakeSubmissions.id, submissionId)).limit(1);
  if (!row) return new Response("Submission not found", { status: 404 });
  if (row.status !== "new") return new Response("Already delivered", { status: 409 });

  const env = getAppEnv(locals);

  try {
    // 1. Exchange the OAuth code for a user token
    const userToken = await exchangeOAuthCode(env, code);

    // 2. Create the repo under the user's account
    const slug = `aios-${row.firstName.toLowerCase().replace(/[^a-z0-9-]/g, "-")}`;
    const repo = await createUserRepo(userToken, slug);

    // 3. Render the templated files
    const files = renderAiosRepoFiles({
      first_name: row.firstName,
      last_name: row.lastName ?? undefined,
      company: row.company ?? undefined,
      email: row.email,
      q1_identity: row.q1Identity,
      q2_voice_sample_a: row.q2VoiceSampleA,
      q2_voice_sample_b: row.q2VoiceSampleB ?? undefined,
      q3_priorities: row.q3Priorities,
      q4_revenue: row.q4Revenue,
      q5_comms: row.q5Comms,
      q6_knowledge: row.q6Knowledge,
      q7_tasks: row.q7Tasks,
    });

    // 4. Push the initial commit
    await pushInitialCommit(
      userToken,
      repo.owner,
      repo.name,
      files,
      "feat: initial AIOS skeleton from AI Web Atelier",
    );

    // 5. Persist delivery state
    await db.update(aiosIntakeSubmissions).set({
      status: "github_delivered",
      githubRepoUrl: repo.htmlUrl,
      githubInstallationId: parseInt(installationId, 10),
      updatedAt: new Date(),
    }).where(eq(aiosIntakeSubmissions.id, submissionId));

    // 6. Notify Thomas + send "delivered" email to prospect (separate from the slice 3b thank-you)
    await fetch(`${env.appId && (locals as any).runtime?.env?.ADMIN_BASE_URL}/api/notify/intake-delivered`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${(locals as any).runtime?.env?.WORKER_AUTH_SECRET}`,
      },
      body: JSON.stringify({ submissionId }),
    }).catch((e) => console.error("notify failed", e));

    // 7. Redirect to the thank-you page with the repo URL as a query param
    return Response.redirect(`${url.origin}/aios/bedankt?repo=${encodeURIComponent(repo.htmlUrl)}`, 302);

  } catch (err) {
    console.error("GitHub delivery failed", err);
    await db.update(aiosIntakeSubmissions).set({
      status: "new", // keep as 'new' so it can be retried, plus log the failure
      notes: `Auto-delivery failed: ${err instanceof Error ? err.message : String(err)}`,
      updatedAt: new Date(),
    }).where(eq(aiosIntakeSubmissions.id, submissionId));

    return Response.redirect(`${url.origin}/aios/bedankt?error=delivery_failed`, 302);
  }
};
```

---

## Task 5: Update the submit endpoint to redirect to GitHub OAuth

**Files:**
- Modify: `apps/agency-site/src/pages/api/intake/submit.ts`

- [ ] **Step 1: Replace the `next_url` logic at the bottom**

Before (slice 3b):
```ts
return new Response(JSON.stringify({ id: row.id, next_url: "/aios/bedankt" }), { ... });
```

After:
```ts
const env = (locals as any).runtime?.env ?? import.meta.env;
const clientId = env.GITHUB_APP_CLIENT_ID;
const appSlug = "ai-web-atelier"; // GitHub App slug (matches the App's name as a URL slug)

let nextUrl: string;
if (data.no_github) {
  // ZIP fallback path: invoke ZIP-delivery endpoint immediately (server-to-server)
  await fetch(`${url.origin}/api/github/zip-fallback`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${env.WORKER_AUTH_SECRET}`,
    },
    body: JSON.stringify({ submissionId: row.id }),
  });
  nextUrl = "/aios/bedankt?delivery=zip";
} else {
  // GitHub OAuth path: redirect to install URL with state=submission_id
  nextUrl = `https://github.com/apps/${appSlug}/installations/new?state=${row.id}`;
}

return new Response(JSON.stringify({ id: row.id, next_url: nextUrl }), {
  status: 201,
  headers: { "Content-Type": "application/json" },
});
```

The `nextUrl` is returned to the client; the existing form JS in slice 3b does `window.location.href = json.next_url`. GitHub Apps' installation flow returns the user to our `callback` URL with `code` + `installation_id` + `state`.

---

## Task 6: ZIP fallback endpoint

**Files:**
- Create: `apps/agency-site/src/pages/api/github/zip-fallback.ts`

Generates a ZIP of the templated files, uploads to Supabase Storage with a 7-day signed URL, updates the row, emails the link.

- [ ] **Step 1: Author the endpoint**

```ts
export const prerender = false;
import type { APIRoute } from "astro";
import { zipSync, strToU8 } from "fflate";
import { createClient } from "@supabase/supabase-js";
import { db } from "../../../lib/db";
import { aiosIntakeSubmissions } from "@atelier/db/schema";
import { eq } from "drizzle-orm";
import { renderAiosRepoFiles } from "../../../lib/render-aios-repo";

export const POST: APIRoute = async ({ request, locals }) => {
  const env = (locals as any).runtime?.env ?? import.meta.env;

  // Authenticate
  const auth = request.headers.get("authorization");
  if (auth !== `Bearer ${env.WORKER_AUTH_SECRET}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { submissionId } = await request.json();
  const [row] = await db.select().from(aiosIntakeSubmissions).where(eq(aiosIntakeSubmissions.id, submissionId)).limit(1);
  if (!row) return new Response("Not found", { status: 404 });

  // Render files
  const files = renderAiosRepoFiles({
    first_name: row.firstName,
    last_name: row.lastName ?? undefined,
    company: row.company ?? undefined,
    email: row.email,
    q1_identity: row.q1Identity,
    q2_voice_sample_a: row.q2VoiceSampleA,
    q2_voice_sample_b: row.q2VoiceSampleB ?? undefined,
    q3_priorities: row.q3Priorities,
    q4_revenue: row.q4Revenue,
    q5_comms: row.q5Comms,
    q6_knowledge: row.q6Knowledge,
    q7_tasks: row.q7Tasks,
  });

  // Build fflate input: { "path/to/file": Uint8Array }
  const zipInput: Record<string, Uint8Array> = {};
  for (const f of files) zipInput[f.path] = strToU8(f.content);

  const zipped = zipSync(zipInput);

  // Upload to Supabase Storage
  const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  const fileName = `aios-${row.firstName.toLowerCase().replace(/[^a-z0-9-]/g, "-")}-${row.id}.zip`;
  const { error: uploadErr } = await supabase.storage.from("aios-zip-deliveries").upload(fileName, zipped, {
    contentType: "application/zip",
    upsert: true,
  });
  if (uploadErr) {
    console.error("Supabase upload failed", uploadErr);
    return new Response("Upload failed", { status: 500 });
  }

  // Generate 7-day signed URL
  const { data: signed } = await supabase.storage.from("aios-zip-deliveries").createSignedUrl(fileName, 60 * 60 * 24 * 7);

  await db.update(aiosIntakeSubmissions).set({
    status: "zip_delivered",
    zipDownloadUrl: signed?.signedUrl ?? null,
    zipExpiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    updatedAt: new Date(),
  }).where(eq(aiosIntakeSubmissions.id, submissionId));

  // Trigger ZIP-delivered email
  await fetch(`${env.ADMIN_BASE_URL}/api/notify/intake-delivered`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${env.WORKER_AUTH_SECRET}`,
    },
    body: JSON.stringify({ submissionId }),
  }).catch(console.error);

  return new Response(JSON.stringify({ ok: true, signedUrl: signed?.signedUrl }), {
    headers: { "Content-Type": "application/json" },
  });
};
```

- [ ] **Step 2: Create the Supabase Storage bucket**

Manual one-time in Supabase Studio → Storage → New bucket:
- Name: `aios-zip-deliveries`
- Public: **NO** (private; signed URLs only)
- File size limit: 5 MB

- [ ] **Step 3: Add Supabase Storage env vars to CF Pages**

- `SUPABASE_URL` = `https://<project>.supabase.co`
- `SUPABASE_SERVICE_ROLE_KEY` = service role key (treat as a secret)

- [ ] **Step 4: Install Supabase JS**

```bash
pnpm --filter agency-site add @supabase/supabase-js
```

---

## Task 7: Admin — delivery notification endpoint + show delivery status

**Files:**
- Create: `apps/admin/app/api/notify/intake-delivered/route.ts`
- Modify: `apps/admin/app/(admin)/intake/[id]/page.tsx`

- [ ] **Step 1: Notification endpoint**

```ts
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { aiosIntakeSubmissions } from "@atelier/db/schema";
import { eq } from "drizzle-orm";
import { sendGmail } from "@/lib/gmail";

export async function POST(req: Request) {
  const auth = req.headers.get("authorization");
  if (auth !== `Bearer ${process.env.WORKER_AUTH_SECRET}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  const { submissionId } = await req.json();
  const [row] = await db.select().from(aiosIntakeSubmissions).where(eq(aiosIntakeSubmissions.id, submissionId)).limit(1);
  if (!row) return new NextResponse("Not found", { status: 404 });

  const deliveryLink = row.githubRepoUrl ?? row.zipDownloadUrl;
  const isZip = row.status === "zip_delivered";

  // Email to prospect with the delivery
  await sendGmail({
    to: row.email,
    subject: "Je AIOS-skelet is klaar — AI Web Atelier",
    body: `Beste ${row.firstName},

Je gepersonaliseerde AIOS-skelet staat klaar:

${isZip ? "Download als ZIP" : "GitHub-repo"}: ${deliveryLink}
${isZip ? "(Deze link verloopt over 7 dagen.)" : ""}

In de repo vind je:
• Een Dutch quickstart (STARTER-GUIDE.md).
• Je context-files, ingevuld met je intake-antwoorden.
• De drie starter-skills (onboard, audit, level-up) uit Nate Herks AIS-OS kit.

Wil je dit samen wiren aan je tools en met 2-3 echte custom skills voor jouw werk? Boek een AIOS Bouwdag (één dag, €799):
https://cal.com/thomas-cortebeeck/aios-bouwdag

Vragen? Antwoord op deze mail.

Met een glimlach,
Thomas`,
  });

  // Notify Thomas
  await sendGmail({
    to: "thomas@aiwebatelier.com",
    subject: `[AIOS Delivered] ${row.firstName} ${row.lastName ?? ""}`,
    body: `Delivery: ${row.status}
Link: ${deliveryLink}
Admin: https://admin.aiwebatelier.com/intake/${row.id}`,
  });

  return NextResponse.json({ ok: true });
}
```

- [ ] **Step 2: Surface delivery state in admin intake detail page**

In `apps/admin/app/(admin)/intake/[id]/page.tsx`, add a panel above the Q1-Q7 view:

```tsx
{row.status === "github_delivered" && (
  <div className="delivery-panel ok">
    <h3>GitHub repo geleverd</h3>
    <a href={row.githubRepoUrl} target="_blank" rel="noopener">{row.githubRepoUrl}</a>
  </div>
)}
{row.status === "zip_delivered" && (
  <div className="delivery-panel ok">
    <h3>ZIP geleverd</h3>
    <a href={row.zipDownloadUrl} target="_blank" rel="noopener">Download (verloopt {row.zipExpiresAt?.toLocaleDateString("nl-BE")})</a>
  </div>
)}
{row.status === "new" && row.notes?.startsWith("Auto-delivery failed") && (
  <div className="delivery-panel error">
    <h3>Levering mislukt — retry handmatig</h3>
    <p>{row.notes}</p>
  </div>
)}
```

---

## Task 8: PR + manual smoke test (TWO test paths)

- [ ] **Step 1: Commit**

```bash
git add apps/agency-site apps/admin
git commit -m "agency-site + admin: AIOS GitHub delivery automation + ZIP fallback"
```

- [ ] **Step 2: Push + PR**

```bash
git push origin feat/aios-github-delivery
gh pr create --base main --head feat/aios-github-delivery --title "Slice 3c: AIOS GitHub delivery automation"
```

- [ ] **Step 3: Smoke test — GitHub OAuth path**

1. Use a test GitHub account (NOT Thomas's primary).
2. Visit the CF Pages preview URL → `/aios`.
3. Fill the intake form, leave `no_github` unchecked, fill `github_username` with the test account.
4. Submit. Pass Turnstile.
5. Verify: redirected to GitHub App install screen.
6. Click install on the test account, pick "Only select repositories" → leave it; we don't need a pre-existing repo since we create one.
7. GitHub redirects back to `/api/github/callback`.
8. Verify: new repo created on the test account named `aios-<first_name>`, contains all templated files, single commit "feat: initial AIOS skeleton from AI Web Atelier".
9. Verify: redirect lands on `/aios/bedankt?repo=<url>`.
10. Verify: prospect receives the "klaar" email with the repo link.
11. Verify: Thomas receives the notify email.
12. Verify: admin `/intake/[id]` shows the "GitHub repo geleverd" panel.

- [ ] **Step 4: Smoke test — ZIP fallback path**

1. Visit `/aios` again with a new test email.
2. Fill the form, tick `no_github`, leave `github_username` empty.
3. Submit.
4. Verify: redirected directly to `/aios/bedankt?delivery=zip`.
5. Verify: prospect receives "klaar" email with a signed ZIP URL.
6. Click the link, download the ZIP, extract, verify all templated files present and rendered correctly.
7. Verify: admin `/intake/[id]` shows the "ZIP geleverd" panel with expiry date.

- [ ] **Step 5: Merge to main**

```bash
gh pr merge --merge
```

- [ ] **Step 6: Production verification**

Repeat both smoke tests on `https://aiwebatelier.com/aios` with one final test account each.

---

## Self-review checklist (before declaring slice 3c done)

- [ ] GitHub App "AI Web Atelier" exists in Thomas's GitHub account with the correct permissions.
- [ ] Four GitHub App secrets are set in both CF Pages prod and dev env vars.
- [ ] Supabase `aios-zip-deliveries` bucket exists, private, with 7-day signed URL access.
- [ ] `/api/github/callback` endpoint reachable and creates a repo end-to-end on the smoke test.
- [ ] `/api/github/zip-fallback` endpoint reachable and creates a downloadable ZIP.
- [ ] Templates in `apps/agency-site/src/lib/templates/` render correctly with mustache substitution.
- [ ] Static files (3ms-framework.md, the three SKILL.md, .gitignore, .env.example, decisions/log.md, archives/.gitkeep) are copied verbatim into the delivered repo/ZIP.
- [ ] Admin intake detail page shows delivery status (repo URL OR ZIP URL OR failed-with-note).
- [ ] Email to prospect includes the correct link + Cal.com Bouwdag CTA + Nate Herk attribution line.
- [ ] Failed delivery sets status back to `new` so it can be retried manually from admin (future enhancement: retry button).
- [ ] `DEPLOY-AGENCY.md` documents the GitHub App, its secrets, and the rotation policy.

---

## After all five slices

When slices 1-3c are all live in prod:

1. Test the full end-to-end flow on `aiwebatelier.com` with one final fresh account.
2. Tweet / LinkedIn-post / blog-post the launch (using the `dutch-blog-from-source` skill).
3. Monitor `aios_intake_submissions` for the first organic submissions.
4. Schedule a copy-brainstorm follow-up for `/aanpak` (process page) and any pricing copy refinement.
5. Plan slice 4 (TBD): admin-side intake-form schema editor, in-app diagram uploader, Plausible analytics, or whichever bottleneck is biggest after first 10 submissions.
