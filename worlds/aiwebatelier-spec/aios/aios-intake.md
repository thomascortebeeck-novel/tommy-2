# AIS-OS Intake

This is the source-of-truth file for your AIOS. Fill it in by typing, voice-pasting (Wispr Flow / OS dictation), or running `/onboard` for a guided conversation. Whichever mode, this file is what `/onboard` reads to scaffold your Day-1 setup.

**Hard cap: 7 questions.** Each answerable in under 60 seconds. Don't overthink — you can edit and re-run `/onboard` any time.

---

## Q1 — Who are you, what do you sell, who do you sell it to?

Identity, offer, ICP. One paragraph each is fine.

```
Thomas Cortebeeck. Analytics engineer at Streamz by day; building AI Web Atelier (productized AI development for SMEs/agencies) and KidsNovel (personalized children's books) on the side. Background: economics → BossData → Kayzr esports → Streamz → AI engineering. Sells AI implementation and small custom builds to founders, operators, and agencies who want to ship real AI features without hiring a full team. ICP: technical/semi-technical people in SaaS or agencies considering the solo founder path.
```

---

## Q2 — Paste 1-2 things you've written recently. Don't edit them.

An email, a LinkedIn post, a DM, a doc — anything that sounds like you when you're not trying. **Paste verbatim.** Do not type these mid-conversation with Claude — chat-shaped samples are worse than no samples (voice contamination).

```
Sample 1 — email to Streamz (Dutch, professional internal register):

Hi Iñaki

Bedankt voor dit overzicht. Hiermee kan ik verder. Als er nog vragen komen zal ik dit zeker laten weten.

2 cases die ons wel nog relevant lijken, maar we kunne dit tijdens het proces nog bespreken:
- Automatiseren HubSpot nieuwsbrieven → Copilot Studio
- Automatisch PPT presentaties vullen met interne data

Voor jouw 2 vragen:
1. Hier is de Wetransfer link naar de video & transcript: https://we.tl/t-PTea6xdJm0nNp9OE. De documenten zal ik volgende week doorsturen als Jolien terug is van verlof.
2. Jan mag dit verder opvolgen met Koen Ceuppens (koen.ceuppens@streamz.be)

Tot slot hadden we nog een vraag over beschikbaarheid. Zou het een optie zijn om de sessie van vrijdag 12/6 te verplaatsen naar maandag 15/6 of vrijdag 19/6?

Mvg
Thomas
```

```
Sample 2 — LinkedIn post (English, build-in-public register):

Spent yesterday at AI for Marketers day in Mechelen.

I came out energized and with a problem.

The sessions covered a lot of ground: AI trends, setting up an AI environment from beginner to expert, personalized content with AI, conversational AI, generating AI videos using images, reporting with Markifact, a workshop on agentic SEO workflows, building a brandkit MCP for Streamz and plenty more besides. Big shout out to every speaker for the quality across the board. By the time I left I had 23 new ideas in my notebook.

That's the gift of a great event but it also comes with a trap.

The trap of feeling overwhelmed by ideas when what you really need is focus. Anyone who knows me knows I struggle with that. So those weekly new AI releases don't make it any easier on me.

So after the event I left a voice note for Claude summarizing every idea, then asked it to help me prioritize them by impact and amount of work based on the projects I'm already shipping for Streamz. Tip: wire this into your working environment, in my case for Streamz the folders I work on, this way Claude Code has more context. Helpful timing: Opus 4.8 launched yesterday with a sharper focus on honesty. It's better at estimating the workload of a task and the impact it will have. Great qualities in a sparring partner when prioritising ideas.

Key takeaway for myself: with this much useful and interesting information flying around, the real challenge isn't choosing the best idea, it's letting the others go.

Yannick Khayati and the team: thank you. Easily the best AI event I've attended this year. If you hesitated about next year's edition, just go. Worth every euro.

And if the slides get shared afterwards, even better. That kind of context is gold for feeding back into your own setup.
```

---

## Q3 — What are your 2-3 biggest priorities for the next 90 days?

Quarterly priorities. Not yearly aspirations. Things that, if not done by end of August 2026, would make you say "I wasted Q3."

