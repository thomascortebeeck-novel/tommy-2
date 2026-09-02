# Dutch Blog + Excalidraw Skill Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship one ~4000-word Dutch blog post on building an AI Operating System (adapting Nate Herk's Four Cs + Three Ms frameworks with attribution), four `.excalidraw` diagrams, and two reusable Claude Code skills (`excalidraw-diagram`, `dutch-blog-from-source`).

**Architecture:** Build the Excalidraw skill foundations first (reference doc + 4 example diagrams), then extract the skill from the examples. Then scaffold the blog post and draft it section by section. Last, extract the `dutch-blog-from-source` skill once we've actually written one. Do-first, extract-second mirrors the kit's own "build it, then turn it into a recipe" philosophy.

**Tech Stack:** Markdown + Excalidraw JSON (v2). Skills are Anthropic Claude Code skills (`.claude/skills/<name>/SKILL.md` with optional `reference.md` and supporting files). Blog post is Belgian-Dutch markdown with frontmatter.

**Workspace note:** `aiwebatelier-spec/` is NOT a git repo (per project README). `aiwebatelier-spec/aios/` IS a git repo. So:
- Skill files (under `aios/.claude/skills/`) → committed in the `aios/` repo.
- Blog post + diagrams (under `aiwebatelier-spec/blog/`) → NOT committed (workspace root is not a repo).
- Design doc + this plan (under `aiwebatelier-spec/docs/superpowers/`) → NOT committed.

Commit steps below apply ONLY to skill tasks.

**Reference docs:**
- Design: `docs/superpowers/specs/2026-06-01-dutch-blog-and-excalidraw-skill-design.md`
- Voice kit: `brand/PERSONALITY.md`
- Nate Herk's framework one-pagers: `~/Downloads/the-four-cs-of-an-aios.html`, `~/Downloads/the-3ms-framework.html` (the user shared these in conversation; their HTML carries the public framework structure but the post must contain original Dutch prose, not translation)
- Excalidraw JSON spec: <https://github.com/excalidraw/excalidraw/blob/master/dev-docs/docs/codebase/json-schema.mdx>

**Attribution & IP constraint (applies to every drafting task below):** The blog post is an adaptation with attribution. Open the post crediting Nate Herk for the framework names and link the original video. All Dutch prose must be original — no verbatim translation of the transcript, no minor-substitution of his phrasing. Discuss the framework concepts in Thomas's own analysis, anchored in Thomas's projects.

---

## Task 1: Folder tree setup

**Files:**
- Create: `aiwebatelier-spec/blog/` (directory)
- Create: `aiwebatelier-spec/blog/diagrams/` (directory)
- Create: `aiwebatelier-spec/aios/.claude/skills/excalidraw-diagram/` (directory)
- Create: `aiwebatelier-spec/aios/.claude/skills/dutch-blog-from-source/` (directory)

- [ ] **Step 1: Create the four directories**

```bash
mkdir -p "aiwebatelier-spec/blog/diagrams"
mkdir -p "aiwebatelier-spec/aios/.claude/skills/excalidraw-diagram"
mkdir -p "aiwebatelier-spec/aios/.claude/skills/dutch-blog-from-source"
```

- [ ] **Step 2: Verify**

```bash
ls aiwebatelier-spec/blog
ls aiwebatelier-spec/aios/.claude/skills
```

Expected: `diagrams/` under `blog/`; `audit/`, `dutch-blog-from-source/`, `excalidraw-diagram/`, `level-up/`, `onboard/` under `skills/`.

- [ ] **Step 3: No commit yet** (no files created, just empty dirs).

---

## Task 2: Excalidraw JSON reference doc

**Files:**
- Create: `aiwebatelier-spec/aios/.claude/skills/excalidraw-diagram/reference.md`

This doc captures everything an implementer needs to author valid Excalidraw v2 JSON without re-researching the spec each time. It's the skill's biggest leverage point.

- [ ] **Step 1: Write `reference.md` with the Excalidraw v2 schema cheatsheet**

