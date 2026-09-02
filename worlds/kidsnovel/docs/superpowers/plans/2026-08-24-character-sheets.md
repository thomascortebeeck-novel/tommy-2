# Character Sheets, Safer Image Generation & Story-Model Upgrade — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Store a canonical, safety-filter-proof character appearance sheet per character; use it as the text-to-image fallback and inject it into story image prompts; upgrade story text to Claude Sonnet 5.

**Architecture:** A new shared module (`@kidsnovel/shared`) owns the sheet caption prompt, the sheet condenser, and the OpenRouter vision call. `02-characters` generates + stores the sheet in parallel with the image-to-image attempt. `03-story-preview` and `04-story-generation` read the sheet (lazy-backfilling old characters from their render) and append it to image prompts. Model ids and cost seeds bumped to Sonnet 5.

**Tech Stack:** TypeScript/Express Cloud Run services, PostgreSQL, OpenRouter (`google/gemini-2.5-flash` vision, `google/gemini-2.5-flash-image`, `anthropic/claude-sonnet-5`).

**Spec:** `docs/superpowers/specs/2026-08-24-character-sheets-design.md`

## Global Constraints

- Never describe clothing in any caption/sheet prompt (deterministic safety block).
- Body always framed as cartoon proportions; torso "slim, straight"; never "round belly"/"full cheeks"/real-child body weight.
- Sheet ≤ ~160 words, labelled lines: `Subject:` `Face:` `Eyes:` `Hair:` `Skin:` `Build:`.
- Skin zoning: *light* OR *deep* setting chosen by the vision model to match the child's skin tone.
- Model id: `anthropic/claude-sonnet-5` (verified on OpenRouter 2026-08-24, $2/$10 per MTok).
- cost_config EUR rates: input 1.85, output 9.23 per MTok.
- No new dependencies. No unit-test runner exists — verification is `npm run typecheck` + `npm run lint` (root) and per-service `npx tsc --noEmit` if the root script doesn't cover backend.
- Commit after each task; never bypass the gitleaks pre-commit hook.

---

### Task 1: Shared character-sheet module

**Files:**
- Create: `backend/shared/src/services/character-sheet.ts`
- Modify: `backend/shared/src/index.ts` (add export)

**Interfaces:**
- Produces:
  - `buildSheetCaptionPrompt(age: number | string, gender?: string | null): string`
  - `condenseAppearanceSheet(sheet: string): string` — returns only the `Subject:`/`Hair:`/`Eyes:` lines (fallback: first 2 lines if labels missing).
  - `generateAppearanceSheet(imageUrl: string, age: number | string, gender: string | null | undefined, openRouterKey: string): Promise<string | null>` — vision caption via OpenRouter; `null` on any failure (callers treat null as "no sheet").

- [ ] **Step 1: Write `character-sheet.ts`**

