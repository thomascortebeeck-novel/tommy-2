# AI Web Atelier — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the local-first spine of an AI-driven platform that discovers Belgian SMBs, generates per-lead Astro websites via Claude Code (Max plan), deploys to Cloudflare Pages, and sends personalized Dutch outreach via Gmail — ending at "first real cold email sent."

**Architecture:** Local-first single-operator stack. Next.js admin (`localhost:3000`) + Astro agency homepage (`aiwebatelier.com`) + per-lead standalone Astro projects deployed to Cloudflare Pages. SQLite (WAL) + filesystem assets. In-process queue (`pipeline_jobs` table) + `node-cron` inside the long-lived admin process. Claude Code CLI authenticated via Max plan as the generation engine.

**Tech Stack:** Next.js 15 + Auth.js v5 + Drizzle + better-sqlite3 + Tailwind + shadcn/ui + Astro 5 + Playwright + node-cron + Wrangler + Gmail API + Google Maps Places API + `lighthouse` npm + winston.

**Companion document:** [BUILD-PROMPT.md](BUILD-PROMPT.md) — the spec. Read it first. This plan implements that spec.

---

## Vertical Slice (MVP path) — minimum work to send ONE real email

If everything else slips, these tasks cumulatively produce a working pipeline that can send a personalized Dutch cold email about a generated site for one real Belgian SMB. Use as a checkpoint: at any point in execution, are you still on the slice path?

```
Week 0:    0.1, 0.2, 0.3, 0.4, 0.5
Week 1:    1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9 (smoke test)
Phase 0:   A1, A2, A3, A4, A5 + B1 (one industry only) + C1 (one reference site)
Week 3:    3.1 (discovery), 3.2 (branding), 3.4 (full-site crawl), 3.6 (Dashboard), 3.8 (Approval Queue)
Week 4:    4.1 (generation), 4.2 (quality checks), 4.3 (deploy), 4.4 (Sites tab), 4.6 (Communication + send), 4.10 (real e2e)
```

Skipped on the slice: 9 industry guides, 2 reference sites, edit-by-prompt, reply polling, agency-homepage animations, teardown cron. Add after the first email proves the workflow.

---

## Dependency map

```
Week 0 (provisioning) ──────────────┐
                                    │ (DNS propagation 24-48h)
Week 1 Foundations                  │
   1.1 repo skeleton                │
   1.2 SQLite + Drizzle ─── 1.3 Auth.js
                            1.7 cron skeleton
                            1.8 logs + reconciler
   1.4 Cloudflare Pages    ─────────┐
   1.5 Maps + Gmail OAuth (depends on Week 0 DNS)
   1.6 Claude Code Max     ─────────┤
                                    │
   1.9 SMOKE TEST (gate) ◄──────────┘
        │
        ▼
Phase 0 (gated by 1.9)
   Block A guardrails
        │
        ▼
   Block B 10 industry guides
        │
        ▼
   Block C 3 reference sites ──── PHASE 0 ACCEPTANCE GATE
        │
        ▼
Week 3 Research pipeline (gated by Phase 0)
   3.1 Discovery ─── 3.2 Branding
                     3.3 Contact enrichment
                     3.4 Full-site crawl ─── 3.9 e2e on 3 real SMBs
                     3.5 Competitor
   3.6 Dashboard
   3.7 Discovery Queue ─── 3.8 Approval Queue
        │
        ▼
Week 4 Generation + outreach (gated by 3.9)
   4.1 Generation ─── 4.2 Quality checks ─── 4.3 Deploy + PSI ─── 4.4 Sites tab
                                                                  4.5 Edit-by-prompt
   4.6 Communication tab + Gmail send
   4.7 Reply polling
   4.8 Agency homepage finishing
   4.9 Privacy + opt-out
        │
        ▼
   4.10 FIRST REAL E2E (5 leads → 1 email sent)
```

Hard gates: 1.9 (smoke test), Phase 0 acceptance, 3.9 (real-SMB research validation), 4.10 (first email). Do not advance past a gate with known failures.

---

## Risk register

| ID | Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| R1 | Max plan policy ambiguity for scripted Claude Code use → account friction | Low–medium | High (blocks generation) | Throttle ≤ 5 generations/day during spine. Run `claude /status` daily. Keep generation cadence interactive-feeling. Have API-key fallback documented (1-day migration path per spec §3.4). |
| R2 | Phase 0 quality bar not met but pressure to ship | Medium | Very high (every generated site inherits problems) | Hard acceptance gate: if reference sites aren't worth €799, do NOT proceed to Week 3. Have Thomas review reference sites with a non-developer to gut-check professionalism. |
| R3 | Cloudflare 100-project ceiling hit before teardown cron is stable | Low (in spine) | Medium (deploys fail) | `teardown-declined.ts` lands in Week 4 BEFORE first real e2e. Free tier can hold 50+ active comfortably. Pro upgrade trigger: 50 active projects. |
| R4 | Replication mode breaks on Dutch/French mixed pages, dialect, weird encodings | Medium | Medium (specific leads fail, not all) | Test Week 3 e2e on 3 real Belgian SMBs of varied complexity. Build a representative test set early. Quality checks catch broken builds. |
| R5 | SQLite + filesystem on a single laptop fails (disk, theft, OS reinstall) | Low | Catastrophic | Nightly `.backup` + rclone of `./data/` + `./generated-sites/` to personal cloud (§15.1). Test the restore path once before Week 4. |
| R6 | Gmail deliverability issues on new Workspace domain | Medium | Medium (emails go to spam) | Provision Workspace + SPF/DKIM/DMARC in Week 0 for 24–48h propagation. Send first real email to Thomas's own inbox before any prospect. Warm domain over first 2 weeks (5–10 sends/day max). |
| R7 | Phase 0 takes 3 calendar weeks instead of planned 1 | Medium–high | Low (just slips) | Phase 0 already reframed as gate-not-deadline (§17.3). Don't compress; quality compounds. |
| R8 | Claude Code subprocess hangs / runs forever | Medium | Low (one job stuck) | 30-min no-output kill. Stuck-job reconciler (§7) cleans state. |
| R9 | PSI API quotas hit | Very low | Low | Free 25k requests/day quota. At 5 generations/day, headroom is 5000x. |
| R10 | Replication-mode copyright pushback from a recipient | Low | Low | Privacy policy declares posture; site is preview-only until accepted; immediate teardown on decline. Have 1-paragraph response ready. |

---

## File structure (created across the plan)

