---
name: dutch-blog-from-source
description: Adapt source material (video transcript, article, framework) into an original Dutch blog post in Thomas's voice using brand/PERSONALITY.md. Use when the user asks for a Dutch blog post, a Dutch adaptation of external content, or build-in-public content for AI Web Atelier.
---

## 1. What this skill does

This skill takes a source brief (a video transcript, an article, a framework description) and an angle choice, and produces an ORIGINAL Dutch blog post in Thomas Cortebeeck's voice as defined in `brand/PERSONALITY.md`. The source brief is used only to choose the topic, identify the framework, and frame the angle — the prose itself is composed fresh in Dutch, anchored in Thomas's real projects (Streamz, KidsNovel, AI Web Atelier). The skill explicitly forbids translation or minor-substitution of source text. Attribution to the original source is required wherever the source contributes a named framework, concept, or framing.

## 2. When NOT to use this skill

- For English LinkedIn posts. Use `brand/PERSONALITY.md` directly with regular Claude.
- For verbatim translations. This skill enforces adaptation; verbatim translation is out of scope.
- For technical documentation that has no voice constraints (READMEs, API docs, internal specs).

## 3. Required reading before drafting

Paths relative to this skill's home (`aios/.claude/skills/dutch-blog-from-source/`):

- `../../../brand/PERSONALITY.md` — the voice kit (REQUIRED, read FIRST). Internalize sections 4 (voice & tone), 10 (pre-publish checklist), 11 (sample voice), 12 (annotated example).
- `../../../aios/connections.md` — ground truth for any claim about what is wired in Thomas's AIOS. Use this whenever the post anchors in his actual setup. Do not invent wiring.

## 4. Inputs

- **Source brief**: a transcript text, a URL to fetch (CAUTION: do not paste-in copyrighted full transcripts; summary or framework outline only), or a framework summary written by the caller.
- **Angle / scope**:
  - `conceptual-primer` (~1200 words, framework-tight)
  - `personal-essay` (~2000 words, build-in-public-led)
  - `comprehensive-guide` (~4000 words, framework + personal blend)
  - `series-opener` (~1500 words, anchors a series)
  - OR one of the kit's archetypes A / B / C / D / E from `brand/PERSONALITY.md`.
- **Attribution mode**:
  - `open-with-credit` (default; first paragraph names source + links)
  - `mid-post` (credit on first framework mention)
  - `footer` (bottom-of-post `bron` note with link)
- **Personal anchor projects** (default: Streamz, KidsNovel, AI Web Atelier).

## 5. Steps

1. Read `../../../brand/PERSONALITY.md` fully. Internalize voice, tone, banned words, sample voice, annotated example.
2. Confirm attribution requirements with the caller. Verify the source URL is correct and accessible. Confirm the angle and the anchor projects.
3. Outline the post: section list (H2s), word budget per section, diagram placements.
4. Draft section by section. For each section:
   - Write ORIGINAL Dutch prose. Do NOT consult source text verbatim while drafting. Read the source ONCE for framework names and core concepts, then close it.
   - Anchor in real Streamz / KidsNovel / AI Web Atelier specifics where appropriate.
   - When a section needs a visual, call the `excalidraw-diagram` skill with a concept brief; embed inline with `![alt](./diagrams/<name>.excalidraw)`.
   - Verify against `aios/connections.md` if claiming any AIOS wiring. Do not invent connections.
5. Run the Dutch pre-publish checklist (see section 8).
6. Cut 20% if word count is above target AND filler exists.
7. Write the file at `aiwebatelier-spec/blog/YYYY-MM-DD-<slug>.md` with the frontmatter pattern in section 7.

## 6. Dutch voice rules (delta from the English kit)

