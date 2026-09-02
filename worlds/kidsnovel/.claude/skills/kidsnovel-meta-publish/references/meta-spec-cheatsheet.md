# Meta Ads spec cheatsheet (2026)

Compact reference for kidsnovel-meta-publish. Verify against [Meta's Marketing API docs](https://developers.facebook.com/docs/marketing-api/) for high-spend launches.

## Character limits — `link_data`

| API field | UI label | Recommended | Hard max | Renders in |
|-----------|----------|-------------|----------|-----------|
| `message` | Primary text | **125** | ~2200 | All placements. Truncated with "See more" past 125 on mobile. |
| `name` | Headline | **40** | 255 | All placements. FB Feed shows only ~27, Reels overlay ~10. Tighter is safer. |
| `description` | Description | **25** | — | Marketplace, Audience Network, FB Search Results, In-Stream Video. Often hidden. |
| `link_caption` | Display link | — | — | Optional. Keep short (`kidsnovel.com`). |

`copy_normaliser.py:primary_text()` and `headline()` enforce these.

## CTA enum (kidsnovel-relevant subset)

| `call_to_action.type` | UI label | Use when |
|------|----|---|
| `LEARN_MORE` | Learn More | Default — awareness / cold acquisition |
| `SHOP_NOW` | Shop Now | Direct purchase flow |
| `SIGN_UP` | Sign Up | App / account create |
| `DOWNLOAD` | Download | App install (App Store / Play) |
| `GET_OFFER` | Get Offer | Promo / discount push |
| `WATCH_MORE` | Watch More | Video-driven engagement |
| `SUBSCRIBE` | Subscribe | Subscription pitch |
| `BOOK_NOW` | Book Now | Reservation / event |
| `ORDER_NOW` | Order Now | Single-purchase flow |
| `CONTACT_US` | Contact Us | Lead-gen with form |
| `MESSAGE_PAGE` | Send Message | Messenger inbox |
| `WHATSAPP_MESSAGE` | Send WhatsApp Message | WhatsApp lead capture |

Default for kidsnovel launch: `LEARN_MORE`.

## Optimization-goal map (per ODAX objective)

| Campaign objective | Common optimization_goal | When |
|--------------------|--------------------------|------|
| `OUTCOME_AWARENESS` | `REACH`, `IMPRESSIONS`, `AD_RECALL_LIFT` | Top-funnel brand build |
| `OUTCOME_TRAFFIC` (default) | `LANDING_PAGE_VIEWS`, `LINK_CLICKS`, `ENGAGED_PAGE_VIEWS` | Drive parents to kidsnovel.com |
| `OUTCOME_ENGAGEMENT` | `POST_ENGAGEMENT`, `THRUPLAY`, `VIDEO_VIEWS` | Reels / TikTok-style hand-off |
| `OUTCOME_LEADS` | `LEAD_GENERATION`, `QUALITY_LEAD` | Email capture / waitlist |
| `OUTCOME_SALES` | `OFFSITE_CONVERSIONS` (requires pixel + `promoted_object`), `VALUE` | Direct purchase. Pixel-required. |
| `OUTCOME_APP_PROMOTION` | `APP_INSTALLS`, `IN_APP_VALUE` | iOS / Android install |

Default for kidsnovel launch: `OUTCOME_TRAFFIC` + `LANDING_PAGE_VIEWS`. Switch to `OUTCOME_SALES` once a pixel is on kidsnovel.com.

## Targeting locale IDs (Belgium NL)

| ID | Label |
|----|------|
| 5 | Dutch |
| 19 | Dutch (Belgium) |
| 6 | French |
| 21 | French (Belgium) |

For Belgium-NL launch: `locales: [5, 19]`. For Belgium-FR add `[6, 21]`.

## Country codes

`["BE"]` — Belgium. `["BE", "NL"]` if expanding to Netherlands. ISO 3166-1 alpha-2 throughout.

## Billing event vs optimization goal

| `billing_event` | What advertiser is charged for | Pair with |
|-----------------|--------------------------------|-----------|
| `IMPRESSIONS` (default) | Every 1000 impressions (CPM) | Most goals |
| `LINK_CLICKS` | Each click on a link | Only `LINK_CLICKS` opt goal |
| `POST_ENGAGEMENT` | Each engagement | Only `POST_ENGAGEMENT` opt goal |
| `VIDEO_VIEWS` | Each video view | Only `VIDEO_VIEWS` opt goal |

Default for kidsnovel: `IMPRESSIONS`.

## CBO vs ABO

| | CBO (kidsnovel default) | ABO |
|--|--|--|
| Budget on | Campaign | Ad set |
| Set on `ads_create_campaign` | `campaign_daily_budget` (cents) | — |
| Set on `ads_create_ad_set` | — | `daily_budget` (cents) |
| Best for | Algorithmic reallocation across ad sets | Manual control per ad set |

CBO is what we use. Never set `daily_budget` on the ad set during bootstrap.

## Creative JSON shape (for `ads_create_ad`)

```json
{
  "object_story_spec": {
    "page_id": "<FB_PAGE_ID>",
    "instagram_user_id": "<IG_USER_ID>",
    "link_data": {
      "link": "https://kidsnovel.com/?utm_source=meta&utm_medium=paid_social&utm_campaign=launch-be-nl&utm_content=row7&utm_term=vlaamse-start-up-trust",
      "message": "<≤125 chars>",
      "name": "<≤40 chars>",
      "description": "<≤25 chars, optional>",
      "image_url": "https://d8j0ntlcm91z4.cloudfront.net/.../hf_*.png",
      "call_to_action": {
        "type": "LEARN_MORE",
        "value": {"link": "<same as link>"}
      }
    }
  }
}
```

For VIDEO ads: replace `link_data` with `video_data` and use `video_id` (uploaded via `act_/advideos`) instead of `image_url`. Not implemented in v1 of this skill.

## Special Ad Categories

Reserved for the four legal categories. **Do NOT tag kidsnovel — it's consumer goods, not a Special Ad Category.**

| Value | When required |
|-------|--------------|
| `HOUSING` | Housing ads (rentals, sales) |
| `CREDIT` | Credit cards, loans |
| `EMPLOYMENT` | Job ads |
| `ISSUES_ELECTIONS_POLITICS` | Political / issue ads |

Default in `.meta-config.json`: `default_special_ad_categories: []`.

## Common Marketing API errors

| Error | Likely cause | Fix |
|-------|-------------|-----|
| `Performance goal isn't available` | OUTCOME_SALES without `promoted_object` containing `pixel_id` | Either set pixel_id + `promoted_object`, or switch to OUTCOME_TRAFFIC |
| `Image not found` / `Failed to fetch image_url` | Meta couldn't fetch the URL | Verify the URL is publicly fetchable; if not, pre-upload via `act_/adimages` |
| `Invalid parameter` on `targeting` | Targeting JSON malformed | `targeting` must be a STRING (JSON-encoded), not an object |
| `(#100) Invalid parameter` on bootstrap | Trying to set `daily_budget` on ad set under CBO | Don't pass `daily_budget` — CBO inherits from campaign |
| `(#272) Page Token Required` | Page hasn't granted ads permission | Reconnect Page in Business Manager |

## Hierarchy quick-reference

```
ad_account_id  (act_<id>, but Meta MCP wants numeric without prefix)
   └─ Campaign  (objective + buying_type + CBO budget)
        └─ Ad Set  (targeting + optimization_goal + billing_event)
             └─ Ad  (creative JSON: object_story_spec → link_data)
```

All entities are PAUSED on create. Activation is independent per level (children don't auto-activate).