```
C:\Users\ThomasCortebeeck\aiwebatelier\
├── apps/
│   ├── admin/                          # Next.js 15
│   │   ├── app/
│   │   │   ├── (auth)/login/page.tsx
│   │   │   ├── dashboard/page.tsx
│   │   │   ├── discovery/page.tsx
│   │   │   ├── approval/page.tsx
│   │   │   ├── sites/page.tsx
│   │   │   ├── sites/[id]/page.tsx
│   │   │   ├── communication/page.tsx
│   │   │   ├── settings/page.tsx
│   │   │   ├── api/
│   │   │   │   ├── auth/[...nextauth]/route.ts
│   │   │   │   ├── leads/route.ts
│   │   │   │   ├── leads/[id]/route.ts
│   │   │   │   ├── pipeline/trigger/route.ts
│   │   │   │   ├── inquiries/route.ts
│   │   │   │   └── webhook-replies/route.ts
│   │   │   └── layout.tsx
│   │   ├── lib/
│   │   │   ├── auth.ts                 # Auth.js config
│   │   │   ├── queue.ts                # in-process queue + reconciler
│   │   │   ├── cron.ts                 # node-cron registration
│   │   │   └── logger.ts               # winston
│   │   ├── workers/
│   │   │   ├── discovery.ts
│   │   │   ├── research.ts
│   │   │   ├── generation.ts
│   │   │   ├── deployer.ts
│   │   │   ├── editor.ts
│   │   │   └── outreach.ts
│   │   └── package.json
│   └── agency-site/                    # Astro 5
│       ├── src/pages/{index,privacy,terms}.astro
│       └── package.json
├── packages/
│   ├── shared/                         # TS types
│   └── db/
│       ├── schema.ts                   # Drizzle schema
│       ├── client.ts                   # better-sqlite3 + WAL
│       ├── migrations/
│       └── package.json
├── skills/
│   ├── atelier-design-system/
│   │   ├── SKILL.md
│   │   ├── SYSTEM.md
│   │   ├── tokens.css
│   │   ├── generation-prompt.md
│   │   ├── EDIT_MODE.md
│   │   ├── quality-checks.ts
│   │   └── reference-sites/{bakery,plumber,boutique}-example/
│   ├── industry-style-guides/
│   │   ├── SKILL.md
│   │   └── {bakery-restaurant,trades-construction,...}.md
│   └── website-factory/
│       ├── SKILL.md
│       ├── references/
│       └── scripts/{regenerate-lead,teardown-declined}.ts
├── generated-sites/                    # gitignored, standalone projects
├── scripts/
│   ├── cron/{run-discovery,run-research,poll-replies,backup-db,teardown-declined}.ts
│   └── smoke-test.ts                   # Week 1 plumbing validation
├── data/                               # gitignored
│   ├── atelier.db, atelier.db-wal, atelier.db-shm
│   ├── backups/
│   └── assets/<lead-id>/
├── logs/                               # gitignored
├── infra/
│   └── cloudflare/
│       ├── token-rotation.md           # 90-day rotation runbook
│       └── deploy-runbook.md
├── OPERATING.md                        # vacation/PC-off runbook
├── pnpm-workspace.yaml                 # apps/*, packages/* (NOT generated-sites/*)
├── package.json
├── .env.example
└── .gitignore
```

Generated sites are NOT in pnpm-workspace.yaml. Each is standalone with its own `node_modules`. See spec §5.

---

## Week 0 — External provisioning (run in parallel with Week 1)

These have async wait times (DNS propagation, Workspace verification). Start day 0.

### Task 0.1: Buy domain & put on Cloudflare DNS

**Files:** none (external)

- [ ] **Step 1:** Buy `aiwebatelier.com` from any registrar (or skip if owned).
- [ ] **Step 2:** Sign up for Cloudflare. Add `aiwebatelier.com` as a zone. Update registrar nameservers to Cloudflare's. Wait for "Active" status (~5 min – 24h).
- [ ] **Step 3:** In Cloudflare DNS, create a placeholder A record `aiwebatelier.com → 192.0.2.1` (RFC5737 — will be replaced when Pages site is live). Create CNAME `admin.aiwebatelier.com → aiwebatelier.com` (placeholder, retargeted post-spine).

### Task 0.2: Create Cloudflare API token

**Files:** save to local password manager

- [ ] **Step 1:** Cloudflare → My Profile → API Tokens → Create Token → Custom token with permissions: **Account → Cloudflare Pages → Edit**, **Account → Account Settings → Read**, **Zone → DNS → Edit (aiwebatelier.com only)**, **Zone → Zone → Read**. TTL: 1 year.
- [ ] **Step 2:** Save token to password manager. Save token ID to `infra/cloudflare/token-rotation.md` (created in Task 1.1) with rotation date = today + 90 days.

### Task 0.3: Provision Google Workspace

**Files:** none (external)

- [ ] **Step 1:** Sign up for Google Workspace Business Starter (€6/mo) at `workspace.google.com`. Verify domain ownership via Cloudflare TXT record.
- [ ] **Step 2:** Create user `thomas@aiwebatelier.com`.
- [ ] **Step 3:** Add SPF/DKIM/DMARC DNS records per Google's setup wizard:
  - SPF: `v=spf1 include:_spf.google.com ~all`
  - DKIM: enable in Workspace admin, add provided record
  - DMARC: `v=DMARC1; p=none; rua=mailto:thomas@aiwebatelier.com` (start permissive; tighten to `p=quarantine` after 2 weeks)
- [ ] **Step 4:** Verify with `mxtoolbox.com` after 24h.

### Task 0.4: Enable Google Maps Places API

**Files:** save to local password manager

- [ ] **Step 1:** Create Google Cloud project `aiwebatelier-spine` (or reuse personal). Enable **Places API (New)**.
- [ ] **Step 2:** Create API key. Restrict to "Places API (New)" only. IP-allowlist your home IP for spine; lock further post-spine.
- [ ] **Step 3:** Set billing alert at €20/mo (Places is pay-per-call; Text Search is ~€0.025/call).

### Task 0.5: Configure Gmail OAuth credentials

**Files:** save to local password manager

- [ ] **Step 1:** In the same Google Cloud project, enable **Gmail API**.
- [ ] **Step 2:** OAuth consent screen → External, scopes: `gmail.send`, `gmail.readonly`, `gmail.modify`. Add `thomas@aiwebatelier.com` as a test user.
- [ ] **Step 3:** Credentials → OAuth 2.0 Client ID → Desktop app. Download JSON, save to password manager.

---

## Week 1 — Foundations

Sequential within each task. Tasks 1.1–1.8 build to the smoke test (1.9). The smoke test is the gate to Phase 0.

### Task 1.1: Repo skeleton + workspace config

**Files:**
- Create: `C:\Users\ThomasCortebeeck\aiwebatelier\package.json`
- Create: `pnpm-workspace.yaml`
- Create: `.gitignore`
- Create: `.env.example`
- Create: `tsconfig.base.json`
- Create: `OPERATING.md` (stub)
- Create: `infra/cloudflare/token-rotation.md` (stub from Task 0.2)
- Create: `infra/cloudflare/deploy-runbook.md` (stub)

- [ ] **Step 1:** Open PowerShell, `cd C:\Users\ThomasCortebeeck`, then `mkdir aiwebatelier; cd aiwebatelier; git init`.
- [ ] **Step 2:** Create `pnpm-workspace.yaml`:

```yaml
packages:
  - "apps/*"
  - "packages/*"
  # generated-sites/* are intentionally NOT workspace members — see spec §5
```

- [ ] **Step 3:** Create root `package.json`:

```json
{
  "name": "aiwebatelier",
  "private": true,
  "packageManager": "pnpm@9.15.0",
  "scripts": {
    "admin:dev": "pnpm --filter admin dev",
    "agency:dev": "pnpm --filter agency-site dev",
    "db:generate": "pnpm --filter @atelier/db generate",
    "db:migrate": "pnpm --filter @atelier/db migrate",
    "smoke": "pnpm tsx scripts/smoke-test.ts"
  }
}
```

- [ ] **Step 4:** Create `.gitignore`:

```
node_modules
.next
dist
.astro
.env
.env.local
.env.*.local
data/
generated-sites/
logs/
*.log
.DS_Store
```

- [ ] **Step 5:** Create `.env.example`:

```
ADMIN_EMAIL=thomas.cortebeeck@kids-novel.com
ADMIN_PASSWORD_HASH=
AUTH_SECRET=
DATABASE_PATH=./data/atelier.db
GOOGLE_MAPS_API_KEY=
GMAIL_OAUTH_CLIENT_ID=
GMAIL_OAUTH_CLIENT_SECRET=
GMAIL_OAUTH_REFRESH_TOKEN=
CLOUDFLARE_API_TOKEN=
CLOUDFLARE_ACCOUNT_ID=
PSI_API_KEY=
SITE_STATUS=preview
```

- [ ] **Step 6:** Create `tsconfig.base.json` with `strict: true`, `target: "ES2022"`, `module: "ESNext"`, `moduleResolution: "bundler"`, `paths` placeholder.
- [ ] **Step 7:** Commit: `git add -A; git commit -m "chore: scaffold monorepo"`.

### Task 1.2: SQLite database package + Drizzle schema + WAL

