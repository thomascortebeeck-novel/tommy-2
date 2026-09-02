# Blog post ideas

Working backlog for AI Web Atelier blog posts. Internal notes (EN). Final posts
publish in Dutch — see [`brand/PERSONALITY.md`](../../brand/PERSONALITY.md) for voice and
[Dreamflow PRD §5 + Appendix A](../design/dreamflow-agency-site-prd.md) for site copy rules.

Each idea: working title, angle, audience, key beats, status.

---

## 1. Which process should you use when developing with AI?

- **Working title:** "Grill-first or plan-first? Two ways to brief an AI before it writes code"
- **Angle:** Head-to-head of two ways to go from a vague idea to an executable spec. Not "which tool" — which *process* gets the AI to the right plan with the least rework.
- **Audience:** Founders / devs using Claude Code (or similar) who jump straight to "build it" and get mediocre output because the AI never understood the goal.
- **Hook:** The bottleneck isn't the model, it's the brief. Garbage brief → confident garbage code.

### A — The 3-step custom process (skills + references)

1. **`grill-me`** — AI interviews you relentlessly, resolves every branch of the decision tree before anything is written.
2. **`/to-prd`** with `@<grill-output>` — turn the interrogation transcript into a structured PRD.
3. **`@<prd>.md` → `/write-a-prd`** — produce the final spec/plan from that PRD.

- **Advantage:** the grill *pulls more out of you* — surfaces requirements and edge cases you'd never have volunteered. You end up with a richer, more complete spec.
- **Cost:** more steps, more upfront time, three artifacts to manage.

### B — Claude's built-in plan mode

- One mode: AI explores the codebase, proposes a plan, you approve/iterate, it executes.
- **Advantage:** zero ceremony, fast, codebase-aware out of the box.
- **Cost:** the AI only asks what *it* thinks it needs — your unstated assumptions stay unstated. Shallower discovery.

### C — AskUserQuestion (lightweight, in-the-loop clarification)

- The AI pauses mid-flow and asks you a few structured, multiple-choice questions — only when a decision is genuinely yours to make (not derivable from the code or sensible defaults).
- **Advantage:** near-zero ceremony, surgical. Resolves the *specific* forks that would otherwise be guessed wrong, without a full interrogation.
- **Cost:** shallow by design — it won't excavate requirements you didn't think to mention the way `grill-me` does. Only as good as the questions the AI thinks to ask.
- Pairs with both A and B: use it *inside* plan mode to nail gray areas, or as a quick gut-check when grilling is overkill.

### Key beats / structure
- The spectrum: **grill-me (deep, you-driven) → AskUserQuestion (targeted, AI-driven) → plan mode (autonomous, minimal input).**
- The core trade-off: **depth of discovery vs. speed/ceremony** — three points on that axis, not two.
- When A wins: greenfield, fuzzy idea, high cost of building the wrong thing.
- When B wins: well-scoped change, existing codebase, you already know what you want.
- When C wins: mostly-clear task with a few real forks (which lib? which auth flow?) — cheaper than a grill, safer than a guess.
- Possible "D": grill-me → plan mode (use the grill output as the plan-mode prompt), with AskUserQuestion mopping up forks during execution — best of all?
- Show real output from all three on the *same* prompt (side-by-side spec quality).

- **Status:** idea / outline
- **Format:** comparison post, ~1000–1400 words, one diagram (decision flow: fuzzy idea? → A, scoped change? → B)

---

## 2. How should systems talk to each other? A pecking order: CLI > API > MCP > Browser

- **Working title options:**
  - "CLI > API > MCP > browser cookie: how to pick an integration before you build one"
  - "The integration pecking order: reach for the most boring interface first"
  - "Don't scrape if you can curl: choosing how systems talk"
- **Angle:** When you (or your AI agent) need system A to talk to system B, there's a default order to try — from most stable/cheap to most brittle/expensive. Pick the highest rung that exists before dropping down.
- **Audience:** Founders / devs wiring tools together, and anyone giving an AI agent access to external services and wondering "API or just let it click around?"
- **Hook:** Every rung down the ladder trades robustness for reach. The skill is knowing how far down you're *forced* to go — and stopping there.

