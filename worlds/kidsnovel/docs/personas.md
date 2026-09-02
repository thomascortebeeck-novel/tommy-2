# KidsNovel — Audience Personas

> Cross-checked against competitor positioning (Wonderbly, Hooray Heroes, Librio, Custom Heroes, LoveToRead.ai, Wondeme, Manimal Tales, TinyTalers, Make My Book), parenting articles, and forums. Seven personas, ordered roughly by volume × willingness to pay.
>
> **Strategic note on KidsNovel's edge:** competitors sell *one premium hardcover keepsake per child*. We sell *unlimited AI-generated stories* (digital-first, with optional print). The keepsake/grandparent/gift-giver segments fight on print quality where we can't easily win. Our sharpest fit is **Persona 1 (Engaged-But-Guilty Parent)** and **Persona 4 (Representation-Seeking Parent)** — they want volume and variety (different story tonight, a story about today's trip to the zoo), which is exactly what AI generation gives that print-on-demand can't. Lead with those two; treat 2/3/5/6 as secondary funnel entries.

## Persona slug vocabulary (controlled)

These slugs are the canonical IDs used in URL parameters (`?aud=…`), analytics events, locale variant keys, and ad-platform custom parameters. Do **not** invent new slugs without updating this table — both Meta and Google ads reference this vocabulary.

| Slug | Persona | Priority |
|------|---------|----------|
| `engaged-parent` | Engaged-But-Guilty Parent | **P1 — anchor** |
| `representation` | Representation-Seeking Parent | **P1 — anchor** |
| `grandparent` | Long-Distance Grandparent | P2 |
| `gift-giver` | Occasion Gift-Giver | P2 |
| `transition` | Transition-Support Parent | P3 |
| `neurodivergent` | Neurodivergence-Aware Parent | P3 |
| `educator` | Educator / Therapist | P4 (B2B-adjacent, later) |
| _(absent / unknown)_ | Default — generic family | fallback |

---

## 1) Engaged-But-Guilty Parent — `engaged-parent`

**Anchor segment.** Mom or dad, 30–42, working, kid 2–7. Wants reading to be a ritual but is losing the screen battle.

- **Emotional core:** 65% of parents admit allowing kids to view YouTube or content on a smartphone instead of sharing a bedtime story; 26% have used virtual assistants for bedtime stories — *that guilt is the hook*.
- **Half-belief:** "if my kid loved books they'd ask for them."
- **Trigger moment:** the parent who buys a beautiful book, reads it once, watches it disappear into the toy bin while a tattered favorite gets requested every night.
- **Sell:** "personalization solves the engagement problem."
- **Channels:** Instagram, Pinterest, parenting newsletters.

## 2) Long-Distance Grandparent — `grandparent`

**Highest AOV.** 55–72, lives in another country/region from grandchildren. Enormous market segment — every competitor has a dedicated grandparent SKU.

- **Emotional driver:** legacy and presence-when-absent.
- **Why it fits:** "create entirely online from home, add a personal dedication, ship directly to your grandchild anywhere in the world. Bridges the distance."
- **Premium willingness:** hardcover keepsake.
- **KidsNovel angle:** "from grandma/grandpa" entry point with a dedication page — low-build, high-value.
- **Channels:** Facebook, email, print ads in grandparent magazines.

## 3) Occasion Gift-Giver — `gift-giver`

Aunt, uncle, godparent, friend. 25–45, sporadic but recurring buyer.

- **Job-to-be-done:** "stand out from the toy-pile."
- **Triggers:** baby shower, christening, first birthday, starting kindergarten, new sibling on the way.
- **Key insight:** "a personalised book lasts forever — toys get broken, clothes get outgrown, but it evolves from a bedtime favourite to a childhood treasure."
- **Sell:** keepsake vs disposable.
- **KidsNovel angle:** a "moments / milestones" template gallery.

## 4) Representation-Seeking Parent — `representation`

**Small but loud, brand-defining.** Parent whose child doesn't see themselves in mainstream books.

- **Audience:** kids of color, multicultural families (very Belgian-relevant: Moroccan, Turkish, Congolese diaspora families, mixed-heritage households), LGBTQ+ families, adoptive families.
- **Emotional driver:** "diverse personalized books reflect the child's identity — particularly for families away from their country of origin, where it's often difficult to ensure cultural roots and traditions are maintained for future generations."
- **Why it fits KidsNovel:** NL/FR/EN/DE/ES multilingual stack is a real edge — lean on it. Sells loudly on social.

## 5) Transition-Support Parent — `transition`

Acute, urgent buyer. Specific life event drives the search.

- **Triggers:** new sibling arriving, moving house, starting school, parent deployment, death in family, hospital stay.
- **Insight:** "starting school, moving house, or welcoming a new sibling — change can be both exciting and overwhelming for a little one; when they see their name in a story about overcoming challenges, they realise they too can handle whatever comes next."
- **Funnel difference:** they Google "books about welcoming new sibling" — *not* "personalized children's book."
- **SEO opportunity:** a story template per life event (programmatic SEO play).

## 6) Neurodivergence-Aware Parent — `neurodivergent`

Niche but extremely loyal. Parent of autistic, ADHD, or sensory-different child.

- **What they want:** stories that affirm without diagnosing.
- **Why AI is uniquely suited:** each child's special interest is different — a static publisher can't compete. "Books that celebrate unique perspectives and special interests, help children understand their amazing brain, build confidence, and provide positive representation of neurodiversity — including the child's special interests makes the story deeply meaningful."

## 7) Educator / Therapist — `educator`

B2B-adjacent, **later**. Teachers (K–5), speech therapists, child psychologists. Different price logic (school budget, per-client).

- **Not day-one.** Worth noting because LoveToRead.ai has built a real moat with grade-level targeting (K-5) + automatic vocabulary adjustment, comprehension questions, classroom management.
- **Door-opener:** if we add vocabulary tuning, this segment opens up.

---

## Cross-cutting pains (weave into copy)

The same pains show up across personas, weighted differently — useful for ad-copy A/B tests and emotional anchors:

- Screen-time guilt
- The reluctant reader
- "They already have everything"
- "I'm too tired by 8pm"
- Lack of representation
- Long-distance bonding
- Life transitions
- Wanting something that lasts

**Authority quote (use in content):** *"National Literacy Trust found personalisation can have a positive impact on children's learning engagement, confidence and ambition."*

---

## How this maps to the product

| Persona | Default landing language | Hero angle to test |
|---------|--------------------------|--------------------|
| `engaged-parent` | user's locale | Bedtime ritual / screen-time guilt |
| `representation` | user's locale | "Your child, in stories that look like them" |
| `grandparent` | user's locale | "Be there from anywhere — a story they'll keep forever" |
| `gift-giver` | user's locale | "The gift they'll still treasure at sixteen" |
| `transition` | user's locale | Life-event-specific (sibling, school, move) |
| `neurodivergent` | user's locale | "Stories built around what they love" |
| `educator` | EN default | Vocabulary-tuned, classroom-ready (placeholder until built) |

See [`docs/superpowers/plans/2026-05-29-persona-driven-landing.md`](superpowers/plans/2026-05-29-persona-driven-landing.md) for the implementation plan that turns these into dynamic hero variants on the landing page.

---

*Personas v1.0 — May 2026*