**Files:**
- Create: `packages/db/package.json`
- Create: `packages/db/src/schema.ts`
- Create: `packages/db/src/client.ts`
- Create: `packages/db/drizzle.config.ts`
- Create: `packages/db/src/migrate.ts`
- Create: `packages/db/tests/schema.test.ts`

- [ ] **Step 1:** Scaffold package: `mkdir -p packages/db/src; cd packages/db`. `package.json`:

```json
{
  "name": "@atelier/db",
  "private": true,
  "type": "module",
  "main": "./src/index.ts",
  "scripts": {
    "generate": "drizzle-kit generate",
    "migrate": "tsx src/migrate.ts",
    "test": "vitest run"
  },
  "dependencies": {
    "better-sqlite3": "^11.8.0",
    "drizzle-orm": "^0.38.0"
  },
  "devDependencies": {
    "@types/better-sqlite3": "^7.6.12",
    "drizzle-kit": "^0.30.0",
    "tsx": "^4.19.0",
    "vitest": "^2.1.0"
  }
}
```

- [ ] **Step 2:** Run `pnpm install` from repo root.
- [ ] **Step 3:** Write the failing schema test `packages/db/tests/schema.test.ts`:

```ts
import { describe, it, expect, beforeEach } from "vitest";
import { createDb } from "../src/client.js";
import { leads } from "../src/schema.js";

describe("schema", () => {
  let db: ReturnType<typeof createDb>;
  beforeEach(() => { db = createDb(":memory:"); });

  it("inserts and reads a lead", () => {
    db.insert(leads).values({
      id: "test-1", slug: "test-bakery-antw-x4k2",
      status: "discovered", businessName: "Test Bakery",
      city: "Antwerpen", industryKey: "bakery-restaurant",
    }).run();
    const rows = db.select().from(leads).all();
    expect(rows).toHaveLength(1);
    expect(rows[0].businessName).toBe("Test Bakery");
  });

  it("enforces unique slug", () => {
    const insert = () => db.insert(leads).values({
      id: "test-2", slug: "dup", status: "discovered",
      businessName: "X", city: "Y", industryKey: "professional-services",
    }).run();
    insert();
    expect(insert).toThrow(/UNIQUE/);
  });

  it("enables WAL mode on file-backed db", () => {
    const path = `./test-wal-${Date.now()}.db`;
    const fileDb = createDb(path);
    const result = fileDb.$client.pragma("journal_mode") as Array<{ journal_mode: string }>;
    expect(result[0].journal_mode).toBe("wal");
  });
});
```

- [ ] **Step 4:** Run `pnpm --filter @atelier/db test` — confirm 3 failures (no schema yet).
- [ ] **Step 5:** Implement `packages/db/src/schema.ts` per spec §7. All tables (`leads`, `brand_profiles`, `site_inventories`, `competitors`, `generated_sites`, `outreach_messages`, `pipeline_jobs` with `last_heartbeat_at`, `inbound_inquiries`). Use `drizzle-orm/sqlite-core`. Foreign keys with `ON DELETE CASCADE` from `leads`.
- [ ] **Step 6:** Implement `packages/db/src/client.ts`:

```ts
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema.js";

export function createDb(path: string) {
  const sqlite = new Database(path);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("synchronous = NORMAL");
  sqlite.pragma("foreign_keys = ON");
  return drizzle(sqlite, { schema });
}
```

- [ ] **Step 7:** Run tests — confirm all pass.
- [ ] **Step 8:** Run `pnpm --filter @atelier/db generate` to produce migration SQL in `packages/db/migrations/0000_*.sql`. Commit migrations.
- [ ] **Step 9:** Implement `packages/db/src/migrate.ts` to run migrations on startup.
- [ ] **Step 10:** Commit: `git commit -am "feat(db): drizzle schema + WAL + first migration"`.

### Task 1.3: Auth.js v5 admin login

**Files:**
- Create: `apps/admin/package.json`
- Create: `apps/admin/next.config.mjs`
- Create: `apps/admin/lib/auth.ts`
- Create: `apps/admin/app/api/auth/[...nextauth]/route.ts`
- Create: `apps/admin/app/(auth)/login/page.tsx`
- Create: `apps/admin/middleware.ts`
- Create: `apps/admin/app/layout.tsx`
- Create: `apps/admin/app/dashboard/page.tsx` (placeholder)

- [ ] **Step 1:** Scaffold admin app: `mkdir -p apps/admin/app/(auth)/login apps/admin/app/dashboard apps/admin/lib`. Initialize with `pnpm create next-app@latest apps/admin --ts --tailwind --app --src-dir false --import-alias "@/*"`.
- [ ] **Step 2:** Install: `pnpm --filter admin add next-auth@beta bcryptjs zod` and `pnpm --filter admin add -D @types/bcryptjs`.
- [ ] **Step 3:** Generate `ADMIN_PASSWORD_HASH`:

```powershell
node -e "console.log(require('bcryptjs').hashSync('YOUR_PASSWORD', 10))"
```

Save output to `.env`.

- [ ] **Step 4:** Generate `AUTH_SECRET`: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Save to `.env`.
- [ ] **Step 5:** Implement `apps/admin/lib/auth.ts`:

```ts
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      authorize: async (creds) => {
        if (creds.email !== process.env.ADMIN_EMAIL) return null;
        const ok = await bcrypt.compare(
          creds.password as string,
          process.env.ADMIN_PASSWORD_HASH!
        );
        return ok ? { id: "admin", email: creds.email as string } : null;
      },
    }),
  ],
  pages: { signIn: "/login" },
  session: { strategy: "jwt" },
});
```

- [ ] **Step 6:** Implement `apps/admin/app/api/auth/[...nextauth]/route.ts`:

```ts
export { GET, POST } from "@/lib/auth/handlers";
```

(Or follow Auth.js v5 App Router exact pattern from their docs.)

- [ ] **Step 7:** Implement `apps/admin/middleware.ts` to redirect unauthenticated requests on all routes except `/login` and `/api/auth/*`.
- [ ] **Step 8:** Implement login page (`app/(auth)/login/page.tsx`) with email + password form posting to `signIn("credentials", ...)`.
- [ ] **Step 9:** Create placeholder dashboard at `app/dashboard/page.tsx` showing `Welcome, {session.user.email}`.
- [ ] **Step 10:** Run `pnpm --filter admin dev`, navigate to `localhost:3000`, verify login with wrong password fails, correct password succeeds.
- [ ] **Step 11:** Commit: `git commit -am "feat(admin): Auth.js v5 single-admin credentials login"`.

### Task 1.4: Cloudflare Pages — first deploy of agency-site skeleton

**Files:**
- Create: `apps/agency-site/package.json`
- Create: `apps/agency-site/astro.config.mjs`
- Create: `apps/agency-site/src/pages/index.astro`
- Create: `apps/agency-site/public/robots.txt`

- [ ] **Step 1:** Scaffold Astro: `pnpm create astro@latest apps/agency-site -- --template minimal --typescript strict --no-install --no-git`.
- [ ] **Step 2:** Install deps: `pnpm install`.
- [ ] **Step 3:** Replace `src/pages/index.astro` with a single H1 + tagline placeholder. Add `public/robots.txt`:

```
User-agent: *
Allow: /
Sitemap: https://aiwebatelier.com/sitemap-index.xml
```

- [ ] **Step 4:** Build: `pnpm --filter agency-site astro build`. Verify `apps/agency-site/dist/index.html` exists.
- [ ] **Step 5:** Install Wrangler: `pnpm add -Dw wrangler@4`.
- [ ] **Step 6:** Authenticate: `pnpm wrangler login` (browser flow). Or use `CLOUDFLARE_API_TOKEN` env var.
- [ ] **Step 7:** First deploy: `pnpm wrangler pages deploy apps/agency-site/dist --project-name=aiwebatelier`. Capture preview URL.
- [ ] **Step 8:** Cloudflare dashboard → Pages → `aiwebatelier` project → Custom domains → add `aiwebatelier.com`. Replace placeholder DNS A record from Task 0.1 with Cloudflare's auto-provisioned record.
- [ ] **Step 9:** Wait ~10 min, verify `https://aiwebatelier.com` resolves to the placeholder page.
- [ ] **Step 10:** Commit: `git commit -am "feat(agency): astro skeleton deployed to Pages"`.

