# KidsNovel — Project Reference

> AI-powered platform for parents to create personalized children's storybooks.
> For deep dives: [Architecture](docs/architecture.md) · [API Reference](docs/api-reference.md) · [Business Context](docs/business-context.md) · [Style Guide](docs/style-guide.md) · [Personas](docs/personas.md) · [Security](docs/security/SECURITY_AUDIT.md) · [Marketing Studio Playbook](docs/marketing-studio-playbook.md) · [Claude Code Tips](docs/claude-code-tips.md)

---

## Quick Reference

| Item | Value |
|------|-------|
| **Prod URL** | https://kidsnovel.com |
| **Dev URL** | https://kidsnovel-dev.web.app |
| **API Gateway** | `https://kidsnovel-gateway-633811229890.europe-west1.run.app` |
| **GCP Project** | `kidsnovel-6080e` |
| **GitHub** | `thomascortebeeck-kidsnovel/kidsnovel-232100a0` |
| **App ID** | `com.kidsnovel.app` |
| **Owner** | thomas.cortebeeck@kids-novel.com |

---

## Tech Stack

**Frontend:** React 18 + TypeScript 5 + Vite 5 · Tailwind CSS 3 + shadcn/ui · Firebase SDK · Capacitor 8 (iOS/Android) · React Router 6 · TanStack Query 5

**Backend:** 8 Cloud Run microservices behind a gateway · Cloud Tasks (story generation queue) · Cloud SQL PostgreSQL 15 · Firestore (realtime status only) · Cloud Storage (6 buckets)

**External:** OpenRouter (Claude Sonnet 5 text + Gemini 2.5 Flash images) · Stripe (EUR payments) · Linear (support tickets)

---

## Architecture (summary)

```
Frontend → Gateway (Cloud Run) → 8 microservices → PostgreSQL
                                                  ↓
Story approve → Cloud Tasks queue → 04-story-generation (~47s)
                                    Outline → Images → PDF → Email

Firestore ← Cloud Run (status writes) ← onSnapshot ← Frontend
```

Microservices: `01-auth-profile` · `02-characters` · `03-story-preview` · `04-story-generation` (not behind gateway) · `05-payments` · `06-support` · `07-storage`

→ Full diagram + DB schema + security: [docs/architecture.md](docs/architecture.md)

### Character appearance sheets (safety + consistency)

```
Photo upload → 02-characters POST /generate
  ├─ attempt 1: image-to-image (photo attached; best likeness when Google's
  │             minor-photo safety filter passes)
  ├─ IN PARALLEL: gemini-2.5-flash captions the photo into a labelled-line
  │             appearance sheet (Subject/Face/Eyes/Hair/Skin/Build,
  │             ~150 words, NEVER clothing — that deterministically blocks)
  │             → stored on characters.appearance_sheet whichever attempt wins
  ├─ attempts 2-3: text-to-image from the FULL sheet (no photo → filter can't fire)
  └─ attempts 4-5: text-to-image from condensed sheet (Subject+Hair+Eyes)

Story services inject the sheet for cross-page consistency:
  03-story-preview: full sheet on story-character renders; condensed per
    character on covers; lazily backfills missing sheets from render_url
  04-story-generation: condensed sheet per character on page image prompts
Helpers live in @kidsnovel/shared (backend/shared/src/services/character-sheet.ts).
```

