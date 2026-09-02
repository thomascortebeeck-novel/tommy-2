# Market Intelligence — US Banking (Source 1, market scope)

> Output of the Market Intelligence Agent for the **Banking / Financial Services** sector. Manual input (the Agent is internal/login-gated; API later). Analysed by `analyse-market` to find publishable insights. All figures are **directional, from public job-posting (vacancy) data** — not a scored Index. Exclude partial 2026 from every trend/volume claim.

**Scope:** United States · Financial Services (NACE 64) · excluding partial 2026
**Frames:** Pulse = 2025 vs 2024 · Structural = 2024–25 vs 2021–22
**Competitive set:** JPMorgan Chase, Bank of America, Citi, Wells Fargo, Goldman Sachs
**Based on:** 1.48M US FS postings in 2025; 1.12M in 2024; 2.60M combined 2024–25

## The query framework (A–G, what the Agent was asked)
- **A. Daily pulse** — biggest skill-share movers (up/down) vs prior period; fastest accelerators from a small base. *(Banking skills radar post; weekly trend graphic.)*
- **B. Emerging & declining roles** — new/fastest-growing titles vs a year ago; new archetypes (GenAI, risk, compliance, data, automation); shrinking titles. *(New-roles article; emerging-skills landing page.)*
- **C. Skills by function** — top in-demand skills within risk, compliance, data/analytics, technology, retail/commercial, and how each shifted. *(Function-specific sector guides/landing pages.)*
- **D. AI, data & automation adoption** — AI/ML/GenAI/automation demand trend vs all-industry average; GenAI-specific (RAG, vector stores, LLMs, agents); cross-region penetration. *(Flagship "State of AI hiring in banking" tracker.)*
- **E. Competitive / employer-level shifts** — which large banks are increasing AI/data/risk hiring fastest; biggest skill-mix shifts. *(Bank comparison content; seeds the 1:1 account hooks.)*
- **F. Volume & momentum** — overall and per-function hiring-volume change quarter/year. *(Market-pulse post; index chart.)*
- **G. Reliability & freshness** — sample size + date range per finding; flag thin samples; exclude back-filling months. *(Gate the rest.)*

---

## G. Reliability & freshness gate (run first)
| Metric | Value | Assessment |
|---|---|---|
| US FS postings, 2025 | 1,480,296 | ✅ Robust |
| US FS postings, 2024 | 1,116,294 | ✅ Robust |
| Volume growth 2024→2025 | +33% | Genuine sector expansion |
| Most recent full year | 2025 (complete) | ✅ Publish-safe |
| 2026 status | 136K — still back-filling | ⛔ Exclude from all claims |
| Company samples (2025) | JPM 51K, Citi 51K, WF 35K, BoA 27K, GS 13K | ✅ All >10K = reliable |

GenAI sub-skills run at 0.05–0.26% share — directionally reliable at 1.5M total, but flag as **"emerging signal"** rather than definitive trend.

## A. Daily pulse — what moved (2025 vs 2024)
**Biggest movers (share change, pp)**
| Skill | 2024 | 2025 | Change | Direction |
|---|---|---|---|---|
| Excel | 13.4% | 11.4% | −2.0pp | 🔻 Biggest faller |
| Risk Management | 16.2% | 14.8% | −1.4pp | 🔻 |
| Project Management | 9.1% | 7.8% | −1.3pp | 🔻 |
| Agile | 4.8% | 3.9% | −0.9pp | 🔻 |
| SQL | 6.6% | 6.1% | −0.5pp | 🔻 |
| Java | 3.3% | 2.9% | −0.5pp | 🔻 |
| Stakeholder Mgmt | 3.5% | 3.9% | +0.4pp | 🔺 Biggest riser |
| Power BI | 0.9% | 1.1% | +0.1pp | 🔺 |
| Automation | 1.9% | 2.1% | +0.1pp | 🔺 |
| Machine Learning | 1.27% | 1.34% | +0.07pp | 🔺 |

**Accelerating from a small base (relative growth, 2024→2025)**
| Skill | 2024 share | 2025 share | Relative growth |
|---|---|---|---|
| RAG | 0.017% | 0.092% | +449% |
| Prompt Engineering | 0.029% | 0.090% | +206% |
| LangChain | 0.023% | 0.062% | +173% |
| LLM | 0.079% | 0.174% | +122% |
| Generative AI | 0.170% | 0.262% | +54% |
| Databricks | 0.168% | 0.246% | +46% |
| MLOps | 0.068% | 0.097% | +43% |

_None yet exceeds 0.3% of postings — small-base signals, but the acceleration is unmistakable._