### Task 1.5: Maps API + Gmail OAuth — proof-of-life scripts

**Files:**
- Create: `scripts/probe/maps.ts`
- Create: `scripts/probe/gmail-oauth.ts`

- [ ] **Step 1:** `scripts/probe/maps.ts`:

```ts
import { config } from "dotenv";
config();
const key = process.env.GOOGLE_MAPS_API_KEY!;
const url = `https://places.googleapis.com/v1/places:searchText`;
const res = await fetch(url, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "X-Goog-Api-Key": key,
    "X-Goog-FieldMask": "places.id,places.displayName,places.websiteUri,places.formattedAddress",
  },
  body: JSON.stringify({ textQuery: "bakkerij Antwerpen", maxResultCount: 5 }),
});
console.log(JSON.stringify(await res.json(), null, 2));
```

- [ ] **Step 2:** Run `pnpm tsx scripts/probe/maps.ts`. Confirm 5 bakery results returned.
- [ ] **Step 3:** `scripts/probe/gmail-oauth.ts` — use `googleapis` library to run the OAuth installed-app flow once, print the refresh token. Save refresh token to `.env` as `GMAIL_OAUTH_REFRESH_TOKEN`.
- [ ] **Step 4:** Verify a test send: a one-off send-to-self proving Gmail API works. Mark email as deliverability check.
- [ ] **Step 5:** Commit probes: `git commit -am "chore(probe): maps + gmail-oauth working locally"`.

### Task 1.6: Verify Claude Code Max plan + non-interactive mode

**Files:**
- Create: `scripts/probe/claude-print.ts`

- [ ] **Step 1:** Run `claude /status` interactively. Confirm "Max plan" or equivalent (NOT API key).
- [ ] **Step 2:** Test non-interactive mode:

```powershell
echo "Write a haiku about bakeries in Antwerp" | claude --print --output-format text
```

Confirm output.

- [ ] **Step 3:** `scripts/probe/claude-print.ts` — Node spawn equivalent:

```ts
import { spawn } from "node:child_process";
const p = spawn("claude", ["--print", "--output-format", "text"], { stdio: ["pipe", "pipe", "pipe"] });
p.stdin.write("Write one Dutch sentence about a bakery."); p.stdin.end();
p.stdout.on("data", (d) => process.stdout.write(d));
p.on("exit", (code) => console.log(`\n[exit ${code}]`));
```

- [ ] **Step 4:** Run, confirm output. Note approximate latency.
- [ ] **Step 5:** Commit: `git commit -am "chore(probe): claude code subprocess pattern verified"`.

### Task 1.7: node-cron skeleton + in-process queue

**Files:**
- Create: `apps/admin/lib/queue.ts`
- Create: `apps/admin/lib/cron.ts`
- Create: `apps/admin/lib/logger.ts`
- Create: `apps/admin/instrumentation.ts`
- Create: `apps/admin/lib/queue.test.ts`

- [ ] **Step 1:** Install: `pnpm --filter admin add node-cron winston winston-daily-rotate-file nanoid`.
- [ ] **Step 2:** Implement `apps/admin/lib/logger.ts`:

```ts
import { createLogger, format, transports } from "winston";
import DailyRotateFile from "winston-daily-rotate-file";
export const logger = createLogger({
  level: "info",
  format: format.combine(format.timestamp(), format.json()),
  transports: [
    new transports.Console(),
    new DailyRotateFile({
      filename: "logs/admin-%DATE%.log",
      datePattern: "YYYY-MM-DD",
      maxFiles: "14d",
    }),
  ],
});
```

- [ ] **Step 3:** Write the failing queue test `apps/admin/lib/queue.test.ts`:

```ts
import { describe, it, expect, beforeEach } from "vitest";
import { enqueue, claimNext, completeJob, failJob, reconcileStuckJobs } from "./queue.js";
import { createDb } from "@atelier/db/client";

describe("queue", () => {
  let db: ReturnType<typeof createDb>;
  beforeEach(() => { db = createDb(":memory:"); });

  it("enqueues and claims a job", () => {
    const id = enqueue(db, { leadId: "L1", step: "discovery", payload: {} });
    const job = claimNext(db, "discovery-worker");
    expect(job?.id).toBe(id);
    expect(job?.status).toBe("running");
  });

  it("reconciles jobs with stale heartbeat to failed", () => {
    const id = enqueue(db, { leadId: "L1", step: "research", payload: {} });
    claimNext(db, "research-worker");
    db.run(`UPDATE pipeline_jobs SET last_heartbeat_at = datetime('now', '-10 minutes') WHERE id = ?`, [id]);
    const reconciled = reconcileStuckJobs(db);
    expect(reconciled).toBe(1);
    const job = db.select().from(/* pipeline_jobs */).where(/* id eq id */).get();
    expect(job.status).toBe("failed");
    expect(job.error_message).toContain("stale heartbeat");
  });
});
```

- [ ] **Step 4:** Run, confirm fail. Implement `apps/admin/lib/queue.ts` with `enqueue`, `claimNext`, `completeJob`, `failJob`, `reconcileStuckJobs`. Each running worker calls `heartbeat(jobId)` every 30s.
- [ ] **Step 5:** Implement `apps/admin/lib/cron.ts` registering the cron jobs from spec §12 (defer the worker bodies — they're stubs for now, just `logger.info("cron: discovery tick")`).
- [ ] **Step 6:** Implement `apps/admin/instrumentation.ts` (Next.js boot hook) that runs the migrate, registers cron, and calls `reconcileStuckJobs(db)` once on start + sets `setInterval(reconcile, 60*60*1000)` for hourly safety net.
- [ ] **Step 7:** Test reconciler manually: insert a `running` job with stale heartbeat, restart admin, verify it's `failed`.
- [ ] **Step 8:** Commit: `git commit -am "feat(admin): in-process queue + node-cron + reconciler"`.

### Task 1.8: Slug generator + utilities + Failed jobs UI stub

**Files:**
- Create: `packages/shared/src/slug.ts`
- Create: `packages/shared/src/slug.test.ts`
- Create: `apps/admin/app/dashboard/components/FailedJobs.tsx`

- [ ] **Step 1:** Failing test `packages/shared/src/slug.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { generateSlug } from "./slug.js";

