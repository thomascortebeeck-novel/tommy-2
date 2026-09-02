# Design — First Dutch blog post + reusable skills for blog + Excalidraw diagrams

Date: 2026-06-01
Status: design (pre-implementation)
Topic: Recreate Nate Herk's "Building an AI OS" blog content as a Dutch long-form post in Thomas's voice, with Excalidraw diagrams. Extract two reusable skills from the process.

## 1. Goal

Ship one Dutch long-form blog post on building an AI Operating System, attributed to Nate Herk's framework (the Four Cs of an AI OS™ and the Three Ms of AI™). The post is the first piece of blog content for the AI Web Atelier brand. While writing it, extract two composable Claude Code skills so future blog work is faster and more consistent.

The post is the deliverable. The skills are the leverage.

## 2. Out of scope

Explicitly *not* doing this round:

- The `/blog` route in the website app.
- The admin panel UI for creating blog articles.
- Branding, typography, or layout for blog rendering on the site.
- A standalone `PERSONALITY-nl.md` (the skill handles translation inline; extract later if needed).
- Sourcing real Dutch WhatsApp samples for `whatsapp-exports/` (worth doing later for sharper voice calibration).

## 3. Attribution & IP approach

The post is an **adaptation with attribution**, not a translation. The framework names (Four Cs of an AI OS™ and Three Ms of AI™) are Nate Herk's; he is credited in the opening paragraph with a link to the original video. All Dutch prose is original. No verbatim translation or minor-substitution of his transcript. The post discusses publicly-known framework concepts in Thomas's analysis, anchored in Thomas's projects (Streamz, KidsNovel, AI Web Atelier).

## 4. Deliverables

Five blog artifacts under `aiwebatelier-spec/blog/`:

1. `2026-06-01-een-eigen-ai-besturingssysteem-bouwen.md` — the Dutch blog post (~4000 words), markdown, frontmatter with title, slug, date, source-credit, diagram paths.
2. `diagrams/four-cs-toren.excalidraw` — the Four Cs tower (Context → Connections → Capabilities → Cadence).
3. `diagrams/drie-ms-kader.excalidraw` — the Three Ms framework (Mindset, Methode, Machine).
4. `diagrams/productiviteits-dip.excalidraw` — the dip-before-climb productivity curve.
5. `diagrams/mijn-aios-kaart.excalidraw` — Thomas's personal AIOS map (Streamz / KidsNovel / AI Web Atelier nodes wired to the tools they reach, with honest gaps).

Two reusable skills under `aios/.claude/skills/`:

6. `dutch-blog-from-source/SKILL.md` — adapts source material (transcript, article, framework) into a Dutch blog post in Thomas's voice. Reads `brand/PERSONALITY.md`. Translates voice rules into Dutch. Honors the pre-publish checklist.
7. `excalidraw-diagram/SKILL.md` — generates `.excalidraw` JSON files from a concept brief. Composable; called by `dutch-blog-from-source` when a diagram is warranted.

## 5. Post structure

Voice register: **Hybrid (NerdLand technical-explainer + build-in-public)**. Framework lands as a clean unit in the front half; personal anchor block carries the back half. Four Cs explicitly named in each of the last four headers so a reader scanning the structure sees the framework climbing.

