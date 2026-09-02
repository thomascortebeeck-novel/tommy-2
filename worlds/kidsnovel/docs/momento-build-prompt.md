# Momentō — Claude Code Build Prompt

> Paste everything below the `---` into a new Claude Code session at the root of an empty repo. Replace `<<...>>` placeholders before pasting (or let Claude prompt you for them).

---

# Build Momentō

You are bootstrapping **Momentō** — a Pinterest-style local event discovery app. Events are called **Momentos**. The "Ō" with macron is part of the brand and must appear in code, copy, and UI text wherever the app name is shown.

| Item | Value |
|---|---|
| App name | **Momentō** (always render with macron Ō) |
| Events | **Momentos** |
| Domain | `momento.community` |
| Support email | `info@momento.community` |
| Bundle / Application ID | `community.momento.app` (iOS + Android) |
| Tagline | *Find what's happening around you, right now* |

## 1. Tech stack (locked)

| Layer | Choice |
|---|---|
| Mobile + web | **Flutter 3.24+** (single codebase: iOS, Android, Web) |
| Auth | Firebase Auth (Google, Apple, Email/Password) |
| Database | **Cloud Firestore** (primary — no SQL DB) |
| Storage | Firebase Storage |
| Backend logic | Firebase Cloud Functions (TypeScript, 2nd gen, region `europe-west1`) |
| Maps | `google_maps_flutter` + Google Maps Geocoding API |
| State | **Riverpod 2** (`flutter_riverpod`) |
| Routing | **`go_router`** |
| Masonry grid | `flutter_staggered_grid_view` |
| Geo queries | `geoflutterfire_plus` (geohash on Firestore) |
| Image cache | `cached_network_image` |
| Payments (v2) | `flutter_stripe` — **do not install yet, stub the freemium gate** |

**No** Capacitor. **No** microservices. **No** OpenRouter/AI. **No** Instagram OAuth in v1.

## 2. Project identifiers

**Locked (use these verbatim — do not invent variants):**

- App name: **Momentō**
- iOS Bundle ID + Android applicationId: `community.momento.app`
- Production domain: `momento.community`
- Support / contact email: `info@momento.community`
- GitHub repo: `https://github.com/momento-community/momento.git`

**Ask the user once on first run:**

- GCP / Firebase project ID (prod) and dev project ID
- Dev hosting domain (e.g. `<project>-dev.web.app`)
- Google Maps API keys (one per platform: iOS, Android, Web)
- Apple Developer Team ID (for `ios/Runner.xcodeproj` signing)

Write everything into `lib/config/env.dart` (keys via `--dart-define`, never committed) and document the canonical values in `CLAUDE.md`.

## 3. Repo layout

```
momento/
├── lib/
│   ├── main.dart                  # entry; Firebase.initializeApp + ProviderScope
│   ├── app.dart                   # MaterialApp.router + theme
│   ├── config/
│   │   ├── env.dart               # project IDs, API keys
│   │   ├── theme.dart             # ColorScheme + TextTheme from §5
│   │   └── router.dart            # go_router config
│   ├── core/
│   │   ├── firebase/              # FirebaseAuth + Firestore + Storage providers
│   │   ├── models/                # Momento, AppUser, Transaction, Follow (freezed)
│   │   ├── repositories/          # MomentoRepository, UserRepository, etc.
│   │   └── widgets/               # MomentoCard, CategoryChip, FilterSheet, MOmentoLogo
│   ├── features/
│   │   ├── discover/              # Screen 1
│   │   ├── momento_detail/        # Screen 2 (slide-up route + swipe-down dismiss)
│   │   ├── map/                   # Screen 3
│   │   ├── create/                # Screen 4
│   │   ├── my_moments/            # Screen 5
│   │   ├── profile/               # Screen 6
│   │   ├── organizer/             # Organizer detail (same pattern as momento detail)
│   │   ├── auth/                  # Onboarding + Auth (Screens 9 & 10)
│   │   └── splash/                # Screen 8
│   └── shared/
│       └── time_selector.dart     # global time-selector state (Riverpod)
├── functions/                     # Cloud Functions (TypeScript)
│   ├── src/
│   │   ├── index.ts
│   │   ├── conflictCheck.ts       # onCreate momento — 50m + time-overlap reject
│   │   ├── autoExpire.ts          # scheduled, every 15 min
│   │   └── stripe/                # v2 — stubbed file with TODO header
│   └── package.json
├── firestore.rules
├── firestore.indexes.json
├── storage.rules
├── firebase.json
├── android/
├── ios/
├── web/
├── .github/workflows/
│   ├── deploy-hosting.yml         # on push to main → flutter build web + firebase deploy
│   ├── deploy-functions.yml
│   └── deploy-rules.yml
├── CLAUDE.md
└── README.md
```