Contents must cover:
- **File envelope** — `{ "type": "excalidraw", "version": 2, "source": "https://excalidraw.com", "elements": [...], "appState": {...}, "files": {} }`.
- **Common element fields** (every element has these) — `id` (random string), `type`, `x`, `y`, `width`, `height`, `angle` (default 0), `strokeColor` (`#1e1e1e` default), `backgroundColor` (`transparent` default), `fillStyle` (`solid` / `hachure` / `cross-hatch` / `zigzag`), `strokeWidth` (1 / 2 / 4), `strokeStyle` (`solid` / `dashed` / `dotted`), `roughness` (0 / 1 / 2; 1 for hand-drawn), `opacity` (0-100), `seed` (random int), `version` (1), `versionNonce` (random int), `isDeleted` (false), `groupIds` ([]), `frameId` (null), `boundElements` ([]), `updated` (1), `link` (null), `locked` (false).
- **Element type variants** — rectangle, ellipse, diamond, line, arrow, text, freedraw. For text: `text`, `fontSize` (16 / 20 / 28 / 36), `fontFamily` (1=hand-drawn, 2=normal, 3=code), `textAlign` (`left` / `center` / `right`), `verticalAlign` (`top` / `middle` / `bottom`), `containerId` (null or id of a binding shape), `originalText`, `lineHeight` (1.25). For arrow/line: `points` (array of `[x,y]` relative to element x/y), `lastCommittedPoint`, `startBinding`, `endBinding`, `startArrowhead` (null), `endArrowhead` (`arrow` for arrows).
- **Binding text to a shape** — set the shape's `boundElements` to `[{ "id": "<text-id>", "type": "text" }]`, set the text's `containerId` to the shape's id, give the text the shape's x/y/width/height, set its `textAlign: "center"` and `verticalAlign: "middle"`.
- **Style defaults for this project** — `strokeColor: "#1e1e1e"`, `fillStyle: "hachure"`, `strokeWidth: 2`, `roughness: 1`, `fontFamily: 1` (hand-drawn Cascadia), `fontSize: 20`.
- **appState block** — `{ "gridSize": 20, "viewBackgroundColor": "#ffffff" }` is the minimal viable set; everything else has sensible defaults.
- **Validation** — run `python -c "import json; json.load(open('FILE.excalidraw'))"` to confirm valid JSON. Open in <https://excalidraw.com> to visually verify.

- [ ] **Step 2: Verify the file is valid markdown and contains all sections above**

```bash
grep -c "^##" aiwebatelier-spec/aios/.claude/skills/excalidraw-diagram/reference.md
```

Expected: at least 6 (one heading per major section).

- [ ] **Step 3: Commit (inside aios repo)**

```bash
cd aiwebatelier-spec/aios
git add .claude/skills/excalidraw-diagram/reference.md
git commit -m "skills: add excalidraw-diagram reference doc"
```

---

## Task 3: Diagram 1 — `four-cs-toren.excalidraw`

**Files:**
- Create: `aiwebatelier-spec/blog/diagrams/four-cs-toren.excalidraw`

**Content:** Four stacked rectangles (bottom = wide foundation, top = same width), each labeled with the C number and Dutch tag. Left-side elevation rail. Bottom-to-top order:

1. `01 Context — weet je business` (bottom; `fillStyle: hachure`, light fill)
2. `02 Connections — bereikt je tools`
3. `03 Capabilities — produceert artefacten`
4. `04 Cadence — draait door zonder jou` (top; emphasize with thicker `strokeWidth: 4`)

Plus:
- Vertical arrow on the right (`type: arrow`, points from bottom rectangle to top) labeled "klimmen".
- Small annotation under floor 1: `fundament`.
- Small annotation above floor 4: `het OS leeft`.

- [ ] **Step 1: Author the JSON**

Using the reference doc in `aios/.claude/skills/excalidraw-diagram/reference.md`, write 4 rectangle elements + 4 bound text elements + 1 arrow element + 2 standalone text elements (annotations). Total ~11 elements. Layout: 400px wide rectangles, 80px tall each, stacked at x=200 with y=400, 320, 240, 160. Arrow at x=650, points from (0,240) to (0,0). Annotations at x=200,y=500 ("fundament") and x=200,y=100 ("het OS leeft").

- [ ] **Step 2: Validate JSON**

```bash
python -c "import json; d=json.load(open('aiwebatelier-spec/blog/diagrams/four-cs-toren.excalidraw')); print(len(d['elements']), 'elements')"
```

Expected: prints `11 elements` (or your final count) without raising.

- [ ] **Step 3: Visual check**

Open the file in <https://excalidraw.com> (drag-drop) or via the VS Code Excalidraw extension. Confirm: four stacked rectangles, labels readable, arrow on the right, annotations visible.

- [ ] **Step 4: No commit** (blog/ is not in a git repo).

---

## Task 4: Diagram 2 — `drie-ms-kader.excalidraw`

**Files:**
- Create: `aiwebatelier-spec/blog/diagrams/drie-ms-kader.excalidraw`

**Content:** Three panels (rectangles with rounded effect via `roughness: 2`) arranged horizontally. Each panel:

1. `Mindset` with anchor phrase: `de default-shift — hoe kan AI dit doen?`
2. `Methode` with anchor phrase: `wat is het automatiseerbaar percentage?`
3. `Machine` with anchor phrase: `tools, plumbing, skills`

