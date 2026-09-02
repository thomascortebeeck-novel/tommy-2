---
name: kidsnovel-copy
description: Use when writing or improving any user-facing copy for kidsnovel — ad copy, hook lines, headlines, CTAs, on-screen text, email subjects, push notifications, landing-page sections, social posts, or any kidsnovel-scoped rewrite. Use when generating Dutch/NL-BE copy for Belgian audiences, when translating EN↔NL-BE marketing strings, or when filling Hook Line / On-Screen Text / CTA fields on a kidsnovel Creative Slate.
---

# kidsnovel-copy

Single source of truth for copy that goes into kidsnovel ads, slate rows, emails, and landing pages. Wraps the generic [marketing-skills:copywriting](~/.claude/plugins/cache/marketingskills/marketing-skills/1.9.0/skills/copywriting/) frameworks with the kidsnovel-specific overlay locked in this thread.

## When to invoke

Trigger on:
- Any request to write, improve, or A/B vary copy for kidsnovel (ads, hooks, CTAs, headlines, OST, email subjects, push, social posts)
- Slate drafting in `kidsnovel-campaign` Stage B — apply this for columns `Hook Line`, `On-Screen Text`, `CTA`
- Translations from EN to NL-BE (or NL-BE to EN, marketing context)

Do NOT use for:
- In-app product copy (UI labels, settings, errors) — defer to `BRAND_GUIDELINES.md` directly
- Story-content copy (the actual children's-book text) — that's product, not marketing

## Workflow

1. **Read upstream context** — what's the surface (ad / email / landing / push / slate row)? Locale (NL-BE default, EN allowed if explicit)? Audience (parents 28–45 always)?
2. **Pick a framework** — one per piece, from the formula table below.
3. **Draft** — apply kidsnovel voice (next section).
4. **Self-check** — run the forbidden-patterns checklist below before returning. If any hit, rewrite.
5. **Return 2–3 variants** when the surface is testable (ad copy, hook line, subject line). Single variant only for one-off internal copy.

## Voice — what kidsnovel sounds like

Source: [BRAND_GUIDELINES.md](../../../BRAND_GUIDELINES.md) §Tone of Voice. Compressed for prompt use:

| Principle | Do | Don't |
|-----------|----|----|
| Warm, not corporate | "Welkom in de familie!" | "Uw account is succesvol aangemaakt." |
| Magical, not childish | "Laat de magie beginnen." | "MEGA TOF!!!" |
| Parent-first | "Pak jouw kleine erbij." | "Hé kindje, kijk eens hier!" |
| Action-oriented CTA | "Maak zijn verhaal ✨" | "Klik hier om verder te gaan" |
| Emotionally resonant | "Een schat die met hen mee groeit." | "Een digitaal product om te downloaden." |
| Specific over vague | "Eén passie. Eén held. Eén verhaal per dag." | "Verhalen op maat." |

**Inspirations:** Wonderbly, Hooray Heroes (children's-publishing voice — never SaaS-marketing voice).

## Locale defaults

- **Default**: NL-BE (Vlaams idiom). Use *jouw / jullie / jullie kindje*, not *uw* (too formal).
- **French BE**: only on explicit request.
- **English**: only when the surface is global (e.g. App Store description if multi-locale).
- **Numbers**: digits for prices/tokens (`20 tokens`, `€9,99` with comma decimal), spell out small counts in copy (*vijf talen*, not *5 talen*).
- **Emojis**: 1 per CTA, occasional in body (1–2 per paragraph max). Approved set: `✨ 🌙 📖 💛 🎨 🦕 ⚽ 🩰 🎈`. Never strings of 3+.

## Hard rules

These overrule everything below. Any violation = rewrite.

- **No `-` or `—` anywhere in copy.** Use comma, period, or rephrase. (Markdown tables and code blocks fine; ad-facing copy not.)
- **No technical jargon**: never say "AI", "generatie", "pipeline", "model", "tokens" *in ads*. (Tokens fine in-app pricing copy.)
- **No corporate speak**: never "wij zijn verheugd", "per onze policy", "gelieve".
- **No SHOUTING**: no all-caps phrases, no `!!!`, no "ULTIEM", "BESTE OOIT".
- **No talking down**: never "het is super easy, zelfs jij kan het".
- **No negative framing**: no "mis dit niet", "voor het te laat is", "je tijd raakt op". Reframe to positive.
- **No "ondernemers"** in the Belgian-startup angle — use *team*, *ouders*, or *gezin*. ("Door Vlaamse ouders, voor Vlaamse gezinnen.")

## Use these phrases (Dutch translations of the brand bank)

| Context | NL-BE phrase |
|---------|-------------|
| Welcome | "Welkom in de familie!" |
| Story creation | "Laat de magie beginnen." / "Tot leven gebracht in prachtige illustraties." |
| Story complete | "Pak jouw kleine erbij, kruip lekker dicht en geniet samen van het verhaal." |
| Quality | "Een schat die met hen mee groeit." |
| Languages | "Verhalen in jouw eigen taal." |
| Personalisation | "Een verhaal helemaal over jullie." / "Hun naam, hun verhaal." |
| Daily ritual | "Élke avond een nieuw verhaal." / "Eén passie. Eén held. Eén verhaal per dag." |
| Local Belgian | "Een Vlaams team. Voor Vlaamse gezinnen." / "Persoonlijke verhalen, gemaakt door ouders zoals jij." |

## Headline / hook formula picker

Pull from [marketing-skills copy-frameworks](~/.claude/plugins/cache/marketingskills/marketing-skills/1.9.0/skills/copywriting/references/copy-frameworks.md). Map by hook archetype:

| Hook Archetype (slate) | Formula | NL-BE example |
|------------------------|---------|----------------|
| **Stat flash** | `[Number] [people] use [product] to [outcome]` · `[N] {ding}. [N] {ding}. [N] {outcome}.` | "1 passie. 1 held. Eén nieuw verhaal per dag." |
| **Curiosity gap** | `Question highlighting curiosity` (no pain) | "Kijk eens wie er in dit verhaal staat." |
| **Pattern interrupt** | Sensory imperative + brand magic phrase | "Pak jouw kleine erbij, en laat de magie beginnen. 🌙" |
| **Question w/ stakes** | `Wat als {desirable outcome}?` | "Wat als hij vanavond de dino mocht temmen?" |
| **Emotional reveal** | Past-tense outcome the parent witnessed | "Vandaag was zij de hoofdrolspeler. ✨" |
| **Contrarian** | `The {opposite} way to {outcome}` | "Het kinderboek dat élke dag verandert." |
| **Trust / proof** | `[Product type] for [target audience]` · audience-focused | "Een Vlaams team. Voor Vlaamse gezinnen." |
| **Sensory ASMR** | Tactile detail + name reveal | "Bladzijde voor bladzijde, zijn naam erin verweven." |

**Avoid problem-agitation** for kidsnovel — kids+gifts is positive territory. If you must reference a pain ("saaie verhalen voor het slapengaan?"), pivot to the magic answer within 1.5 s.

## Subhead / On-Screen Text

Always **expand** the hook with one of: benefit, specificity, or the personalisation mechanic. 1 line, ≤8 words.

| Pattern | Example |
|---------|---------|
| Benefit clarification | "Een nieuw avontuur, élke avond opnieuw." |
| Mechanic surfaced | "Hun naam, hun verhaal." |
| Differentiator | "Het kinderboek dat élke dag mee groeit." |
| Audience trust | "Persoonlijke verhalen, gemaakt door ouders zoals jij." |

## CTA bank

Action verb + (optional) emoji. Pick from this list, don't invent unless the surface demands it.

| CTA | Use when |
|-----|----------|
| `Maak zijn verhaal ✨` / `Maak haar verhaal ✨` | Default for child-focused ads (gendered) |
| `Maak hun verhaal ✨` | Gender-neutral / multi-kid family |
| `Schrijf jouw verhaal ✨` | First-person / parent-as-author angle |
| `Start hun avontuur 📖` | Adventure / passion-led angle |
| `Lees vanavond samen 📖` | Bedtime / family-ritual angle |
| `Probeer kidsnovel vandaag ✨` | Acquisition / signup |
| `Probeer kidsnovel vanavond ✨` | UGC / urgency-without-FOMO |
| `Ontdek kidsnovel ✨` | Awareness / brand piece |
| `Maak het persoonlijk` | Personalisation focus |
| `Verwen je kindje 💛` | Gift / treat moment |

**Avoid**: `Klik hier`, `Meer info`, `Lees verder`, `Bestel nu`, `Schrijf je in` (all too generic / too transactional / wrong tone).

## Variant rules (for testable surfaces)

When delivering ad copy, hook lines, or subject lines, return **3 variants** unless told otherwise:

1. **Safe** — closest to the brand voice mid-line, lowest-risk, highest predicted clarity.
2. **Sharp** — leans on a specific formula (stat flash, question w/ stakes), more bite, slightly higher risk.
3. **Wildcard** — emotional reveal or sensory ASMR, riskier but high-ceiling for engagement.

Label them. Don't pick for the user — let them choose unless they ask.

## Self-check (run before returning)

- [ ] Zero `-` or `—` characters in copy fields?
- [ ] Zero technical jargon (AI, generatie, model, pipeline, token in ad context)?
- [ ] Parent-first phrasing (talks TO parent, ABOUT child)?
- [ ] Specific (named passion / named role / named ritual), not vague?
- [ ] One idea per piece (no kitchen-sink lines)?
- [ ] CTA has a verb, optionally one emoji from the approved set?
- [ ] Numbers: digits for €/tokens, words for small counts in ad copy?
- [ ] Negative framing absent? Reframe if found.
- [ ] If targeting Belgium: Vlaams idiom (jouw/jullie, not uw)?

If any check fails, rewrite before returning.

## Examples — before / after (from kidsnovel launch slate v1)

| # | Before | After | Reason |
|---|--------|-------|--------|
| 1 | "Vanavond is het verhaal over voetbal." | "1 passie. 1 held. Eén nieuw verhaal per dag." | Stat-flash formula, specificity, daily-ritual mechanic surfaced |
| 4 | "Bedtijd. Elke avond een nieuw verhaal." | "Pak jouw kleine erbij, en laat de magie beginnen. 🌙" | Brand-bank phrase ("Grab your little one"+"Watch the magic happen"), pattern interrupt |
| 6 | "Door Vlaamse ondernemers, met liefde." | "Persoonlijke verhalen, gemaakt door ouders zoals jij." | Drop "ondernemers" (corporate), parent-first audience-focused formula |
| 7 | "Hi, wij zijn een Vlaams team. En wij maken verhalen voor jouw kindje." | "Hey, wij zijn ook ouders. Vanuit Vlaanderen. Dit is voor jullie." | UGC-conversational ("friend who's also a parent"), drop "team" framing for "ouders" |

## Common rationalizations (and the reality)

| Excuse | Reality |
|--------|---------|
| "An em-dash makes the line read better here." | The hard rule is no `-` or `—` in copy fields. Replace with comma, period, or rephrase. The user has stated this rule explicitly. |
| "But the brand guidelines use em-dashes in the prose." | Brand guidelines describe voice; ad copy IS the voice. The user override (no dashes in copy) wins. |
| "It's a Dutch compound, the hyphen is grammatical." | Dutch compounds don't take hyphens (`kinderboek`, not `kinder-boek`). If you wrote one with a hyphen, it's wrong Dutch. Drop it. |
| "Just one technical term — readers will get it." | "AI", "generatie", "model", "tokens", "pipeline" don't belong in a parent's feed. Pick the magical-feeling synonym. |
| "Negative framing converts better in this format." | Brand voice forbids "mis dit niet" / "voor het te laat is". Reframe positive ("Probeer kidsnovel vanavond"). |
| "I'll use 'ondernemers' once, it's accurate." | Forbidden in the Vlaams-startup angle. Use *team*, *ouders*, *gezin*. |
| "Three emojis in a row makes the post pop." | Brand cap is 1–2 per paragraph, never 3+. Strip. |
| "uw is more polite for parents." | NL-BE Vlaams uses *jouw / jullie* in consumer marketing. *uw* is too formal and reads NL-NL, not Vlaams. |
| "Just this once I'll skip the variant rule." | When the surface is testable (ad copy, hook line, subject line), default is 3 variants (Safe / Sharp / Wildcard). Don't downgrade silently. |

## Red flags — STOP and rewrite

If you catch yourself doing any of these, the copy is wrong:

- A `-` or `—` appears in any field that goes to the public
- The line could equally describe a SaaS product with the brand name swapped
- You used "ondernemers", "uw", "AI", "generatie", "klik hier", "bestel nu"
- The line talks to the child instead of the parent
- The hook is a stat with no subject specificity ("Eén verhaal per dag" vs "Eén passie. Eén held. Eén verhaal per dag.")
- You wrote one variant for a testable surface

## Sources / chain

1. `BRAND_GUIDELINES.md` (project root) — full voice + tone + emoji + writing-style rules
2. `docs/marketing-studio-playbook.md` §3 — creative principles for kidsnovel ads
3. `~/.claude/plugins/cache/marketingskills/marketing-skills/1.9.0/skills/copywriting/` — generic frameworks + principles
4. This skill — kidsnovel-specific overlay + Vlaams idiom + no-hyphen rule + CTA bank

When sources conflict, **this skill's hard rules win**. Brand voice defaults from BRAND_GUIDELINES.md win over the generic copywriting principles.
