# ElevenLabs voice picker + delivery-notes → settings

Single source of truth for picking voice + model + settings per scene.

## Voice catalog (campaign-config-level — one voice per campaign for consistency)

| Voice ID | Name / vibe | Language strength | When to use |
|----------|-------------|-------------------|-------------|
| (TBD — clone) | "kidsnovel-default" custom voice | NL-BE native | Eventually — single brand voice across all campaigns |
| `EXAVITQu4vr4xnSDxMaL` | Sarah — warm female | NL strong, multilingual | Default v1 — bedtime narrator, parent-talk |
| `21m00Tcm4TlvDq8ikWAM` | Rachel — calm female | EN/multilingual | TV-spot voiceover, professional read |
| `pNInz6obpgDQGcFmaJgB` | Adam — male warm | EN/multilingual | Dad-narrator angles |
| `g5CIjZEefAph4nQFvHAz` | Ethan — soft warm male | Multilingual | "Bedtime dad" voice; gentle close-outs |

The voice_id lives in `.config.json` (campaign-level), not per scene. The storyboard skill leaves the Scene Storyboard column `ElevenLabs Voice ID` empty; the narration skill fills it from the campaign config at synth time.

## Model picker

| Model ID | Best for | Audio tags? |
|----------|----------|-------------|
| `eleven_multilingual_v2` | Default. NL-BE quality is strong; consistent intonation. | Limited (descriptive cues in text work; explicit tags ignored) |
| `eleven_v3` | When delivery_notes call for `[whispers]`, `[laughs]`, `[soft]`, `[excited]`, `[sighs]` audio tags inline | Full audio-tag support |
| `eleven_flash_v2_5` | Iteration / fast renders / placeholder narration during dev | No audio tags; lower quality |

Auto-pick rule: if `Narration Text` contains any `[bracketed_tag]` → use `eleven_v3`; else `eleven_multilingual_v2`.

## Delivery-notes → voice_settings mapping

`voice_settings` has 4 fields. Defaults below are kidsnovel anchors; the skill maps `Delivery Notes` keywords to overrides.

| Field | Default | Range | What it does |
|-------|---------|-------|--------------|
| `stability` | 0.4 | 0.0–1.0 | Lower = broader emotional range; higher = monotone steady |
| `similarity_boost` | 0.75 | 0.0–1.0 | Higher = closer to source voice; small latency cost |
| `style` | 0.4 | 0.0–1.0 | Higher = amplifies source style; can over-exaggerate |
| `use_speaker_boost` | true | bool | Boost speaker clarity |

### Keyword → override table

| Keyword(s) in delivery_notes | stability | style | Notes |
|------------------------------|-----------|-------|-------|
| "warm", "bedtime", "soft", "slow", "intimate" | 0.4 | 0.4 | kidsnovel anchor — default |
| "confiding", "hushed", "whisper" | 0.5 | 0.5 | + recommend `[whispers]` tags around brand mention → eleven_v3 |
| "energetic", "excited", "upbeat", "punchy" | 0.3 | 0.6 | Use sparingly — usually off-brand |
| "calm", "narrator", "professional", "TV-spot" | 0.7 | 0.2 | Stable, broadcast-style read |
| "gentle landing", "closing", "soft close" | 0.5 | 0.3 | For final scene |
| "playful", "wonder" | 0.4 | 0.5 | A touch more expressive than default |

When multiple keywords match, last-match wins. Skill emits the resolved settings for the operator to inspect before the curl.

## Audio tags (eleven_v3 only)

Inline in `Narration Text`. Examples:

| Tag | Effect |
|-----|--------|
| `[whispers]` | Drops volume + intimacy |
| `[soft]` | Tender, breathy delivery |
| `[laughs]` | Inserts a chuckle |
| `[sighs]` | A breath / exhale |
| `[excited]` | Lifts energy briefly |
| `[curious]` | Lilting up-intonation |
| `[sarcastic]` | NOT for kidsnovel — avoid |

Common pattern for brand mention:
```
Élke avond een nieuw verhaal. [soft] Voor jouw kindje.
```

## Output format

```
mp3_44100_128   ← v1 default. Good balance for ffmpeg mux.
```

Other supported:
- `mp3_22050_32` — low-quality preview
- `mp3_44100_192` — higher bitrate
- `pcm_44100` — uncompressed (large)

## Per-scene contract (what the skill emits)

```json
{
  "scene_row": 14,
  "voice_id": "EXAVITQu4vr4xnSDxMaL",
  "model_id": "eleven_v3",
  "voice_settings": {"stability": 0.5, "similarity_boost": 0.75, "style": 0.5, "use_speaker_boost": true},
  "text": "Élke avond een nieuw verhaal. [soft] Voor jouw kindje.",
  "output_format": "mp3_44100_128",
  "curl": "curl -X POST 'https://api.elevenlabs.io/v1/text-to-speech/EXAVITQu4vr4xnSDxMaL?output_format=mp3_44100_128' -H 'xi-api-key: <YOUR_ELEVENLABS_API_KEY>' -H 'Content-Type: application/json' -d @scene_s02_request.json -o scene_s02.mp3"
}
```

Skill writes the request JSON to `.cache/scene_<id>_request.json` for the operator to inspect / curl manually (v1 = operator-driven; Phase 2 = server-side).