Two curved arrows between them (Mindset ↔ Methode, Methode ↔ Machine) — they reinforce each other, no strict left-to-right hierarchy. Top label: `De Drie M's`.

- [ ] **Step 1: Author the JSON**

3 rectangle elements (300x180px, side by side at x=100/450/800, y=200) + 3 bound text labels (the M name, fontSize 28) + 3 bound text body lines (the anchor phrase, fontSize 16) + 2 arrows (curved via 3 points) + 1 standalone title text. ~12 elements.

- [ ] **Step 2: Validate JSON**

```bash
python -c "import json; d=json.load(open('aiwebatelier-spec/blog/diagrams/drie-ms-kader.excalidraw')); print(len(d['elements']), 'elements')"
```

- [ ] **Step 3: Visual check** in excalidraw.com.

- [ ] **Step 4: No commit.**

---

## Task 5: Diagram 3 — `productiviteits-dip.excalidraw`

**Files:**
- Create: `aiwebatelier-spec/blog/diagrams/productiviteits-dip.excalidraw`

**Content:** A line chart. Horizontal baseline (a `line` element across the canvas). One `line` element drawn with multiple points showing the trajectory: starts at baseline → dips below ("−20%") → crosses back through baseline → rises above to "+50%". Two dashed reference lines (baseline + projected linear). Annotations: `−20% (week 1-2)`, `+50% (week 4+)`, `hier geven mensen op` with a small arrow pointing to the dip's bottom.

- [ ] **Step 1: Author the JSON**

