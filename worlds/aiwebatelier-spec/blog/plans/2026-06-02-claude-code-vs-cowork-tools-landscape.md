---
title: Plan — Claude Code vs Cowork + AI dev/chat/cowork landscape (NL blog post)
slug: claude-code-vs-cowork-tools-landscape
date: 2026-06-02
language: en (plan) / nl-BE (target post)
author: Thomas Cortebeeck
status: draft-plan
---

# Plan: first blog post — Claude Code vs Cowork + the four-player landscape

This plan turns the 12:23/12:31 chat conversation into a Dutch blog post for `blog/` that lives in Thomas's voice (`brand/PERSONALITY.md`), opens with a clear reframe, and uses Nate Herk as the external research anchor. Drafting is done via the `dutch-blog-from-source` skill, with the `excalidraw-diagram` skill called inline for visuals.

## 1. Goal of the post

One reader-takeaway: **"Models are the intelligence, surfaces are the harness. Claude Code and Claude Cowork are two surfaces of the same agent idea — one for code, one for knowledge work — and every player (Anthropic, OpenAI, Microsoft, Google, Cursor) is racing across the same three lanes: chat, cowork, dev."**

Secondary takeaways:
- For Belgian Streamz colleagues already on Copilot: what they actually have vs what costs extra (M365 Copilot Chat = free, M365 Copilot full = paid add-on).
- For Thomas's AI Web Atelier ICP: how to pick a surface without getting locked into one model.

## 2. Audience and register

- **Primary:** Streamz colleagues (most on Copilot) and Belgian SMB operators wondering whether to add Cursor / Claude Code / Cowork on top.
- **Secondary:** the AI Web Atelier readership — technical operators choosing tools for side projects.
- **Register:** Belgian Dutch (`nl-BE`), conversational, build-in-public flavored. Pull voice from `brand/PERSONALITY.md` sections 4, 10, 11, 12. Belgian Dutch over Hollands per the skill's section 6.

## 3. Source brief and attribution

- **External anchor:** Nate Herk
  - Home: https://www.nateherk.com/
  - YouTube AI Community (referenced inside the AIOS as the 3Ms author — already cited in `aios/CLAUDE.md` and trademarked there)
  - The 3Ms framework (Mindset, Method, Machine) is the conceptual lens for how we judge each surface
- **Attribution mode:** `open-with-credit` (default). First paragraph names Nate Herk and links `nateherk.com`. Trademark line `*The Three Ms of AI™ is a trademark of Nate Herk. © 2026 Nate Herk.*` repeated at footer per existing `aios/CLAUDE.md` precedent.

### 3.1 Research checklist (must do BEFORE drafting)

Capture Nate's stated opinion on each comparison axis. Look for direct quotes, not paraphrase.

- [ ] Nate's take on **Claude Code** as a dev surface (positioning, when he picks it, complaints).
- [ ] Nate's take on **Claude Cowork / desktop agent** for knowledge work.
- [ ] Nate's take on **Cursor vs Copilot** as dev surfaces — which model he routes through Cursor.
- [ ] Nate's take on **ChatGPT Agent / Operator** as a Cowork peer.
- [ ] Nate's take on **Gemini 3 / Antigravity / Jules** — especially the June 18 2026 Gemini CLI retirement.
- [ ] Nate's take on **agent vs chat** distinction in general (this is where the 3Ms framework's "Machine" lens comes in).
- [ ] One contrarian Nate take we can quote and either agree or politely disagree with (creates real opinion in the post, not just a roundup).

Source capture goes into a scratch doc, not into main context, to keep tokens lean. Use `mcp__plugin_context-mode_context-mode__ctx_fetch_and_index` for nateherk.com pages and any specific videos he has on these comparisons.

## 4. Brand personalization checklist

Pulled from `brand/PERSONALITY.md`:

- [ ] First-person, conversational, Belgian Dutch.
- [ ] At least one concrete anchor per ~400 words to **Streamz**, **KidsNovel**, or **AI Web Atelier**.
- [ ] Streamz Copilot angle is the **local hook** — many colleagues are on Copilot, the bundling nuance lands harder for them than any generic comparison would.
- [ ] KidsNovel angle: which surface Thomas actually uses for the Astro site and the storybook pipeline (be honest — Claude Code).
- [ ] AI Web Atelier angle: which surface he recommends to non-developer clients (Cowork or ChatGPT Agent, not Claude Code).
- [ ] No em-dashes in body prose, no Oxford commas, no commas after `en` / `maar` / `dus`.
- [ ] Banned-words grep at the end (`doorbraak`, `revolutionair`, `game-changer`, etc.).
- [ ] Endings stay invitations, not CTAs. Likely close: a real question to the Streamz crew on which surface they actually reach for.