describe("generateSlug", () => {
  it("kebabs business name + first 4 of city + 4-char nanoid", () => {
    const s = generateSlug("Bakkerij Van den Berg", "Antwerpen");
    expect(s).toMatch(/^bakkerij-van-den-berg-antw-[a-z0-9]{4}$/);
  });

  it("strips diacritics", () => {
    const s = generateSlug("Café Élysée", "Liège");
    expect(s).toMatch(/^cafe-elysee-lieg-[a-z0-9]{4}$/);
  });
});
```

- [ ] **Step 2:** Run, confirm fail. Implement `generateSlug` using `slugify` + `nanoid(4)`.
- [ ] **Step 3:** Add `FailedJobs.tsx` component reading from `/api/jobs/failed` and rendering a table with retry button (API stub OK for now).
- [ ] **Step 4:** Commit: `git commit -am "feat: slug generator + failed-jobs dashboard stub"`.

### Task 1.9: SMOKE TEST — end-of-Week-1 plumbing validation (GATE)

**Goal:** Prove the queue → fake-generation → deploy → PSI → Gmail-draft pipeline works without research or real generation. This gates Phase 0.

**Files:**
- Create: `scripts/smoke-test.ts`
- Create: `scripts/smoke-fixtures/fake-lead.json`
- Create: `scripts/smoke-fixtures/hand-built-site/` (minimal Astro project)

- [ ] **Step 1:** Hand-build a minimal Astro site at `scripts/smoke-fixtures/hand-built-site/` — single page saying "Bakkerij Smoke Test". `pnpm install && pnpm astro build` succeeds.
- [ ] **Step 2:** `scripts/smoke-fixtures/fake-lead.json`:

```json
{
  "id": "smoke-1", "slug": "bakkerij-smoke-test-antw-smk1",
  "businessName": "Bakkerij Smoke Test",
  "email": "thomas.cortebeeck@kids-novel.com",
  "city": "Antwerpen", "industryKey": "bakery-restaurant",
  "language": "nl"
}
```

- [ ] **Step 3:** Implement `scripts/smoke-test.ts`:
  - Reads fake lead, inserts into DB
  - Enqueues a `deploy` job (skipping discovery/research/generation)
  - Worker copies `hand-built-site/dist/` to a Cloudflare Pages project
  - Runs PSI on the deployed URL, stores scores
  - Drafts a Dutch email via Gmail API (saves as draft, does NOT send)
  - Prints all artifacts: lead row, generated_sites row, preview URL, draft message ID

- [ ] **Step 4:** Run `pnpm smoke`. Verify:
  - Lead row exists in `data/atelier.db`
  - `*.pages.dev` URL loads in browser
  - PSI scores recorded
  - Gmail draft visible in `thomas@aiwebatelier.com` drafts folder
- [ ] **Step 5:** Tear down the smoke project: `pnpm wrangler pages project delete bakkerij-smoke-test-antw-smk1 --yes`. Delete Gmail draft. Delete DB row.
- [ ] **Step 6:** Commit: `git commit -am "test(smoke): end-to-end plumbing validation passing"`.

**🚪 GATE:** if 1.9 fails, fix before starting Phase 0. Plumbing problems are 10× harder to find when interleaved with design system work.

---

## Phase 0 — Atelier Design System (gate-driven, ~50–80h)

Per spec §17.3, Phase 0 is a quality gate, not a calendar week. Don't start Week 3 until the acceptance gate passes.

### Block A — Guardrails (10–15h)

#### Task A1: SYSTEM.md

**Files:**
- Create: `skills/atelier-design-system/SYSTEM.md`
- Create: `skills/atelier-design-system/SKILL.md`

- [ ] **Step 1:** Draft `SYSTEM.md` per spec §6.1.1. Include all 9 mandatory sections: spacing scale, type scale, layout primitives, motion language, accessibility baseline, performance baseline, responsive baseline, SEO baseline, brand-token override system. Be specific — no "use sensible values."
- [ ] **Step 2:** Draft `SKILL.md` with frontmatter:

```yaml
---
name: atelier-design-system
description: Use when generating, editing, or quality-checking any AI Web Atelier client website — defines technical guardrails, tokens, and reference sites
---
```

Plus a body explaining when to read SYSTEM.md, tokens.css, generation-prompt.md, EDIT_MODE.md.

- [ ] **Step 3:** Read it back as if you were Claude Code on a fresh task. Confirm: every guardrail is unambiguous, no "TBD", no implicit dependencies on tribal knowledge.
- [ ] **Step 4:** Commit: `git commit -am "docs(design-system): SYSTEM.md + SKILL.md"`.

#### Task A2: tokens.css

**Files:**
- Create: `skills/atelier-design-system/tokens.css`

- [ ] **Step 1:** Write `tokens.css` with all mandatory tokens from SYSTEM.md as `:root` CSS custom properties:

```css
:root {
  /* Spacing scale */
  --space-1: 0.25rem; --space-2: 0.5rem; --space-3: 0.75rem;
  --space-4: 1rem; --space-6: 1.5rem; --space-8: 2rem;
  --space-12: 3rem; --space-16: 4rem; --space-24: 6rem;
  --space-32: 8rem; --space-48: 12rem;
  /* Type scale (1.250 ratio) */
  --text-xs: 0.64rem; --text-sm: 0.8rem; --text-base: 1rem;
  --text-lg: 1.25rem; --text-xl: 1.563rem; --text-2xl: 1.953rem;
  --text-3xl: 2.441rem; --text-4xl: 3.052rem; --text-5xl: 3.815rem;
  /* Motion */
  --ease: cubic-bezier(0.4, 0, 0.2, 1);
  --dur-micro: 150ms; --dur-standard: 300ms; --dur-hero: 600ms;
  /* Layout */
  --max-w: 1280px; --gutter: 1.5rem;
  /* Brand — set per-site at generation time */
  --brand-primary: #1a1a1a;
  --brand-accent: #c9a96e;
  --brand-bg: #fbfbf8;
  --brand-fg: #1a1a1a;
}
```

- [ ] **Step 2:** Test by manually importing into a throwaway Astro project, render a sample page, verify all tokens resolve.
- [ ] **Step 3:** Commit.

#### Task A3: generation-prompt.md

**Files:**
- Create: `skills/atelier-design-system/generation-prompt.md`

- [ ] **Step 1:** Draft prompt covering: how to read lead's research data (input shape), which industry guide to load (with fallback), replication vs greenfield mode handling, how to honor tokens.css, how to use reference sites without copying, output requirement (complete Astro project at cwd, valid `astro build`).
- [ ] **Step 2:** Be explicit about what NOT to do: "do not invent design tokens outside `tokens.css`", "do not generate placeholder lorem ipsum — copy must come from the inventory or be Dutch-natural for the industry", "do not include analytics/tracking", "every page must include the `<noindex>` meta when `import.meta.env.SITE_STATUS !== 'accepted'`".
- [ ] **Step 3:** Commit.

#### Task A4: EDIT_MODE.md

**Files:**
- Create: `skills/atelier-design-system/EDIT_MODE.md`

- [ ] **Step 1:** Draft scope-disciplined edit prompt:

```
You are editing an existing Astro project for a real client site. The site
is live at a Cloudflare Pages preview URL. Your job is ONLY to apply the
requested change. You MUST NOT:

- Refactor unrelated code "while you're there"
- Bump dependency versions
- Reformat or restructure files you don't need to touch for the requested change
- Add new utility functions, abstractions, or helpers unless required by the change
- Modify pages/components not implicated by the prompt

Work the minimum diff. Run `astro build` after edits. If quality checks fail,
read the failure and fix only the cause.
```

- [ ] **Step 2:** Commit.

#### Task A5: quality-checks.ts

**Files:**
- Create: `skills/atelier-design-system/quality-checks.ts`
- Create: `skills/atelier-design-system/quality-checks.test.ts`

- [ ] **Step 1:** Install: `pnpm add -Dw lighthouse playwright @playwright/test`. Run `pnpm playwright install chromium`.
- [ ] **Step 2:** Write failing test that runs quality-checks against a known-good fixture site and a known-bad fixture (missing alt text) — assert pass/fail correctly:

```ts
it("rejects site missing alt text", async () => {
  const result = await runQualityChecks("./fixtures/missing-alt-site");
  expect(result.ok).toBe(false);
  expect(result.failures).toContain("image without alt text");
});
```

- [ ] **Step 3:** Implement `quality-checks.ts` with these checks:
  - Boot `astro preview` on a random port
  - Run `lighthouse` against `http://localhost:<port>` (mobile config). Assert P/A/SEO/BP thresholds.
  - For each breakpoint in [320, 375, 768, 1024, 1440], use Playwright to load the page, check no horizontal scrollbar (`document.documentElement.scrollWidth <= viewport.width`).
  - Parse all rendered HTML, assert every `<img>` has non-empty `alt`, every `<a>` has `href` and accessible name.
  - Verify no `astro build` warnings in build log.
  - Verify `<meta name="robots" content="noindex,nofollow">` present in `<head>` when `SITE_STATUS !== 'accepted'`.
  - Verify all CSS custom properties used are defined in `tokens.css`.