The trajectory is one `line` element (or `freedraw` for a more organic curve) with 6-8 points: `[0,0], [120,40], [220,80], [320,40], [420,-20], [520,-80], [620,-120]` (negative y = up in Excalidraw's coordinate system; verify when you author). Two dashed `line` elements for reference. 3 text annotations. 1 arrow from "hier geven mensen op" text to the dip bottom. ~7 elements.

- [ ] **Step 2: Validate JSON**

```bash
python -c "import json; d=json.load(open('aiwebatelier-spec/blog/diagrams/productiviteits-dip.excalidraw')); print(len(d['elements']), 'elements')"
```

- [ ] **Step 3: Visual check** in excalidraw.com — line trajectory matches the dip-then-climb pattern.

- [ ] **Step 4: No commit.**

---

## Task 6: Diagram 4 — `mijn-aios-kaart.excalidraw`

**Files:**
- Create: `aiwebatelier-spec/blog/diagrams/mijn-aios-kaart.excalidraw`

**Content:** Hub-and-spoke. Center node: ellipse labeled `Claude Code + aios/`. Three outer node clusters:

1. **Streamz** (top): ClickUp, GWS, Snowplow, dbt — connected by solid lines.
2. **KidsNovel** (bottom-left): Supabase — connected by DASHED line, labeled `nog niet aangesloten`.
3. **AI Web Atelier** (bottom-right): Lead pipeline, local-worker — both DASHED, labeled `gap`.

Each cluster has a parent label rectangle grouping its child nodes.

- [ ] **Step 1: Author the JSON**

1 center ellipse + 1 bound center text + 3 cluster header rectangles + ~7 child node rectangles + bound texts + ~10 lines (solid for Streamz spokes, dashed via `strokeStyle: "dashed"` for KidsNovel and AI Web Atelier spokes) + 2 "gap" annotation texts. ~25-30 elements total.

- [ ] **Step 2: Validate JSON**

```bash
python -c "import json; d=json.load(open('aiwebatelier-spec/blog/diagrams/mijn-aios-kaart.excalidraw')); print(len(d['elements']), 'elements')"
```

- [ ] **Step 3: Visual check** in excalidraw.com — hub readable, solid vs dashed distinction visible.

- [ ] **Step 4: No commit.**

---

## Task 7: `excalidraw-diagram` SKILL.md

**Files:**
- Create: `aiwebatelier-spec/aios/.claude/skills/excalidraw-diagram/SKILL.md`

Now that we have 4 worked examples and the reference doc, extract the skill.

- [ ] **Step 1: Author SKILL.md**

YAML frontmatter:

```yaml
---
name: excalidraw-diagram
description: Generate valid Excalidraw v2 JSON (.excalidraw) files from a concept brief. Use when the user asks for a diagram, flowchart, framework visual, or any conceptual sketch to embed in a blog post, slide, or doc.
---
```

Body sections:

1. **What this skill does** — one paragraph. Takes a concept brief (what's the diagram, what are the nodes, what's the relationship), emits a valid `.excalidraw` file at a path the caller specifies.
2. **When NOT to use** — for charts with real data (use a real charting tool), for screenshots/photo edits, for non-diagrammatic visuals.
3. **Inputs** — concept (one sentence), nodes (labeled list), relationships (list of source→target with optional labels), style hints (default `roughness: 1`, hand-drawn font).
4. **Steps** —
   1. Read `reference.md` (in the same folder) for the JSON schema.
   2. Sketch the layout in comments (positions, sizes) before authoring.
   3. Compose elements: shapes first, then their bound text, then arrows/lines, then standalone annotations.
   4. Validate the JSON: `python -c "import json; json.load(open('FILE.excalidraw'))"`.
   5. Ask the caller to visual-check in excalidraw.com once before declaring done.
5. **Style defaults** — link to the "Style defaults for this project" section of `reference.md`.
6. **Examples** — point to the four diagrams under `aiwebatelier-spec/blog/diagrams/` as reference (Four Cs tower, Three Ms panels, productivity dip line chart, hub-and-spoke map).

- [ ] **Step 2: Verify**

```bash
head -5 aiwebatelier-spec/aios/.claude/skills/excalidraw-diagram/SKILL.md
```

Expected: `---` then frontmatter with `name:` and `description:`.

- [ ] **Step 3: Commit (inside aios repo)**

```bash
cd aiwebatelier-spec/aios
git add .claude/skills/excalidraw-diagram/SKILL.md
git commit -m "skills: add excalidraw-diagram skill"
```

---

## Task 8: Blog post scaffold + frontmatter

**Files:**
- Create: `aiwebatelier-spec/blog/2026-06-01-een-eigen-ai-besturingssysteem-bouwen.md`

- [ ] **Step 1: Write frontmatter + section skeleton**

```markdown
---
title: Een eigen AI-besturingssysteem bouwen
slug: een-eigen-ai-besturingssysteem-bouwen
date: 2026-06-01
language: nl-BE
author: Thomas Cortebeeck
source_credit:
  name: Nate Herk
  framework: "The Four Cs of an AI OS™ & The Three Ms of AI™"
  url: https://youtu.be/bCljOfCH8Ms
diagrams:
  - ./diagrams/four-cs-toren.excalidraw
  - ./diagrams/drie-ms-kader.excalidraw
  - ./diagrams/productiviteits-dip.excalidraw
  - ./diagrams/mijn-aios-kaart.excalidraw
estimated_words: 4000
---

# Een eigen AI-besturingssysteem bouwen

<!-- Opener — ~250w -->

## De Drie M's, kort uitgelegd

<!-- ~450w; diagram: drie-ms-kader.excalidraw introduced later in Verdieping 3 -->

## De Vier C's, met de toren

<!-- ~800w; diagram: four-cs-toren.excalidraw -->

## De productiviteits-dip op weg van C1 naar C4

<!-- ~300w; diagram: productiviteits-dip.excalidraw -->

## Verdieping 1 + 2 — Context en Connections, wat ik tot nu toe heb

<!-- ~1000w; diagram: mijn-aios-kaart.excalidraw -->

## Verdieping 3 — Capabilities als kleine recepten

<!-- ~650w; diagram: drie-ms-kader.excalidraw reintroduced here -->

## Verdieping 4 — Cadence, of waarom je laptop dichtgaan een feature is

<!-- ~550w; closes with invitation woven into last paragraph -->
```

- [ ] **Step 2: Verify**

```bash
head -20 aiwebatelier-spec/blog/2026-06-01-een-eigen-ai-besturingssysteem-bouwen.md
```

Expected: frontmatter intact, 7 section headers as comments to fill in.

- [ ] **Step 3: No commit.**

---

## Task 9: Draft section — Opener + De Drie M's (~700w combined)

**Files:**
- Modify: `aiwebatelier-spec/blog/2026-06-01-een-eigen-ai-besturingssysteem-bouwen.md`

**Constraints applying to this and every drafting task:**
- All Dutch prose is original. No translation or minor-substitution of Nate Herk's transcript.
- Voice rules: see design doc section 6 (no em/en-dashes, no Oxford comma, no commas after en/maar/dus, Belgian Dutch register, banned-word list).
- Voice register: Hybrid NerdLand + build-in-public (matches kit annotated sample).
- One concrete project name (Streamz, KidsNovel, AI Web Atelier) per ~400w minimum.

- [ ] **Step 1: Read voice kit**

```bash
cat aiwebatelier-spec/brand/PERSONALITY.md
```

Expected: voice rules absorbed before drafting. Specifically: punctuation rules (section 4), banned words list, sample voice (section 11), annotated example (section 12).

- [ ] **Step 2: Draft the opener (~250w)**

Replace the `<!-- Opener — ~250w -->` block with prose that:
- First or second sentence names Nate Herk and links the original video.
- Names the framework (Vier C's, Drie M's) as his with the ™ markers.
- Sets your framing: AI als de laag boven je werk, niet ernaast. (Original phrasing — do NOT lift Nate's "operating system layer" exposition; this is your own angle.)
- Mentions Streamz + at least one side project (KidsNovel or AI Web Atelier) to anchor build-in-public credibility.
- Ends with a short pivot sentence into the framework.

Verify: paragraph count 2-3, word count 220-280, project names present, link present.

- [ ] **Step 3: Draft "De Drie M's" section (~450w)**

Replace the `<!-- ~450w -->` block. Cover Mindset / Methode / Machine in 2-3 sentences each. For each M, give one anchor:
- Mindset → "de default-shift" — when a task looks boring, ask first how AI does 30% of it (NOT "100%", that's the point Nate makes). Add a sentence on your own moment of this shift (a Streamz-specific or KidsNovel-specific example you actually lived).
- Methode → "wat is het automatiseerbaar percentage" — every task has a leverage percentage, including the boring 0% ones. Anchor with one concrete task from your week.
- Machine → "tools, plumbing, skills" — the actual technical layer. One sentence on what your machine currently is (Claude Code + the `aios/` repo).

Close with one short pivot sentence: the Drie M's give you the lens; the Vier C's give you the architecture.

Verify: word count 420-480, three sub-themes each with anchor + personal moment, pivot sentence at end.

- [ ] **Step 4: Read back against Dutch pre-publish checklist**

Check the combined ~700w block against the rules from the design doc section 6:
- No em-dashes, en-dashes, or hyphens-as-pause anywhere.
- No Oxford comma.
- No comma after "en", "maar", "dus".
- No banned words (game-changer, 10x, doorbraak, revolutionair, etc.).
- At least one specific project named.
- One concrete takeaway possible for the reader.
- No dashes-as-pause? Convert any to commas/colons/new sentences.

Fix any failures inline.

- [ ] **Step 5: No commit.**

---

## Task 10: Draft section — De Vier C's met de toren (~800w)

**Files:**
- Modify: `aiwebatelier-spec/blog/2026-06-01-een-eigen-ai-besturingssysteem-bouwen.md`

- [ ] **Step 1: Author the section**

Replace the `<!-- ~800w; diagram: four-cs-toren.excalidraw -->` block. The section must:
- Open by introducing the tower metaphor (vier verdiepingen, elk staat op de C eronder).
- Reference the diagram explicitly: `![De Vier C's als toren](./diagrams/four-cs-toren.excalidraw)`.
- For each C in order:
  1. **Context** — wat het OS weet over jou. The "is dit op zijn plaats?"-test (Nate calls it the binary in-place test; rephrase in your own Dutch: bv. "stel een verse Claude-sessie de vraag wat je business doet — kan ze antwoorden zonder browsen of paste?"). Original prose only.
  2. **Connections** — welke data het bereikt. Test: "wat staat morgen op mijn agenda?" — komt het antwoord uit live data zonder dat je hoeft te plakken?
  3. **Capabilities** — wat het kan produceren. Test: één korte zin start een meerstapsworkflow; eruit komt een echt artefact (een doc, een mail, een brief).
  4. **Cadence** — wanneer het zelf draait. Test: laptop dicht, iets gebeurt, een bericht/brief landt zonder dat jij erbij was.
- Each C in ~180-200w. Each with the test in your own Dutch phrasing.
- End the section with one sentence reinforcing the stack property: zonder C1 valt C2; zonder C2 valt C3; zonder C3 valt C4.

Constraint reminder: Nate's HTML one-pager uses specific English phrasings ("knows your business", "reaches your stuff", "knows how to do the work", "runs without being asked"). Do NOT translate those phrases. Write fresh Dutch.

- [ ] **Step 2: Read back against checklist**

Same rules as Task 9 Step 4. Plus: each C named, the binary test present in original Dutch, the diagram reference inline.

- [ ] **Step 3: Word count check**

```bash
wc -w aiwebatelier-spec/blog/2026-06-01-een-eigen-ai-besturingssysteem-bouwen.md
```

Cumulative running total should be ~1500w after Tasks 9+10. Note the number.

- [ ] **Step 4: No commit.**

---

## Task 11: Draft section — De productiviteits-dip (~300w)

**Files:**
- Modify: `aiwebatelier-spec/blog/2026-06-01-een-eigen-ai-besturingssysteem-bouwen.md`

- [ ] **Step 1: Author the section**

Replace the dip block. The section:
- Frames the dip explicitly as the cost of climbing C1 → C4 (not as a generic "learning curve").
- Embeds the diagram: `![Productiviteits-dip op weg van C1 naar C4](./diagrams/productiviteits-dip.excalidraw)`.
- One concrete personal anchor: the moment your own productivity dipped when you switched away from n8n-style automations toward Claude Code-first workflows (or another honest dip moment from your work). Name what specifically slowed down.
- Names the trap honestly: dag drie voelt traag, dag zeven voelt nog tragger, en dat is exact het punt waarop de meeste mensen terugkeren naar het oude.
- Ends with the inversion (kit's pattern): "de dip is geen bug, het is het bewijs dat je iets nieuws aan het leren bent."

Length: 280-320w.

- [ ] **Step 2: Read back against checklist + word count check.**

- [ ] **Step 3: No commit.**

---

## Task 12: Draft section — Verdieping 1 + 2 (Context + Connections, ~1000w)

**Files:**
- Modify: `aiwebatelier-spec/blog/2026-06-01-een-eigen-ai-besturingssysteem-bouwen.md`

This is the personal anchor block. Heaviest section. Most warmth.

- [ ] **Step 1: Inventory what's actually wired in your `aios/`**

```bash
cat aiwebatelier-spec/aios/connections.md
cat aiwebatelier-spec/aios/CLAUDE.md
ls aiwebatelier-spec/aios/.claude/skills
```

You need to draft from what's true, not what sounds good. Note: ClickUp + GWS are wired (per memory and connections.md). Stripe, KidsNovel Supabase, AI Web Atelier worker are not.

- [ ] **Step 2: Author the section**

Replace the Verdieping 1+2 block. Structure:

1. **Opening (~150w)** — make the C1+C2 framing explicit. Eén alinea over wat Context concreet is in jouw OS: het brand kit, de about-business/about-me/priorities docs, de decisions log. Wat Connections concreet is: ClickUp en GWS, niets meer (yet).
2. **De diagram (~200w)** — embed `![Mijn AIOS-kaart](./diagrams/mijn-aios-kaart.excalidraw)`. Walk the reader through wat de stippellijnen betekenen: dat zijn de gaten. Stripe ontbreekt. KidsNovel Supabase ontbreekt. De AI Web Atelier `local-worker` is wel gebouwd maar nog niet vastgeklikt aan het OS.
3. **Context-block — Streamz (~300w)** — Eén concreet moment waarin context het verschil maakte: bv. een vraag van een collega waar jouw assistent sneller een antwoord vond uit ClickUp + Drive dan dat jijzelf het had teruggevonden. Specifiek. Welk soort document, welke verwarring, hoeveel sneller.
4. **Connections-block — KidsNovel + AI Web Atelier (~300w)** — Eén concrete pijn die zou verdwijnen als KidsNovel Supabase en de AI Web Atelier lead pipeline wél aangesloten waren. Bv. wat je nu handmatig kopieert tussen tabs. Wat je AIOS dan zou kunnen beantwoorden zonder paste.
5. **Korte sluiter (~50w)** — eerlijk over welke C nu het zwakste is voor jou.

Length: 950-1050w.

- [ ] **Step 3: Read back against checklist + word count + C1/C2 named in section.**

- [ ] **Step 4: No commit.**

---

## Task 13: Draft section — Verdieping 3 (Capabilities, ~650w)

**Files:**
- Modify: `aiwebatelier-spec/blog/2026-06-01-een-eigen-ai-besturingssysteem-bouwen.md`

- [ ] **Step 1: Author the section**

Replace the Verdieping 3 block. Structure:

1. **Opening (~80w)** — C3 anchor explicit. Capabilities = wat het OS produceert. Skills zijn de manier waarop je dat predictably krijgt.
2. **Skill = klein recept (~150w)** — definiër een skill in jouw eigen woorden, eerlijk. Niet als "magie", maar als een markdown-file met stappen die je AI elke keer uitvoert. Embed `![De Drie M's als kader voor skills](./diagrams/drie-ms-kader.excalidraw)` met een zin uitleg waarom de M's hier terugkomen (Mindset = beslissen wat het waard is, Methode = hoe je het opdeelt, Machine = waar de skill landt).
3. **Wat ik heb (~200w)** — `onboard`, `audit`, `level-up` uit de AIS-OS-kit van Nate. Korte, eerlijke beschrijving van wat elk doet in jouw context. Welke je echt gebruikt en welke je nog moet aanzetten.
4. **Wat ik wil schrijven (~200w)** — drie concrete skills die je nodig hebt voor AI Web Atelier: Belgian KvK-lookup (KBO-data per BTW-nummer), Dutch cold-email tone-check (loopt door PERSONALITY.md), lead enrichment (Instagram + LinkedIn discovery per lead). Eén zin per skill over wat hij doet, eén zin over wat er nu nog manueel is.
5. **Korte sluiter (~20w)** — boring is beautiful: de meeste skills zijn deterministische workflows, geen agents.

Length: 620-680w.

- [ ] **Step 2: Read back + word count + C3 named.**

- [ ] **Step 3: No commit.**

---

## Task 14: Draft section — Verdieping 4 (Cadence + invitation close, ~550w)

**Files:**
- Modify: `aiwebatelier-spec/blog/2026-06-01-een-eigen-ai-besturingssysteem-bouwen.md`

- [ ] **Step 1: Author the section**

Replace the Verdieping 4 block. Structure:

1. **Opening (~80w)** — C4 anchor explicit. Cadence = wanneer het OS zelf draait, terwijl jouw laptop dicht is.
2. **Wat cadence concreet is (~150w)** — kort: scheduled tasks, loops, een trigger op een webhook. Niet diep technisch; je legt het concept uit.
3. **Mijn dichtste ding (~200w)** — de `local-worker` uit AI Web Atelier. Eerlijk: het is een worker die draait op een schedule en leads enriched terwijl ik slaap. Het is mijn enige echte cadence vandaag. Maar het is niet aangesloten aan mijn OS; het werkt in zijn eigen silo. Wat je nog moet doen om dat te overbruggen.
4. **De grens die ik nog niet over ben (~100w)** — eerlijk: de meeste van mijn AIOS draait nog steeds alleen als ik erbij ben. C4 is het verste weg voor mij. Geen sales pitch; gewoon waar je staat.
5. **Invitation close (~20w, woven in)** — laatste zin of twee zijn een echte vraag of uitnodiging, niet een CTA. Bv. "Als je zelf aan een AIOS bouwt en C4 al hebt aangeraakt — laat het me weten, ik ben oprecht benieuwd waar je begon."

Length: 520-580w. NO separate header for the invitation; it's the last line of the Cadence section.

- [ ] **Step 2: Read back + word count + C4 named + invitation present + no CTA.**

- [ ] **Step 3: No commit.**

---

## Task 15: Full pre-publish checklist pass

**Files:**
- Modify: `aiwebatelier-spec/blog/2026-06-01-een-eigen-ai-besturingssysteem-bouwen.md`

- [ ] **Step 1: Total word count**

```bash
wc -w aiwebatelier-spec/blog/2026-06-01-een-eigen-ai-besturingssysteem-bouwen.md
```

Expected: 3800-4200 words (frontmatter and section comments will inflate slightly; subtract ~50w for those).

- [ ] **Step 2: Punctuation scan**

```bash
grep -nE "—|–" aiwebatelier-spec/blog/2026-06-01-een-eigen-ai-besturingssysteem-bouwen.md
```

Expected: zero matches (no em or en dashes). If any appear, convert to comma, colon, or new sentence.

```bash
grep -nE "[a-z], en " aiwebatelier-spec/blog/2026-06-01-een-eigen-ai-besturingssysteem-bouwen.md
```

Expected: zero matches (no Oxford comma).

```bash
grep -nE "(en|maar|dus),\\s" aiwebatelier-spec/blog/2026-06-01-een-eigen-ai-besturingssysteem-bouwen.md
```

Expected: zero matches (no comma immediately after en/maar/dus).

- [ ] **Step 3: Banned-word scan**

```bash
grep -niE "(game.?changer|10x|mind.?blowing|thought.?leader|supercharge|doorbraak|revolutionair|alles veranderen|het geheim|weinig mensen weten)" aiwebatelier-spec/blog/2026-06-01-een-eigen-ai-besturingssysteem-bouwen.md
```

Expected: zero matches. If any appear, rewrite.

- [ ] **Step 4: Project-name density**

```bash
grep -ciE "(Streamz|KidsNovel|AI Web Atelier)" aiwebatelier-spec/blog/2026-06-01-een-eigen-ai-besturingssysteem-bouwen.md
```

Expected: at least 10 mentions across ~4000 words (target: one per ~400w).

- [ ] **Step 5: Attribution check**

```bash
grep -iE "(Nate Herk|youtu)" aiwebatelier-spec/blog/2026-06-01-een-eigen-ai-besturingssysteem-bouwen.md
```

Expected: at least 2 hits in the opener (name + link).

- [ ] **Step 6: 20% cut check**

Re-read the post end-to-end. Apply the kit's "could I shorten this by 20%" rule honestly. Cut any sentence that doesn't earn its place. Aim to land at 3600-4000 words after this pass.

- [ ] **Step 7: No commit.**

---

## Task 16: `dutch-blog-from-source` SKILL.md

**Files:**
- Create: `aiwebatelier-spec/aios/.claude/skills/dutch-blog-from-source/SKILL.md`

Now that we've actually written one in Dutch, extract the skill from the process.

- [ ] **Step 1: Author SKILL.md**

YAML frontmatter:

```yaml
---
name: dutch-blog-from-source
description: Adapt source material (video transcript, article, framework) into an original Dutch blog post in Thomas's voice using brand/PERSONALITY.md. Use when the user asks for a Dutch blog post, a Dutch adaptation of external content, or build-in-public content for AI Web Atelier.
---
```

Body sections:

1. **What this skill does** — Takes source material + an angle choice, produces an original Dutch blog post adapted (not translated) with attribution, lands the file under `aiwebatelier-spec/blog/`.
2. **When NOT to use** — for English LinkedIn posts (use the kit directly), for verbatim translations (illegal here; this skill enforces adaptation), for technical docs without voice constraints.
3. **Required reading before drafting** — `brand/PERSONALITY.md` (the voice kit) must be read. Path from skill home: `../../../brand/PERSONALITY.md`.
4. **Inputs** —
   - Source brief: transcript text, URL, or framework summary.
   - Angle: one of `conceptual-primer` / `personal-essay` / `comprehensive-guide` / `series-opener`, or one of the kit's archetypes A/B/C/D/E.
   - Attribution mode: `open-with-credit` (default) / `mid-post` / `footer`.
   - Optional: personal anchor projects to weave in (default: Streamz, KidsNovel, AI Web Atelier).
5. **Steps** —
   1. Read `../../../brand/PERSONALITY.md` (full).
   2. Confirm attribution requirements with the caller.
   3. Outline the post: section list, word budget per section, diagram placements.
   4. Draft section by section, never lifting source phrasing.
   5. Embed Excalidraw diagrams via the `excalidraw-diagram` skill (call it with concept briefs).
   6. Apply Dutch pre-publish checklist (see Dutch voice rules below) and the kit's section-10 checklist translated.
   7. Cut 20% if needed.
   8. Write the file at `aiwebatelier-spec/blog/YYYY-MM-DD-<slug>.md` with frontmatter.
6. **Dutch voice rules** — inline copy of the design doc's section 6 (no em-dashes, no Oxford comma, no commas after en/maar/dus, Belgian register, banned words, anglicism rules, project density). Keep this inline so the skill is self-contained; the kit's full English version stays at `brand/PERSONALITY.md`.
7. **Frontmatter pattern** — show the exact YAML from Task 8 as the template.
8. **Composability** — calls `excalidraw-diagram` for visuals. Does NOT call any other skill. Standalone otherwise.

- [ ] **Step 2: Verify**

```bash
head -5 aiwebatelier-spec/aios/.claude/skills/dutch-blog-from-source/SKILL.md
```

Expected: `---` then frontmatter with `name:` and `description:`.

- [ ] **Step 3: Commit (inside aios repo)**

```bash
cd aiwebatelier-spec/aios
git add .claude/skills/dutch-blog-from-source/SKILL.md
git commit -m "skills: add dutch-blog-from-source skill"
```

---

## Self-review (run after the plan is drafted, before execution)

**Spec coverage check:**
- Deliverable 1 (blog post) → Tasks 8-15. ✓
- Deliverable 2 (four-cs-toren) → Task 3. ✓
- Deliverable 3 (drie-ms-kader) → Task 4. ✓
- Deliverable 4 (productiviteits-dip) → Task 5. ✓
- Deliverable 5 (mijn-aios-kaart) → Task 6. ✓
- Deliverable 6 (dutch-blog-from-source skill) → Task 16. ✓
- Deliverable 7 (excalidraw-diagram skill) → Tasks 2 + 7. ✓
- Voice rules (Dutch) → Task 9 Step 4, Task 15 Steps 2-3, Task 16 section 6. ✓
- Attribution / IP rules → header constraint + Task 9 Step 2 + Task 15 Step 5. ✓
- Out-of-scope items (no `/blog` route, no admin UI, no branding) → none of the tasks touch the website app. ✓

**Placeholder scan:** Each task has actual content (file paths, expected counts, shell commands, exact text for verification). No "TBD" or "implement later". ✓

**Type / path consistency:** Skill paths (`aios/.claude/skills/<name>/SKILL.md` and `reference.md`) match across Tasks 2, 7, 16. Blog post path matches across Tasks 8-15. Diagram paths match between Tasks 3-6 and Task 8 frontmatter. ✓

Plan is ready for execution.

---

## Execution handoff

After this plan is approved, choose:

**1. Subagent-Driven (recommended)** — dispatch a fresh subagent per task, review between tasks. Best for the blog drafting tasks (9-14) where context size of each section matters and a fresh agent per section keeps voice focused. Adds review checkpoints between tasks for catching voice drift early.

**2. Inline Execution** — execute tasks in this session using `executing-plans`. Faster wall-clock; risks voice drift across long drafting sessions.