| Section | Words | What it does |
|---|---|---|
| Opener | ~250 | Credit Nate Herk + link, framing: AI als de laag boven je werk. Streamz / KidsNovel / AI Web Atelier setup. Pivot to the framework. |
| De Drie M's, kort uitgelegd | ~450 | Mindset, Methode, Machine. Each in 2-3 sentences. Why this primes the Four Cs. |
| De Vier C's, met de toren | ~800 | Context → Connections → Capabilities → Cadence, all four named and defined. Diagram: `four-cs-toren.excalidraw`. Elke C staat op de C eronder. |
| De productiviteits-dip op weg van C1 naar C4 | ~300 | Dip-before-climb. Diagram: `productiviteits-dip.excalidraw`. Honest moment from n8n → Claude Code shift. |
| Verdieping 1 + 2 — Context en Connections, wat ik tot nu toe heb | ~1000 | Personal anchor block, explicit C1 + C2. Diagram: `mijn-aios-kaart.excalidraw`. What's wired (ClickUp, GWS via `aios/connections.md`), what isn't (Stripe, KidsNovel Supabase, AI Web Atelier worker). Honest about gaps. |
| Verdieping 3 — Capabilities als kleine recepten | ~650 | Explicit C3. Diagram: `drie-ms-kader.excalidraw` reintroduced as the meta-frame. What a skill is, how onboard / audit / level-up map to Thomas's stack, what skills to write next for AI Web Atelier (Belgian KvK lookup, Dutch cold-email tone-check, lead enrichment). |
| Verdieping 4 — Cadence, of waarom je laptop dichtgaan een feature is | ~550 | Explicit C4. Scheduled tasks, loops, work-while-you-sleep. Honest about `local-worker` as Thomas's closest thing to cadence. Last paragraph wraps the post with a quiet invitation (a question, woven in, not a separate section) so the kit's "end with an invitation" rule is still honored. |

Total ~4000 words.

## 6. Dutch voice rules (delta from the English kit)

Most of `brand/PERSONALITY.md` transfers cleanly. The bits that need explicit Dutch handling:

- **No em-dashes, en-dashes, or hyphens-as-pause.** Use comma, colon, or new sentence. Compound hyphens avoid by default in Dutch; tolerated less than in English. Keep conventional Dutch foreign-prefix compounds like "AI-besturingssysteem".
- **No Oxford comma in Dutch.** "X, Y en Z" — no comma before "en".
- **Avoid commas after coordinators** ("en", "maar", "dus"). Restructure for rhythm.
- **Belgian Dutch register, not Hollands.** "Goesting" over "zin" when it fits naturally, sparingly, not as cliché. "Ge/gij" only in voice samples, not in written blog. "Klanten" not "cliënten". "Toestel" works alongside "apparaat".
- **Anglicisms accepted where they are the working vocabulary:** AI, framework, skill, prompt, workflow, MCP, API, repo, commit, pipeline. Translate where Dutch has a clean equivalent: "besturingssysteem", "verdieping" for the tower's floors (works as direct translation and building metaphor), "geheugen", "cadans" for cadence.
- **One concrete project name per ~400 words minimum.** Streamz, KidsNovel, AI Web Atelier by name, not "mijn projecten".
- **Banned words in Dutch:** "game-changer", "10x", "mind-blowing", "thought leader", "synergie ontsluiten", "supercharge". Plus Dutch creep-ins: "doorbraak", "revolutionair", "alles veranderen", "het geheim is...", "weinig mensen weten dat...", "in 2026 is het een must".
- **Endings stay invitations.** A real question, not a rhetorical hook. "With a smile" carries through in tone, not as a literal closing phrase.

## 7. Diagram specs

Each file is JSON; authored to open clean in excalidraw.com and the VS Code Excalidraw extension. Style: monospaced labels, hand-drawn lines, sparse fills.

1. **`four-cs-toren.excalidraw`** — four stacked rectangles labeled bottom to top: "01 Context / weet je business", "02 Connections / bereikt je tools", "03 Capabilities / produceert artefacten", "04 Cadence / draait door zonder jou". Left-side elevation rail with markers. Arrow up the side. Bottom rectangle annotated "fundament", top one "het OS leeft".

2. **`drie-ms-kader.excalidraw`** — three circles or panels: Mindset, Methode, Machine. Each with one anchor phrase: Mindset → "de default-shift", Methode → "wat is het automatiseerbaar percentage", Machine → "tools en plumbing". Small arrows showing reinforcement, not strict order.

