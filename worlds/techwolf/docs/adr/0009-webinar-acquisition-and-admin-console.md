# Two surfaces: a public webinar signup and an admin console; image + LinkedIn deferred

The interface splits into two audiences:

- **Public — webinar signup** (TechWolf-branded, matches techwolf.ai). The Acquisition surface. A prospect enters **company name + work email** to register for a webinar. Submitting creates a **subscription** record and auto-triggers analysis (ADR-0008).
- **Admin console** (`/admin`). The operator's cockpit: the list of subscriptions with status; per account the **Insight Brief** to review; an **approve analysis → create assets** action; an **asset review** (email + landing page) with **approve / disapprove**; **publish**; and the engagement **dashboard**.

**Analysis** = scrape Work Intelligence for the company (Source 2) + read the preset Market Intelligence file (Source 1), combined into one **Insight Brief** the admin sees.

**Assets for v2** = (a) the nurture **email** (`email.md`) with **UTM-tagged links** for click attribution, (b) a TechWolf-branded **account landing page** carrying the analysis, and (c) a **data-in-image** (`account-image.png`) shown on the landing page and embedded in the email (see [ADR-0007](0007-higgsfield-image-prep-cached-composite.md)). Only the **LinkedIn post is deferred**.

**Publish** still **prepares** the email and a human sends it (ADR-0002 stands; the hard global rule cannot be bypassed). The recipient is the subscriber's captured email. The email links to the landing page; the page's CTA is **"Let's talk"** (schedule a call), captured with the inherited UTM.

**Learn** is a **manual trigger** in the admin cockpit ("Run learn") in the demo — deterministic, no model call (`lib/learn.mjs`). A daily cron is optional in production. The admin shows small italic **cadence tips** per job (trigger-based / manual / cron) so the operator sees how each step fires.

## Consequences
- The acquisition `request.json` is replaced/augmented by a subscription record (company + email + webinar + status).
- The review gate (ADR-0006) and its `review.json` stay; they drive the admin approve/disapprove of the assets.
- Re-introducing the Higgsfield image (ADR-0007) and a LinkedIn asset are later additions, not rebuilds.
