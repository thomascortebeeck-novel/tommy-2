# Seedance 2.0 / Kling 3.0 / Veo 3.1 — prompt cheatsheet

Distilled from the 2026 model docs (Veo 3.1, Kling 3.0, Seedance 2.0 prompt guides — see plan sources). Used by `kidsnovel-video-storyboard.scripts/storyboard.py` when it emits the `Video Prompt JSON` column for each scene.

## 6-step formula (Seedance 2.0 official)

Lead with **subject** → **scene** → **action** → **camera** → **lighting** → **style**. Place the most important element first; the model anchors attention to it.

```
[SUBJECT] in [SCENE], [ACTION], camera [CAMERA MOTION + FRAMING + ANGLE], lighting [LIGHTING DESCRIPTION], style [STYLE NOTES]
```

Example (kidsnovel):
```
A 5-year-old boy in a football kit, on a couch in a warm Belgian living room at dusk, looking down at an iPad and smiling when he sees his name on the cover, camera slowly pushes in to 35mm framing at eye-level, lighting is warm motivated lamp from upper-left as key with cool window backlight as rim, style is children's-publishing pastel, soft, no neon.
```

## Per-model preferences

| Model | Best for | Prompt style | Length sweet spot |
|-------|----------|-------------|-------------------|
| `seedance_2_0` | Multi-shot, audio + motion + lip-sync in one pass | Flattened 6-step formula | 5–10s |
| `kling3_0` | Long-duration 9:16 with strong motion physics | Short, vivid phrases; multi-shot supported but works on simple too | 5–10s, can stretch to 30s |
| `veo3_1` | General-purpose, top text-prompt adherence | Accepts JSON-style structured prompts | 5–8s |
| `cinematic_studio_video_v2` | CGI / cinematic, camera physics-aware | Cinematic-language friendly | 4–8s |

## JSON-style prompt (Veo 3.1)

```json
{
  "subject": "5-year-old boy in football kit",
  "scene": "couch in warm Belgian living room at dusk",
  "action": "looks down at iPad, smiles seeing his name on the cover",
  "camera": {"motion": "slow push-in", "framing": "medium close-up, 35mm", "angle": "eye-level"},
  "lighting": "warm motivated lamp from upper-left key, cool window backlight rim",
  "style": "warm whimsical children's-publishing aesthetic, soft pastels, no neon",
  "duration_seconds": 4,
  "negative": "neon, oversaturated, 3D plastic, real identifiable children, harsh shadows, hallucinated wordmark"
}
```

The storyboard skill emits BOTH the JSON (for Veo) AND the flattened formula (for Seedance/Kling) — the asset skill picks which to send based on the model.

## Lighting prompt language (biggest quality lever per the research)

If you change ONE thing in a prompt, change the lighting line. Always specify:

| Dimension | Vocabulary |
|-----------|-----------|
| **Direction** | "from upper-left", "from above", "side-lit", "back-lit", "front-lit" |
| **Quality** | "soft diffused", "hard direct", "wrapping", "specular" |
| **Temperature** | "warm tungsten" (~2700K), "neutral daylight" (~5000K), "cool window" (~6500K) |
| **Motivation** | "motivated lamp", "motivated window", "ambient", "practical" |
| **Mood word** | "golden hour wash", "bedtime soft", "studio editorial", "overcast diffused" |

Default for kidsnovel scenes: **warm motivated lamp from upper-left + cool window backlight rim + soft fill**. Reads as "Belgian living room at evening hour, but premium."

## Negative-prompt anchors (always include)

```
neon
oversaturated
3D plastic look
real identifiable children
harsh shadows
hallucinated kidsnovel wordmark
generic stock-photo feel
hyperrealistic illustrations on the app screen
```

## Multi-shot prompting (Seedance 2.0 + Kling 3.0)

Both support describing multiple consecutive shots in a single prompt for dynamic storytelling. The kidsnovel storyboard skill does NOT use multi-shot — it generates one scene per Higgsfield job so we can control duration / model / cost per scene. Multi-shot is reserved for Path-A (single render).

## Common pitfalls (avoid in every scene)

- Vague subject ("a person") — anchors weak attention
- No motion verb in the action line — videos require movement
- Forgetting `duration_seconds` — Higgsfield defaults to 15s which is rarely what we want per scene
- Stacking 3+ static adjacent scenes — boring
- Putting the negative-prompt in the middle of the positive prompt — keep negatives separated
