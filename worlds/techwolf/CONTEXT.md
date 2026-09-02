# techwolf — Account Insight Engine

A local, repeatable engine that turns TechWolf's intelligence data for one target account into an on-brand marketing asset pack, to manufacture engaged accounts and feed sales. This glossary fixes the language the skills, docs, and assets must use.

## Language

### Intelligence layers (the three-layer story every asset tells)

**Market Intelligence**:
What a company *hires for* and how the market is moving, derived from public vacancy data via the internal Agent. The **hook**. In v1 it is a manual file (`Source 1`). It is *inferred* signal — subject to claim discipline (directional on thin samples).
_Avoid_: Agent data, job-postings data.

**Work Intelligence**:
What AI does to a company's actual work — the automate / augment / human task split — from the public per-company Work Intelligence Index. The **proof** and the landing page. In v1 it is fetched at run time (`Source 2`) and is *scored Index output* (may be cited as such, with a link to the Index).
_Avoid_: WI, the scrape, automation data.

**Skills Intelligence**:
What a workforce actually *has* versus needs. Invisible from public data (customer-only), so it is the **reason to talk** — the call to action.
_Avoid_: skills gap data, the secret sauce.

### Sources

**Source 1**:
The Market Intelligence file for an account (`data/<company>-market-intelligence.md`). Manually pasted in; an API later.

**Source 2**:
The Work Intelligence profile for an account (`data/<company>-work-intelligence.md`). **Empty until `analyse-account` runs**, which fetches it from the public Work Intelligence Index API and writes it here.

### Scope

**Account scope** (`account`, 1:1):
A single named company. The demo is account-scope only. Skills suffixed `-account` operate on one company, triggered on acquisition.
_Avoid_: per-company, 1-to-1, individual.

**Market scope** (`market`, 1:many):
A sector or segment. Skills suffixed `-market` operate across many companies. Defined in the PRD, **not built** in v1.
_Avoid_: sector scope, broad scope.

### Artifacts

**Insight Brief**:
The three-layer "so what" for an account that `analyse-account` writes (Market hook → Work AI-impact + Index link → Skills gap as the CTA). The thing the operator reviews before assets are made.
_Avoid_: analysis, report, summary.

**Asset Pack**:
The on-brand outputs `asset-account` generates from the Insight Brief for one account (email, data-in-image, account page, outreach, AE kit). Lands in `output/<account>/`.
_Avoid_: deliverables, content, collateral.

### Engagement

**Acquisition**:
A lead captured via the public **webinar signup** (company name + work email). The trigger that auto-fires analysis (ADR-0008). Creates a Subscription.
_Avoid_: lead-gen, capture, signup.

**Subscription**:
The record created when a prospect registers for the webinar: `{company, email, webinar, subscribedAt, status}`. Listed in the Admin console; its `status` tracks the pipeline (subscribed → analysing → analysed → assets_building → assets_ready → approved → published).
_Avoid_: lead, registration, signup record.

**Admin console**:
The operator's cockpit at `/admin` — the Subscription list, each account's Insight Brief, the approve-analysis / create-assets / review-assets / publish actions, and the dashboard. Distinct from the public webinar page.
_Avoid_: backend, dashboard (the dashboard is one view inside it), panel.

**Activation**:
A lead reaching Strong intent (engagement score > 100) and being handed to sales. In the demo it is the captured "Let's talk" click.
_Avoid_: conversion, qualification.

**Let's talk**:
The single highest-value engagement signal — the contact-form / talk-to-us action (120 in Engagement Scoring V2). It is a button on the account page (the conversion), not an email link. Every asset ends on this one action.
_Avoid_: demo request, CTA, contact us.

**Traffic source**:
Which email link brought a visitor to the account page, encoded in the link's UTM params (`utm_content` distinguishes links). Set once at the email link; it does **not** change when the visitor later converts.
_Avoid_: referrer, channel.

**Event**:
A captured visitor action appended to `data/events.jsonl`: a `page_view` (arrival, carries the traffic-source UTM) or a `lets_talk` (conversion, inherits the same UTM unchanged). Carries timestamp, company, visit id, and Engagement-Score weight.
_Avoid_: hit, log entry, signal (reserve "signal" for the score).