```
1. Ship the KidsNovel MVP. Basics working, looks decent, send it to friends and get real feedback. Get it out of "side project always in progress" mode.
2. Move the Streamz AI track forward. Build the first set of internal tools with Copilot, ramp up the AI courses, work with Faction on the collaboration. Real shipped tools, not slides.
3. Start building a thought-leader presence. Share what I'm learning with Claude on LinkedIn — posts, maybe blogs — to help people actually get going with AI instead of just talking about it.
```

---

## Q4 — Where does revenue actually land, and where is it tracked?

Multiple answers OK. Stripe? Skool? GoHighLevel? QuickBooks? A spreadsheet?

```
Today, ~100% of revenue is Streamz salary (full-time analytics engineer, increasingly working on the AI track + performance marketing projects). Lands in personal Belgian bank account.

Side-activity infra is set up but not generating: a Belgian company structure (eenmanszaak / BV — "the box") exists for self-employed invoicing, but no Stripe / invoicing tool wired up yet.

Where revenue should eventually land:
- KidsNovel → SaaS, recurring revenue (Stripe not yet set up)
- AI Web Atelier / consultancy → invoiced via the Belgian company (no tool wired up yet)
```

---

## Q5 — Where do you talk to customers, your team, and the outside world day-to-day?

Email (which one — Gmail / Outlook)? Slack? Teams? DMs (Skool / Discord / iMessage)? Phone?

```
Streamz (work):
- Internal team: Microsoft Teams + Outlook email
- DPG Media (parent / partner org): Slack
- Project management: Monday.com
- Knowledge base + docs: Microsoft Loop (recently migrated from Confluence)

Personal / side projects:
- Email: Gmail
- Notes: Notion
- Private clients: mostly email + Slack, some WhatsApp depending on the client
- Calendar (inferred): Outlook Calendar for work, Google Calendar for personal
```

---

## Q6 — Where do meeting recordings, notes, and important docs live?

Granola? Otter? Fireflies? Google Drive? Notion? Dropbox? A folder on your desktop you keep meaning to organize?

```
Meeting recordings + transcripts:
- Streamz: Microsoft Teams built-in transcription (via Outlook / Teams meeting invites)
- Personal: planning to use Google Meet's built-in transcripts, possibly Fireflies (not decided yet)

Notes (covered in Q5):
- Streamz: Microsoft Loop
- Personal: Notion

Important docs / files:
- Streamz: SharePoint (primary file storage), Microsoft Loop (Confluence-style internal pages)
- Personal / side businesses: Notion (primary system of record). Invoices, offers, decks built in Google Docs / Google Slides — Google Workspace stack for everything personal.
- Project management tools under evaluation personally: ClickUp, Linear (not committed yet)
```

---

## Q7 — What's the one task that eats your week, and where do you currently track work?

The single biggest time-suck or recurring drudgery. Plus where tasks/projects live (ClickUp / Asana / Linear / Notion / a notebook).

```
The biggest pain: the meeting-to-action flow. Both at Streamz and personally. End-to-end it should look like this:

At Streamz:
1. Meeting happens → transcript generated by Microsoft Teams (Outlook "Facilitator")
2. Transcript should land cleanly in Notion (personal notes hub)
3. From transcript → to-do tasks should be auto-created in Monday.com (Streamz project management)

Personally:
1. Meeting happens via Google Meet → Google's built-in transcript
2. Transcript should be saved (local in this AIOS project is fine; doesn't have to be Notion)
3. From transcript → to-dos generated, possibly in ClickUp
4. Plus whatever other downstream connectors the meeting needs — all automatically

Today this happens manually (or it doesn't happen consistently). Hours per week disappear into the gap between "meeting ended" and "actions in the system."

Where work is tracked:
- Streamz: Monday.com
- Personal side projects: not committed yet — evaluating ClickUp and Linear. Local files in this AIOS project are an acceptable default for now.
```

---

When this file is filled, run `/onboard` (or re-run it) and the wizard will scaffold your Day-1 file set: `context/`, `references/voice.md`, populated `connections.md`, and a filled `CLAUDE.md`.