3. **`productiviteits-dip.excalidraw`** — line chart. Baseline horizontal. New approach starts, dips below baseline ("week 1-2: −20%"), crosses baseline back, rises sharply above ("week 4+: +50%"). Two dashed reference lines. Annotation: "hier geven mensen op".

4. **`mijn-aios-kaart.excalidraw`** — Thomas's personal AIOS map. Center node "Claude Code + aios/". Spokes out to: Streamz (ClickUp, GWS, Snowplow, dbt), KidsNovel (Supabase — labeled not-yet-wired), AI Web Atelier (lead pipeline, local-worker — labeled gap). Solid lines for wired, dashed for not-yet.

## 8. Skill specs

### `dutch-blog-from-source/SKILL.md`

Reads `brand/PERSONALITY.md` (resolved relative to the workspace root `aiwebatelier-spec/`; from the skill's home at `aios/.claude/skills/dutch-blog-from-source/` that is `../../../brand/PERSONALITY.md`).

Accepts:
- A source brief (transcript text, URL to fetch, or a framework summary).
- An angle choice (one of the kit's archetypes A/B/C/D/E, or the four-option scope set used in this design: conceptual primer / personal essay / comprehensive guide / series opener).
- Optional: specific personal anchor projects to weave in.

Produces a Dutch markdown file at `aiwebatelier-spec/blog/YYYY-MM-DD-<slug>.md` (workspace-rooted; from the skill's home that is `../../../blog/`). Diagrams generated alongside in `aiwebatelier-spec/blog/diagrams/`.

Steps:
1. Ingest source.
2. Confirm attribution requirements (open-with-credit / mid-post / footer).
3. Outline.
4. Draft.
5. Run the kit's pre-publish checklist translated to Dutch (section 6 above).
6. Output the markdown file.
7. Call `excalidraw-diagram` when a concept is genuinely visual.

### `excalidraw-diagram/SKILL.md`

Accepts a concept brief: what the diagram is, what the labeled nodes are, the relationship between them.

Emits a valid `.excalidraw` JSON file.

Includes a reference doc inside the skill folder (`reference.md`) with the Excalidraw JSON schema (element types, font handling, arrow binding, group IDs) so the skill doesn't re-research the format every invocation.

Style defaults: hand-drawn lines, sparse fills, monospaced labels.

## 9. Decisions captured during brainstorming

| Decision | Choice | Why |
|---|---|---|
| Post angle/length | Comprehensive guide ~4000w | Matches the source's depth without losing it to a primer. |
| Voice register | Hybrid: NerdLand + build-in-public | Lands warmest, matches annotated sample in kit section 12. |
| Diagram count | "Decide as I draft", target 3-5 | Landed on 4 in this design. |
| Output location | `blog/` in this repo | Portable, easy to pick up when `/blog` feature is built. |
| Skill shape | Two composable skills | Reusable beyond this post; `excalidraw-diagram` callable from other contexts. |
| Attribution | Open with credit, link in body | Sets honest expectations; avoids "is this Thomas's idea?" question. |
| Closer section | Cut | Invitation moves to last paragraph of Cadence section. |

## 10. Risks / things to watch during implementation

- **Voice drift in Dutch.** The English kit is well-internalized; the Dutch version is a translation of the rules, not a separately calibrated voice. First draft will need a close read for unintended Hollandse register, slipped Anglicisms, or banned-word creep.
- **Excalidraw JSON authoring.** The format is well-documented but finicky (`groupIds`, `boundElements`, `frameId`). The reference doc inside the skill is the mitigation.
- **Skill scope creep.** `dutch-blog-from-source` is broad. The MVP version handles the case at hand (this post); we can sharpen it after running it for two or three more posts and seeing what actually breaks.
- **Word budget.** 4000 words is comfortable for the comprehensive-guide angle; first draft will likely come in long. Pre-publish checklist already has a "could I shorten this by 20%" question — apply it.

## 11. Next step

After approval of this design: invoke `superpowers:writing-plans` to produce a detailed implementation plan (task breakdown, order of operations, verification gates).
