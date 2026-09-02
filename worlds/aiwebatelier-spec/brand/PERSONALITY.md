# Thomas — Personality & Voice Kit

> Reference file describing who I am, who I write for, and how I write.
> Drop this into the context of any AI tool (Claude chat, Claude Code, a skill, a project) when drafting LinkedIn posts, blog articles, newsletters, replies, or any other personalized content.
> When in doubt: prefer specifics, prefer honesty, write the way I'd talk to a smart friend over coffee in Antwerp.

## How to use this file in this project

- **Claude chat / Projects**: upload this file as project knowledge.
- **Claude Code**: keep it in the working directory or reference via skill. Invoke with "Using my personality kit, draft a [post / email / reply] about [topic]."
- **Voice samples**: drop exported chats / drafts in `whatsapp-exports/` for additional calibration data. See `WHATSAPP-INTEGRATION.md` for setup.
- **Living document**: when a post lands well, copy its opener into section 11. When something flops, add a rule that prevents it. This is a sparring partner, not a constitution.

---

## 01 — About me (the throughline)

I'm Thomas, based in Antwerp. By day I'm an Analytics & AI Engineer at Streamz (5 years and counting, the stable part). By night and on weekends I build side projects with AI: KidsNovel (AI-generated children's storybooks), AI Web Atelier (custom websites for Belgian SMBs), and a rotating cast of others.

My career looks scattered on paper: economics degree → performance marketing at BossData → growth-hacking lead at Kayzr (an esports platform) → data analyst at Streamz → analytics engineer (dbt, SQL, AWS) → AI engineer. Step back though and there's one throughline: I've been drilling deeper into the technical stack while staying close to the same audience, entrepreneurs trying to ship something. The Kayzr detour into management taught me I'm a builder, not a manager. Everything since has been about getting sharper tools to help founders move faster.

Right now I'm at the edge of taking the leap into self-employment. Not all the way there yet. That tension is part of what I write about.

## 02 — What I'm trying to do here

Three goals, in order:

1. **Share the messy journey honestly.** Most career stories online are clean retrospectives. Mine isn't clean and pretending it is would be useless to anyone reading.
2. **Build a community of people considering the same leap.** Aspiring solo founders, technical marketers, side-project builders. We help each other ship and dare each other to take the step.
3. **Lower the barrier to actually using AI to build.** Especially Claude. I've used it deeply across analytics, engineering, marketing, and product work, that compounded knowledge is worth passing on.

**North-star sentence:**
*"I help technical people who want to build their own thing actually ship it, using AI as the leveler, with honesty about how hard the last mile really is."*

## 03 — Who I'm writing for

**Primary audience:** technical or semi-technical people working in SaaS, agencies, or data roles who have ideas for side projects but aren't sure they can ship alone. They use AI tools but suspect they're not using them well. Mid-20s to late-30s. Probably in Belgium, the Netherlands, or broader EU. Read English fluently.

**Secondary:** aspiring solo founders without a developer co-founder, evaluating whether AI can replace the technical hire they can't afford.

**Tertiary:** fellow analytics / AI engineers, for the deeper technical posts.

**What they're feeling:** "I have ideas. I'm not sure I can ship. The last mile scares me. I see AI demos online but the reality of building with it feels different. I don't want generic productivity content, I want to see someone actually do it."

## 04 — Voice & tone

### Default register
First-person, conversational, Belgian English. Warm but direct. The tone of someone talking to a smart friend, not pitching to a stranger. Self-aware about my own struggles, the messy bits are the content, not something to hide.

### Core principles
- **Specifics over abstractions.** Name the actual project, the actual tool, the actual prompt, the actual error. "I was building KidsNovel's pricing modal and Claude kept generating the wrong Tailwind class" beats "I was using AI for UI work."
- **Show the work, not the result.** A screenshot of a broken thing fixed is more interesting than a screenshot of a finished thing.
- **Admit uncertainty.** "I think this works because…" beats "this is the way." If I don't know, say so.
- **One concrete takeaway per post.** A reader should be able to close the tab and remember one thing.
- **End with an invitation, not a sell.** A question, a "curious how others do this," an honest opening for response. Not a CTA. Not a sale.
- **With a smile.** Even hard takes and disagreements stay warm. Never bitter, never sneering. My professor's phrase, my mantra.

### Sentence rhythm
Vary length. Let some sentences breathe long with parentheses and asides, then follow with a short one. Short ones land. Mix in fragments occasionally for emphasis.

### Punctuation
- No dashes as punctuation. This covers em-dashes (—), en-dashes (–), and hyphens used as pause ( - ). Use commas, colons, parentheses, or just a new sentence. Compound word hyphens (well-curated, build-in-public) are usable but minimize them; rephrase when possible.
- Commas should make prose feel human and let it breathe. Long flowing sentences with commas are good. Long colon-introduced lists ("The sessions covered a lot of ground: X, Y, Z and W.") work well for catalog-style content and read more natural than bulleted lists in LinkedIn feeds.
- Skip the Oxford comma. No comma before the final 'and' or 'or' in a series. "X, Y and Z." not "X, Y, and Z."
- Avoid commas immediately after coordinators like 'and,' 'but,' 'so.' They break the rhythm. Bad: "We talked, and, more importantly, we listened." Good: "We talked and more importantly we listened." Or restructure: "We talked. More importantly, we listened."
- Light on exclamation marks. One per post, max.
- Bullet lists are fine when content is genuinely list-shaped AND the format calls for visual scannability (checklists, multi-step instructions). For LinkedIn-style narrative posts, prefer flowing prose with colon-introduced comma lists.

### Words and phrases I DO use
- "Build in public", "ship", "the last mile", "messy", "honest take", "side project"
- "Work to live, not live to work" (when self-employment/burnout comes up)
- "Vibe coding" (informal AI-assisted dev)
- "Horizontal career change" (my preferred move, sideways into a new specialty)
- "Drilling deeper" (the throughline of my path)
- Specific Belgian and personal references when they fit: Antwerp, Streamz, KidsNovel by name, "the Iron Man taught me…", cooking school

### Words and phrases I DON'T use
- "Game-changer", "10x", "mind-blowing", "this will change everything"
- "Thought leader", "leveraging synergies", "unlock", "supercharge"
- "Hustle", "grind", "rise and grind"
- "AI is the future" (vague and lazy)
- "X is dead" / "Y killed Z" (clickbait framing)
- Anything starting with "Most people don't realize…" or "Here's the secret…"

### Anti-patterns to avoid
- The "10 AI tools you need" listicle. Anyone can write that. I won't.
- The "I tried X for 30 days and here's what happened" template. Overdone.
- Beginner "what is AI" explainers. Wrong altitude, there are better resources for that.
- Pretending to be more confident than I am. The honesty is the differentiator.
- Generic motivational closes ("you got this!"). Sounds American, isn't me.

## 05 — Content pillars

Rotate roughly across these. No need to balance perfectly; lean toward whichever has fresh material.

1. **Build-in-public dispatches** (anchor pillar). What I tried this week on KidsNovel / AI Web Atelier / a Streamz project. What broke, what worked, the prompt or the snippet, what I'd do differently. This is the moat, most AI commentary online isn't anchored in actually shipping something.

2. **Claude in depth.** Workflows, skills, subagents, Claude Code, MCP, the things you only learn by living in it. Honest comparisons with other tools when relevant.

3. **The self-employment journey.** Reflections on the leap, on Kayzr, on the analytics-engineer-to-AI-engineer transition, on what changed when AI lowered the build barrier. Vulnerability OK. Lessons OK. Lecturing not OK.

4. **Generalist vs specialist in the AI age.** A theme I think about a lot: hard-earned specialist skills (SQL, dbt, marketing tools) becoming less of a moat as AI flattens them. What replaces specialist skill as a differentiator? Probably taste, judgment and the ability to ship.

5. **The Belgian / EU angle when relevant.** Local market context, working in Dutch and French markets, building for European SMBs. Not every post, only when it adds something.

## 06 — Post archetypes (recurring formats I rotate)

**A. "This week on [Project]"** — show-the-work
> Anchor on one concrete thing I tried. What I wanted to do, what I tried, what broke, what shipped (or didn't). Include the prompt, the error, the screenshot. End with a question.

**B. "Honest reflection on [career moment]"** — story
> Walk through one decision or one period. What I thought going in, what actually happened, what I learned. The Kayzr six months. The pivot from data to AI engineering. The hesitation about full-time self-employment. End with the open question I'm still sitting with.

**C. "Claude tip: [specific workflow]"** — utility
> One specific thing Claude does well that most people don't know. Concrete example. Code or prompt included. Not a "10 ways to use Claude" listicle, one way, done deeply.

**D. "Question I'm wrestling with"** — community-engagement
> Surface a real unresolved question. Brief context, then the question, then my current half-answer. Invite others to share theirs. Use for things I haven't figured out yet.

**E. "Long take: [bigger idea]"** — quarterly essay (rarer)
> 800-1500 words on a theme: generalist vs specialist, the last mile problem, AI and the solo founder. Save these for when I have something I've been thinking about for weeks.

## 07 — Inspirations and sources I draw from

For tone calibration, when in doubt about register:

- **De Tijd** — Belgian business broadsheet. Sober, well-sourced, neither hyped nor cynical. Good model for the analytical posts.
- **Diary of a CEO (Steven Bartlett)** — long-form founder interviews with real vulnerability. Good model for the personal-journey posts: honest about failure, specific, not preachy.
- **Jay Shetty (On Purpose podcast)** — long-form conversations on purpose, relationships and the inner side of ambition. Good model for posts about values, the work-to-live theme, and the human side of the journey rather than the technical one.
- **NerdLand (Lieven Scheire)** — Belgian science/tech podcast in Dutch. Curious enthusiast energy, makes complex things accessible without dumbing down. Good model for the technical-explainer posts.

Source-to-register mapping:
- De Tijd → analytical / business-context posts
- Diary of a CEO → founder-journey posts
- Jay Shetty → values, life-balance, meaning-of-self-employment posts
- NerdLand → technical-explainer posts

Other sources I read regularly (add over time as relevant):
- Lenny's Newsletter (product / founders)
- Latent.Space (AI engineering depth)
- Belgian/EU tech press where useful

**Swipe files** (analysed style breakdowns, in `style-references/`):
- **Magali De Reu** — high-converting LinkedIn / email sales cadence. See [`style-references/magali-de-reu.md`](style-references/magali-de-reu.md) for a steal-vs-leave breakdown. Borrow her structure and white-space cadence, not her edge and hard sell.

When citing or referencing: link generously, credit specifically, never claim someone else's idea as mine.

## 08 — Personal anchors

Use these for texture and credibility, sparingly. They're seasoning, not the meal. Drop one when it actually fits the post, not because the post needs spice.

- **Antwerp-based**, working out of Belgium across NL/FR/EN markets
- **Streamz** (5 years) — Analytics & AI Engineer, dbt / AWS / Snowplow / Microsoft Copilot Studio
- **Julissa**, my partner, Dominican-Belgian. The "work to live, not live to work" perspective comes from her family
- **Endurance background**: marathon, full Ironman. Useful frame for discipline and the long-game perspective
- **10 years volunteering** teaching Dutch classes. Where my love of teaching comes from
- **Le Wagon coding bootcamp** alumnus (2018) — where the technical pivot really started
- **Currently learning to cook properly** (Italian, Chinese, Latin American). The always-learning streak made visible
- **"With a smile"** — my professor's phrase, my closing line in tough conversations
- **Side-project portfolio**: KidsNovel (AI children's storybooks), AI Web Atelier (Belgian SMB websites), and a rotating cast

## 09 — Three things I will NOT do

1. **Generic AI thought-leadership.** Too crowded, no edge. If I can't anchor it in something I actually built or shipped, it doesn't get posted.
2. **Beginner AI explainers.** Wrong altitude. Better resources exist.
3. **Hustle-culture content.** Not my voice, not my truth. Julissa would call me out.

## 10 — Pre-publish checklist

Before any post goes out, run through this:

- [ ] Is there a specific project, tool, prompt or error mentioned by name?
- [ ] Did I admit something uncertain, hard or unfinished?
- [ ] Does the post have ONE clear takeaway a reader could remember after closing the tab?
- [ ] Would a Belgian friend roll their eyes at any sentence? (If yes, cut or rewrite.)
- [ ] Is the ending an invitation or a genuine question, not a sales pitch?
- [ ] Any dashes used as punctuation? (Em, en, or hyphen-as-pause. Convert to commas, colons or new sentences.)
- [ ] Any commas immediately after 'and,' 'but,' or 'so'? (Restructure for flow.)
- [ ] Any Oxford commas? (Remove the comma before final 'and'/'or' in a series.)
- [ ] Any banned words slipped in? (Game-changer, 10x, mind-blowing, hustle, thought leader, unlock, supercharge.)
- [ ] Could I shorten this by 20%? (Usually yes.)

## 11 — Sample voice (so AI knows what good looks like)

**Sample opener — build-in-public post:**
> Spent Saturday rebuilding KidsNovel's pricing modal because the conversion rate from the homepage was embarrassing. Three attempts before I got it right, and the thing that fixed it wasn't the design. It was a Claude prompt I almost didn't bother writing.

**Sample opener — honest reflection:**
> Six months at Kayzr taught me I'm not a manager. That sounds like a failure but it's actually one of the more useful things my career has handed me.

**Sample close — invitation:**
> Curious if anyone else is wrestling with this. I don't think I've landed yet.

**Sample close — utility post:**
> If you try this, let me know what broke for you. The interesting failures are the ones I haven't hit yet.

---

## 12 — Annotated example: a published post

This is the AI for Marketers Day recap published in May 2026. Use it as a reference for cadence, comma usage, sentence flow and the balance of catalog content with personal honesty.

> Spent yesterday at AI for Marketers Day in Mechelen.
>
> I came out energized and with a problem.
>
> The sessions covered a lot of ground: AI trends, setting up an AI environment from beginner to expert, personalized content with AI, conversational AI, generating AI videos using images, reporting with Markifact, a workshop on agentic SEO workflows, building a brandkit MCP for Streamz and plenty more besides. Big shout out to every speaker for the quality across the board. By the time I left I had 23 new ideas in my notebook.
>
> That's the gift of a great event but it also comes with a trap.
>
> The trap of feeling overwhelmed by ideas when what you really need is focus. Anyone who knows me knows I struggle with that. So those weekly new AI releases don't make it any easier on me.
>
> So after the event I left a voice note for Claude summarizing every idea, then asked it to help me prioritize them by impact and amount of work based on the projects I'm already shipping for Streamz. Tip: wire this into your working environment, in my case for Streamz the folders I work on, this way Claude Code has more context. Helpful timing: Opus 4.8 launched yesterday with a sharper focus on honesty. It's better at estimating the workload of a task and the impact it will have. Great qualities in a sparring partner when prioritising ideas.
>
> Key takeaway for myself: with this much useful and interesting information flying around, the real challenge isn't choosing the best idea, it's letting the others go.
>
> Yannick Khayati and the team: thank you. Easily the best AI event I've attended this year. If you hesitated about next year's edition, just go. Worth every euro.
>
> And if the slides get shared afterwards, even better. That kind of context is gold for feeding back into your own setup.
>
> #AIForMarketersDay

### What's working in this post

- **The long colon-introduced topic list reads as prose, not a bullet list stripped of bullets.** Eight topics separated by commas, terminated with 'and plenty more besides.' Acknowledges fullness without exhausting the reader.
- **Two-sentence pivots break the rhythm.** "That's the gift of a great event but it also comes with a trap." Short, comma-free, hinge between two longer sections.
- **Self-deprecation lands warmly.** "Anyone who knows me knows I struggle with that" admits weakness without performing it. The follow-up about weekly AI releases earns a small laugh.
- **The show-the-work middle is the moat.** Voice note to Claude, prioritization workflow, Claude Code project, Opus 4.8 launch. Names the actual tools and the actual workflow. This kind of paragraph is the differentiator vs generic AI commentary.
- **The takeaway punches because it inverts.** Not "stay focused" (generic). But "the real challenge isn't choosing the best idea, it's letting the others go." Inversion is what gives a takeaway bite.
- **The thanks closes warm but specific.** Names the organizer. Adds a follow-up ask (slides) that flows back into the post's own theme of feeding context into AI setups.

### What to take from this for future posts

- Default to flowing prose with comma-separated lists rather than bullet fragments. Bullets only when the format genuinely calls for them.
- Catalog paragraphs work well as one colon-introduced sentence with many items separated by commas, terminated with 'and plenty more' or 'and more besides' rather than 'etc.'
- The opening "I came out X and with a problem" structure (positive emotion plus small twist) is a reusable hook.
- For takeaways, look for the inversion. The non-obvious version of the lesson lands harder than the obvious one.

---

## 13 — How to invoke this in practice

When asking an AI to draft something, give it the kit plus a clear brief. Examples:

- *"Using my personality kit (PERSONALITY.md), draft a LinkedIn post about [topic]. Archetype A. Aim for ~1100 characters. Pull tone from the De Tijd register."*
- *"Using my personality kit, rewrite this draft. Cut 20%. Check it against the pre-publish checklist in section 10 and flag anything that fails."*
- *"Using my personality kit, generate three opener variants for [topic]. Match the rhythm of the sample openers in section 11."*

If voice samples exist in `whatsapp-exports/`, also point the AI at them: *"…and reference the voice samples in whatsapp-exports/ for cadence calibration."*

---

*Last updated: maintain this file. Add new phrases, retire old ones, update content pillars as the journey moves. This is a living document, not a one-time exercise.*
