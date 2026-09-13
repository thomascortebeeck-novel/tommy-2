# Design target — "Mystery" aesthetic (user-chosen direction)

The operator provided [`trymystery.html`](trymystery.html) as the **target design
language** for the Novel Experience web app. Evolve `apps/web` toward this look &
feel. Treat it as the reference; compare the current UI against it and propose/
build UI tickets to close the gap. Keep the product's own wordmark **`novel?`**
(the `?` is integral) — adopt Mystery's *visual language*, not its name.

> **The reference HTML is the quality bar.** Operator feedback (2026-06-30): the
> reconstruction in `trymystery.html` looks **better/more polished than the current
> app** — close that gap. The current layout/structure is largely right; the gap is
> **palette, depth, and motion**, not sections.

## ⚠️ Operator feedback (2026-06-30) — three required corrections
1. **PURGE ALL ORANGE/AMBER as a primary or accent color.** The old "novel" warm
   palette (`--novel-amber #f6b94a`, the `amber`/`amber-deep` Tailwind slots) still
   colors the primary CTA (`Button primary = bg-amber`), the nav "Get started"
   button, the How-it-works step-number circles, sliders (`accent-amber`), focus
   rings (`ring-amber`), and the `?` in the Logo. **Replace these with the
   violet→magenta gradient (primary actions) and magenta `#ec4899` (accents).**
   Gold may survive ONLY as a rare micro-accent (e.g. a single sparkle), never as a
   button or step color. Do this at the token + component-default level so it
   propagates app-wide. Re-point or retire the `amber` token; don't leave `bg-amber`
   on interactive elements.
2. **Match the reference's polish** — gradient pills with lift-on-hover, big soft
   long shadows (`0 24px 60px -28px rgba(80,30,130,.45)`), generous whitespace,
   gradient step-number chips, magenta kickers. Aim to make a screenshot of
   `apps/web` indistinguishable in quality from `trymystery.html`.
3. **Add tasteful motion** (reduced-motion-safe). Inspiration: gooey/liquid text
   morphing (e.g. 21st.dev "gooey-text-morphing"), gradient-shift on the hero word,
   on-scroll reveal/stagger for sections, the pulsing "ride on the way" status dot,
   hover micro-interactions on chips/cards, and an animated mystery "?" reveal on
   the phone timeline. Keep it premium and subtle — never janky. ALWAYS gate motion
   behind `@media (prefers-reduced-motion: reduce)`.

## ⚠️ Operator feedback (2026-07-01) — onboarding + product focus (HIGH PRIORITY)
**A) Onboarding = the personalization quiz, right after sign-up.** A brand-new
account must be routed into the taste quiz before the dashboard (gate on
`tasteProfileDone`). Redesign that quiz into an **interactive, image-driven,
animated two-scale experience** — the signature first impression:
- **Two hero bipolar scales**, each full-width with imagery + motion (drag/slide a
  marker between two poles, art on each end, springy transitions):
  **1. Energy — Chill ⟷ Adventurous** (axis `active_calm`) ·
  **2. Together-vibe — Cosy & intimate ⟷ Lively & social** (axis `lively_intimate`).
- The other three axes (`handson_spectator`, `novelty_comfort`, `heady_sensory`)
  stay in the model but are captured as **quick secondary this-or-that image taps**,
  not big scales — so matching keeps all 5 axes + the category vector at full strength.
- Playful yet premium: art per pole, animated marker, story-like progress,
  `prefers-reduced-motion` fallback, NL + EN.

