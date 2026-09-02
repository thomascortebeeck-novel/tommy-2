# KidsNovel — Brand Guidelines

## Logo

The KidsNovel logo is a hand-drawn colorful wordmark. Each letter uses a different brand color, giving it a playful, child-friendly feel.

### Versions
| Version | File | Usage |
|---------|------|-------|
| **Color** | `src/assets/logos/Logopackage/RGB/color/Kidsnovel_C_RGB.png/.svg` | Light backgrounds, headers, cards |
| **White** | `src/assets/logos/Logopackage/RGB/white/Kidsnovel_W_RGB.png/.svg` | Dark backgrounds, footer, overlays |
| **Black** | `src/assets/logos/Logopackage/RGB/black/Kidsnovel_B_RGB.png/.svg` | Monochrome contexts, print |

### Logo Rules
- Minimum clear space: half the height of the logo on all sides
- Minimum height: 32px on screen
- Never distort, rotate, or recolor the logo
- Never place the color logo on a busy or dark background — use white version instead

---

## Typography

| Usage | Font | Google Fonts | Weights |
|-------|------|-------------|---------|
| **Titles & Headings** | Schoolbell | [Schoolbell](https://fonts.google.com/specimen/Schoolbell) | 400 (Regular) |
| **Body Text & UI** | Urbanist | [Urbanist](https://fonts.google.com/specimen/Urbanist) | 300, 400, 500, 600, 700 |

### Usage
- All `<h1>` through `<h6>` elements automatically use Schoolbell
- Body text, buttons, labels, and UI elements use Urbanist
- Schoolbell gives a hand-written, childlike personality to headlines
- Urbanist provides clean, modern readability for body content

---

## Color Palette

### Primary Colors

| Name | Hex | HSL | Usage |
|------|-----|-----|-------|
| **Brand Blue** | `#b3d5f6` | `212 84% 83%` | Main brand color, primary buttons, links, highlights |
| **Brand Yellow** | `#fbf2a6` | `52 93% 82%` | Accent cards, highlighted sections, vanilla buttons |
| **Brand Yellow Light** | `#fdf8dc` | `50 80% 94%` | Section backgrounds, wave fills, card surfaces |
| **Brand Lavender** | `#e2ddf7` | `256 62% 92%` | Secondary color, accent backgrounds, badges |
| **Brand Orange** | `#da805a` | `19 64% 60%` | Negative/warning states, destructive actions |
| **Brand Green** | `#64754c` | `94 22% 38%` | Positive/success states, confirmations |

### Color Roles in the App

| Role | Color | CSS Variable |
|------|-------|-------------|
| Primary CTA / Buttons | Brand Blue | `--primary` |
| Page Background | Warm yellow tint | `--background` |
| Section Backgrounds | Brand Yellow Light | `--vanilla-light` |
| Card Surfaces | White | `--card` |
| Accent Cards / Highlights | Brand Yellow | `--vanilla` |
| Secondary / Accent | Lavender | `--accent`, `--secondary` |
| Destructive / Error | Brand Orange | `--destructive`, `--error` |
| Success | Brand Green | `--success` |
| Text (Ink) | Dark `#1a1a2e` | `--foreground` |

### Two-Tier Yellow System

The brand uses two yellow tones to create depth while staying cohesive:

| Tier | Color | CSS Variable / Class | When to Use |
|------|-------|---------------------|-------------|
| **Light** | `#fdf8dc` | `--vanilla-light` / `bg-vanilla-light` | Large areas: section backgrounds, wave fills, card surfaces, placeholder areas |
| **Accent** | `#fbf2a6` | `--vanilla` / `bg-vanilla` | Small highlights: featured cards (age categories), vanilla buttons, strong emphasis |

**Rules:**
- Use `bg-vanilla-light` for section backgrounds — never raw opacity hacks like `vanilla/20`
- Use `bg-vanilla` for highlighted cards and the vanilla button variant
- Wave SVG fills should use `fill-vanilla-light`
- The page background (`--background`) is the lightest warm tone and sits below both yellows

### Gradients

| Name | Definition | Usage |
|------|-----------|-------|
| Hero Gradient | Blue → Lavender (135deg) | Primary CTA buttons |
| Vanilla Gradient | Yellow → Surface (135deg) | Secondary surfaces, section backgrounds |

---

## Button Variants

| Variant | Background | Text Color | Usage |
|---------|-----------|-----------|-------|
| `default` | Brand Blue | Dark | Standard actions |
| `hero` | Blue → Lavender gradient | Dark | Primary CTAs, prominent actions |
| `vanilla` | Yellow gradient | Dark ink | Secondary actions, alternate CTAs |
| `outline` | Transparent + border | Inherits | Tertiary actions, "Watch video" |
| `destructive` | Brand Orange | White | Delete, cancel, negative actions |
| `success` | Brand Green | White | Confirm, approve actions |
| `ghost` | Transparent | Inherits | Subtle actions, icon buttons |

---

## Design Tokens

```css
--radius: 1rem          /* Rounded, playful corners */
--shadow-soft            /* Subtle blue-tinted shadow */
--shadow-card            /* Card elevation shadow */
--transition-smooth      /* 0.3s cubic-bezier animation */
```

---

## Logo Color Breakdown (per letter)

The wordmark uses these brand colors for individual letters:
- **K** — Brand Orange (#da805a)
- **i** — Brand Lavender (#e2ddf7)
- **d** — Brand Green (#64754c)
- **s** — Brand Yellow (#fbf2a6)
- **N** — Brand Blue (#b3d5f6)
- **o** — Brand Lavender (#e2ddf7)
- **v** — Brand Orange (#da805a)
- **e** — Brand Green (#64754c)
- **l** — Brand Yellow (#fbf2a6)

---

## Tone of Voice

KidsNovel speaks to **parents** about their **children**. Our voice is warm, playful, and family-focused — inspired by the best in children's publishing (Wonderbly, Hooray Heroes).

### Core Principles

| Principle | Do | Don't |
|-----------|----|----|
| **Warm, not corporate** | "We're thrilled you've joined the family!" | "Your account has been created successfully." |
| **Magical, not childish** | "Watch the magic happen" | "OMG SO COOL!!!" |
| **Parent-first** | "Grab your little one and get cozy" | "Hey kid, check this out!" |
| **Action-oriented** | "Create Your First Character ✨" | "Click here to proceed" |
| **Emotionally resonant** | "A keepsake your family will treasure" | "A digital product you can download" |
| **Simple and clear** | "Each token creates one illustrated page" | "Tokens are debited per generation cycle" |

### Writing Style

- **Headlines**: Use Schoolbell font. Keep them short, warm, and inviting. Add 1 relevant emoji.
- **Body text**: Conversational, like talking to a friend who's also a parent. Short paragraphs.
- **CTAs**: Active verbs + emoji. "Start Creating ✨", "Read Your Story 📖", "Create Your Own"
- **Emojis**: Use naturally, 1-2 per paragraph max. Never more than 3 in a row.
- **Numbers**: Spell out small numbers ("five languages"), use digits for tokens/prices ("20 tokens").

### Key Phrases (Use These)

| Context | Phrase |
|---------|--------|
| Welcome | "Welcome to the family!" |
| Character creation | "Turn a photo into an illustrated character" |
| Story creation | "Watch the magic happen" / "Brought to life with beautiful illustrations" |
| Story complete | "Grab your little one, get cozy, and enjoy the story together" |
| Download | "A beautifully formatted PDF to treasure and print" |
| Feedback | "Did you enjoy this story?" / "You're a superstar!" |
| Purchase | "You've got adventures ahead!" |
| Languages | "Stories in the language your family speaks" |
| Quality | "A keepsake that grows with them" |

### Avoid These

- Technical jargon ("API", "generation pipeline", "webhook")
- Corporate speak ("we are pleased to inform you", "per our policy")
- Over-excitement ("AMAZING!!!", "THE BEST EVER!!!")
- Talking down to parents ("it's super easy, even you can do it!")
- Negative framing ("don't miss out", "you're running low")

### Tone by Channel

| Channel | Tone | Example |
|---------|------|---------|
| **Landing page** | Inspiring, aspirational | "Create magical children's books starring your family" |
| **In-app** | Helpful, encouraging | "Upload a photo and choose a style to get started" |
| **Emails** | Warm, personal | "Hi Sarah, exciting news — your story is ready!" |
| **Push notifications** | Brief, exciting | "Your story 'The Dragon's Friend' is ready to read! 📖" |
| **Error messages** | Gentle, helpful | "Something didn't quite work. Let's try again!" |
| **AI disclaimers** | Honest, reassuring | "AI results are creative and unique each time" |

---

## Audience Personas

KidsNovel speaks to **seven** distinct audience personas. Each one has a different emotional trigger, channel mix, and ideal hero angle. The two anchor segments — where AI-generated unlimited stories beat the print-on-demand competition — are:

1. **Engaged-But-Guilty Parent** (`engaged-parent`) — the bedtime / screen-time battle
2. **Representation-Seeking Parent** (`representation`) — multicultural, multilingual, identity-affirming

Secondary funnel entries: `grandparent`, `gift-giver`, `transition`, `neurodivergent`, `educator`.

→ Full research, slug vocabulary, and per-persona copy angles: [docs/personas.md](docs/personas.md)

When writing landing-page copy, ad copy, or email subject lines, pick the persona first and write *to* them — never generic. The default fallback (no persona detected) targets `engaged-parent`.

---

## Dark Mode

- Background: Dark navy `#1a1a2e`
- Cards: Slightly lighter navy
- Brand colors remain the same for consistency
- Text becomes light `#f8fafc`
- Shadows become darker / more opaque

---

*Brand Guidelines v1.2 — April 2026*