## 5. Post structure and word budget

Target: **comprehensive-guide** archetype from the skill = ~4000 words. Adjust to ~2500 if Thomas wants tighter.

| # | H2 (Dutch) | Word budget | Notes |
|---|---|---|---|
| Hook | "Wat is het verschil tussen Claude Code en Claude Cowork?" | 200 | Open with the literal question a Streamz colleague asked. Name Nate Herk and link in opening paragraph. |
| 1 | "Modellen versus oppervlakken — de echte reframe" | 450 | The model-vs-surface idea. Diagram 1 here. |
| 2 | "Claude Code versus Claude Cowork — als de uitkomst code is, gebruik Code" | 500 | Anchor in KidsNovel + AI Web Atelier (Code) and Streamz training materials (Cowork). |
| 3 | "Tabel 1 — Gewone chat" | 350 | Table: Anthropic / OpenAI / Microsoft / Google / Cursor on standalone chat. |
| 4 | "Tabel 2 — Cowork en kenniswerk" | 500 | Table + the M365 bundling nuance (free Copilot Chat vs paid Copilot full). This is the section that earns the post for the Streamz crowd. |
| 5 | "Tabel 3 — Development" | 600 | Claude Code, Codex, Copilot, Antigravity/Jules, Cursor. Include the June 18 2026 Gemini CLI retirement. |
| 6 | "Wat Nate Herk hierover zegt" | 400 | The contrarian-quote section. One Nate take we agree with, one we push back on. |
| 7 | "Wat ik zelf gebruik — eerlijk overzicht" | 400 | Build-in-public: which surface for which project today, where I switch, what frustrates me. |
| 8 | "Wat dit betekent voor jouw stack" | 300 | One-paragraph guidance per persona (Copilot-locked enterprise dev, solo founder, non-dev knowledge worker). |
| Close | Open question | 100 | Real question. Likely: which surface the reader actually reaches for first thing in the morning. |

Caveat paragraph somewhere in section 5 or 6: **"Deze featurelijsten verschuiven maandelijks. Lees dit als de stand van juni 2026, niet als een vaste waarheid."**

## 6. Diagrams (call `excalidraw-diagram` skill)

1. **`./diagrams/modellen-vs-oppervlakken.excalidraw`** — two-layer diagram. Bottom row: model boxes (Claude, GPT, Gemini). Top row: surface boxes (Claude Code, ChatGPT, Cursor, Copilot, Cowork, Antigravity). Arrows showing which surface can route to which model. Used in section 1.
2. **`./diagrams/drie-banen.excalidraw`** — three swim lanes (Chat / Cowork / Dev) with each player's product placed in its lane. Visual recap before the tables. Used between section 2 and section 3.

Both go in `blog/diagrams/` following the existing pattern (`four-cs-toren.excalidraw`, `drie-ms-kader.excalidraw`).

## 7. Verification before drafting

Two parallel checks before a single Dutch sentence gets written:

1. **Freshness check on every June-2026 claim** in the chat conversation tables (M365 Copilot bundling, Antigravity 2.0 launch, Gemini CLI retirement on June 18 2026, ChatGPT Agent merger of Operator). Use WebSearch / `ctx_fetch_and_index` to confirm or correct. Anything we can't verify gets dropped or hedged.
2. **AIOS wiring claims** about Thomas's own stack run through `aios/connections.md` per the skill's section 5. Do not invent which surface he has wired up.

## 8. Pre-publish checklist (from skill section 8)

Run after draft, against the file path `blog/2026-06-XX-<slug>.md`:

- [ ] Word count in target range (2500–4000).
- [ ] `grep -nE "—|–"` returns matches only in H2 headers.
- [ ] Oxford comma scan clean.
- [ ] Coordinator-comma scan returns zero.
- [ ] Banned-word scan returns zero.
- [ ] Project-name density: at least 1 mention of Streamz / KidsNovel / AI Web Atelier per ~400 words.
- [ ] Attribution: Nate Herk named and linked in opener; 3Ms trademark line at footer.
- [ ] Ending is a real invitation question, not a CTA.

