# Work Intelligence is fetched from the public JSON API, cached, one company on demand

`analyse-account` populates Source 2 by calling the Work Intelligence Index's public JSON API, not by rendering the page. The onboarding page (`work-intelligence.demo.techwolf.ai/onboarding?company=...`) is a Vite SPA with no data in its HTML, but it is backed by a plain JSON API discovered from its bundle:

- `GET /api/companies` — the company catalog (~1,494 companies)
- `GET /api/companies/overview/{company}` — workforce split (human / augmentable / automatable), AI assessment stats, and per-department AI-impact (company vs industry)
- `GET /api/companies/jobs/{company}` — per-job results: tasks, `aiImpact` (human/augment/automatable), rationale, linked skills

These are the SPA's **only** three data calls — verified by enumerating every `fetch` in the bundle. The multi-step onboarding (`step=1..n`) and the dashboard are UI wizard screens over the same two company endpoints, so `overview` + `jobs` capture 100% of the data shown across the whole flow; nothing is missed. The API is TechWolf's real backend but **undocumented** (not a published, contracted public API) — we call the same endpoints the official page calls.

The skill `fetch`es the overview + jobs endpoints for the one requested company, caches the raw JSON to `data/cache/<company>-work-intelligence.cache.json`, and transforms it into `data/<company>-work-intelligence.md` (Source 2). It may attempt the live call on stage, but the cache is authoritative so the live run cannot fail.

## Considered Options

- **Headless browser (Playwright) rendering the SPA** — rejected: heavyweight dependency, slower, and unnecessary once the JSON API was found.
- **Authored fixture only (no real fetch)** — rejected: the real API returns genuine BoA data, which is more credible and keeps the demo honest.

## Consequences

- No browser-automation dependency; the "scrape" is two HTTP GETs.
- **Honours the "don't mass-scrape the Index" guardrail by construction:** only the requested company's endpoints are hit; the catalog is never enumerated for harvesting.
- The automate/augment/human numbers are now genuine **scored Index output**, so they may be cited as such (with a link to the Index). The "never present inferred AI-impact as scored output" rule continues to bind only the *inferred* Source 1 (Market Intelligence) signals.
- BoA real values are available for accurate, claim-compliant assets: human 63.6% / augmentable 36.0% / automatable 0.4%; Risk Management over-indexing on AI-impact.