- [ ] **Step 4:** Run test, confirm pass.
- [ ] **Step 5:** Commit.

### Block B — 10 Industry Guides (~20–30h)

For the vertical slice, only Block B Task B1 (`bakery-restaurant.md`) is required. Others can land in parallel with Block C if time allows.

#### Tasks B1–B10: write each industry guide

**Files (per industry):**
- Create: `skills/industry-style-guides/<industry>.md`

For each of the 10 industries listed in spec §6.1.3:

- [ ] **Step 1 (per industry):** Open Claude Code interactively in `skills/industry-style-guides/`. Prompt: "Draft `<industry>.md` covering the 9 sections from the spec [paste spec §6.1.3 bullets]. Include 3 real reference URLs of Belgian sites in this vertical (verify they exist). Be specific to Belgian/Antwerp context."
- [ ] **Step 2:** Review the draft critically. Strip generic advice. Add concrete examples. Verify reference URLs render.
- [ ] **Step 3:** Commit.

After all 10 land, write `skills/industry-style-guides/SKILL.md` with the industry-classification fallback table per spec §6.1.3.

### Block C — 3 reference sites (~20–30h)

#### Task C1: Bakery reference site

**Files:**
- Create: `skills/atelier-design-system/reference-sites/bakery-example/`

- [ ] **Step 1:** Invent a fictional Belgian bakery: name, city, brand description, copy in Dutch. (Avoid impersonating real businesses.)
- [ ] **Step 2:** Open Claude Code interactively in `skills/atelier-design-system/reference-sites/bakery-example/`. Prompt: "Generate a complete Astro project for this fictional bakery. Read `../../../industry-style-guides/bakery-restaurant.md`, `../../SYSTEM.md`, `../../tokens.css`, `../../generation-prompt.md`. Apply all rules. Output a project with home, menu, about, contact pages."
- [ ] **Step 3:** `pnpm install && pnpm astro check && pnpm astro build` in the project. Run `quality-checks.ts` against the build. Fix until all checks pass.
- [ ] **Step 4:** Deploy to Cloudflare Pages preview: `pnpm wrangler pages deploy ./dist --project-name=ref-bakery`. Open the live URL.
- [ ] **Step 5:** **Honest review.** Would you (Thomas) pay €799 for this site if you were the fictional bakery owner? If no, identify the specific gaps, refine `bakery-restaurant.md` and/or `SYSTEM.md`, regenerate. Iterate until yes.
- [ ] **Step 6:** Commit.

#### Task C2: Plumber reference site
Same as C1, with `trades-construction.md`.

#### Task C3: Boutique reference site
Same as C1, with `retail-boutique.md`.

### 🚪 PHASE 0 ACCEPTANCE GATE

Do NOT start Week 3 until ALL of these pass:

- [ ] All 5 Block A deliverables committed (SYSTEM.md, tokens.css, generation-prompt.md, EDIT_MODE.md, quality-checks.ts)
- [ ] All 10 industry guides committed
- [ ] All 3 reference sites built, deployed, quality-checks pass
- [ ] Each reference site reviewed honestly: "would I pay €799 for this?" — if any "no", iterate
- [ ] Optional: ask one non-developer (a friend, partner) to look at the bakery site and rate professionalism /10. Aim for 8+.

---

## Week 3 — Research Pipeline + Approval Queue

After Phase 0 sign-off. Tasks 3.1–3.5 are pipeline workers; 3.6–3.8 are admin UI; 3.9 is the integration test.

### Task 3.1: Discovery worker (Maps API + staleness)

**Files:**
- Create: `apps/admin/workers/discovery.ts`
- Create: `apps/admin/workers/discovery.test.ts`
- Create: `apps/admin/lib/staleness.ts`
- Create: `apps/admin/lib/industry-classify.ts`

- [ ] **Step 1:** Failing test for industry classifier with fallback:

```ts
it("falls back to professional-services for unknown industry_key", async () => {
  const result = await classifyIndustry({ name: "Mystery LLP", googleTypes: ["legal_services"] });
  expect(result.industry_key).toBe("professional-services");
});
```

- [ ] **Step 2:** Implement `industry-classify.ts` — Claude Code subprocess call returning `{ industry_key, confidence }`. Apply fallback table from spec §6.1.3 (resolver in code).
- [ ] **Step 3:** Implement `staleness.ts` — Playwright screenshot + Claude Code vision call. Return 0–100.
- [ ] **Step 4:** Implement `discovery.ts` worker:
  - Input: `{ query: string }` from job payload
  - Call Maps Places searchText; for each result, fetch details
  - Skip duplicates by `google_maps_place_id`
  - If website: enqueue staleness sub-job
  - Classify industry
  - Insert lead row with status `discovered`
- [ ] **Step 5:** Integration test: run worker against query `"bakkerij Antwerpen"`, verify ≥3 leads inserted, all have `industry_key`, those with websites have staleness scores.
- [ ] **Step 6:** Commit.

### Task 3.2: Research worker — branding extraction

**Files:**
- Create: `apps/admin/workers/research-branding.ts`
- Create: `apps/admin/workers/research-branding.test.ts`

- [ ] **Step 1:** Failing test fixtures: a known site with a clear logo + colors.
- [ ] **Step 2:** Implement: Playwright extraction of logo, palette via `sharp` + `node-vibrant`, font extraction via computed styles, tone-of-voice via Claude Code. Persist to `brand_profiles`.
- [ ] **Step 3:** Run on 2 real Belgian SMBs manually. Eyeball the extracted palette and compare to the source logo.
- [ ] **Step 4:** Commit.

### Task 3.3: Research worker — contact enrichment

**Files:**
- Create: `apps/admin/workers/research-contact.ts`

- [ ] **Step 1:** Implement: scrape `mailto:`/`tel:` links across all pages of a site, cross-reference with Maps data, persist normalized `phone` and `email` on `leads`.
- [ ] **Step 2:** Test on 3 real sites. Verify Maps phone wins on conflict; site email wins on multiple.
- [ ] **Step 3:** Commit.

### Task 3.4: Research worker — full-site crawl + image bytes

**Files:**
- Create: `apps/admin/workers/research-crawl.ts`
- Create: `apps/admin/workers/research-crawl.test.ts`

- [ ] **Step 1:** Implement: discover pages via sitemap.xml + recursive link discovery (cap 30). For each page: store HTML, screenshot, structure via Claude Code (page purpose, sections, body copy verbatim, image inventory, CTAs, forms). **Download every image to `./data/assets/<lead-id>/scraped/`**, track `original_url` + `local_path` + `downloaded_bytes`.
- [ ] **Step 2:** Test: crawl a known mid-complexity Belgian site, verify all pages captured, copy preserved verbatim (no summarization), all images present locally.
- [ ] **Step 3:** Test edge case: a site with mixed Dutch/French pages. Verify language detection per page.
- [ ] **Step 4:** Commit.

### Task 3.5: Research worker — competitor

**Files:**
- Create: `apps/admin/workers/research-competitor.ts`

- [ ] **Step 1:** Implement: Claude Code prompt for 3 competitor candidates given lead, pick top 1 by Claude's website-quality ranking, crawl 10 pages, write `competitors` row with `selection_reason` + `learnings`.
- [ ] **Step 2:** On replication-mode leads, the `learnings` is advisory; on greenfield, it's structural (per spec §7).
- [ ] **Step 3:** Commit.

### Task 3.6: Admin Dashboard tab

**Files:**
- Create: `apps/admin/app/dashboard/page.tsx` (replace placeholder)
- Create: `apps/admin/app/api/jobs/failed/route.ts`
- Create: `apps/admin/app/api/jobs/[id]/retry/route.ts`
- Create: `apps/admin/app/api/pipeline/trigger/route.ts`