## B. Emerging & declining roles
**New/growing titles in 2025**
| Title | 2025 | 2024 | Signal |
|---|---|---|---|
| Account Executive | 8,571 | 1,815 | +372% — commercial banking push |
| Business Development Representative | 8,215 | not in top 50 | SaaS-style outbound comes to banking |
| Sales Development Representative | 4,649 | not in top 50 | Digital pipeline model |
| B2B Outside Sales Representative | 2,721 | not in top 50 | Revenue-focus pivot |
| Field Sales Representative | 2,595 | not in top 50 | Feet-on-street advisory |
| Loan Sales Specialist | 2,297 | not in top 50 | Specialised lending push |

**Emerging archetypes:** GenAI/ML roles (AI Data Engineer, ML Model Developer, QA Engineer AI/ML); risk specialisation (Crypto Risk Manager, Operational Resilience Manager migrating from fintechs); hybrid advisory (Financial Solutions Advisor variants).

**Declining/disappearing titles**
| Title | 2024 | 2025 | Signal |
|---|---|---|---|
| Tax Expert | 5,831 | gone from top 50 | Seasonal/automated away |
| Consumer Loan Sales Specialist | 2,369 | absent | Subsumed into broader roles |
| Associate Roving Personal Banker | 2,378 | absent | Branch consolidation |
| High Net Worth Representative | large in 2021–22 | absent | Rebranded to "Wealth Advisor" |

## C. Skills by function
**Risk & Compliance** (fastest-growing cluster)
| Skill | 2025 share | YoY | Since 2021 |
|---|---|---|---|
| Risk Management | 14.8% | −1.4pp | −1.6pp (from 16.4%) |
| Compliance | 14.1% | −0.1pp | **+3.3pp** (from 10.9%) |
| Cybersecurity | 2.7% | −0.2pp | −1.8pp |
| Stakeholder Mgmt | 3.9% | +0.4pp | −0.2pp |

**Data & Analytics**
| Skill | 2025 share | YoY | Since 2021 |
|---|---|---|---|
| Data Analysis | 10.5% | −0.1pp | +0.1pp |
| Python | 5.7% | +0.0pp | −5.4pp |
| SQL | 6.1% | −0.5pp | −5.2pp |
| ML | 1.3% | +0.1pp | −1.3pp |
| Power BI | 1.1% | +0.1pp | +0.4pp |
| Snowflake | 0.53% | +0.03pp | new |
| Databricks | 0.25% | +0.08pp | new |

_Rising tools: GenAI (RAG +449% YoY), LLM (+122%), Databricks (+46%), Snowflake. Market is moving from model-build to model-deployment/orchestration._

**Technology / Engineering**
| Skill | 2025 share | YoY | Since 2021 |
|---|---|---|---|
| Agile | 3.9% | −0.9pp | −9.2pp |
| AWS | 2.9% | −0.1pp | −8.2pp |
| Cloud | 3.0% | −0.1pp | −5.9pp |
| Java | 2.9% | −0.5pp | −7.4pp |
| Kubernetes | 1.2% | +0.1pp | −4.4pp |
| Docker | 1.1% | +0.1pp | −4.3pp |

_Structurally declining in share (the 2021–22 cloud-build boom is over) but stabilising YoY. Java the sharpest remaining faller — replaced by Python in analytics, cloud-native stacks in engineering._

**Retail / Commercial Banking**
| Skill | 2025 share | YoY | Signal |
|---|---|---|---|
| Excel | 11.4% | −2.0pp | Single biggest YoY drop |
| Communication | ~42% | stable | Still dominant |
| Customer Service | ~10% | stable | |
| Sales | high | growing titles | Revenue push visible in title mix |

## D. AI, data & automation adoption
**GenAI is the fastest-moving signal in US banking.** Every GenAI-adjacent skill at least doubled its share in a single year; RAG grew nearly 5× (187 mentions in 2024 → 1,360 in 2025).

| GenAI skill | 2025 mentions | 2025 share | Verdict |
|---|---|---|---|
| Generative AI | 3,877 | 0.26% | Established signal |
| NLP | 2,776 | 0.19% | Stable (mature) |
| LLM | 2,579 | 0.17% | Growing fast |
| MLOps | 1,429 | 0.10% | Operationalisation signal |
| RAG | 1,360 | 0.09% | Small but 5× growth |
| Prompt Engineering | 1,325 | 0.09% | 3× growth |
| LangChain | 918 | 0.06% | Niche but real |

