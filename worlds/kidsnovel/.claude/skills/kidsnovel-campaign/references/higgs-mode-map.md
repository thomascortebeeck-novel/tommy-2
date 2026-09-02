# Higgsfield model + mode picker

Decision rules for filling **Q (Higgs Model)** and **R (Higgs Mode)** on each slate row. Don't make the user pick — apply this table.

## Decision tree

```
1. Is Type=image?
   └─ Format contains "Soul" or "lifestyle (with character)"?
      ├─ YES → soul_cinematic   (Soul-locked still)
      └─ NO →
         ├─ Format=Hero/product/studio/carousel → marketing_studio_image
         └─ Format=Hyper Motion/cinematic still → cinematic_studio_3_0

2. Is Type=video?
   └─ Format starts with "UGC" →
      ├─ "UGC talking head"  → marketing_studio_video, mode=ugc
      ├─ "UGC unboxing"      → marketing_studio_video, mode=ugc_unboxing
      ├─ "UGC how-to"        → marketing_studio_video, mode=ugc_how_to
      └─ default UGC          → marketing_studio_video, mode=ugc
   └─ Format = "Cinematic short" / "TV spot" → marketing_studio_video, mode=tv_spot
   └─ Format = "Cinematic hero (Hyper Motion)" → cinematic_studio_video_v2  (no mode)
   └─ Format = "Product showcase / macro shot" → marketing_studio_video, mode=product_showcase
   └─ Format = "Product review" → marketing_studio_video, mode=product_review
   └─ Format = "Motion graphic typography" → seedance_2_0  (text-led prompt)
   └─ Format = "Wild card concept" → marketing_studio_video, mode=wild_card

3. Is Type=carousel?
   └─ Per-card type=image → recurse into rule 1 for each card
```

## Aspect → resolution defaults

| Aspect | Image resolution | Video resolution | Default duration (video) |
|--------|------------------|------------------|--------------------------|
| 9:16 | 1k (or 2k for hero) | 1080p | 15 s |
| 4:5 | 1k | 1080p | 15 s |
| 1:1 | 1k | 720p | 15 s |
| 16:9 | 1k | 1080p | 15 s (6 s for bumper) |
| 1.91:1 | 1k | n/a | n/a |

`marketing_studio_image` accepts `1k|2k|4k`; default `1k` unless the slate says "hero" or "PMax landscape".
`marketing_studio_video` accepts `480p|720p|1080p`; default `1080p` for 9:16, `720p` otherwise to save credits.

## Audio defaults

`marketing_studio_video` `--generate_audio true` when:
- Format starts with `UGC` (audio is part of the native feel)
- Mode is `tv_spot`
- Hook archetype is `Sensory ASMR`

Otherwise `false` — saves credits, audio added in post.

## Prompt assembly

Prompt for `higgsfield generate create` =
```
<Concept/Visual from column H>.

Hook (0-1.5s): <column I>.
On-screen text: <column J>.

Style: kidsnovel brand — warm, whimsical, premium-but-attainable.
Brand colors: blue #b3d5f6, yellow #fbf2a6, lavender #e2ddf7.
Typography: Schoolbell display, Urbanist body.

Negative: AI-jargon, technical claims, cluttered text, real identifiable children without release.
Composition: respect Reels/Stories safe zone (no critical text in top 14% / bottom 20% / sides 6%).
```

Append `--web_product_ids <id>` from cache when available.
Append `--avatars <id>` for UGC modes when a trained avatar is in scope.
Append `--input_images <upload_id>` for `marketing_studio_image` when there's a reference photo.

## Model fallbacks (if first choice fails or is overloaded)

| First choice | Fallback 1 | Fallback 2 |
|--------------|-----------|-----------|
| `marketing_studio_video` (mode=ugc) | `seedance_2_0` | `kling3_0` |
| `marketing_studio_video` (mode=tv_spot) | `veo3_1` | `cinematic_studio_video_v2` |
| `marketing_studio_image` | `nano_banana_2` | `flux_2` |
| `cinematic_studio_3_0` | `cinematic_studio_2_5` | `marketing_studio_image` |
| `cinematic_studio_video_v2` | `veo3_1` | `seedance_2_0` |
| `soul_cinematic` | `nano_banana_2` (with Soul ref via input_images) | — |

Don't auto-fallback silently — surface the model swap to the user before resubmitting.