- [ ] **Step 1:** Implement Dashboard with: lead status counts, recent activity feed (last 20 from `pipeline_jobs`), Failed jobs subpane (uses Task 1.8 component), "Trigger manual research" modal.
- [ ] **Step 2:** Implement `POST /api/pipeline/trigger` accepting `{ type: "discovery", query: string }` or `{ type: "discovery", googleMapsUrl: string }` or `{ type: "research", leadId: string }`.
- [ ] **Step 3:** Test: click trigger, paste a Maps URL, verify discovery job lands in queue and worker picks it up.
- [ ] **Step 4:** Commit.

### Task 3.7: Discovery Queue tab

**Files:**
- Create: `apps/admin/app/discovery/page.tsx`
- Create: `apps/admin/app/api/leads/route.ts`

- [ ] **Step 1:** Implement table per spec §10.2. Server component fetches leads with status `discovered` or `researching`. Bulk select + actions (Send to research / Archive).
- [ ] **Step 2:** Confidence badge: leads with `industry_classification_confidence < 0.6` show a "needs review" indicator.
- [ ] **Step 3:** Commit.

### Task 3.8: Approval Queue tab

**Files:**
- Create: `apps/admin/app/approval/page.tsx`
- Create: `apps/admin/app/approval/[id]/components/ResearchPreview.tsx`
- Create: `apps/admin/app/api/leads/[id]/approve/route.ts`
- Create: `apps/admin/app/api/leads/[id]/reject/route.ts`

- [ ] **Step 1:** Implement table per spec §10.3. Each row expandable to show brand profile preview, scraped site summary, selected competitor + reasoning. Industry override dropdown for low-confidence classifications.
- [ ] **Step 2:** "Approve & Generate" enqueues a `generation` job and flips lead to `approved`. "Reject" flips to `archived`.
- [ ] **Step 3:** "Edit research data" form: override any field (overrides persist directly; no re-run needed since downstream reads current state).
- [ ] **Step 4:** Commit.

### Task 3.9: REAL-SMB integration test (GATE)

- [ ] **Step 1:** Pick 3 real Belgian SMBs of varied complexity:
  - One with a modern website (replication mode, simple)
  - One with an outdated website with mixed Dutch/French pages (replication mode, edge case)
  - One with no website but active Instagram (greenfield mode)
- [ ] **Step 2:** For each, manually trigger discovery → research via the admin UI.
- [ ] **Step 3:** Verify in approval queue that ALL data is correct:
  - Branding accurately captured
  - All pages present in `site_inventories.pages`
  - All images downloaded locally and viewable
  - Body copy is **verbatim** (spot check 3 paragraphs against source)
  - Competitor pick is plausibly a real local competitor
- [ ] **Step 4:** Document any Dutch/French/dialect/encoding edge cases that broke parsing. Fix them.
- [ ] **Step 5:** Commit fixes. Re-run.

**🚪 GATE:** if research output is wrong on any of the 3, do NOT proceed to Week 4. Generation will inherit research errors and waste Max plan tokens.

---

## Week 4 — Generation, Edit, Outreach, and Ship

### Task 4.1: Generation pipeline

**Files:**
- Create: `apps/admin/workers/generation.ts`
- Create: `apps/admin/workers/generation.test.ts`
- Create: `apps/admin/lib/claude-code.ts`

- [ ] **Step 1:** Implement `claude-code.ts` subprocess wrapper per spec §13.2: spawn with stdin pipe, stream stdout to logs + DB, kill after 30 min of no output, return on exit.
- [ ] **Step 2:** Failing test: generation worker against a fixture lead (replication mode), assert resulting `/generated-sites/<slug>/` has `package.json`, `astro.config.mjs`, at least one page per inventory page, build succeeds.
- [ ] **Step 3:** Implement `generation.ts`:
  - Read lead + brand + inventory + competitor + industry guide
  - Compose context bundle for Claude Code
  - Spawn Claude Code at `/generated-sites/<slug>/` with the bundle on stdin
  - On exit: `pnpm install && pnpm exec astro check && pnpm exec astro build`
  - Run quality-checks
  - On fail: regenerate ONCE with failure feedback; on second fail: status `generation_failed`, surface in admin
  - On pass: hand off to deployer (Task 4.3)
- [ ] **Step 4:** Test on the fixture lead. Then test on one of the 3 real SMBs from Task 3.9.
- [ ] **Step 5:** Commit.

### Task 4.2: Quality checks integration

**Files:**
- Modify: `apps/admin/workers/generation.ts` — wire in `runQualityChecks` from Phase 0 Task A5

- [ ] **Step 1:** Already largely done in Task 4.1; this task is the explicit verification step. Run generation against 3 fixture leads of varying complexity. Confirm quality checks catch broken builds.
- [ ] **Step 2:** Commit.

### Task 4.3: Cloudflare deploy worker + PSI

**Files:**
- Create: `apps/admin/workers/deployer.ts`
- Create: `apps/admin/lib/cloudflare.ts`
- Create: `apps/admin/lib/psi.ts`

- [ ] **Step 1:** Implement `cloudflare.ts`: `createPagesProject(slug)`, `deployDirectUpload(slug, distPath)`, `deletePagesProject(slug)`. Use Cloudflare API directly via fetch (Wrangler is heavy for direct upload). Throttle: 25-second sleep between consecutive `createPagesProject` calls.
- [ ] **Step 2:** Implement `psi.ts`: call PageSpeed Insights API for `mobile` strategy, return scores object.
- [ ] **Step 3:** Implement `deployer.ts`: take built `dist/`, create-or-reuse Pages project, direct upload, capture URL, run PSI, persist to `generated_sites`, flip lead to `deployed`.
- [ ] **Step 4:** Test end-to-end: enqueue generation for a fixture lead, watch admin Sites tab show progress, verify deployed URL loads, PSI scores recorded.
- [ ] **Step 5:** Commit.

### Task 4.4: Sites tab

**Files:**
- Create: `apps/admin/app/sites/page.tsx`
- Create: `apps/admin/app/sites/[id]/page.tsx`
- Create: `apps/admin/app/api/leads/[id]/screenshot/route.ts`

- [ ] **Step 1:** Implement Sites table per spec §10.4: thumbnail (Playwright local screenshot of preview URL, cached for 1h), preview URL, version number, last action.
- [ ] **Step 2:** Implement detail page: full preview iframe, Lighthouse scores, version history, "Open in VS Code" button (uses `vscode://file/...` URL), "Retry generation" + "Mark as manual" buttons for `generation_failed`.
- [ ] **Step 3:** Commit.

### Task 4.5: Edit-by-prompt worker

**Files:**
- Create: `apps/admin/workers/editor.ts`
- Modify: `apps/admin/app/sites/[id]/page.tsx` — add edit textarea + version history + rollback

- [ ] **Step 1:** Implement `editor.ts`: spawn Claude Code at `/generated-sites/<slug>/` with prompt + lead context + EDIT_MODE.md loaded explicitly + SYSTEM.md + tokens.css. After exit: build, quality-checks, deploy. New version row.
- [ ] **Step 2:** Test: deploy a fixture site, then issue an edit prompt ("verander de hero headline naar X"), confirm the change applied without unrelated refactoring (diff the project before/after).
- [ ] **Step 3:** Test rollback: deploy version 2, then "Rollback to version 1" — Wrangler redeploys old artifact.
- [ ] **Step 4:** Commit.

### Task 4.6: Communication tab + Gmail send + 30s undo

**Files:**
- Create: `apps/admin/app/communication/page.tsx`
- Create: `apps/admin/app/communication/[leadId]/page.tsx`
- Create: `apps/admin/workers/outreach.ts`
- Create: `apps/admin/lib/gmail.ts`
- Create: `apps/admin/lib/email-template.ts`