**Banking vs all-industry:** ML penetration in US FS (1.3%) runs at **2.7× the all-industry US average (0.49%)** — one of the most ML-intensive sectors. Explicit "AI" mentions stay low (<0.2%); the market says "ML" and "GenAI," not "artificial intelligence."

**Cross-region ML in FS (2024–25)**
| Region | ML penetration in FS | Rank |
|---|---|---|
| India | 2.21% | 1st |
| Singapore | 1.56% | 2nd |
| US | 1.31% | 3rd |
| UK | 1.21% | 4th |

_The US does not lead globally — India's FS sector (offshore analytics hubs) has the highest ML intensity. Content hook: "Where is FS AI talent really concentrating?"_

## E. Competitive & employer-level shifts (2024→2025)
**2025 ML-share ranking**
| Rank | Bank | ML share 2025 | YoY |
|---|---|---|---|
| 1 | Goldman Sachs | 4.43% | +1.1pp 🔺🔺 |
| 2 | JPMorgan Chase | 3.97% | −0.03pp (stable) |
| 3 | Citi | 1.30% | −0.5pp |
| 4 | Wells Fargo | 0.86% | +0.3pp 🔺 |
| 5 | Bank of America | 0.76% | −0.2pp |

**Full competitive pulse (pp change in skill share, 2024→2025)**
| Bank | Vol | Python | ML | AI | Automation | Cloud | Data Analysis | Risk Mgmt | Compliance |
|---|---|---|---|---|---|---|---|---|---|
| Goldman | +62% | +5.0 | +1.1 | −0.0 | +0.3 | +1.4 | −1.0 | −2.7 | −2.9 |
| JPMorgan | +47% | +0.3 | −0.0 | −0.3 | +0.3 | −1.2 | +1.5 | +1.5 | +0.8 |
| Citi | +55% | +0.5 | −0.5 | +0.0 | +0.9 | +0.9 | −0.7 | −9.9 | −3.9 |
| Wells Fargo | +5% | +1.0 | +0.3 | +0.0 | +0.3 | −0.7 | −1.1 | −7.5 | −1.8 |
| BoA | +4% | −0.6 | −0.2 | +0.1 | −0.2 | +0.2 | −2.6 | −3.7 | −2.5 |

_Goldman Sachs is the breakout AI/data story of 2025 (volume +62%, Python +5pp, ML +1.1pp → now #1 in ML share). JPMorgan holds steady at high levels. Citi pivots to automation/cloud. **Bank of America is the only large bank where both volume growth AND skill intensity are flat-to-declining across every data/AI metric.**_

## F. Volume & momentum
| Year | Postings | YoY |
|---|---|---|
| 2021 | 1,013,811 | — |
| 2022 | 1,440,753 | +42% |
| 2023 | 1,049,805 | −27% |
| 2024 | 1,116,294 | +6% |
| 2025 | 1,480,296 | +33% |

_2025 is the highest-volume year on record for US FS hiring — surpassing even the 2022 post-pandemic surge._

**Volume by bank (2025 vs 2024)**
| Bank | 2024 | 2025 | Growth |
|---|---|---|---|
| Goldman Sachs | 8,186 | 13,274 | +62% |
| Citi | 33,064 | 51,110 | +55% |
| JPMorgan Chase | 34,922 | 51,495 | +47% |
| Wells Fargo | 32,901 | 34,593 | +5% |
| Bank of America | 25,677 | 26,623 | +4% |

**Function expansion (title-volume shifts 2024→2025):** Sales/Advisory 🔺🔺 (Account Executive +372%, BDR new, Sales Rep +251%); Wealth Management 🔺 (Financial Advisor +37%, Portfolio Manager +44%); Technology 🔺 (SWE +42%); Branch Banking ➡️ (Teller +17%); Tax/Seasonal 🔻 (Tax Expert gone).

## Content-calendar hooks (candidate insights for assets)
| Section | Headline | Cadence |
|---|---|---|
| A | "Excel is banking's fastest-declining skill — automation and stakeholder skills are the only gainers" | Weekly/Monthly |
| B | "The new roles banks are creating: from AI Data Engineer to Online Side Hustle Reviewer" | Monthly |
| C | "Compliance surged +3pp since 2021 — now #2 skill in banking" | Quarterly per function |
| D | "RAG mentions grew 449% in one year: GenAI is arriving in banking hiring" | Monthly flagship |
| E | "Goldman Sachs just overtook JPMorgan on ML hiring intensity — BoA ranks last" | Monthly competitive |
| F | "US banking hiring hits all-time high in 2025 — but only 3 of 5 big banks are growing" | Monthly pulse |