## 9. Output file

Final post written to: `blog/2026-06-XX-<dutch-slug>.md`

Suggested slugs (pick one when drafting):
- `claude-code-versus-cowork-en-de-vier-spelers`
- `modellen-versus-oppervlakken-de-ai-tools-kaart`
- `welke-ai-tool-gebruik-ik-wanneer`

Frontmatter follows the pattern in skill section 7 (title, slug, date, language `nl-BE`, author, `source_credit` block with Nate Herk and `nateherk.com`, diagram list, `estimated_words`).

## 10. Open questions for Thomas before drafting

1. **Length:** ~2500 (tighter, single read) or ~4000 (comprehensive guide)?
2. **Series or single piece:** publish as one long post, or split into two (Part 1 = Code vs Cowork primer, Part 2 = full landscape with tables)?
3. **Windsurf and Claude Design:** fold them in, or stay scoped to the four-player + Cursor frame?
4. **Tone on Copilot:** be openly critical of the M365 lock-in dynamic, or stay neutral so it lands with the Streamz crew without friction?
5. **Nate Herk specific videos:** any particular Nate Herk video Thomas wants pulled in as the spine of section 6, or does the AI agent let us pick?

Answers to these unblock the drafting step (`dutch-blog-from-source` skill, archetype `comprehensive-guide`, attribution `open-with-credit`).

---

## 11. Research — making this post (and future posts) interactive

Captured June 2026. The goal: introduce a new **interactive post format** for the AI Web Atelier blog. Two requested ingredients: **video** and **clickable interactivity**. Below is what's worth considering, sorted by effort and payoff. Nothing is built yet, this is the menu.

### 11.1 The reference bar

