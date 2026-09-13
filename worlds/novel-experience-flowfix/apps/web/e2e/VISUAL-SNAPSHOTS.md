# Visual-regression snapshots (NOVA-30 · extended NOVA-268)

Pixel baselines that lock the redesigned **Mystery** look so a stray brand token,
depth/shadow change, or layout drift — including any **amber creep** — can't
silently break it. These complement (don't duplicate) the *source-level* amber
guard in `src/components/ui/__tests__/mystery-primitives.test.tsx`: that asserts
class names; these catch the regression at the rendered-pixel level. Companion
deterministic guards (mystery rule, gradient-text fallback, reduced-motion) live
in `mystery-guards.spec.ts` and need no baselines.

## Layout

| File | Project | Needs baselines? | Runs in |
| --- | --- | --- | --- |
| `visual.spec.ts` | `visual` | **yes** (per-OS PNGs) | `test:e2e:visual` step |
| `mystery-guards.spec.ts` | `chromium` | no | standard `test:e2e` step |

Snapshots (all in `e2e/__screenshots__/visual.spec.ts/`, named per platform —
e.g. `landing-desktop-visual-linux.png`):

- **Landing, full page** — `landing-{mobile-small,mobile,tablet,desktop}.png`
  (320×720 / 390×844 / 834×1112 / 1440×900).
- **NOVA-268 — Mystery look at mobile 390px + desktop 1440px:**
  - `hero-{mobile,desktop}.png` — clipped to the hero `<section>`.
  - `how-it-works-{mobile,desktop}.png` — clipped to the `#how` section.
  - `browse-{mobile,desktop}.png` — full page (the `/experiences` listing is
    stubbed with a fixed trio so the grid is deterministic).
  - `quiz-{mobile,desktop}.png` — full page (wizard step 1).
  - `booking-{mobile,desktop}.png` — full page; the native, date-dependent
    `<input type="date">` is **masked** so the calendar never churns the diff.

## Why baselines must come from Linux

Font antialiasing differs across OSes, so a Windows/macOS PNG will never match
CI's `ubuntu-latest`. **Only commit Linux-rendered baselines.** The config
already tolerates sub-pixel noise (`threshold: 0.2`, `maxDiffPixelRatio: 0.02`)
and freezes animations to their final frame.

## Updating baselines (the builder workflow)

A snapshot diff is **intentional** whenever you change brand tokens, the landing
layout, or copy. Regenerate, eyeball the diff, then commit.

**Preferred — generate Linux baselines via the official Playwright image** (so
they match CI exactly), from the repo root:

```bash
docker run --rm -it -v "$PWD:/work" -w /work mcr.microsoft.com/playwright:v1.49.1-noble \
  bash -lc "corepack enable && pnpm install --frozen-lockfile && \
            pnpm --filter @novel/web test:e2e:visual:update"
```

**Or** let CI generate them: push, download the **`visual-snapshots`** artifact
from the E2E run, drop its `__screenshots__/` into `apps/web/e2e/`, and commit.

**Local sanity check only** (produces non-CI baselines — do not commit):

```bash
pnpm --filter @novel/web test:e2e:visual:update   # writes baselines for YOUR OS
pnpm --filter @novel/web test:e2e:visual           # re-run to confirm green
```

Inspect diffs in the HTML report (`apps/web/playwright-report/`) before
accepting an update.

## Turning the CI gate on

The `Run visual-regression snapshots` step in `.github/workflows/e2e.yml` is
**non-blocking** (`continue-on-error: true`) until Linux baselines are committed,
so first runs surface the PNGs as an artifact instead of failing the pipeline.
Once `e2e/__screenshots__/` is checked in, remove `continue-on-error` to make
visual regressions block.