### The ladder (most → least preferred)

1. **CLI** — already authenticated, handles auth/pagination/retries/rate-limits for you, composable, stable contract, easy for an AI to run. `gh`, `aws`, `stripe`, `supabase`. If a good CLI exists, you're basically done.
2. **API** — direct HTTP. Full control and coverage, but *you* own auth tokens, pagination, rate limits, error handling, and versioning. More power, more plumbing.
3. **MCP** — structured tool interface built for agents. Great when it exists and covers what you need, but it's another layer that can lag the underlying API and may have partial coverage.
4. **Browser + cookie** — drive a real browser with a session cookie / automation (Playwright, Chrome). The universal last resort: works when there's *no* programmatic access, but brittle (DOM changes, bot detection, consent overlays), slow, and a maintenance tax.

### Key beats / structure
- The governing trade-off: **robustness & cost vs. reach.** Higher rung = more stable + cheaper to maintain; lower rung = works on anything but breaks more.
- "Reach for the most boring interface first" — boring = stable = won't page you at 2am.
- Decision rule: *use the highest rung that actually covers your need.* Don't hit the API if the CLI does it; don't scrape if there's an API.
- Caveats / when the order flips:
  - CLI may be incomplete or unscriptable for your case → drop to API.
  - For an **AI agent specifically**, MCP can beat raw API (purpose-built, schema'd) — note the audience changes the ranking.
  - Browser is sometimes the *only* door (no public API, legacy SaaS) — that's legitimate, just budget for upkeep.
- Tie-in: this is the same logic behind the computer-use tiering (dedicated MCP → browser MCP → pixel clicking) — generalize it.
- Real example walkthrough: same task ("pull my latest invoices") solved at each rung, with the line count / failure modes of each.

- **Status:** idea / outline
- **Format:** opinionated framework post, ~900–1300 words, one diagram (the 4-rung ladder with the robustness↕reach axis)

---

## 3. Tracer bullets: the right way to build software *with* AI

- **Working title options:**
  - "Tracer bullets, not prototypes: how to build with AI without drowning in code"
  - "Fire a tracer bullet first: a 25-year-old idea that fits AI coding perfectly"
  - "Why tracer bullets are the unit of work when you code with AI"
- **Angle:** The Pragmatic Programmer's *tracer bullet* (a thin slice that runs end-to-end through every layer, then gets refined) is the ideal way to direct an AI coder. AI is fast at spitting out a working spine — use that strength, verify the whole pipe early, then iterate. Contrast with letting AI generate big polished chunks that don't connect.
- **Audience:** Founders / devs building with Claude Code & co. who get a pile of plausible code that doesn't actually run end-to-end.
- **Hook:** AI's superpower is speed; its failure mode is confident, disconnected over-building. Tracer bullets convert speed into *grounded* progress — every iteration ends with something that runs.

### What a tracer bullet is (quick primer)
- Thin, functional path through the *whole* system (UI → logic → data → back), not throwaway.
- Distinct from a **prototype** (which you throw away). Tracer code stays and gets fleshed out.
- You see, early and continuously, whether the pieces actually line up.

### Why it fits AI coding specifically
- **AI is cheap at the spine:** generating a working end-to-end skeleton used to be the expensive part — now it's minutes. The economics flip in tracer bullets' favor.
- **Early verification beats AI hallucination:** a running end-to-end slice is ground truth the AI can't fake. Catches wrong assumptions before they compound across 20 files.
- **Keeps the AI on a leash:** each slice is small, reviewable, and "does it run?" is a hard gate — counters the over-build / scope-drift tendency.
- **Tight feedback loop:** matches how agents work best — small task, observable result, correct, repeat.

### Key beats / structure
- Tracer bullet vs. prototype vs. "big-bang generate the whole feature" — three failure-mode comparison.
- The rule: **every AI iteration should end with the system still running end-to-end.**
- Tie-in to our own workflow: the `slice-1 / slice-2 / slice-3` plan structure *is* tracer bullets in practice (link the slice plans).
- How to prompt for it: "build the thinnest version that runs through all layers, stub the rest" rather than "build feature X fully."
- Worked example: a feature shipped as 3 tracer bullets, each a working+demoable increment.

- **Status:** idea / outline
- **Format:** opinionated method post w/ primer, ~1000–1400 words, one diagram (thin slice through stacked layers vs. fully-built single layer)

---

## 4. The essential Claude guardrails: never delete the database, never push to prod, never send emails

- **Working title options:**
  - "The three rules I give every AI agent before it touches my code"
  - "Never delete the database: essential Claude Code settings before you let it run"
  - "Guardrails first: the deny-list that makes AI coding safe to leave alone"
- **Angle:** Before you give an AI agent any real autonomy, you encode the irreversible, outward-facing actions it must *never* take on its own. A small deny-list (settings + hooks) turns "terrifying to leave running" into "safe to walk away from."
- **Audience:** Founders / devs starting to let Claude Code run with looser permissions (auto-accept, background tasks) and rightly nervous about it.
- **Hook:** The danger isn't the AI being dumb — it's the AI being *confidently wrong* on an action you can't undo. Permissions and hooks are how you make the dangerous stuff impossible, not just discouraged.

### The non-negotiable rules (the "never" list)
- **Never delete / drop the database** (or run destructive migrations) without a human.
- **Never push to production** / deploy / merge to main unattended.
- **Never send outward-facing comms** — emails, customer messages, social posts — without confirmation.
- Honorable mentions: never `force push`, never rotate/commit secrets, never spend money (run trades, place orders, transfers), never mass-delete files.

### Why settings beat good intentions
- A prompt instruction ("please don't…") is advisory and forgotten across context. A **deny permission + hook is enforced by the harness**, not the model — it can't rationalize past it.
- Reversible vs. irreversible: the whole list is "things you can't `git revert`." That's the selection rule.
- Outward-facing = published = can't be unsent/uncached. Treat external side-effects as one-way doors.

### Key beats / structure
- The selection rule: **block what's irreversible or outward-facing; allow the rest.**
- *How* to enforce it, concretely:
  - `settings.json` permission **deny** rules (the boring, reliable layer).
  - **Hooks** (PreToolUse) for "automated behavior the harness runs, not the model" — the only way to truly gate "before X, do Y."
  - Separate dev vs. prod credentials so "push to prod" isn't even reachable from the agent's environment.
- Caveat from our own stack: **dev and prod share one Supabase DB** (see memory) — so "never delete the database" is *extra* load-bearing here; call that out as a real-world cautionary example.
- Show an actual snippet: a minimal deny-list + one hook.

- **Status:** idea / outline
- **Format:** practical/checklist post with copy-paste config, ~800–1200 words, optional callout box ("paste this into settings.json today")

---

## 5. Setting up your CLAUDE.md (and the architecture behind it)

- **Working title options:**
  - "Your CLAUDE.md is the AI's onboarding doc — here's how to write it"
  - "CLAUDE.md done right: the file that decides whether the AI gets your codebase"
  - "Architecture for AI: structuring a repo so Claude doesn't get lost"
- **Angle:** Two linked things — (1) how to write a CLAUDE.md that actually steers the AI, and (2) how to structure/document your architecture so the AI can navigate and extend it. The doc and the architecture reinforce each other.
- **Audience:** Founders / devs whose AI keeps "forgetting" project conventions, re-deriving structure, or editing the wrong files.
- **Hook:** The AI re-reads CLAUDE.md every session but never *learns* your repo — so the quality of that one file (and how legible your architecture is) caps the quality of everything it does.

### Part A — writing the CLAUDE.md
- It's loaded **every session** → every line costs tokens forever. Keep it lean; load-bearing rules only, examples out.
- What earns a spot: source-of-truth pointers, conventions not derivable from the code, "read X before doing Y" rules, repo split / where-things-live.
- What to cut: anything the AI can read from the code itself, long prose, stale warnings.
- Layering: user-level (global preferences) vs. project-level (repo facts) — what belongs where.
- Pointers > prose: link to the real docs (design system, PRD) instead of inlining them.

### Part B — architecture the AI can navigate
- Legible structure = predictable file locations, clear module boundaries, naming the AI can guess.
- A short "where things live" map in CLAUDE.md saves the AI a search every task.
- Source-of-truth discipline: one place per fact (tokens, config), referenced not duplicated — so the AI never has to reconcile two copies.
- Repo split / consume-don't-redefine patterns (our spec-repo vs. live-repo split is a clean example).

### Key beats / structure
- The mental model: **CLAUDE.md is onboarding for a brilliant amnesiac who restarts every session.**
- Lean-context principle: smaller, sharper CLAUDE.md → better retrieval → fewer edit-without-reading mistakes.
- Before/after: a bloated CLAUDE.md vs. a tight one, same repo.
- Tie-in to idea #4 (guardrails) and the brand-doc source-of-truth setup as living examples.

- **Status:** idea / outline
- **Format:** how-to with annotated real example, ~1000–1500 words, optional "good vs. bloated" side-by-side

---

## 6. How to write Skills

- **Working title options:**
  - "How to write a Claude skill that actually triggers (and does one thing well)"
  - "Skills > prompts: packaging your repeatable AI workflows"
  - "Anatomy of a good skill: description, triggers, and the one-job rule"
- **Angle:** A practical guide to authoring skills — reusable, self-contained instructions the AI loads on demand. Covers what makes a *good* one: a sharp triggering description, single responsibility, lean body, and progressive disclosure (references loaded only when needed).
- **Audience:** Founders / devs who keep re-typing the same multi-step instructions and want to package them — or whose custom skills never fire when they should.
- **Hook:** A skill that doesn't trigger is dead code. Half the craft is the *description* (when to use it), not the instructions themselves.

### What makes a skill good
- **The description is the trigger** — write it as "use when…", with the phrases users actually say. Most failures are bad triggering, not bad content.
- **One job per skill.** Narrow scope = reliable triggering + easy to maintain. Split multi-purpose skills.
- **Lean body, progressive disclosure.** Load-bearing rules in the skill; long examples, tables, and edge cases in `references/` loaded only when needed (skills re-expand on every invocation → keep them tight).
- **Rigid vs. flexible:** say which it is — "follow exactly" (TDD, debugging) vs. "adapt the principles."
- **Checklists → todos:** structure steps so the AI can track them.

### Key beats / structure
- Anatomy walkthrough: frontmatter (`name`, `description`), body, `references/`.
- The triggering problem, made concrete: same skill, weak vs. strong description, hit rate.
- Token economics: why a fat skill taxes every invocation (mirrors the CLAUDE.md lean principle from #5).
- Skill vs. slash command vs. CLAUDE.md rule — when to use which.
- Meta-tie-in: our own `grill-me` → `/to-prd` → `/write-a-prd` chain (idea #1) *is* a skill pipeline — reuse as the worked example.
- Mention there's a `skill-creator` skill — eat your own dog food.

- **Status:** idea / outline
- **Format:** practical authoring guide w/ annotated example skill, ~1000–1400 words

---

## 7. Where should you actually run Claude Code? IDE vs. desktop app vs. terminal vs. web

- **Working title options:**
  - "VS Code, desktop app, or terminal? Where to run Claude Code and why it matters"
  - "Same model, different cockpit: choosing your Claude Code environment"
  - "The Claude Code surface that fits your workflow"
- **Angle:** Claude Code is the same engine in several "surfaces" — terminal CLI, IDE extension (VS Code / JetBrains), desktop app (Mac/Windows), and web (claude.ai/code). Same brain, different ergonomics. Which one to reach for depends on the *kind* of work, not preference alone.
- **Audience:** Founders / devs deciding how to set up their AI coding environment, or unaware the desktop/web/IDE options even exist alongside the terminal.
- **Hook:** People assume Claude Code = terminal. It isn't — and picking the wrong surface adds friction to every session.

### The surfaces (and what each is best at)
- **Terminal (CLI):** the canonical home. Maximum control, scripting, hooks, background tasks, pipes into other tools. Best for power users and automation.
- **IDE extension (VS Code / JetBrains):** inline diffs, edits land in your editor, you see changes in context. Best when you're actively reading/reviewing the code it writes.
- **Desktop app (Mac/Windows):** standalone, less terminal-y, good for running multiple sessions / less code-centric work. Lower barrier for non-terminal natives.
- **Web (claude.ai/code):** zero local setup, run from anywhere/any machine. Best for quick tasks, remote, or when you can't install locally.

### Key beats / structure
- The framing: **same capability, different ergonomics — match the surface to the task, not the other way around.**
- Decision guide by work type: deep refactor + review → IDE; automation/scripting/hooks → terminal; quick or remote → web; multi-session / less code-heavy → desktop.
- You can mix: terminal for the heavy lift, IDE to review diffs — they're not exclusive.
- Note "Fast mode" and other niceties so readers know the surfaces aren't all identical in UX.
- Honest take: most serious work still gravitates to terminal/IDE; web & desktop lower the entry barrier.

- **Status:** idea / outline
- **Format:** orientation / decision-guide post, ~800–1200 words, one comparison table (surface × strengths × best-for)

---

## 8. Don't forget: tests, and the other essentials AI quietly skips

- **Working title options:**
  - "AI builds the happy path. Here's everything it forgets."
  - "Don't forget the tests: the unglamorous essentials AI leaves out"
  - "The checklist AI won't write for you"
- **Angle:** Left alone, an AI ships the feature — and silently skips the boring, essential scaffolding that makes software actually production-ready. A standing checklist of "don't forgets" you bring to every build.
- **Audience:** Founders / devs whose AI-built features look done but fall over in production (no tests, no error handling, no logging).
- **Hook:** AI optimizes for "looks finished," not "is safe to ship." The gap between those two is exactly the stuff it skips unless told.

### The "don't forget" list
- **Tests** — the headline. AI writes code that *looks* right; tests are how you know it *is*. Cover the unhappy paths it ignored. (Tie to TDD: write the test first and the AI has a target.)
- **Error handling & edge cases** — empty states, failures, timeouts, bad input.
- **Logging & observability** — can you see what it did in production?
- **Security** — input validation, authz checks, no secrets in code, no injection.
- **Accessibility** — for anything front-end (contrast, semantics, keyboard).
- **Migrations & data safety** — reversible, non-destructive (ties to the guardrails post #4).
- **Docs / comments where non-obvious** — and updating CLAUDE.md when conventions change.
- **Performance basics** — N+1 queries, unbounded loops, payload sizes.

### Key beats / structure
- The framing: **"done" (happy path) vs. "production-ready" (everything else).**
- Why AI skips them: nobody asked, they don't show in a demo, and they're not in the prompt → make them part of the *standing* prompt / CLAUDE.md.
- Make it enforceable, not aspirational: tests in CI, a verification step, a "definition of done" checklist the AI must satisfy.
- Tie-ins: #3 (each tracer bullet ends tested & running), #4 (guardrails), #6 (a "definition of done" skill).

- **Status:** idea / outline
- **Format:** checklist post, ~800–1200 words, printable "definition of done" callout

---

## 9. The division: front-end, back-end, database

- **Working title options:**
  - "Front-end, back-end, database: the three boxes every app lives in"
  - "Know the layers: how a web app is actually divided (and why it matters for AI)"
  - "Three tiers, clear borders: building software AI can reason about"
- **Angle:** The classic three-layer division — front-end (what the user sees), back-end (logic/rules), database (state) — explained clearly, plus *why keeping the borders clean* makes a codebase legible to humans **and** to an AI building it.
- **Audience:** Founders / non-technical-ish builders who hear these terms thrown around, and devs who want a clean mental model to brief AI against.
- **Hook:** Most "the AI made a mess" stories are really "the layers got tangled." Clear borders are the cheapest reliability you can buy.

### The three layers
- **Front-end** — UI in the browser. Presentation, interaction, talks to the back-end. (For us: the agency site, Studio Human design system.)
- **Back-end** — the logic/rules/auth layer. Decides *what's allowed* and *what happens*; never trust the front-end for that.
- **Database** — durable state. The source of truth; everything else is derived. (For us: Supabase.)
- How a request flows through all three (one diagram), and where responsibility lives at each stop.

### Key beats / structure
- The governing principle: **separation of concerns** — each layer owns one thing; cross-cutting it = bugs + security holes.
- Why borders matter *for AI specifically:* a clear layer map lets you brief the AI one tier at a time, contain blast radius, and review changes in context (ties to architecture-for-AI, #5).
- Where it goes wrong: business logic in the front-end, the front-end trusting client input, SQL tangled into UI code.
- Real cautionary note: **dev & prod share one Supabase DB** here — the database layer is the one with no undo, so respect its border hardest (ties to #4, #8).
- Map it onto our stack: Next.js front-end → API/logic → Supabase, deployed on Firebase.

- **Status:** idea / outline
- **Format:** explainer / mental-model post, ~900–1300 words, one request-flow diagram across the three tiers

---

## 10. The 12 super-tools of Claude you should actually use

- **Working title options:**
  - "12 Claude super-tools most people never touch"
  - "Beyond chat: the 12 capabilities that make Claude Code a power tool"
  - "Your Claude is underused — here are 12 tools to change that"
- **Angle:** A listicle/field-guide of the highest-leverage capabilities in Claude Code that casual users miss. Each: what it is, when to reach for it, one concrete example. Ends as a "go try these" checklist.
- **Audience:** Founders / devs already using Claude Code for basic chat-and-edit who don't know the deeper toolkit exists.
- **Hook:** Most people use 10% of Claude Code. The other 90% is where the leverage is.

### The 12 (draft shortlist — trim/swap to land on the best 12)
1. **Skills** — packaged, on-demand workflows that trigger themselves (ties to #6).
2. **Subagents** — delegate work to isolated agents; keep main context lean (the token-efficiency play).
3. **Plan mode** — explore + propose before touching code (ties to #1).
4. **AskUserQuestion** — structured mid-flow clarification on real forks (ties to #1).
5. **Hooks** — harness-enforced automation & guardrails, "before/after X do Y" (ties to #4).
6. **MCP servers** — connect Claude to real systems/tools (ties to #2).
7. **Slash commands** — reusable command shortcuts for repeated flows.
8. **CLAUDE.md / memory** — persistent project context across sessions (ties to #5).
9. **Background tasks** — long-running work that notifies you on completion.
10. **Git worktrees** — isolated parallel workspaces, no branch-switch churn.
11. **/loop & scheduled agents** — recurring/automated runs (polling, babysitting CI).
12. **Workflow orchestration** — deterministic multi-agent fan-out for big jobs.
- Bench / honorable mentions: web search + fetch, the IDE diff view, `/rewind`, custom output styles.

### Key beats / structure
- Group the 12 into themes: **delegation** (2,9,10,12), **control & safety** (3,4,5,8), **extension** (1,6,7,11) — so it's not a flat list.
- Each entry: one-liner + "use it when" + tiny example. Keep it skimmable.
- Pull-through to the rest of the series: most entries link to a deeper post.
- Close with a "pick 3 to try this week" CTA.

- **Status:** idea / outline
- **Format:** listicle / field guide, ~1200–1800 words, scannable with icons or a summary table

---

## 11. grill-me deep-dive: more context in = a better plan out (Nate Herk's improved version)

- **Working title options:**
  - "Garbage brief, garbage plan: why grilling the AI first changes everything"
  - "grill-me, leveled up: getting context out of your own head before you build"
  - "The improved grill: more questions in, better plan out"
- **Angle:** A focused deep-dive on `grill-me` specifically (companion to #1, which compares processes). The thesis: the quality of the plan is capped by the context the AI has — and a relentless grill is the cheapest way to extract context you'd never volunteer. Use **Nate Herk's improved version** of the grill rather than **Matt Pocock's original** (creator).
- **Audience:** Founders / devs who jump straight to building and get confident-but-wrong plans because the AI never understood the goal.
- **Hook:** The model isn't the bottleneck — your unstated assumptions are. The grill drags them into the open.

### Source / accuracy note (do not fabricate)
- **TODO — user to provide:** the specifics of Nate Herk's improved grill vs. Matt Pocock's original (what actually changed: more iterations? sharper question tree? better context capture? different output format?). Link/notes pending.
- Until provided: do **not** assert specific feature differences. Keep claims general.

### Key beats / structure (draft)
- Why more context → better plan: the plan can only reason over what it knows; grilling closes the knowledge gap before any code is written.
- What the grill does: relentless interview, resolves every branch of the decision tree, surfaces edge cases you didn't think to mention.
- **Original vs. improved:** Matt Pocock (creator) → Nate Herk's improved version — what the improvement adds and why it produces a better plan. *(fill once user provides specifics)*
- Where it sits in the workflow: grill-me → PRD → plan (ties to #1's 3-step process).
- Show before/after: a thin un-grilled prompt's plan vs. a grilled one's plan, same goal.

- **Status:** idea / outline — **blocked on Nate-Herk-vs-Pocock specifics from user**
- **Format:** deep-dive / opinion w/ before-after example, ~1000–1400 words. (Note: full draft requested later; held pending source info. Language: match the rest = EN for now.)

---

## 12. Pre-commit hooks: catch what AI breaks before it lands

- **Working title options:**
  - "A pre-commit hook is the cheapest quality gate you'll ever add"
  - "Typecheck, lint, format, test — before every commit, automatically"
  - "Stop bad commits at the door: pre-commit hooks for AI-built code"
- **Angle:** A practical how-to on wiring a pre-commit hook that runs typecheck + lint + format + tests so broken/messy code never gets committed. Especially valuable when an AI is producing the commits — the hook is the deterministic gate the model can't talk its way past.
- **Audience:** Founders / devs letting AI write and commit code who keep finding type errors, lint noise, or failing tests after the fact.
- **Hook:** AI commits fast and confident. A pre-commit hook is the bouncer that checks every commit before it gets in — no exceptions, no rationalizing.

### What the hook should run
- **Typecheck** (`tsc --noEmit`) — catch type errors the AI glossed over.
- **Lint** (ESLint) — style + correctness rules, auto-fixable where possible.
- **Format** (Prettier) — kill formatting churn / diff noise.
- **Tests** (the relevant/affected suite) — don't commit red (ties to #8).
- Run only on **staged/affected files** for speed (lint-staged) — full suite belongs in CI.

### Key beats / structure
- The framing: **fast local gate (pre-commit) vs. thorough remote gate (CI)** — pre-commit catches the cheap stuff in seconds so CI isn't where you discover a typo.
- Tooling: Husky + lint-staged (JS/TS), or native `.git/hooks` / pre-commit framework. Show a minimal config.
- Why it matters *more* with AI: deterministic, harness-level enforcement beats "please run the checks" in a prompt (same logic as guardrails, #4, and don't-forgets, #8).
- Keep it fast or people `--no-verify` around it — staged-only, parallelize, push slow checks to CI.
- Honest caveat: pre-commit is local & bypassable (`--no-verify`); CI is the real backstop. Use both.
- Tie-in: pairs with the "definition of done" idea (#8) and tracer-bullet discipline (#3 — each slice commits green).

- **Status:** idea / outline
- **Format:** practical how-to w/ copy-paste config (Husky + lint-staged example), ~800–1200 words

---

## Parking lot (unfleshed)

- _add ideas here_
