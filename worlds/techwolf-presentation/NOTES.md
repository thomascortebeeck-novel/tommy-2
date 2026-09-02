# Speaker notes — TechWolf Growth Case

One entry per slide, in order. Source of truth is the `#speaker-notes` block in `index.html`; this file is a readable snapshot. Keep it open on a second screen or phone while presenting (the notes do not export to PDF).

---

## 1 · Title
I'll show how TechWolf's own data plus Claude becomes a repeatable machine that produces engaged accounts and feeds sales. Not slideware. I'll build a live example for Bank of America in front of you.

## 2 · The opportunity and the 2026 challenge
The world shifted, and I want to open with your own number, not a borrowed one. Your landmark study of 1,500 enterprises and over two billion job postings found that AI will not take all our jobs: only 18 percent of tasks are fully automatable, 38 percent are augmentable where AI boosts people, and 62 percent stay fully human. The WEF backs the urgency, 39 percent of core skills change by 2030 and the skill gap is the number one barrier to transformation, not budget or culture. That is exactly what TechWolf solves. Against that backdrop you set a hard goal: double revenue, proven repeatable, feeding sales more engaged leads. So here is how I define winning: one number, two directions, engaged accounts rising while cost per account falls.

**Funnel math (illustrative, not promised):** 700 target accounts. Aim for low double digits reaching engaged each quarter, 12 to 15 percent, so roughly 85 to 105 engaged accounts a quarter, about 30 a month at steady state. If a quarter of those raise a hand, that is six to nine sales conversations a month from marketing alone. Cost per engaged account starts in the high hundreds of euros while we lean on paid, then falls toward zero as owned, SEO and GEO compound, because a programmatic page costs almost nothing to make. Enterprise deals are six figures and up, so we do not need many: double the engaged accounts feeding pipeline, hold the win rate, and the two times revenue goal is in reach. If that curve holds, the machine scales.

## 3 · One connected system
Most vendors sell one layer. You have three, and the opportunity is combining them. Market reads where a company and its market are heading; Work shows what AI does to its roles. Together that is a per account story no competitor can tell, and Claude generates it for all 700 accounts, personalised. The third layer, Skills, is what the workforce can actually do, invisible from public data, so the first two earn the conversation and the third is the reason to buy. And it is one connected system, not separate campaigns: Claude analyses, generates and publishes across every channel, then learns, and engagement flows back so each cycle gets smarter.

## 4 · The 4 C's
I engineered it the way a reliable agent system should be, and the trigger logic is what connects it all. Context is the memory every run obeys. Capabilities are the skills, an account and a market version of each. Connections wire it to your sources, HubSpot and the channels like LinkedIn. And Cadence is the triggers: trend research runs daily on a schedule; a new acquisition triggers the account skills; reaching activation triggers the sales assets. That is how every piece stays connected.

## 5 · The skills
Two ways to create communication, both feeding one score. Market is one to many: a whole sector or segment, always on, building awareness, warming the named 700, and arming sales with sector proof. Account is one to one: a single named company like Bank of America, triggered the moment they raise a hand, nurtured toward the score and handed to sales. Under the hood that is four jobs, analyse, generate, publish and learn, each in an account and a market version, so eight small documented skills the team owns. Analyse market runs daily for trends; analyse account fires when we capture a lead. The generate skills make text and an image with the tone of voice check built in, so there is no separate gate. The learn skills are what make it self improving.

## 6 · Asset sequence
Now the sequence those skills run, not a dump but a flow triggered by behaviour. The moment a lead is acquired, we tailor the first email to the form they used, then send the combination no competitor can: their own Work Intelligence score plus a personalised insight from their own job trends. If they move to sales, the engine arms the AE with what the buyer cared about. If they go cold, we retarget. Every branch is a trigger.

## 7 · Bank of America insight
This is real, and it comes from your own two assets. From the Market Intelligence Agent: JPMorgan is building AI and ML at roughly five times BoA's rate. From the Work Intelligence Index: BoA's own bet is risk first and automation led, the biggest risk move of any peer. Both are defensible, but public data cannot tell them whether their people actually have the skills to execute the plan, and they sit below market on compliance too. That limitation is the sales argument, and it points straight at your product. And this is not a mockup: it is the working product I built, here are two screens of it, and in a moment I will run it live. The full project is on GitHub.

