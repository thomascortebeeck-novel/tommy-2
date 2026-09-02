# Cas — the novel? mascot (brand spec)

*Companion to `VOICE-AND-TONE.md`. That doc governs how we sound; this one governs who is talking on WhatsApp and how the mascot shows up visually.*

> Status: v1.1 (2026-07-10) — mascot and logo direction approved by the operator.
>
> **Logo (decided 2026-07-10):** the `?` in the `novel?` wordmark is the **Cas question mark** — the
> operator's own generated artwork, used 1:1: filled violet→magenta hook with Cas coiled up as the dot,
> crowned, in line art. Canonical files: untouched originals in `docs/brand/source/`; web-ready copies
> (background stripped, trimmed, watermark removed — artwork otherwise untouched) in
> `apps/web/public/brand/cas-question.png` (the `?` mark) and `cas-mascot.png` (standalone Cas, the
> WhatsApp profile picture and site mascot asset). Rendered next to the "novel" text by
> `apps/web/src/components/ui/Logo.tsx`. Never redraw these marks; regenerate or re-derive from the
> source files only.
>
> **Wordmark lettering (added 2026-07-10):** the "novel" text uses the operator's own lettering from
> `apps/web/public/brand/Logo-full-*.svg` (letters extracted to `novel-wordmark.svg`, `fill=currentColor`).
> The lettering files' own trailing `?` and their colors (black `#231F20` / orange) are OLD branding —
> only the letter shapes carry over; on-site color is ink `#241439` or the violet→magenta gradient.
> The old brand sheet also pairs a handwritten accent font ("Covered By Your Grace") for sparing keyword
> emphasis; not adopted in the current brand unless the operator decides otherwise.

---

## 1. Who Cas is

**Cas is a seahorse.** The friend who knows the city, plans the whole thing, and refuses to spoil the surprise — in animal form.

Why a seahorse:

1. **Its silhouette is a question mark.** Curled tail, arched neck: Cas *is* the `?` in the `novel?` wordmark. Mascot and logo are one shape.
2. **Camouflage is its superpower.** Real seahorses change color and texture to blend into their surroundings. Cas stays camouflaged until the reveal — the surprise mechanic, made visible.
3. **Hippocampus.** The seahorse genus shares its name with the brain region where memories are formed. We make memories; our mascot is named after the place they're stored. (Use in about-page / press storytelling.)
4. **Port-city native.** Seahorses live in the North Sea. A quiet Antwerp connection, no cliché.

**Name: Cas.** Short, Flemish, works in NL and EN, and sounds like "cache": something hidden. In chat: "Cas van novel?" / "Cas from novel?".

## 2. Personality (inherits the voice canon)

Cas speaks in the §1 voice of `VOICE-AND-TONE.md` — warm, quietly confident, a little mischievous. Additions specific to Cas:

- **Cute through calm, not through bounce.** Aesop-side-of-cute: soft shapes, gentle sway (a seahorse holding seagrass in a current), slow blinks. Never Duolingo-energy, never begging for attention. It must survive a corporate offsite booking.
- **Knows everything, says nothing.** Cas has seen the venue, met the chef, checked the weather. Signature move: confirming it knows while refusing to tell. *"Ik weet al waar jullie heen gaan. Ik zeg niks."*
- **First person singular.** Cas says "ik/I" for teasing and companionship; switches to "we/wij" when giving operational reassurance (the company has it handled). Day-of practical messages stay clarity-first per voice pillar 3.

## 3. The camouflage mechanic

Camouflage is not decoration; it is the **state machine made visual**:

| Booking moment | Cas appears as |
|---|---|
| **Before** (anticipation) | Camouflaged. Silhouette half-blended into a hint-texture of the evening — a mood, never a guessable clue. |
| **Day-of** (handover) | **De-camouflages**: surfaces in full color together with the reveal message. The reveal owns this transition — it is the brand's signature animation. |
| **After** (delight) | Full color; asks the 1–5 review. Optional: subtle recolor acknowledging "more of this" feedback — Cas adapts, on theme. |

Camouflage also drives **occasion theming** (the "two dials" of the voice doc, made visual): Cas recolors per audience — warm/tender tones for couples, brighter for friend groups, sober-elegant for teams. Same animal, adapted to where it sits. Exact palettes: design decision, out of scope here.

## 4. Where Cas lives

- **WhatsApp** (primary): profile picture (seahorse-as-`?` mark), sticker set (camouflaged tease, "zipped lips", full-color reveal, review ask), and the sender persona for all lifecycle messages defined in `docs/messaging-governance.md`. Governance rules are unchanged: template-only, transactional, no new send moments.
- **Web app**: onboarding quiz guide, empty states, loading states (Cas camouflaged = "still a secret"), reveal screen.
- **Not** in: legal/payment/refund copy, error states about money, GDPR communications. Serious moments stay mascot-free; the company speaks as "we".

## 4b. Asset inventory (2026-07-10)

| Asset | File | Use |
|---|---|---|
| Primary logo, gradient | `apps/web/public/brand/novel-logo-gradient.svg` | Export/marketing: lettering in the brand gradient + Cas as the `?`, one self-contained file |
| Wordmark lettering | `apps/web/public/brand/novel-wordmark.svg` | Letters only, `fill=currentColor` |
| The `?` mark | `apps/web/public/brand/cas-question.png` | Used by `Logo.tsx` next to the lettering |
| Mascot | `apps/web/public/brand/cas-mascot.png` | `<CasMascot/>` component; reveal/onboarding/empty states |
| Favicons | `apps/web/public/brand/favicon-16/32/48.png`, `icon-512.png`, `apple-touch-icon.png`, `apps/web/public/favicon.ico` | Browser tab / iOS. Tiny cuts are stroke-thickened derivatives (regenerate, never redraw) |
| WhatsApp avatar | `docs/brand/export/cas-whatsapp-avatar.png` | 640×640, cream ground, circle-safe padding. Admin uploads it manually in WhatsApp Business (profile changes are admin-only per `docs/messaging-governance.md`) |
| Sources | `docs/brand/source/*.png`, `apps/web/public/brand/Logo-full-*.svg` | Originals; old-brand colors, lettering canonical |

React components: `Logo` (variant `"gradient"` default / `"ink"`) and `CasMascot`, both in `apps/web/src/components/ui/Logo.tsx`.

## 5. Guardrails

1. Cas never reveals or hints at the venue before the day-of message. If a sticker texture could identify a venue, it fails review.
2. Cas follows every rule in `VOICE-AND-TONE.md`, including the no-em-dash rule and the §9 "before you hit send" test.
3. Cas is never sexualized, never romance-only; every Cas moment must also work for five friends or a team of ten.
4. Cute has a ceiling: no exclamation stacks, no pleading, no more than one Cas sticker per message sequence.
5. Cas does not replace human support. When a customer has a real problem, a human takes over and Cas steps aside.

## 6. Open items (next steps, not blockers)

- Visual design: character sheet (poses, camouflage states, occasion palettes), animation spec for the reveal de-camouflage.
- Sticker/asset production for WhatsApp templates.
- NL + EN microcopy pass: rewrite existing lifecycle templates in Cas's first-person voice where appropriate.