## 4. Firestore schema

Define `freezed` models matching these. Field names are lowerCamelCase in Dart, snake_case in Firestore (use `@JsonKey`).

### `users/{uid}`
| Field | Type | Notes |
|---|---|---|
| `display_name` | string | |
| `email` | string | |
| `avatar_url` | string | Firebase Storage URL |
| `bio` | string | |
| `location_city` | string | |
| `instagram_handle` | string? | v2 — keep field, leave null |
| `flares_organized_count` | int | rename: `momentos_organized_count` |
| `freemium_used` | int | 0–5, lifetime, never resets |
| `is_premium` | bool | |
| `stripe_customer_id` | string? | v2 |
| `created_at` | timestamp | |

### `momentos/{id}`
| Field | Type | Notes |
|---|---|---|
| `title` | string | |
| `description` | string | |
| `category` | string | enum: art \| music \| food \| nightlife \| fashion \| sports \| markets \| culture \| comedy \| wellness \| kids \| other |
| `start_datetime` | timestamp | |
| `end_datetime` | timestamp | max start + 5 days |
| `duration_days` | int | `ceil((end - start) / 86400)` |
| `location_address` | string | |
| `location_geopoint` | GeoPoint | |
| `location_geohash` | string | for proximity (geoflutterfire_plus) |
| `location_city` | string | |
| `images` | list\<string\> | Firebase Storage URLs |
| `event_website_url` | string? | |
| `instagram_post_url` | string? | |
| `eventbrite_url` | string? | |
| `other_ticket_url` | string? | |
| `organizer_id` | string | references `users/{uid}` |
| `like_count` | int | |
| `view_count` | int | |
| `liked_by` | list\<string\> | uids |
| `is_active` | bool | auto false after `end_datetime` |
| `created_at` | timestamp | |
| `expires_at` | timestamp | = `end_datetime`, indexed |

### `transactions/{id}` (v2 — collection exists, no writes yet)
`user_id`, `momento_id`, `duration_days`, `amount_euros`, `stripe_payment_intent_id`, `status` (pending\|completed\|failed), `created_at`.

### `follows/{id}`
`follower_id`, `following_id`, `created_at`.

### Indexes (firestore.indexes.json)
- `momentos`: composite (`is_active` ASC, `start_datetime` ASC, `location_geohash` ASC)
- `momentos`: composite (`organizer_id` ASC, `created_at` DESC)
- `momentos`: composite (`is_active` ASC, `expires_at` ASC) — for autoExpire scan
- `follows`: (`follower_id`, `created_at` DESC)

## 5. Brand & design system

Encode this once in `lib/config/theme.dart` and reference everywhere — no inline hex.

### Colors (light)
| Token | Hex | Usage |
|---|---|---|
| `background` | `#FFFFFF` | every screen bg — never off-white |
| `surface` | `#F1F1EC` | card text section, input bg, frames |
| `primary` (sage) | `#8A9A5B` | active nav, selected chips, logo, single high-emphasis CTA |
| `secondary` (olive) | `#747A5E` | category chip bg, secondary labels |
| `primary_text` | `#1A1A1A` | charcoal |
| `secondary_text` | `#9E9E9E` | muted (timestamps, counts) |
| `divider` | `#E8E8E5` | borders, dividers |
| `error` | `#E63946` | |
| `success` | `#52B788` | |

Dark mode tokens are in the design export — implement light first, dark in v2.

### Typography
- Display/titles: **Cormorant Garamond** (Google Fonts)
- Body / labels / buttons / metadata: **DM Sans**
- Logo wordmark "MOMENTŌ": **Josefin Sans Light (300)**, wide tracking (~0.25–0.3em letter-spacing), all caps. Macron Ō must render — use the Unicode character `Ō` (U+014C) directly, never `O` with a CSS overline.

Text styles (size/weight/lineHeight) — copy verbatim from the design export `text_styles` block: `headline_large`, `headline_medium`, `title_large`, `title_medium`, `body_large/medium/small`, `label_large/medium/small`.

### Logo usage
Render the logo as live text (`Text("MOMENTŌ", style: ...)`) rather than an asset, so it scales crisply across resolutions. Two contexts:

| Context | Color | Background |
|---|---|---|
| Splash screen, app icon, marketing surfaces | `on_primary` (white) | `primary` sage `#8A9A5B` |
| In-app top bars (Discover, My Moments, Profile, Onboarding) | `primary_text` charcoal `#1A1A1A` | `background` white |

The user's reference logo (charcoal `MOMENTŌ` on white, see `docs/brand/logo-reference.png` if present) defines the proportions: thin Josefin Light strokes, generous tracking, the Ō macron sits ~3–4px above the cap height.

### Components
- **Cards**: 16px radius, 1px `divider` border, shadow `sm` (blur 4, black 6%)
- **Buttons (default)**: white bg, charcoal text, 1px charcoal border, fully rounded (50px). One filled `primary` CTA per screen max.
- **Inputs**: `surface` bg, 12px radius, no visible border unless focused
- **Spacing tokens**: `xs=4, sm=8, md=16, lg=24, xl=32`
- **Radii**: `sm=8, md=16, lg=24, full=9999`
- **Icons**: Lucide outlined only, `primary_text` color (active nav: `primary`). No emoji anywhere.
- **No gradients.** **Max 2 fonts** (Cormorant + DM Sans; Josefin only for the logo).

### Bottom nav (5 icons)
1. Discover (compass) — active uses `primary`
2. Map (map-pin)
3. **Ō** centre badge (slightly larger, the brand mark — fully rounded sage container with `Ō` glyph)
4. Create (plus)
5. Profile (user)

## 6. Screens — build in this order

The full visual spec for each screen is in **`docs/design-export.md`** (paste the design export the user shared into that file before starting). Build in this order — each screen must be visually pixel-faithful to its DslDocument:

1. **Splash** — sage `primary` bg, white `MOMENTŌ` Josefin Light, tagline 60% white, `momento.community` 30% white at bottom.
2. **Onboarding** (3 slides) — dot indicators in `primary`, ghost "Skip" + filled "Next".
3. **Auth** — Google / Apple (filled charcoal) / Email buttons, all fully rounded 50px, 56dp height.
4. **Discover** (home) — masonry 2-col, `MOMENTŌ` wordmark + "Now ▾" pill + filter icon top bar; bottom nav.
5. **Momento detail** — slide-up route via `PageRouteBuilder` with `SlideTransition` from `Offset(0,1)`. Wrap body in `DraggableScrollableSheet` OR `GestureDetector` for swipe-down dismiss. Cormorant 26sp title, action row, "More Momentos" mini grid below.
6. **Filter bottom sheet** — categories grid, distance slider 0.5–50km, time range, sort chips (Newest/Popular/Closest), Reset + Apply.
7. **Map** — `google_maps_flutter` full screen, sage circular markers with white dot, floating search bar, filter pill, Map/Grid toggle, tap pin → compact card slides up.
8. **Create** — form: title, category chips (single-select horizontal scroll), start/end date+time (max 5d gap), location picker (opens map screen in pick mode), description, photo upload (dashed `surface` area). Sticky bottom: freemium progress bar + "Publish Momentō" button.
9. **My Moments** — tabs: Organised (list with Active/Expired status badges) / Liked (masonry).
10. **Profile** — avatar 72dp, Cormorant name, stats row (Momentos · Liked · Followers), freemium card, tabs: My Momentos / Liked, Logout link.
11. **Organizer detail** — same slide-up pattern as momento detail, masonry of organizer's active Momentos.

### Slide-up route helper
```dart
Route<T> slideUpRoute<T>(Widget page) => PageRouteBuilder<T>(
  pageBuilder: (_, __, ___) => page,
  transitionDuration: const Duration(milliseconds: 320),
  reverseTransitionDuration: const Duration(milliseconds: 240),
  transitionsBuilder: (_, anim, __, child) => SlideTransition(
    position: Tween(begin: const Offset(0, 1), end: Offset.zero)
        .animate(CurvedAnimation(parent: anim, curve: Curves.easeOutCubic)),
    child: child,
  ),
);
```

## 7. Business rules

### Freemium
- `users.freemium_used` increments on each successfully published Momento. Lifetime, never resets.
- If `freemium_used < 5` → publish immediately.
- If `freemium_used >= 5` → **v1: block with a "Coming soon — paid Momentos launch later" toast** and exit the create flow. Do not call Stripe. Leave a `// TODO(v2): Stripe payment intent` marker.

### Pricing (v2 only — stubbed)
€5.00 × `duration_days`, rounded up to the nearest day.

### Auto-expire
Cloud Function `autoExpire` runs every 15 min: queries `momentos` where `is_active == true && expires_at <= now()`, sets `is_active = false` in batches of 500.