**Questions we put to the Market Intelligence Agent (BoA):**
- Which skills are growing and declining fastest in US financial services (2021 to 2025)?
- Which skills matter by core FS function?
- What new or emerging job titles are appearing?
- How does AI, ML and data demand in FS compare to other industries?
- Where globally is FS skill demand growing fastest?
- What is BoA's hiring profile: volume, top titles, seniority, locations?
- How has BoA's skill mix shifted? (this surfaced the risk-first move, risk management +14pp)
- What are BoA's digital, data and AI transformation signals?
- Where does BoA under-invest versus the market? (the gap that becomes the sales argument)
- Which senior roles signal who owns AI at BoA? (for persona targeting)
- How does BoA compare to JPMorgan, and to Citi and Wells Fargo?
- How do the large US banks rank on AI and data skills?

## 8 · How it's built
Before I run it live, a word on how it's built, because the case asked to see AI in practice, not hidden under the blanket. This is not a prompt, it is a system. I research and grill the plan before writing code, capture it in a PRD, and give Claude a token-lean memory file plus reusable skills, subagents and guardrails. The key engineering choice: the brain, the AI agent, is non-deterministic and decides what to say, while the hands, deterministic workflows, do anything that must not fail live, like fetching the data, linting the claims, and preparing the email. That is why the live demo is safe. I learned this building my own marketing automation and CRM at Kidsnovel, and git, CI/CD, databases and cloud at Streamz, sharpened by following Nate Herk on agentic Claude Code.

## 9 · The 90 day plan
I start narrow and deep, one sector, a few accounts, and the channels that compound first. This is crawl, walk, run, the standard way to ramp account-based marketing. We prove it, then expand, then automate. Awareness comes first because the one to many sector content both pulls in leads and gives the AEs something to convince warm accounts with. On channels I go owned first: landing pages and SEO, because we control them, they compound, and they are reusable everywhere. Then LinkedIn organic, then owned email nurture, and paid is the last lever because it stops the moment you stop paying. A skill is never finished, it keeps improving as we feed in engagement and behavioural data. On automation we begin with a human in the loop and heavy guardrails, then move to human on the loop as steps prove safe.

**Proof we point to:** HSBC mapped 250,000 employees in five months, Ericsson gave 100,000 people skill signatures and upskilled 75 percent in critical skills, and TechWolf is backed by SAP, Workday and ServiceNow, with ISO 42001 and a Fosway Strategic Challenger badge. Those are the use cases the AEs reuse to show the skills story actually works. Depth first, then breadth.

## 10 · The growth engine (Pull / Push / Amplify)
Before the vision, the bigger play. Think of it like Answer The Public, the tool that surfaces what people are already typing into search. Every buyer is already asking the same question, how is AI really changing the work at my company, and we are the only ones who can answer it, by company, by sector, by country, because we have the data that scores it. Today TechWolf mostly markets with product and engineering content and is lighter on demand for the buying group, so this is the unfair advantage to lean into. Three ways to deliver that answer. **Pull**, answer it publicly at scale: a public page for every account so we own the Google result, GEO so ChatGPT cites us, a free AI-readiness tool, and you-versus-your-peers reports. This is the part the Claude engine is built for. **Push**, answer it privately per named account: an account microsite sent ahead that only they see, exec roundtables on a private sector preview, page visits turned into sales signals, and the AE walking in already holding their data. **Amplify**, get others to repeat our answer: an annual State of Work report, quarterly sector reports, same-day newsjacking when AI hits the headlines, and feeding analysts like Josh Bersin and Fosway plus partner co-marketing through SAP, Workday and Visier. By the way Julius already fronts the SAP webinar, so that channel is warm. One question, one dataset that answers it, pulled in, pushed out and amplified, with a human gate on the high-stakes outputs.

## 11 · The vision
So let me close by checking it against your own brief. Helps sellers sell: yes, every account ends handed to an AE with air cover. From 700 to thousands across accounts, verticals, regions and partners: yes, account one to one and market one to many. Both golden assets, Work and Market Intelligence: yes. Engaged accounts as the measured KPI, no product demo needed: yes. Deep on the tacticals, channels, assets, sequencing and metrics: yes. And AI in practice, built and run with Claude Code: yes. The point is this is not a deck, the first version already exists and runs. So the real question is not whether to build it, it is where we point it first and when we start. Which vertical, which twenty accounts, and can we begin?