Design doc: [docs/superpowers/specs/2026-08-24-character-sheets-design.md](docs/superpowers/specs/2026-08-24-character-sheets-design.md) (based on Dan Kieft's Pixar Prompter; the stored sheet is also the future input for multi-pose video turnarounds).

### Image quality & admin regeneration flow

```
User on story page → (?) icon → /app/support?story_id=&page_no=
  Support form pre-fills story/page context → ticket saved to DB + Linear

Admin in TicketManager → story link chip → /app/stories/:id?page=N
Admin in StoriesManager → card click → /app/stories/:id
  "Regenerate image" button (admin only, top-left overlay) →
    POST /api/admin/stories/:storyId/pages/:pageNo/regenerate →
      page-regeneration.ts: fetch image_prompt_text + character refs →
      same Gemini 2.5 Flash Image call (temperature 0.35, 4:5) →
      upload new timestamped file (old file kept in storage) →
      story_pages: previous_image_url ← old image_url, image_url ← new
```

**DB columns added:** `tickets.story_id`, `tickets.page_no`, `story_pages.previous_image_url`

### Admin Social pipeline (AI-brief workflow)

```
Admin Social tab → AI Briefs sub-tab → Postgres queue (social_briefs, social_brief_assets)
  ↓
Claude Code operator (paid Higgsfield CLI) — drains briefs via token-auth API → refines → cost-approves → generates assets
  ↓
Results mirror to Firestore for realtime panel updates
  ↓
Admin reviews + approves assets → promote to social_posts publisher
```

**Token & config:** Backend service `01-auth-profile` expects env var `SOCIAL_OPERATOR_TOKEN` (strong random secret, bound like other Cloud Run secrets). Local operator stores same value in `.claude/skills/kidsnovel-brief-refiner/scripts/.config.json` (gitignored) as `operator_token`.

### Security & secrets

- **Secret scanning is enforced.** `gitleaks` runs both in a Husky `pre-commit` hook (`.husky/pre-commit`) and in CI (`.github/workflows/security-scan.yml`). Never bypass with `--no-verify`; never commit `.env*` or raw keys (config: `.gitleaks.toml`). Local scan: `npm run security:scan`.
- **Least-privilege Cloud Run.** `backend/deploy-all.sh` binds each service to a dedicated runtime SA (`kidsnovel-<svc>-svc@…`) and deploys `--no-allow-unauthenticated`; only the gateway gets public invoke. The SAs were bootstrapped 2026-08-24 via `scripts/security/bootstrap-service-accounts.sh`; services 02/03/04 run on them, the remaining five still run as the default Compute SA (Editor on project) until their next deploy — migrate them, then revoke the Compute SA's Editor role.
- **Runbooks:** key rotation → [docs/security/key-rotation-runbook.md](docs/security/key-rotation-runbook.md) · audit findings → [docs/security/SECURITY_AUDIT.md](docs/security/SECURITY_AUDIT.md) · live IAM audit → `npm run security:audit-gcp`.

---

## Key Files

| Path | Purpose |
|------|---------|
| `src/integrations/api/client.ts` | REST client with auth token injection |
| `src/integrations/firebase/client.ts` | Firebase SDK init |
| `src/contexts/AuthContext.tsx` | Firebase Auth (email, Google, mobile redirect) |
| `src/hooks/useRealtimeStories.tsx` | Firestore onSnapshot |
| `src/pages/Landing.tsx` | Public landing page — fixed white pill navbar, hero, scroll-path 3-step section |
| `src/components/landing/HeroIntro.tsx` | Above-the-fold hero — full-bleed `/hero_image.png` (public folder) on mobile, single blue CTA, no subtitle |
| `src/components/landing/HeroStepsScrollPath.tsx` | 3-step "how it works" — dex.camera-style scroll-driven SVG ribbon (amber→coral gradient), 50/50 text/image cards (card 2 flipped), IntersectionObserver reveal. Older variants `HeroSteps`/`HeroStepsScrollContainer` are unused |
| `src/pages/app/StoryView.tsx` | Story reader — per-page (?) support link + admin regenerate button |
| `src/pages/app/Support.tsx` | Support form — reads `?story_id` & `?page_no` from URL to pre-fill context |
| `src/components/admin/StoriesManager.tsx` | Admin stories list — each card links to `/app/stories/:id` |
| `src/components/admin/TicketManager.tsx` | Admin kanban — tickets with `story_id` show a story link chip |
| `src/pages/admin/AdminPage.tsx` | Admin shell — exports `ADMIN_EMAILS` used across the app |
| `backend/gateway/` | API gateway — routes by path prefix |
| `backend/shared/` | `@kidsnovel/shared` — db, auth, storage, slack |
| `backend/01-auth-profile/src/services/page-regeneration.ts` | Admin page-image regeneration — rebuilds exact original prompt + uploads new image, preserves previous in `previous_image_url` |
| `backend/01-auth-profile/src/routes/admin.ts` | All admin endpoints incl. `POST /api/admin/stories/:storyId/pages/:pageNo/regenerate` |
| `backend/01-auth-profile/src/routes/social-briefs.ts` | Admin AI-brief pipeline — brief/asset tables, human + operator (token-auth) routes, promote-to-post |
| `backend/06-support/src/routes/tickets.ts` | Support tickets — accepts `story_id` + `page_no`, syncs story context to Linear |
| `.claude/skills/kidsnovel-brief-refiner/` | Operator skill — drains the social brief queue, generates via paid Higgsfield CLI, pushes results back (brief_io.py) |
| `backend/schema.sql` | Database schema (idempotent) |
| `backend/deploy-all.sh` | Deploys all services with per-service least-privilege runtime SAs; gateway-only public invoke |
| `scripts/security/` | `bootstrap-service-accounts.sh` (per-service SAs) · `gcp-iam-audit.sh` · `install-gitleaks.sh` |
| `.husky/pre-commit` | gitleaks gate — blocks commits introducing leaked secrets |

---

## Deploy

```bash
# Frontend — hosting targets: dev → kidsnovel-dev.web.app, prod → kidsnovel.com (admin-only)
npm run build && npx firebase deploy --only hosting:dev --project kidsnovel-6080e

# Backend — all services with least-privilege runtime SAs (run from backend/)
cd backend && bash deploy-all.sh

# Mobile
npm run build && npx cap sync
npx cap open android   # or: npx cap open ios
```

CI/CD auto-deploys on push to `main` via `.github/workflows/`.

**Deploy account requirements** (wrong account = silent staleness or 403s):
- `firebase` must run as `thomas.cortebeeck@kids-novel.com` (set per-directory via `firebase login:use`; check with `npx firebase login:list`).
- `gcloud` must have `thomas.cortebeeck@kids-novel.com` active; `gh` pushes need the `thomascortebeeck-kidsnovel` account (`gh auth switch`).
- `deploy-all.sh` uses `gcloud run deploy --dockerfile`, which needs a recent gcloud (`gcloud components update`). Fallback without it: `gcloud builds submit` with a config that does `docker build -f <svc>/Dockerfile .` from `backend/`, push to `europe-west1-docker.pkg.dev/kidsnovel-6080e/cloud-run-source-deploy/kidsnovel-<svc>:latest`, then `gcloud run deploy --image=…`.
- Backend 500s + Cloud SQL `SUSPENDED` + `BILLING_DISABLED` errors ⇒ check the billing account state first (outage of 2026-08-24); after reopening billing, Cloud SQL resumes on its own within ~20 min.

---

## Development Rules

- **Email Safety — AI agents MUST NOT send emails to users.** Only human admins may trigger user-facing email sends (Resend or any internal `/emails/send` / `/notify/email` endpoint). Reading templates, reviewing logs, and editing `backend/shared/src/services/email.ts` is fine — *execution* is the gate. Enforcement: `.claude/settings.json` blocks `api.resend.com`, `resend.emails.send`, `sendEmail(`, `send_email(`, internal email endpoints, and `RESEND_API_KEY` via a PreToolUse deny hook + permission deny rules. To test an email flow, ask a human admin to run the command.
- Update `CLAUDE.md` (and relevant `docs/`) on architectural, branding, or infra changes
- **Memory & docs convention** — team-shared truth lives in the repo (`CLAUDE.md` index → `docs/` deep-dives); commit anything a teammate or fresh clone needs. Personal/session learnings live in machine-local claude-mem (`~/.claude/projects/<slug>/memory/`, not committed, not shared). When a personal note turns out to be team-relevant (architectural gotcha, not a personal pref), **promote it into the repo docs.** Test: *"would a fresh clone need this?"* → yes = commit; no = leave in claude-mem.
- Coding standards → `CODING_RULES.md`
- Brand/design → `BRAND_GUIDELINES.md` + [docs/style-guide.md](docs/style-guide.md)
- Infrastructure details → `KIDSNOVEL_INFRASTRUCTURE.md`
- Product requirements → `PRD_KIDSNOVEL.md`
- Token economy + external services → [docs/business-context.md](docs/business-context.md)
- All API endpoints → [docs/api-reference.md](docs/api-reference.md)

---

## Agent skills

This repo is configured for Matt Pocock's engineering skills (`to-prd`, `to-issues`, `tdd`, `grill-with-docs`, `improve-codebase-architecture`, `prototype`, `triage`, `diagnose`, `handoff`).

When using any of those skills, read these first:

- **Issue tracker** → [docs/agents/issue-tracker.md](docs/agents/issue-tracker.md) — GitHub Issues on `thomascortebeeck-kidsnovel/kidsnovel-232100a0`
- **Triage labels** → [docs/agents/triage-labels.md](docs/agents/triage-labels.md) — `needs-triage` / `needs-info` / `ready-for-agent` / `ready-for-human` / `wontfix`
- **Domain docs layout** → [docs/agents/domain.md](docs/agents/domain.md) — single-context; `CONTEXT.md` + `docs/adr/` when needed

**Feedback-loop commands** the `tdd` and `do-work`-style skills should run:

| Command | What it checks |
|---|---|
| `npm run typecheck` | TypeScript via `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run test:monitor:dev` | Playwright e2e (slow — only when needed) |

There is **no unit test runner** (Vitest etc.) wired up yet. When `tdd` needs one, ask first before adding a dependency.

**Workflow summary** → [CLAUDE-WORKFLOW.md](CLAUDE-WORKFLOW.md)