- **NO em-dashes (—), en-dashes (–), or hyphens-as-pause** in body prose. Compound-word hyphens like `AI-besturingssysteem` are OK (Dutch foreign-prefix convention). Em-dashes are tolerated only in H2 section titles where they separate main title from subtitle.
- **NO Oxford comma**. "X, Y en Z" — no comma before "en" in lists. Clause-joining commas (two independent clauses linked by "en") are fine.
- **NO comma immediately after** "en", "maar", "dus". Restructure instead.
- **Belgian Dutch register**, not Hollands. "Goesting" over "zin" when fitting (sparingly). "Klanten" not "cliënten". "Toestel" works alongside "apparaat".
- **Anglicisms** allowed where they are the working vocabulary: AI, framework, skill, prompt, workflow, MCP, API, repo, commit, pipeline. Translate where Dutch has a clean equivalent: "besturingssysteem", "verdieping" (for "floor" in tower metaphors), "geheugen", "cadans".
- **One concrete project name per ~400 words minimum**: Streamz, KidsNovel, AI Web Atelier by name, not "mijn projecten".
- **Banned words** (and Dutch creep-ins):
  - English: `game-changer`, `10x`, `mind-blowing`, `thought leader`, `supercharge`.
  - Dutch: `doorbraak`, `revolutionair`, `alles veranderen`, `het geheim is...`, `weinig mensen weten dat...`, `synergie ontsluiten`, `in 2026 is het een must`.
- **Endings stay invitations**. A real question, not a CTA or rhetorical hook.

## 7. Frontmatter pattern

```yaml
---
title: <Dutch title>
slug: <kebab-case-slug>
date: YYYY-MM-DD
language: nl-BE
author: Thomas Cortebeeck
source_credit:
  name: <name of original framework author>
  framework: "<Framework Name™ if trademarked>"
  url: <link to source>
diagrams:
  - ./diagrams/<name>.excalidraw
estimated_words: <number>
---
```

## 8. Pre-publish checklist (grep-based)

Run from the workspace root, replacing `<FILE>` with the post path.

```bash
# 1. Word count of body (excluding frontmatter, comments, image embeds)
python -c "import re,sys; t=open('<FILE>',encoding='utf-8').read(); t=re.sub(r'^---.*?---','',t,count=1,flags=re.S); t=re.sub(r'<!--.*?-->','',t,flags=re.S); t=re.sub(r'!\[[^\]]*\]\([^)]*\)','',t); print(len(t.split()))"

# 2. Em-dash / en-dash in body
grep -nE "—|–" <FILE>
# Expected: matches only in H2 section headers, none in body prose.

# 3. Oxford comma scan
grep -nE "[a-z]+, en " <FILE>
grep -nE "[a-z]+, of " <FILE>
# Inspect each hit. Oxford comma = remove. Clause-joining = keep.

# 4. Coordinator-comma scan
grep -nE "\b(en|maar|dus),\s" <FILE>
# Expected: zero matches.

# 5. Banned-word scan
grep -niE "(game.?changer|10x|mind.?blowing|thought.?leader|supercharge|doorbraak|revolutionair|alles veranderen|het geheim is|weinig mensen weten|in 2026 is het een must)" <FILE>
# Expected: zero matches.

# 6. Project-name density
grep -cE "(Streamz|KidsNovel|AI Web Atelier)" <FILE>
# Expected: at least 1 per ~400 words.

# 7. Attribution check
grep -iE "(<source author name>|<source URL fragment>)" <FILE>
# Expected: source named and linked in opener (or per attribution mode).
```

## 9. Composability

This skill calls `excalidraw-diagram` for visuals. It does NOT call any other skill. Standalone otherwise.

## 10. Common pitfalls

- Writing while looking at the source text leads to minor-substitution translation. Mitigation: read the source ONCE for framework names and core concepts, then close it and draft from memory anchored in Thomas's projects.
- Inventing AIOS connections that aren't in `connections.md`. Mitigation: every concrete claim about wiring goes through that file before it lands in the post.
- Forgetting one of the four banned-word categories. Mitigation: always run the full grep at the end, never skip a category.
- Ending on a CTA instead of an invitation. Mitigation: the last sentence is a real question Thomas would actually want answered.