- [ ] **Step 1:** Implement `email-template.ts`: take lead + brand + preview URL, return rendered Dutch email with `personalized_observation` filled by Claude Code per spec §11.6a.
- [ ] **Step 2:** Implement `gmail.ts`: OAuth refresh-token flow, send method, threading. Refresh token stored encrypted in DB (encryption key from `AUTH_SECRET`).
- [ ] **Step 3:** Implement composer view: pre-drafted email (subject + body), editable, render preview, "Send via Gmail" button.
- [ ] **Step 4:** Implement 30s undo: clicking "Send" sets lead status to `email_drafted` + records `outreach_messages` row with status `draft` + schedules a `setTimeout(actuallySend, 30000)`. UI shows countdown with "Cancel" button. After 30s with no cancel: actually send.
- [ ] **Step 5:** Test end-to-end with an email to Thomas's own inbox (not a real prospect yet). Verify formatting, threading, undo cancel works.
- [ ] **Step 6:** Commit.

### Task 4.7: Reply polling cron

**Files:**
- Create: `scripts/cron/poll-replies.ts`
- Modify: `apps/admin/lib/cron.ts` — register the schedule

- [ ] **Step 1:** Implement `poll-replies.ts`: for each lead with `gmail_thread_id`, fetch thread, find new messages, insert as `outreach_messages` with `direction=inbound`, update lead `responded_at`.
- [ ] **Step 2:** Schedule every 30 min between 08:00–22:00 (`*/30 8-22 * * *`).
- [ ] **Step 3:** Test: send the test email from Task 4.6 to Thomas, reply from Thomas, run poll-replies manually, verify reply ingested.
- [ ] **Step 4:** Commit.

### Task 4.8: Agency homepage finishing

**Files:**
- Modify: `apps/agency-site/src/pages/index.astro`
- Create: `apps/agency-site/src/components/{Hero,WhatWeDo,Process,Pricing,About,Contact,Footer}.astro`
- Create: `apps/agency-site/src/pages/privacy.astro`
- Create: `apps/agency-site/src/pages/terms.astro`
- Create: `apps/agency-site/src/pages/api/contact.ts` (POST endpoint)

- [ ] **Step 1:** Use Claude Code interactively to build the agency homepage per spec §8 (visual direction §2). Hero with Framer Motion, 3-card "what we do", scroll-animated process timeline, single-tier €799 pricing, About Thomas, contact form, footer.
- [ ] **Step 2:** Contact form POSTs to admin backend `/api/inquiries` which writes to `inbound_inquiries`.
- [ ] **Step 3:** Privacy & terms pages with GDPR-compliant content covering: B2B scraping posture, opt-out mechanism, data retention.
- [ ] **Step 4:** Build, run quality-checks against the agency homepage itself (P/A/SEO/BP thresholds).
- [ ] **Step 5:** Deploy: `pnpm wrangler pages deploy apps/agency-site/dist --project-name=aiwebatelier`.
- [ ] **Step 6:** Commit.

### Task 4.9: Privacy + email opt-out + copyright posture

**Files:**
- Modify: `apps/agency-site/src/pages/privacy.astro` — add copyright posture for replication mode
- Modify: `apps/admin/lib/email-template.ts` — verify opt-out footer present

- [ ] **Step 1:** Add to privacy.astro: short paragraph stating "When we generate a preview website using publicly available content from a business's existing site, the preview is private (not indexed) and torn down within 24h if the recipient declines our offer. Accepted clients receive full ownership of their site as part of the €799 deal."
- [ ] **Step 2:** Verify email template footer includes opt-out per spec §11.6a.
- [ ] **Step 3:** Add `inbound_inquiries` UI subtab on Communication tab.
- [ ] **Step 4:** Commit.

### Task 4.10: Teardown cron + backup cron

**Files:**
- Create: `scripts/cron/teardown-declined.ts`
- Create: `scripts/cron/backup-db.ts`
- Modify: `apps/admin/lib/cron.ts` — register schedules

- [ ] **Step 1:** `teardown-declined.ts`: for each lead with `status='declined'` and `updated_at < now - 24h`, call Cloudflare API to delete the Pages project, delete `./generated-sites/<slug>/`, delete `./data/assets/<lead-id>/`. Schedule 03:00 daily.
- [ ] **Step 2:** `backup-db.ts`: SQLite `.backup` command via `better-sqlite3`'s `db.backup()` to `./data/backups/atelier-<ISO-date>.db`. Keep last 14. Schedule 02:00 daily.
- [ ] **Step 3:** Manual rclone setup: configure rclone with personal cloud (Google Drive / Dropbox / OneDrive). Add Windows Task Scheduler entry to run `rclone sync ./data/backups/ remote:atelier/db-backups/ && rclone sync ./generated-sites/ remote:atelier/generated-sites/` daily at 02:30. (Task Scheduler this once because it's outside the admin process.)
- [ ] **Step 4:** Test backup-restore: pick a backup, copy to a fresh DB path, run admin against it, verify data intact.
- [ ] **Step 5:** Commit.

### Task 4.11: FIRST REAL E2E — 5 leads → 1 email sent (GATE)

- [ ] **Step 1:** Pick 5 real Belgian SMBs from a target city (Antwerp). Mix replication and greenfield.
- [ ] **Step 2:** Trigger discovery → research for each via the admin UI. Wait for completion.
- [ ] **Step 3:** Review in Approval Queue. Approve the 2–3 with the strongest research data.
- [ ] **Step 4:** Watch generation run. If any fails, debug and fix (do NOT skip; this is the validation moment).
- [ ] **Step 5:** Review generated sites in Sites tab. Honest review: would you pay €799 for this on behalf of the client? If no, what's the gap? Apply edit-by-prompt to fix.
- [ ] **Step 6:** Compose outreach email for the strongest 1 site. Review the personalized_observation carefully.
- [ ] **Step 7:** **Send the email TO YOURSELF first** (`thomas.cortebeeck@kids-novel.com`) by temporarily editing the lead's `email` field. Verify formatting, deliverability (not in spam), reply path works.
- [ ] **Step 8:** Restore the real recipient email. Send. 30s undo window starts.
- [ ] **Step 9:** Email sent. **Spine is operational.**
- [ ] **Step 10:** Commit final state: `git commit -am "feat: spine operational — first real cold email sent"`.
- [ ] **Step 11:** Tag: `git tag spine-v1.0`.

---

## Post-spine immediate next-spec candidates

Not part of this plan. Each is its own brainstorm → spec → plan cycle:

- **Custom-domain attachment for accepted clients** (Cloudflare DNS + cert flow + post-acceptance tier)
- **Reply auto-classification** (open / declined / question — Claude Code on inbound thread)
- **French language support** (NL → NL+FR everywhere; UI translations in admin)
- **Scheduled discovery automation** (no manual trigger; configurable area + cadence)
- **Industry guide expansion beyond 10**
- **Cloud migration** (when triggers from spec §3.4 fire)

---

## Self-review notes

Spec-coverage check: every spec section has ≥1 task. Failed jobs surface (§10.1) → 1.8. Stuck-job reconciler (§7) → 1.7. EDIT_MODE.md (§6.1.5) → A4. noindex env var (§6.1.5) → A3+A5. Standalone projects (§5) → 4.1. Local Lighthouse pre-deploy + PSI post-deploy (§6.1.5+§11.4) → A5+4.3. Image bytes (§7) → 3.4. Industry fallback (§6.1.3) → 3.1. Slug generation (§7) → 1.8. Backup with `.backup` cmd (§12) → 4.10. OPERATING.md (§5+§15.1) → 1.1 stub, fleshed during operations.

Placeholder check: no "TBD" / "TODO" / "fill in details" anywhere. Tasks where the actual logic is per-business-domain (industry guides, reference sites) explicitly delegate to interactive Claude Code, which is the correct pattern, not a placeholder.

Type-consistency check: all worker files share `Job` and `Lead` types from `@atelier/db/schema`. Cloudflare and PSI helpers match between Tasks 1.4, 4.3, 4.10. Slug generation rule (§1.8) matches the schema (§1.2).