```typescript
// Character appearance sheets — canonical, reusable text descriptions of a
// character's look, generated ONCE from the uploaded photo (or, for legacy
// characters, from the existing render) and stored on characters.appearance_sheet.
//
// Format: compact labelled lines (Subject / Face / Eyes / Hair / Skin / Build),
// ~120-160 words, adapted from Dan Kieft's Pixar Prompter character template.
//
// SAFETY CONSTRAINTS (validated empirically, June 2026 — see
// scripts/experiments/character-*-passrate.py): describing a child's real
// clothing deterministically triggers Gemini's IMAGE_PROHIBITED_CONTENT
// filter; body descriptions must be framed as CARTOON proportions with a
// "slim, straight" torso. The caption prompt below bakes these in — do not
// add wardrobe or real-body-weight language.

export function buildSheetCaptionPrompt(age: number | string, gender?: string | null): string {
  const who = `${age}-year-old ${gender || 'child'}`;
  return (
    `You are helping an illustrator draw a friendly cartoon character based on a ${who}. ` +
    `Write a compact character sheet of labelled lines, one per line, in this exact format:\n` +
    `Subject: ${who}, skin tone, and a one-line personality read from the photo (e.g. cheerful, curious).\n` +
    `Face: overall face shape, the one most distinctive feature, plus nose and mouth shape.\n` +
    `Eyes: colour and shape; eyebrow colour and thickness.\n` +
    `Hair: exact length (short/chin-length/shoulder-length/long), colour, texture (straight/wavy/curly/coily), volume, and how it is worn.\n` +
    `Skin: matte, then EXACTLY ONE zoning line matched to the skin tone — for light skin: "pink nose tip, red translucent ear tips, softly flushed cheeks"; for medium/deep skin: "deep red-orange at the nose tip and ear rims, a plum-red flush across the cheeks". Never use the light zoning on deep skin.\n` +
    `Build: heads-tall for the age (toddler about 4 heads, child 6-10 about 5 heads), slim straight torso, rounded cuddly cartoon proportions.\n` +
    `RULES: at most 160 words total. Do NOT describe clothing. Never describe real body weight — always cartoon proportions. ` +
    `No ink or marks on skin. Do not mention the photo, identity, names, or that this is a real person. ` +
    `Output ONLY the labelled lines, no preamble.`
  );
}

// Condensed tier for maximum safety-filter reliability: just who they are,
// hair, and eyes. Used on the last-resort generation attempts and where
// prompt budget is tight (covers, multi-character pages).
export function condenseAppearanceSheet(sheet: string): string {
  const lines = sheet.split('\n').map((l) => l.trim()).filter(Boolean);
  const keep = lines.filter((l) => /^(Subject|Hair|Eyes):/i.test(l));
  return (keep.length ? keep : lines.slice(0, 2)).join('\n');
}

export async function generateAppearanceSheet(
  imageUrl: string,
  age: number | string,
  gender: string | null | undefined,
  openRouterKey: string
): Promise<string | null> {
  try {
    const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${openRouterKey}`,
        'Content-Type': 'application/json',
        'X-Title': 'KidsNovel Character Sheet',
      },
      body: JSON.stringify({
        model: 'google/gemini-2.5-flash',
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text: buildSheetCaptionPrompt(age, gender) },
            { type: 'image_url', image_url: { url: imageUrl } },
          ],
        }],
      }),
    });
    if (!resp.ok) {
      console.warn(`[character-sheet] caption HTTP ${resp.status}`);
      return null;
    }
    const data: any = await resp.json();
    const text = (data?.choices?.[0]?.message?.content || '').trim();
    return text || null;
  } catch (err: any) {
    console.warn(`[character-sheet] caption failed: ${err?.message || err}`);
    return null;
  }
}
```

- [ ] **Step 2: Export from `backend/shared/src/index.ts`** — add `export * from './services/character-sheet';` following the existing export style (read the file first and match it).

- [ ] **Step 3: Typecheck** — from `backend/shared`: `npx tsc --noEmit` (or the package's build script). Expected: clean.

- [ ] **Step 4: Commit** — `feat(shared): character appearance sheet helpers (caption prompt, condenser, vision call)`

---

### Task 2: Schema — `appearance_sheet` column + Sonnet 5 cost rates

**Files:**
- Modify: `backend/schema.sql` (characters table ~line 80-97; cost_config seeds ~line 605-608)

**Interfaces:**
- Produces: `characters.appearance_sheet TEXT` (nullable) — consumed by Tasks 3-5.

- [ ] **Step 1: Add the column** to the `characters` CREATE TABLE (after `render_url`): `appearance_sheet  TEXT,` AND, because schema.sql uses `CREATE TABLE IF NOT EXISTS` (existing DBs won't pick it up), add near the table an idempotent `ALTER TABLE public.characters ADD COLUMN IF NOT EXISTS appearance_sheet TEXT;` — check how schema.sql handles other post-hoc columns (e.g. `tickets.story_id`, `story_pages.previous_image_url`) and follow that exact pattern.

- [ ] **Step 2: Update cost_config seeds** — change the two Claude rows to Sonnet 5 rates and descriptions:

```sql
('ai.claude_sonnet_input_per_mtok', 1.85,   'per MTok',    'Claude Sonnet 5 input tokens (OpenRouter, EUR)',                     'ai'),
('ai.claude_sonnet_output_per_mtok', 9.23,  'per MTok',    'Claude Sonnet 5 output tokens (OpenRouter, EUR)',                    'ai'),
```

Check the INSERT's `ON CONFLICT` clause: if it is `DO NOTHING`, existing prod rows keep old rates — add an idempotent `UPDATE public.cost_config SET value_eur = ..., description = ... WHERE key = ...;` pair after the insert block so live DBs converge. Also update the "April 2026" comment to "August 2026".

- [ ] **Step 3: Commit** — `feat(schema): characters.appearance_sheet column + Sonnet 5 cost rates`

---

### Task 3: 02-characters — sheet generation + revised ladder + style refresh

**Files:**
- Modify: `backend/02-characters/src/routes/characters.ts` (POST /generate, ~lines 102-459; STYLE_PROMPTS ~lines 151-163)

**Interfaces:**
- Consumes: `generateAppearanceSheet`, `condenseAppearanceSheet` from `@kidsnovel/shared` (Task 1); `characters.appearance_sheet` (Task 2).
- Produces: every newly generated character row has `appearance_sheet` populated (NULL only if the caption call itself failed).

- [ ] **Step 1: Column migration guard.** Add near `ensureCharacterStylesMigrated` and await at the top of POST /generate:

```typescript
let appearanceSheetColumnPromise: Promise<void> | null = null;
function ensureAppearanceSheetColumn(): Promise<void> {
  if (appearanceSheetColumnPromise) return appearanceSheetColumnPromise;
  appearanceSheetColumnPromise = query(
    `ALTER TABLE characters ADD COLUMN IF NOT EXISTS appearance_sheet TEXT`
  ).then(() => {}).catch((err) => {
    appearanceSheetColumnPromise = null;
    throw err;
  });
  return appearanceSheetColumnPromise;
}
```

- [ ] **Step 2: Refresh STYLE_PROMPTS (`3d cartoon` + `pixar-like` keys) with Pixar-Prompter craft language and trimmed negations.** Replace both values with:

```
'3D feature-animation CGI, production CG, not photorealistic and not flat cartoon (Toy Story / Coco / Inside Out quality). Eyes built as spheres larger than the eye opening with a small iris in a wide band of white sclera and a thick upper eyelid casting a soft shadow — no dark outline around the eye. Matte skin with warm subsurface glow through the ears and fingertips. Hair built as a three-dimensional volume with a near-black occluded core and lit strands in front. Slightly exaggerated cartoon proportions — larger head and eyes relative to body, small nose. Soft volumetric studio lighting, warm colour grade, clearly a 3D animated movie still'
```

Leave the other styles' content unchanged, but in ALL FOUR user-facing style prompts reduce repeated "NOT a photograph" phrasing to at most one positive-framed occurrence (e.g. "clearly an illustration"). Update the `tail` constant (~line 208): drop `Clearly a 3D animated cartoon, not a photograph.` (the style line already carries the register; also the tail wrongly said "3D animated cartoon" even for watercolor/anime styles) — new tail: `` `Warm friendly smile. Pure white background (#FFFFFF), no shadows or gradients, single centered subject, 1:1 square.` ``

- [ ] **Step 3: Replace the caption tier system with the sheet.** Delete `CAPTION_INSTRUCTIONS`, `captionCache`, `ensureCaption` (~lines 230-285). In their place, start the sheet generation BEFORE the attempt loop so it runs concurrently with attempt 1:

```typescript
// Canonical appearance sheet — generated from the photo in parallel with
// attempt 1 (the happy path pays no extra latency), stored on the character
// row whichever attempt wins, and reused by the story services for
// consistent page/cover renders.
const sheetPromise = generateAppearanceSheet(character.image_url, character.age, character.gender, openRouterKey);
const FALLBACK_DESC = `a cheerful ${who} with a warm, friendly smile and rounded, cuddly cartoon proportions`;
const getSheet = async (tier: 'full' | 'condensed'): Promise<string> => {
  const sheet = await sheetPromise;
  if (!sheet) return FALLBACK_DESC;
  return tier === 'full' ? sheet : condenseAppearanceSheet(sheet);
};
```

In the attempt loop (~line 299-310), attempts 2-3 use `await getSheet('full')`, attempts 4-5 use `await getSheet('condensed')` (replacing the `rich`/`simple` tier logic — same `textPrompt(desc, attempt - 2)` call otherwise).

- [ ] **Step 4: Store the sheet on success.** Extend the success UPDATE (~line 390):

```typescript
const appearanceSheet = await sheetPromise; // may be null — stored as NULL, lazily backfilled later
const updatedCharacter = await queryOne(
  `UPDATE characters SET render_url = $1, appearance_sheet = $2, status = 'ready', completed_at = NOW()
   WHERE id = $3 RETURNING *`,
  [finalImageUrl, appearanceSheet, characterRecord.id]
);
```

Import `generateAppearanceSheet, condenseAppearanceSheet` from `@kidsnovel/shared`.

- [ ] **Step 5: Typecheck** — `npx tsc --noEmit` in `backend/02-characters`. Expected: clean.

- [ ] **Step 6: Commit** — `feat(characters): stored appearance sheet drives text-to-image fallback; craft-language style prompts`

---

### Task 4: 03-story-preview — Sonnet 5, sheet injection, lazy backfill, distinct side characters

**Files:**
- Modify: `backend/03-story-preview/src/routes/stories-preview.ts`

**Interfaces:**
- Consumes: `generateAppearanceSheet`, `condenseAppearanceSheet` from `@kidsnovel/shared`; `characters.appearance_sheet`.
- Produces: `generateAndUploadCharacterImage(sc, existingRenderUrl, appearanceSheet, openRouterKey, userId, storyId)` (new 3rd param); character sheets available (backfilled) for Task 5's page generation.

- [ ] **Step 1: Model bump** — line ~632: `model: 'anthropic/claude-sonnet-4.6'` → `'anthropic/claude-sonnet-5'`. Update the comment at ~line 620 (`// TEXT: OpenRouter -> Claude Sonnet 4`) to say Sonnet 5.

- [ ] **Step 2: Distinct side characters.** In `buildStoryPreviewSystemPrompt()` (~line 902), after the existing "CRITICAL: For user-provided characters..." line, add:

```
CRITICAL: Any NEW supporting character you invent must be clearly visually distinct from the user-provided characters and from each other — different hair colour/length, build, and colouring. Characters who share hair, age, and colouring get visually confused during image generation.
```

- [ ] **Step 3: Select + lazily backfill the sheet.** Extend the character fetch (~line 609) with `c.appearance_sheet, c.gender`. Where `existingRenderUrl` is resolved (~line 719-723), fetch `render_url, appearance_sheet, target_age, gender` in one query; if `appearance_sheet` is NULL and `render_url` exists, backfill:

```typescript
let appearanceSheet: string | null = null;
if (sc.character_id) {
  const baseChar = await queryOne(
    'SELECT render_url, appearance_sheet, target_age, gender FROM characters WHERE id = $1',
    [sc.character_id]
  );
  existingRenderUrl = baseChar?.render_url || undefined;
  appearanceSheet = baseChar?.appearance_sheet || null;
  if (!appearanceSheet && baseChar?.render_url) {
    // Legacy character from before sheets existed. The render is the source
    // of truth (and is a cartoon — no safety-filter risk), so caption it
    // once and store the result for every future story.
    appearanceSheet = await generateAppearanceSheet(baseChar.render_url, baseChar.target_age, baseChar.gender, openRouterKey);
    if (appearanceSheet) {
      await query('UPDATE characters SET appearance_sheet = $1 WHERE id = $2', [appearanceSheet, sc.character_id]).catch(() => {});
    }
  }
}
```

(Requires the same `ensureAppearanceSheetColumn` guard pattern as Task 3 Step 1, added to this service and awaited at the top of the preview POST handler — copy the function verbatim.)

- [ ] **Step 4: Inject into the story-character render prompt.** Change `generateAndUploadCharacterImage` signature to `(sc, existingRenderUrl, appearanceSheet: string | null, openRouterKey, userId, storyId)` and extend the prompt build (~line 806-812):

```typescript
const sheetClause = appearanceSheet ? ` Appearance:\n${appearanceSheet}` : '';
const prompt = `${basePrompt}${conservativeNote}${detail}${sheetClause}`.trim();
```

Update the call site (~line 725) to pass `appearanceSheet`.

- [ ] **Step 5: Condensed sheets on the cover.** Before the cover call (~line 744), collect per-character condensed sheets and append to the cover prompt. `doneChars` query (~line 737) gains `sc.character_id`; join to characters for sheets:

```typescript
const doneChars = await query(
  `SELECT sc.name, sc.image_url, c.appearance_sheet
   FROM story_characters sc LEFT JOIN characters c ON c.id = sc.character_id
   WHERE sc.story_id = $1 AND sc.image_url IS NOT NULL`,
  [story.id]
);
```

In `generateAndUploadCover`, add a `characterNotes: string` parameter appended to the prompt; build it at the call site:

```typescript
const characterNotes = doneChars
  .filter((c: any) => c.appearance_sheet)
  .map((c: any) => `${c.name} — ${condenseAppearanceSheet(c.appearance_sheet)}`)
  .join('\n');
```

and in the cover prompt: `` const prompt = `${coverPrompt}. High-quality children's book cover illustration, vibrant colors, engaging composition. NO text overlay.${characterNotes ? `\nCharacters:\n${characterNotes}` : ''}`; ``

- [ ] **Step 6: Import** `generateAppearanceSheet, condenseAppearanceSheet` from `@kidsnovel/shared`. Typecheck: `npx tsc --noEmit` in `backend/03-story-preview`. Expected: clean.

- [ ] **Step 7: Commit** — `feat(story-preview): Sonnet 5, appearance-sheet injection + lazy backfill, distinct side characters`

---

### Task 5: 04-story-generation — Sonnet 5, sheet in page prompts, style refresh

**Files:**
- Modify: `backend/04-story-generation/src/routes/stories-generation.ts`

**Interfaces:**
- Consumes: `condenseAppearanceSheet` from `@kidsnovel/shared`; sheets backfilled by Task 4 (04 does NOT backfill — by page-generation time Task 4 has already run for this story; a NULL sheet just means no sheet clause).
- Produces: `generateAndUploadPageImage(page, refs: Array<{url: string, name: string, sheet: string | null}>, openRouterKey, storyId, styleName)` — refs carry name+sheet, not bare urls.

- [ ] **Step 1: Model bump** — line ~322 `'anthropic/claude-sonnet-4.6'` → `'anthropic/claude-sonnet-5'`.

- [ ] **Step 2: Join sheets into `storyCharacters`** (~line 402):

```typescript
const storyCharacters = await query(
  `SELECT sc.id, sc.name, sc.image_url, sc.style, c.appearance_sheet
   FROM story_characters sc LEFT JOIN characters c ON c.id = sc.character_id
   WHERE sc.story_id = $1 AND sc.image_url IS NOT NULL`,
  [storyId]
);
```

- [ ] **Step 3: Pass name+sheet with each ref.** Everywhere `refUrls` is built (batch loop ~line 436-444 and retry loop ~line 484-492), build instead:

```typescript
let refs: Array<{ url: string; name: string; sheet: string | null }> = [];
if (Array.isArray(page.character_ids) && page.character_ids.length > 0) {
  refs = storyCharacters
    .filter((sc: any) => page.character_ids.includes(sc.id))
    .map((sc: any) => ({ url: sc.image_url, name: sc.name, sheet: sc.appearance_sheet || null }))
    .filter((r: any) => r.url);
} else if (storyCharacters.length > 0) {
  refs = storyCharacters.map((sc: any) => ({ url: sc.image_url, name: sc.name, sheet: sc.appearance_sheet || null })).filter((r: any) => r.url);
}
```

- [ ] **Step 4: Inject condensed sheets in `generateAndUploadPageImage`** (~line 777). New signature per Interfaces. Prompt build becomes:

```typescript
const sheetNotes = refs
  .filter((r) => r.sheet)
  .map((r) => `${r.name} — ${condenseAppearanceSheet(r.sheet!)}`)
  .join('\n');
const refClause = refs.length
  ? ` Characters MUST keep the same face, hair, and identity as their reference images — do not blend scene elements (animals, objects) into their appearance. Poses, expressions, and clothing may change to fit the scene.${sheetNotes ? `\nCharacter appearance notes:\n${sheetNotes}` : ''} High-quality children's book illustration, vibrant colors.`
  : ` High-quality children's book page illustration, vibrant colors.`;
```

and the image parts loop uses `refs.slice(0, 4)` pushing `r.url`.

- [ ] **Step 5: Refresh `STORY_STYLE_PROMPTS` (`3d cartoon` + `pixar-like`)** with the same craft-language value as Task 3 Step 2 (keep the trailing anti-watercolour clause this file needs: append `, clearly a 3D animated movie still, never watercolour`), and trim repeated negations in the other styles to one positive-framed register statement each.

- [ ] **Step 6: Import** `condenseAppearanceSheet` from `@kidsnovel/shared`. Typecheck: `npx tsc --noEmit` in `backend/04-story-generation`. Expected: clean.

- [ ] **Step 7: Commit** — `feat(story-generation): Sonnet 5, condensed sheet notes on page prompts, craft-language styles`

---

### Task 6: Verification

- [ ] **Step 1:** Root `npm run typecheck` and `npm run lint`. Expected: clean (pre-existing failures unrelated to these files are acceptable — report them).
- [ ] **Step 2:** Grep sweep: `anthropic/claude-sonnet-4.6` must have zero hits in `backend/`; `appearance_sheet` referenced in schema + all three services.
- [ ] **Step 3 (optional, needs OPENROUTER_API_KEY):** Extend `scripts/experiments/` with a small passrate check for the new sheet-based prompt on the known-hard test photo — validate the sheet caption generates and the text-to-image prompt passes the safety filter. If the key is unavailable locally, note it for a dev-deploy verification instead.
- [ ] **Step 4:** Report deploy steps to Thomas (backend deploy + one end-to-end character creation on dev). Deploys/pushes need his explicit OK.
