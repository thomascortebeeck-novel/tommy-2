# AI Web Atelier — project guide

Workspace for the AI Web Atelier brand: product spec, brand kit, and the AIOS that runs on top. See `README.md` for the full layout.

## Brand & design — read before producing anything branded

Two halves of one brand. Load the relevant file(s) as context before writing copy or building UI.

- **Voice (how it sounds):** [`brand/PERSONALITY.md`](brand/PERSONALITY.md) — voice rules, content pillars, archetypes, banned words. For Dutch site copy, also [`docs/design/dreamflow-agency-site-prd.md`](docs/design/dreamflow-agency-site-prd.md) §5 + Appendix A.
- **Design (how it looks):** [`brand/design-system/DESIGN-SYSTEM.md`](brand/design-system/DESIGN-SYSTEM.md) — the **"Studio Human"** system: colour, type, motion, components, logo. Tokens live next to it as `design-tokens.css` (paste-ready) and `design-tokens.json` (machine-readable). The real logos are in `brand/design-system/logos/`.

### Rules of thumb
- **Studio Human is the active visual direction.** Sage + cream + terracotta, Bricolage Grotesque + Hanken Grotesk, warm and people-first. It supersedes the *visual* sections (7–8) of the Dreamflow PRD; that PRD's content/audience/voice sections still hold.
- It leans soft — counter it with real numbers, real faces, confident Dutch copy. Keep authority. (See DESIGN-SYSTEM.md §1.)
- Never use terracotta for body text (fails AA contrast). Body = forest on cream.
- This folder is the **source of truth**. The live site repo (`aiwebatelier`, `apps/agency-site/`) *consumes* these tokens — implement there, don't redefine. Hand-off steps in DESIGN-SYSTEM.md §9.

### Offer & voice (current — locked)
**All prices are excl. btw.** Say so wherever a price appears.

- **Build (website):** **€249** voor het ontwerp · **+€100 per herzieningsronde** (samen €349) · online in **5 werkdagen, 5 stappen, elke dag één** · onderhoud/hosting **€9,99/maand of €99,99/jaar** (optioneel, of zelf hosten). Klant bezit de code; opzegbaar per maand. ⚠️ De gratis iteratieronde bestaat niet meer — herzieningen zijn betalend.
- **Video:** **€99 per video** — een **AI-commercial van 15 seconden** · klaar in **5 werkdagen** · één iteratieronde (één scène opnieuw) · 1080p, klant bezit de video. CTA: "Vraag je video aan". Done-for-you — de klant komt nooit in de studio. Spec: [`docs/design/ai-video-service-import-spec.md`](docs/design/ai-video-service-import-spec.md).
- **Market (performance marketing):** **€499 opzet per kanaal** (bv. 1 Meta-campagne, of 1 Google Ads-campagne) · **€199/maand per kanaal** voor opvolging. Advertentiebudget staat daar los van en betaalt de klant rechtstreeks aan Meta/Google.
- **Focus:** AI-driven — laat je website bouwen / AI-genereren. **No meeting/booking** (no Calendly/calendar). Primary CTA: "Vraag je site aan".
- **Voice form:** Dutch (nl-BE), informal **je/jij**, first person **ik** (one-person studio). Apply consistently.

## Repo split
- `aiwebatelier-spec` (here) — planning + brand source of truth. Continuous edits, no deploy gate.
- `aiwebatelier` (the other repo) — live production code. If a file's disappearance breaks a deploy, it belongs there, not here.
