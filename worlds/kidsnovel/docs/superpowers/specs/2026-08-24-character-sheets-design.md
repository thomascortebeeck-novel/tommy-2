# Character Sheets, Safer Image Generation & Story-Model Upgrade

**Date:** 2026-08-24
**Status:** Approved by Thomas (design discussion, 2026-08-24)
**Inspiration:** Dan Kieft's Pixar Prompter (character-sheet template + design rules), adapted from video production to storybook illustration.

## Problem

1. **Child-photo safety blocks.** Character creation attaches the uploaded child photo to Gemini 2.5 Flash Image (image-to-image). Google's `IMAGE_PROHIBITED_CONTENT` filter blocks many of these. The current fallback captions the photo into a throwaway 1–4 sentence description that is generated ad hoc and never stored — so likeness quality varies by attempt and nothing reusable is kept.
2. **No canonical appearance record.** Story preview/generation re-derive character appearance per story, causing cross-page inconsistency.
3. **Old story model.** Story text uses `anthropic/claude-sonnet-4.6`.

## Design

### 1. Stored character sheet

- New column: `characters.appearance_sheet TEXT` (idempotent `ADD COLUMN IF NOT EXISTS` in `backend/schema.sql` + startup migration in the characters service, same pattern as `character_styles.active`).
- Generated **always** at character creation — including when image-to-image succeeds — by `google/gemini-2.5-flash` (vision) from the uploaded photo plus name/age/gender. Captioning a child photo is allowed; only image *generation* with an attached minor photo gets blocked.
- **Format** — compact labelled lines (~120–160 words; it is injected into every story prompt, so short matters):
  - `Subject:` age, sex, skin tone, one-line personality
  - `Face:` shape, the one standout feature, cheeks/nose/mouth
  - `Eyes:` colour and shape; eyebrows
  - `Hair:` exact length, colour, texture, how it's worn
  - `Skin:` matte, plus the correct zoning setting (see §5.1)
  - `Build:` heads-tall for age (toddler ≈ 4, child 6–10 ≈ 5) + "slim, straight torso, rounded cuddly cartoon proportions"
- **Safety constraints baked into the caption prompt** (validated empirically in June 2026 experiments):
  - Never describe clothing (deterministically triggers the block; storybook characters change outfits per scene anyway).
  - Body always framed as cartoon proportions, torso "slim, straight and flat"; never real-child body weight, never "round belly"/"full cheeks" phrasing.
  - No ink/marks on skin; no mention of the photo, identity, or that this is a real person.

### 2. Revised generation ladder (`backend/02-characters/src/routes/characters.ts`)

| Attempt | Flow | Appearance source |
|---|---|---|
| 1 | image-to-image (unchanged — best likeness when it passes) | attached photo |
| 2–3 | text-to-image | full appearance sheet |
| 4–5 | text-to-image | condensed sheet: `Subject` + `Hair` + `Eyes` lines only (reliability tier) |

- The sheet caption call runs **in parallel** with attempt 1, so the happy path pays no added latency and the sheet is always stored regardless of which attempt wins.
- The two alternating prompt framings and temperature jitter stay as-is.
- If the caption call itself fails, fall back to the current generic description and store nothing (sheet stays NULL; lazy backfill covers it later).

### 3. Story injection (`backend/03-story-preview`, `backend/04-story-generation`)

- Wherever character image prompts are assembled (story-character renders, cover, page images), append the stored `appearance_sheet` as the canonical appearance text alongside the existing reference images.
- Story **text** pipeline logic is untouched (it already works well) apart from the model id (§4).
- **Lazy backfill:** characters without a sheet get one generated from their `render_url` on first story use, then stored. The render is a cartoon (no safety risk) and, per the Pixar Prompter, "the render is the source of truth."

### 4. Story model upgrade

- `anthropic/claude-sonnet-4.6` → `anthropic/claude-sonnet-5` in both story services (sweep the whole backend for other occurrences).
- Verified on OpenRouter 2026-08-24: `anthropic/claude-sonnet-5` at $2.00/MTok input, $10.00/MTok output — cheaper than sonnet-4.6 ($3/$15).
- Update `cost_config` seed rates in `backend/schema.sql`: input ≈ €1.85/MTok, output ≈ €9.23/MTok (same USD→EUR rate as the existing April 2026 rows), with updated descriptions.

### 5. Image-quality improvements from the Pixar Prompter

1. **Skin zoning per skin tone.** The caption step picks the correct zoning line: *light* (pink nose tip, red translucent ear tips, flushed cheeks) or *deep* (deep red-orange nose tip and ear rims, plum-red cheek flush). The light treatment on dark skin renders grey/dead — this is both a quality and a fairness fix.
2. **Craft language in the "3D Cartoon" style prompt** (`STYLE_PROMPTS`): eye construction (small iris in a wide band of white sclera, thick upper eyelid casting a shadow, no dark outline), "matte skin with warm subsurface glow through ears and fingertips," hair as "a deep three-dimensional volume with a near-black occluded core and lit strands in front." Construction, not vibe.
3. **Trim negations.** One positive framing up front ("production CG, not photorealistic and not flat cartoon") replaces the repeated "NOT a photograph" instances; negative instructions are the weakest kind and dilute the prompt.
4. **Distinct side characters.** Add one line to the story outline prompt instructing that AI-invented supporting characters be clearly distinct from the main character in hair, build, and colouring (shared traits cause visual blending during generation).

## Out of scope (future)

- Multi-pose turnaround sheets (Pixar Prompter Format B) for the story-to-video feature. The stored sheet text is the input that feature will need; nothing extra is built now.
- Edit-style admin regeneration ("state only what changes" against the existing render).
- Re-deriving the sheet from the final render after generation.

## Testing & verification

- Extend the `scripts/experiments/character-*-passrate.py` approach: validate the new sheet-based text-to-image prompt passes the safety filter on the known-hard test photo (5-attempt combined success should stay ~100%).
- `npm run typecheck` + `npm run lint`.
- Deploy to dev; create a character end-to-end (photo → sheet stored → render), then a story preview confirming sheet injection appears in prompts and renders stay consistent.