**B) The product is ACTIVITY and/or RESTAURANT only — drop the multi-course
framing.** A "Novel" is either a **single** experience (one Activity *or* one
Restaurant) or a **multi** experience (Activity **+** Restaurant in a themed
pairing). **Remove Drinks / Dessert / Rides as booking steps, timeline stops, or
"included" tiles** everywhere (hero, What's-included, booking flow). Dinner = the
Restaurant slot; there is no separate drinks/dessert course. Matches the PRD data
model (`booking_slots.slot_type ∈ {activity, restaurant}`). Update the hero
locked-timeline and "What's included" below to match.

**C) Home = Netflix-style browse (feature inspiration, NOT Netflix's dark look).**
The signed-in Home/dashboard should present horizontal **swim-lanes** the way a
streaming home does. Lanes: **Popular · New · Activities · Restaurants** (extend with
category lanes later). Each lane is a horizontally-scrollable row of **experience
cards** grouped by the Activity/Restaurant **genre/category** (art, adventure,
wellness, food, cuisine type…). Keep the existing "Your upcoming / past Novels" up
top. Cards: image, title, category chip(s), price-tier, a favourite (♥) toggle,
mystery-safe (never reveal a not-yet-`day_of` venue). Build as **reusable
components** (`<Lane>` + `<ExperienceCard>`), **fully responsive** (touch/trackpad
scroll, snap, keyboard-accessible, arrows on desktop), Mystery palette + motion.
Data from `/browse`. Reference the operator's screenshots for the *pattern only*.

**D) Profile = "Your Experience Profile" (feature inspiration from screenshots).**
Give the user a real profile page/route with: profile header (avatar, name, DOB,
email, phone, home city — editable); **Experiences stats** (planned / saved / past
counts); **referral** ("Refer a friend, earn credit" with a copyable link);
**Good to Know** (free-text hobbies & interests → tag chips, with suggestions);
**Restrictions** in three groups — Anxiety/Phobia, Physical Limitations,
Allergies/Food Restrictions (map to `user_restrictions` + `user_cuisine_blocklist`);
**profile-completeness / quiz** progress; and a light **loyalty ("Supporter" points)**
widget. Responsive + componentized, Mystery aesthetic, NL + EN.

## Visual language to adopt
- **Palette:** premium violet→magenta gradient `linear-gradient(120deg,#7c3aed,#a855f7 45%,#ec4899)`; deep-plum ink `#241439` / soft `#5b4a73`; warm off-white bg `#faf7fb`; gold accent `#f6b94a`; hairline borders `#ece6f2`.
- **Type:** display **Outfit** (700–800, tight `-0.02em`) for h1/h2/wordmark; body **Inter**. Gradient-clipped text for the punch word.
- **Shape/depth:** big radii (22px cards, 999px pill buttons), soft long shadows `0 24px 60px -28px rgba(80,30,130,.45)`, generous whitespace.
- **Buttons:** primary = gradient pill with lift-on-hover; ghost = white pill with hairline border.

## Layout / sections (landing first)
1. **Sticky glass nav** — wordmark + spark, links (How it works / What's included / Cities) + primary CTA.
2. **Hero** — eyebrow pill ("✦ Antwerp's surprise date night"), big "Date night, **solved.**"-style headline with a gradient word, short lead, CTA row, fine-print planning-fee line; **phone mockup** on the right showing a **locked timeline** of the Novel's building blocks — **Activity + Restaurant** (single = one of them, multi = both) — each stop blurred with a magenta **"?"** until revealed (this IS the mystery product). No separate drinks/dessert stops.
3. **Trust row** — 2–3 proof stats + a press line.
4. **How it works** — 4 numbered steps (Tell us about you → Pick a budget → Pick a date → We handle the rest).
5. **What's included** — tiles for the two building blocks (**Activity**, **Restaurant / dinner**) plus the perks that wrap them (the surprise **? reveal**, weather-aware pick, door-to-door rides) in a warm rounded panel. No drinks/dessert courses.
6. **Personalization** — a teaser of the **two-scale taste quiz** (Chill ⟷ Adventurous · Cosy ⟷ Lively) with a "take the 60-sec quiz" CTA into onboarding; taste chips may accent it — ties to the post-signup quiz (see 2026-07-01 feedback).
7. **Cities** — current city + "coming soon" pills (Antwerp live; others soon).
8. **Testimonial quote**, then a **gradient final-CTA** panel.
9. Footer.

## How to apply (locked-decision note)
Brand tokens are the single swap point: **`packages/config/src/brand-tokens.css`**
(PRD §9/§15.10). Apply the palette/type shift there so it propagates app-wide — do
NOT scatter hex values. Keep accessibility (contrast, reduced-motion) and the
mystery rule (never reveal a venue before `day_of`). NL/EN i18n still required.
This palette change is **operator-approved**, so updating the brand tokens toward
this target is sanctioned (not a §15 violation).

## Screenshot-driven self-improvement (operator request)
The CEO inspector (`ceo-inspect.mjs`) captures a **PNG screenshot of the live app
every cycle** (saved to `paperclip/design-shots/`) plus a rendered **color/section
fingerprint**, and critiques it against this target — filing design-polish tickets
when it spots remaining orange, missing motion, weak depth, or layout drift. The
loop should keep tightening the gap to `trymystery.html` on its own, not just fix
crashes. When judging "done", compare the newest shot to the reference.
