---
name: kidsnovel-narration
description: Use when generating a per-scene ElevenLabs API call for a kidsnovel video scene — pick voice + model + voice_settings from the scene's delivery notes, audio tags, and language. Use when picking which ElevenLabs model (eleven_multilingual_v2 / eleven_v3 / eleven_flash_v2_5) fits a scene's audio-tag presence. Use when emitting the curl command + request JSON to synthesize a scene's MP3. Use when the per-scene narration text needs to honor the warm/bedtime kidsnovel voice anchor.
---

# kidsnovel-narration

Phase B.4 of the kidsnovel content pipeline. Takes a Scene Storyboard row and emits an ElevenLabs TTS request (voice_id + model_id + voice_settings + curl). Operator runs the curl; resulting MP3 path goes into the scene's `Audio MP3 URL` column.

## When to invoke

- A Scene Storyboard row has non-empty `Narration Text`
- Delivery notes describe a kidsnovel cadence (warm / bedtime / confiding / playful / professional / closing)
- Voice tag selection needed (`[whispers]`, `[soft]`, `[laughs]` → eleven_v3)
- The campaign's voice_id needs to propagate to a new scene
- An operator needs the curl command to actually synthesize the MP3

Do NOT use for: text generation (defer to `kidsnovel-copy`). Video prompt (defer to `kidsnovel-video-storyboard`). Stitching scenes (defer to `kidsnovel-video-stitcher`). Voice cloning training.

## Hard rules

1. **Voice consistency per campaign.** voice_id comes from `.config.json:elevenlabs_voice_id` — never per-scene override unless the campaign explicitly asks for a different voice on a specific scene.
2. **Auto-pick model from text content.** If `Narration Text` contains any `[bracketed_tag]` → `eleven_v3`. Else `eleven_multilingual_v2`. Operator can override but the default is mechanical.
3. **Delivery-notes map deterministically to settings.** See `references/voice-picker.md`. The skill never invents settings; it looks them up.
4. **API key stays in env.** Never inline `ELEVENLABS_API_KEY` in the emitted JSON or curl — always `${ELEVENLABS_API_KEY}` placeholder so the file is safe to commit.
5. **Output format = `mp3_44100_128`** v1. Single format keeps stitch logic simple.
6. **Audio tags only with eleven_v3.** Other models ignore them silently — that's worse than failing loud. Skill warns if it sees tags + non-v3 model.

## Workflow

1. Read the scene row JSON (stdin or `--scene-row N` against the live Sheet)
2. Read `.config.json` for `elevenlabs_voice_id` (campaign default)
3. Detect audio tags in `Narration Text` → pick model
4. Apply delivery-notes → voice_settings via lookup
5. Emit:
   - `request.json` saved to `.cache/scene_<scene_id>_request.json`
   - `curl.sh` line printed to stdout
   - Resolved settings + chosen model echoed for operator inspection

## Pre-flight checklist

- [ ] Campaign config has `elevenlabs_voice_id` set (run `meta_config.py validate --bootstrapped` for parity)
- [ ] `ELEVENLABS_API_KEY` env var present in operator shell before curl
- [ ] Scene row's `Narration Text` is non-empty
- [ ] Scene row's `Delivery Notes` use vocabulary the picker recognizes (warm/bedtime/calm/etc.)

## Common rationalizations (and the reality)

| Excuse | Reality |
|--------|---------|
| "Stability 0.2 — really expressive!" | Below 0.3 the voice gets unstable across renders. Cap at 0.3 for kidsnovel; warm/bedtime sits at 0.4. |
| "I'll just inline the API key in the JSON, faster." | Never commits-safe. Skill blocks this; emits the env var placeholder. |
| "Audio tags work fine with multilingual_v2." | Silently ignored. The text reads literally as `[whispers] Voor jouw kindje` which is worse than no tags. Use v3 or strip the tags. |
| "Different voice per scene — variety!" | Reads as production error to the listener. Stick to one campaign voice. |
| "Skip the JSON cache — just curl inline." | Cache file is the audit trail. Don't skip. |

## Red flags — STOP

- About to emit a request with no `elevenlabs_voice_id` resolved
- About to set stability < 0.3 or > 0.8
- Audio tags present but model is not `eleven_v3`
- API key literal in any output file
- voice_settings.style > 0.7 for a kidsnovel scene (too exaggerated)

## Files in this skill

| Path | Purpose |
|------|---------|
| `SKILL.md` | This file |
| `references/voice-picker.md` | Voice catalog + keyword→settings table + audio-tag reference |
| `scripts/synthesize.py` | Stdin: scene row JSON → emits cached request + curl command |

## Sources

- `references/voice-picker.md` — voice + model + settings lookup tables
- ElevenLabs API: `POST /v1/text-to-speech/{voice_id}` (https://elevenlabs.io/docs/api-reference/text-to-speech/convert)
- Models: `eleven_multilingual_v2`, `eleven_v3`, `eleven_flash_v2_5` (https://elevenlabs.io/docs/overview/capabilities/text-to-speech)
- Sibling skill `kidsnovel-video-storyboard` (emits Scene Storyboard rows with narration + delivery notes)
- Sibling skill `kidsnovel-video-stitcher` (consumes the MP3 path this skill produces)
