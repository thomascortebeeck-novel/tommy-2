# Novel Experience

Surprise date-booking platform for couples in Antwerp. A couple takes a taste
quiz, books a Fri/Sat evening, and Novel reveals a **human-approved**,
**weather-aware** activity and/or restaurant — kept a mystery until the day of.

Full spec: [`NOVEL-EXPERIENCE-PRD.md`](NOVEL-EXPERIENCE-PRD.md). Built by a
Paperclip agent company on Claude Max — see [`paperclip/company.md`](paperclip/company.md).

## Monorepo layout (pnpm + Turborepo, Node ≥20)

```
apps/web              React 18 + Vite + Tailwind + i18next   (:5173)
services/api          Express API + Firebase auth            (:8080)
services/worker       Matching engine + orchestration        (:8081)
packages/shared       Zod schemas + booking state machine
packages/db           pg pool + withTransaction + seed + Antwerp fixtures
packages/config       brand tokens + Tailwind preset
infra/                Terraform skeleton (Cloud Run, Cloud SQL, WIF)
.github/workflows/    CI (lint/typecheck/test) + path-based deploy (WIF)
```

## Quick start

```bash
pnpm install
cp .env.example .env          # fill Firebase + worker secret
pnpm db:up && pnpm db:seed    # needs Docker (Postgres 15)
pnpm dev                      # web + api + worker
pnpm verify                   # lint + typecheck + test  → {"ok":true}
```

> **Docker note:** `pnpm db:up`/`db:seed` require Docker. Everything else
> (build, typecheck, all unit + integration tests) runs without a database —
> tests mock `@novel/db` and inject the worker's db/fetch deps.

## Quality gates (PRD §23)

| Gate | Command | Status |
|---|---|---|
| G0 Foundation | `pnpm install && pnpm typecheck` + `shared` tests | ✅ (db:up needs Docker) |
| G1 API | `pnpm --filter @novel/api test` | ✅ 12 tests |
| G2 Engine | `pnpm --filter @novel/worker test` | ✅ 52 tests |
| G3 Frontend | `pnpm --filter @novel/web build` | ✅ |
| G4 Ship | `pnpm verify` + integration + SECURITY-REVIEW | ✅ `{"ok":true}` |

## Non-negotiables (locked decisions §15 / hard rails §24)

- Pinned stack; 10-state booking machine enforced in API **and** worker.
- Billing ledger append-only; `provider_ref` UNIQUE; refunds are new rows.
- All user-data queries parameterized + `WHERE user_id` scoped.
- Frontend never imports `pg` (ESLint-enforced).
- Template-only messaging; **AI never sends email**; no DB row deletes; no
  autonomous GitHub push / prod merge — humans merge.