### Location conflict (one Momento per location per time window)
On `momentos` `onCreate`:
1. Compute geohash bounding-box for 50m radius around `location_geopoint`.
2. Query active Momentos in that range with overlapping time (`existing.start < new.end && existing.end > new.start`).
3. If any match (excluding the just-created doc), delete the new doc and write to `users/{uid}/conflict_errors/{id}` so the client can surface the error. (Or: validate via callable function before creating the doc — preferred. Use a callable `createMomento` and only let writes happen server-side.)

### Auth-gated writes
Firestore rules: only authenticated users can create momentos; momento updates only by `organizer_id`; likes via array union limited to own uid.

## 8. Cloud Functions (TypeScript, 2nd gen)

Files under `functions/src/`:
- `createMomento.ts` — **callable**. Validates inputs, runs the conflict check, computes `duration_days`/`location_geohash`/`expires_at`, creates the doc, increments `users.{uid}.freemium_used`. Returns `{ id }`.
- `autoExpire.ts` — `onSchedule('every 15 minutes')`.
- `onMomentoLikeChange.ts` — Firestore trigger keeping `like_count` in sync with `liked_by.length`.
- `stripe/` — directory exists, `index.ts` has `// TODO(v2)` and exports nothing yet.

Region: `europe-west1`. Node 20.

## 9. CI/CD

- `.github/workflows/deploy-hosting.yml`: on push to `main` → `flutter build web` → `firebase deploy --only hosting`.
- `.github/workflows/deploy-functions.yml`: on changes to `functions/**` → `firebase deploy --only functions`.
- `.github/workflows/deploy-rules.yml`: on changes to `firestore.rules`, `firestore.indexes.json`, `storage.rules` → deploy those targets.
- Use `FIREBASE_TOKEN` or `GOOGLE_APPLICATION_CREDENTIALS` from GitHub secrets — ask the user to set them.

Mobile: do not auto-build; document the manual flow:
```bash
flutter build ipa     # iOS
flutter build appbundle  # Android
```

## 10. Build checklist

Tackle in order. Mark each off as you finish it.

- [ ] `flutter create momento --org community.momento --project-name momento` and clean default counter app. Verify iOS bundle id and Android applicationId both resolve to `community.momento.app`.
- [ ] Add deps from §1 to `pubspec.yaml`. Run `flutter pub get`.
- [ ] `flutterfire configure` against the user's Firebase project.
- [ ] Write `theme.dart` with all tokens from §5. Apply via `MaterialApp.router(theme:)`.
- [ ] Wire `go_router` with all routes; auth-gated routes redirect to `/auth`.
- [ ] Build splash + onboarding + auth (Screens 8, 9, 10) — visual fidelity to design export.
- [ ] Build Discover masonry (Screen 1) with mock data first; then wire `momentosProvider` (Riverpod StreamProvider on Firestore).
- [ ] Build Momento detail (Screen 2) with the slide-up route helper.
- [ ] Build Filter bottom sheet (Screen 7) — share state via Riverpod with Discover and Map.
- [ ] Build Map (Screen 3) with Google Maps + pin markers + bottom card on tap.
- [ ] Build Create (Screen 4) — form, photo picker, geocoding via Google API, callable `createMomento`.
- [ ] Build My Moments (Screen 5) and Profile (Screen 6).
- [ ] Build Organizer detail.
- [ ] Cloud Functions: `createMomento` (with conflict check), `autoExpire`, `onMomentoLikeChange`.
- [ ] `firestore.rules` + `storage.rules` + indexes deployed.
- [ ] CI workflows.
- [ ] Write `CLAUDE.md` (tech stack, key files, deploy commands, dev rules, mirror the kidsnovel format).

## 11. Development rules

- Update `CLAUDE.md` on every architectural, branding, or infra change.
- Always render the brand as **Momentō** with the macron — including in code comments and copy. Events are always **Momentos** (no "events", no "flares").
- Never invent project IDs, API keys, or secrets. Ask once and write them to `env.dart`.
- Keep widgets under 300 lines; extract reusable components into `lib/core/widgets/`.
- All colors and text styles via theme tokens — no inline hex codes outside `theme.dart`.
- Lucide icons only. No emoji. No gradients.
- Test on iPhone 14 Pro frame (390×844) as the primary canvas. Web responsive: 1 col `<600px`, 2 cols `600–1200px`.
- Don't add Stripe, Instagram, Linear, push notifications, RSVPs, comments, or analytics in v1 — they're explicitly v2.
- Any "Contact" / "Support" / footer email link must use `info@momento.community`.