The single sharpest example of what "interactive blog post" can mean is **Bartosz Ciechanowski** ([ciechanow.ski](https://ciechanow.ski/)). Long-form technical writing with embedded WebGL simulators the reader can drag, rotate, and play with. CSS-Tricks calls it the gold standard for interactive explainers ([CSS-Tricks profile](https://css-tricks.com/bartosz-ciechanowskis-interactive-blog-posts/)). The Pudding and Stripe-style scrollytelling stories sit one tier below that, still well above what 99% of corporate blogs ship.

For our first interactive post we don't need ciechanow.ski. We need **one well-chosen interactive moment** so the reader stops scanning and starts using the page.

### 11.2 Video ideas (the requested ingredient)

Three concrete shapes, lightest to heaviest:

| Shape | What it is | Effort | Why it works here |
|---|---|---|---|
| **Talking-head intro (60–90s)** | Thomas in front of camera, reads the post's opening question. Embedded at the very top under the H1. | Low | Belgian Dutch in Thomas's own voice instantly differentiates the post from translated AI commentary. Aligns with build-in-public archetype. |
| **Chaptered walkthrough (5–8 min)** | One Loom or YouTube video with chapters mapped to the post's H2s. Reader can jump from any section header to the matching video segment. | Medium | Chapters drive engagement and are picked up by AI Overviews ([JCT Growth](https://jctgrowth.com/youtube-seo-and-ai-strategy/), [ranktracker](https://www.ranktracker.com/blog/video-first-seo-embedding-youtube-boosts-rankings-2026/)). Loom supports chapters directly ([Loom support](https://support.loom.com/hc/en-us/articles/360018208478-How-to-add-a-summary-and-chapters-to-your-video)). |
| **Demo loop clips** | 10–20s screen-capture loops inline next to each table — Cursor agent doing a refactor, Claude Code editing files, Copilot autocomplete, ChatGPT Agent building a deck. | Medium-high | Shows the surfaces in action instead of describing them. Loops autoplay muted in viewport (engagement-friendly per [Sparkz](https://www.sparkzmarketing.com/post/video-marketing-tips-and-techniques-that-drive-engagement-in-2026)). |

**Hosting choice:** Loom for the talking-head (private-feel, fast embed, native chapter support). YouTube for the chaptered walkthrough (SEO + AI Overview pickup). Self-hosted MP4 with `<video>` for the short demo loops (no third-party UI clutter, autoplay muted is allowed by browsers).

### 11.3 Click interactivity ideas (sorted by fit-to-content)

Picked for this specific post — the surface/model landscape. Each one earns its keep by making the post *do* something the static prose can't.

1. **"Which surface should you use?" decision tree** (highest fit)
   Reader answers 2–3 questions: "What are you producing?" → code / doc / chat answer → "Are you a developer?" → yes/no → "Do you already pay for M365?" → yes/no. Result: a recommendation card (Claude Code, Cowork, Copilot full, Copilot Chat free, ChatGPT Agent, Cursor). Mirrors the chat conversation that started this post. Imago-style Choose-Your-Adventure ([Imago Consulting](https://www.imago.consulting/articles/choosing-your-own-adventure)).

2. **Filterable comparison tables** (high fit)
   The three tables (chat / cowork / dev) get toggle chips at the top: `What I already have: [M365] [Google Workspace] [Just my browser]`. Clicking M365 dims the cells that need extra licenses, highlights what's free. Same pattern LogRocket recommends for feature tables ([LogRocket](https://blog.logrocket.com/ux-design/ui-design-comparison-features/)). The widget pattern is well-trodden ([Common Ninja](https://www.commoninja.com/widgets/comparison-tables), [Active Table web component](https://www.cssscript.com/active-data-table/)).

3. **Scrollytelling model-vs-surface diagram** (medium fit, high wow)
   The diagram in section 1 stops being a static Excalidraw. As the reader scrolls into it: first the bottom row of model boxes appears (Claude, GPT, Gemini), then the surface row stacks on top (Code, Cursor, Copilot, Cowork, Antigravity), then connector lines draw themselves between them. Built with **Scrollama** ([russellsamora/scrollama](https://github.com/russellsamora/scrollama)) or **React-Scrollama** ([npm](https://www.npmjs.com/package/react-scrollama)) as Astro islands. The Pudding-style execution ([Maglr examples](https://www.maglr.com/blog/best-scrollytelling-examples), [Vev examples](https://www.vev.design/blog/scrollytelling-examples/)).

4. **Hover-to-reveal "what does this run on?"** (low effort, medium fit)
   On any surface mention, hovering / tapping shows a small pill: `Cursor → Claude / GPT / Gemini`. Reinforces the model-vs-surface point throughout the read. Pure CSS or one-liner JS.

5. **"Cost calculator" for the Streamz crew** (medium fit if Thomas wants the post to convert)
   Slider for team size, checkboxes for surfaces, output: monthly cost in EUR. Lands the M365 bundling nuance hard. Risk: drags the post into procurement content, away from build-in-public.

6. **Embedded Nate Herk quote with audio** (low fit, low effort)
   If Nate Herk has a strong line from a video about Claude Code vs Cowork, embed the 20-second clip inline with the quote captioned beside it. Light, attributive, doesn't disrupt flow.

### 11.4 Tooling stack — fits the existing Astro blog

The blog is Astro. Astro's **Islands Architecture** is purpose-built for this kind of post: ship static HTML for the prose, hydrate only the interactive bits ([Astro May 2026 release](https://astro.build/blog/whats-new-may-2026/), [Astro MDX docs](https://docs.astro.build/en/guides/integrations-guide/mdx/)). Concretely:

- **Markdown stays Markdown.** Switch the blog content collection to **MDX** so we can drop React/Preact components inline (decision tree, filter chips, scrollytelling section) without rewriting the whole rendering pipeline.
- **Scrollytelling:** `react-scrollama` ([npm](https://www.npmjs.com/package/react-scrollama)) as a Preact island. Lightweight, IntersectionObserver-based, no GSAP dependency. BSMNT's GSAP-backed library ([basementstudio/scrollytelling](https://github.com/basementstudio/scrollytelling)) is more powerful but overkill for now.
- **Decision tree / quiz:** ~80 lines of Preact, state in `useState`, no library. Style with existing Tailwind tokens.
- **Filter chips on tables:** vanilla web component or tiny Preact island. No data-table library, the tables are <10 rows.
- **Video:** native `<iframe>` for YouTube/Loom (with `loading="lazy"`), native `<video muted autoplay playsinline loop>` for demo clips. No video library needed.

Nothing here adds more than ~15 KB of JS to a reader who doesn't interact. That matters because the existing blog ships fast — the value of Astro Islands evaporates the moment we drop a 200 KB framework on every post.

### 11.5 What NOT to do for the first interactive post

- **Don't ship all six interactivity ideas in one post.** Pick two. Decision tree + filterable tables is the strong combo for this specific topic.
- **Don't make the scrollytelling diagram load-bearing.** If the JS fails, the reader still gets the static Excalidraw underneath. Progressive enhancement, not progressive dependency.
- **Don't auto-play sound.** Talking-head video stays muted with a play button. Mobile readers, RSS readers, screen readers all keep working.
- **Don't pretend it's a feature.** No "introducing our new interactive blog format" meta-paragraph. The interactivity earns attention by being useful, not by being announced.

### 11.6 Recommended phasing

Two-pass build. Lets the post ship without waiting on the new format infrastructure.

**Phase 1 — ship the post as-is (this week).** Static Dutch prose, the two Excalidraw diagrams, the three plain Markdown tables, the talking-head Loom embedded at the top (low effort, high voice differentiation). This is publishable on its own and tests whether the topic lands.

**Phase 2 — layer interactivity (next sprint).** Migrate the post to MDX, add the decision tree island, add filter chips to the tables, animate the model-vs-surface diagram. Re-publish as v2 with a brief note at the top. Use the v2 version as the template for future "interactive post" entries.

This phasing matches Thomas's build-in-public voice: ship the messy v1, show the iteration, post the v2 as its own build-in-public dispatch.

### 11.7 Open questions for Thomas on the interactive format

1. **Video appetite.** Comfortable shooting a 60–90s Belgian Dutch talking-head intro this week? Or start text-only and add video in v2?
2. **Phasing.** OK with the two-pass build above, or wait to publish until interactivity is in?
3. **MDX migration.** OK with switching the content collection to MDX (small refactor, unlocks every future interactive idea), or keep Markdown and embed via raw HTML islands?
4. **Format reuse.** Treat the decision tree + filterable tables as a reusable component pair for future comparison posts (Cursor vs Windsurf, Notion vs Obsidian, etc.), or build them one-off for this post?
5. **Analytics.** Want simple click tracking on the decision tree (which path the reader picks) so we learn what the audience actually deliberates about?

### 11.8 Sources

- Bartosz Ciechanowski blog — [ciechanow.ski](https://ciechanow.ski/), [CSS-Tricks profile](https://css-tricks.com/bartosz-ciechanowskis-interactive-blog-posts/)
- Scrollytelling patterns and examples — [Lovable](https://lovable.dev/guides/scrolling-designs-patterns-when-to-use), [Maglr](https://www.maglr.com/blog/best-scrollytelling-examples), [Vev](https://www.vev.design/blog/scrollytelling-examples/), [Shorthand](https://shorthand.com/the-craft/scrollytelling-examples/index.html)
- Scrollytelling libraries — [Scrollama](https://github.com/russellsamora/scrollama), [react-scrollama (npm)](https://www.npmjs.com/package/react-scrollama), [BSMNT Scrollytelling](https://github.com/basementstudio/scrollytelling)
- Astro Islands and MDX — [Astro May 2026 release notes](https://astro.build/blog/whats-new-may-2026/), [Astro MDX docs](https://docs.astro.build/en/guides/integrations-guide/mdx/), [Astro Framework Guide 2026](https://shramko.dev/blog/astro)
- Comparison table UX — [LogRocket](https://blog.logrocket.com/ux-design/ui-design-comparison-features/), [Common Ninja widgets](https://www.commoninja.com/widgets/comparison-tables), [Active Table web component](https://www.cssscript.com/active-data-table/)
- Video chapters and engagement — [JCT Growth on YouTube SEO 2026](https://jctgrowth.com/youtube-seo-and-ai-strategy/), [Ranktracker on embedded video](https://www.ranktracker.com/blog/video-first-seo-embedding-youtube-boosts-rankings-2026/), [Loom chapters support](https://support.loom.com/hc/en-us/articles/360018208478-How-to-add-a-summary-and-chapters-to-your-video), [Sparkz video engagement 2026](https://www.sparkzmarketing.com/post/video-marketing-tips-and-techniques-that-drive-engagement-in-2026)
- Choose-your-own-adventure decision pattern — [Imago Consulting](https://www.imago.consulting/articles/choosing-your-own-adventure)
