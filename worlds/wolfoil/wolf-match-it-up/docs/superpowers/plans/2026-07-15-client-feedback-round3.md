# Wolf Match It Up — Client Feedback Round 3 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Integrate Wolf/WRC's round-3 UAT feedback: new brand assets, Landing page structure/copy/layout fixes, a scroll bug, and three HowToPlay tutorial fixes.

**Architecture:** This is a Vite + React 19 + TypeScript + Tailwind PWA (see `CLAUDE.md`). No new routes, state, or data models — every task edits existing components/routes in place or adds a small new presentational component. Asset processing (image/video transforms) happens once via one-off Python/ffmpeg scripts run from the shell, not committed as tooling — the *recipe* gets written into `CLAUDE.md`, matching existing project convention for `assets-inbox/` → `public/` processing.

**Tech Stack:** Vite 8, React 19, TypeScript 6, Tailwind 3, Framer Motion, React Router 6. Asset processing: Python 3 + Pillow + NumPy + SciPy (`ndimage.label` for flood-fill/connected-components), ffmpeg (already on PATH, confirmed `ffmpeg version 8.1`).

## Decisions locked in with the user before this plan was written

- **Floating "View leaderboard" button**: fixed to the bottom of the viewport **only while the hero is in view** (hidden once the user scrolls past it), not permanently pinned. Implemented via `IntersectionObserver` on a sentinel placed right after the hero CTA.
- **"HOW DOES IT WORK" section**: gets a repeated `LET'S GO` button at the end.
- **Hero height**: do **not** re-introduce viewport-height pinning (`min-h-[calc(100dvh-...)]` etc.) — that was removed on 2026-07-10 to fix a 900px empty-gap bug on tall desktop monitors. Rely on natural content flow (new copy + CTA + floating bar) to push the Marcus card below the fold on ordinary screens; accept a small peek on unusually tall monitors.
- **About Wolf "present in Finland, bolder" note**: confirmed to be a misplaced duplicate of the Marcus/Ambassador instruction ("Meet him at the Wolf Power Space during Secto Rally Finland"), not a real About-Wolf requirement. About Wolf gets only the new blurb + image + existing `wolflubes.com` link. The bold/separate Finland-presence treatment is delivered in Task 8 (Ambassador section) via the new "PRESENT AT THE WOLF POWER SPACE" chip.

## Global Constraints

- English only, v1 (`CLAUDE.md` content rule D10) — all new copy is exactly as supplied by the client, no rewording.
- Keep the `<video autoplay loop muted playsinline preload="none">` + `poster` pattern for any hero video (`CLAUDE.md` content rule) — don't drop the poster.
- Any PNG placed in `public/` must stay under ~2 MiB or it silently breaks the Workbox precache (`vite.config.ts` → `workbox.globPatterns: ['**/*.{js,css,html,svg,png,woff2}']`). Note: `.mp4`/`.webm`/`.webp`/`.jpg` are **not** in that glob, so video/webp/jpg size doesn't block the build, but keep them reasonable for mobile load time.
- `WRC_RALLIES` in `src/lib/wrc.ts` stays sorted by round number in the source array; **rendering order** must stay "upcoming first" per the existing `CLAUDE.md` rule — don't re-sort the array itself.
- Every `git push` needs the user's explicit per-push OK (global rule) — do not push at the end of this plan without asking first. Direct pushes to `main` are blocked anyway; work happens on a feature branch.
- Sanity check before claiming any task done: `npm test` (21 tests must stay green) and `npm run build` (tsc + vite build clean).
- Branch: create one feature branch for this whole batch, e.g. `feat/uat-round-3`, and commit per task (per this repo's established pattern of small, atomic commits per fix).

---

### Task 0: Create the feature branch

- [ ] **Step 1: Branch off latest main**

```bash
cd "C:\Users\ThomasCortebeeck\wolfoil\wolf-match-it-up"
git status
git fetch origin
git checkout -b feat/uat-round-3 origin/main
```

Expected: clean working tree, new branch tracking `origin/main`.

---

### Task 1: Process new brand assets from `assets-inbox/` into `public/`

**Files:**
- Create: `public/logo/wrc-logo.png`
- Create: `public/brand/wrc-power-space-teaser.webm`
- Create: `public/brand/wrc-power-space-teaser-still.png`
- Create: `public/about/about-wolf-bottle.png`
- Create: `public/about/wolf-power-stage.webp`
- Modify: `CLAUDE.md` (assets pipeline section — document the two new recipes)

No React changes in this task — purely asset processing. All four source files already exist in `assets-inbox/` (confirmed): `logo/FIA_WRC_Sporting_Primary_Logo_RGB_Neg_White.jpg`, `wrc/WL_WRC Power space-GERMANY_Match it up challenge teaser_1080-1920.mp4`, `about/about_wolf_bottle.png`, `about/wolf-power-stage-finish.avif`.

- [ ] **Step 1: Create the asset-processing script**

Create a scratch script (not committed — it's a one-off transform, same convention as the earlier `shrink_bottles.py`):

`C:\Users\ThomasCortebeeck\wolfoil\wolf-match-it-up\_process_assets.py`

```python
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).parent
INBOX = ROOT / "assets-inbox"
PUBLIC = ROOT / "public"

# --- 1. WRC logo: white-on-black JPG -> transparent PNG, autocropped ---
def process_wrc_logo():
    src = INBOX / "logo" / "FIA_WRC_Sporting_Primary_Logo_RGB_Neg_White.jpg"
    im = Image.open(src).convert("RGB")
    w, h = im.size
    arr = np.array(im).astype(int)
    # Luma-key: the source is a pure white logo on solid black, so luminosity
    # doubles as a perfect alpha channel (works for anti-aliased edges too).
    lum = (0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2])
    alpha = np.clip(lum, 0, 255).astype("uint8")
    rgba = np.dstack([np.full((h, w), 255, "uint8")] * 3 + [alpha])
    out = Image.fromarray(rgba, "RGBA")
    out = out.crop(out.getbbox())
    dest = PUBLIC / "logo" / "wrc-logo.png"
    dest.parent.mkdir(parents=True, exist_ok=True)
    out.save(dest)
    print(f"wrote {dest} {out.size}")


# --- 2. Hero teaser video: compress to WebM + extract poster still ---
def process_teaser_video():
    src = INBOX / "wrc" / "WL_WRC Power space-GERMANY_Match it up challenge teaser_1080-1920.mp4"
    dest_dir = PUBLIC / "brand"
    dest_dir.mkdir(parents=True, exist_ok=True)
    webm = dest_dir / "wrc-power-space-teaser.webm"
    still = dest_dir / "wrc-power-space-teaser-still.png"
    subprocess.run(
        ["ffmpeg", "-y", "-i", str(src), "-vf", "scale=720:1280",
         "-c:v", "libvpx-vp9", "-crf", "34", "-b:v", "0", "-an", str(webm)],
        check=True,
    )
    subprocess.run(
        ["ffmpeg", "-y", "-i", str(src), "-vf", "scale=720:1280", "-frames:v", "1",
         "-ss", "00:00:01", str(still)],
        check=True,
    )
    print(f"wrote {webm} ({webm.stat().st_size // 1024} KB) and {still}")


# --- 3. About Wolf bottle image: already small/RGBA, just copy into place ---
def process_about_bottle():
    src = INBOX / "about" / "about_wolf_bottle.png"
    dest = PUBLIC / "about" / "about-wolf-bottle.png"
    dest.parent.mkdir(parents=True, exist_ok=True)
    Image.open(src).save(dest)
    print(f"wrote {dest}")


# --- 4. Wolf Power Stage image: AVIF -> WebP (broader browser support) ---
def process_power_stage():
    src = INBOX / "about" / "wolf-power-stage-finish.avif"
    dest = PUBLIC / "about" / "wolf-power-stage.webp"
    dest.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        ["ffmpeg", "-y", "-i", str(src), "-vf", "scale=1100:-1", str(dest)],
        check=True,
    )
    print(f"wrote {dest}")


if __name__ == "__main__":
    process_wrc_logo()
    process_teaser_video()
    process_about_bottle()
    process_power_stage()
```

- [ ] **Step 2: Run it and verify outputs**

```bash
cd "C:\Users\ThomasCortebeeck\wolfoil\wolf-match-it-up"
py -m pip install --quiet pillow numpy
py _process_assets.py
ls -la public/logo public/brand public/about
```

Expected: `public/logo/wrc-logo.png` (~1511×575), `public/brand/wrc-power-space-teaser.webm` (~2-3 MB) + `wrc-power-space-teaser-still.png`, `public/about/about-wolf-bottle.png` (~153 KB), `public/about/wolf-power-stage.webp` (~100-150 KB). All well under the 2 MiB PNG precache limit (the video/webp aren't in the precache glob at all).

- [ ] **Step 3: Delete the scratch script**

```bash
rm "C:\Users\ThomasCortebeeck\wolfoil\wolf-match-it-up\_process_assets.py"
```

- [ ] **Step 4: Document the two new recipes in `CLAUDE.md`**

In the "Assets pipeline" section's recipe bullet list, add two bullets after the existing "Bottle packshots" bullet:

```markdown
  - **WRC/FIA logo (white-on-black source)** — luminosity IS the alpha
    channel for a pure white-on-black logo: `alpha = luma(rgb)`, keep RGB
    pure white, then autocrop to the bbox. No manual thresholding needed.
  - **AVIF source images** — ffmpeg decodes AVIF natively in this repo's
    toolchain (`ffmpeg -i in.avif -vf scale=W:-1 out.webp`); Pillow does
    not have AVIF support installed, don't reach for it first.
```

- [ ] **Step 5: Commit**

```bash
git add public/logo public/brand/wrc-power-space-teaser.webm public/brand/wrc-power-space-teaser-still.png public/about CLAUDE.md
git commit -m "chore: process WRC logo, hero teaser video, and about/power-stage images from assets-inbox"
```

---

### Task 2: Fix transparency bugs in two existing tutorial images

These are the two HowToPlay art bugs ("Step 1: remove background of the engine" / "Step 2: packshot is not transparent — has a white part"), fixed in place by overwriting the existing `public/` files — no code changes in this task.

**Files:**
- Modify (binary overwrite): `public/parts/04_engine.png`
- Modify (binary overwrite): `public/bottles/wolf_officialtech_5w30_ms_sfe.png`
- Modify: `CLAUDE.md` (assets pipeline — document both recipes)

Root cause confirmed by pixel inspection:
- `04_engine.png` is RGB (no alpha) — the part-extraction pipeline pads with a flat navy fill `(0, 51, 93)`, which reads as a visible rectangle inside the HowToPlay art frame's `bg-white/5` box (the frame isn't pure navy, so the fill doesn't blend in).
- `wolf_officialtech_5w30_ms_sfe.png` IS RGBA with a properly transparent field around the bottle, **except** a solid opaque white rectangle (11,853 px, bbox y:124-244 x:389-574, confirmed via connected-component analysis) sitting inside the handle die-cut, left over from whoever cut this packshot out originally. Legitimate white content on the bottle (the "wolf" logo, label boxes, "5L e" text) are all much smaller connected components (max 1,651 px) — a size threshold safely separates the artifact from real content.

- [ ] **Step 1: Create the fix script**

`C:\Users\ThomasCortebeeck\wolfoil\wolf-match-it-up\_fix_transparency.py`

```python
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).parent


def fix_engine():
    path = ROOT / "public" / "parts" / "04_engine.png"
    im = Image.open(path).convert("RGB")
    arr = np.array(im).astype(int)
    bg = np.array([0, 51, 93])
    dist = np.sqrt(((arr - bg) ** 2).sum(axis=2))
    mask = dist < 40
    labeled, _ = ndimage.label(mask)
    border_labels = (
        set(labeled[0, :]) | set(labeled[-1, :]) | set(labeled[:, 0]) | set(labeled[:, -1])
    )
    border_labels.discard(0)
    flood = np.isin(labeled, list(border_labels))
    rgba = np.dstack([np.array(im), np.where(flood, 0, 255).astype("uint8")])
    Image.fromarray(rgba, "RGBA").save(path)
    print(f"engine: cleared {flood.sum()} of {flood.size} px ({flood.mean():.1%})")


def fix_packshot():
    path = ROOT / "public" / "bottles" / "wolf_officialtech_5w30_ms_sfe.png"
    im = Image.open(path).convert("RGBA")
    arr = np.array(im)
    alpha = arr[:, :, 3]
    rgb = arr[:, :, :3].astype(int)
    near_white = (rgb[:, :, 0] > 235) & (rgb[:, :, 1] > 235) & (rgb[:, :, 2] > 235) & (alpha == 255)
    labeled, n = ndimage.label(near_white, structure=np.ones((3, 3)))
    sizes = ndimage.sum(near_white, labeled, range(1, n + 1))
    big_labels = [i + 1 for i, s in enumerate(sizes) if s > 5000]
    kill = np.isin(labeled, big_labels)
    new_alpha = alpha.copy()
    new_alpha[kill] = 0
    out_arr = arr.copy()
    out_arr[:, :, 3] = new_alpha
    Image.fromarray(out_arr, "RGBA").save(path)
    print(f"packshot: removed {kill.sum()} px across labels {big_labels}")


if __name__ == "__main__":
    fix_engine()
    fix_packshot()
```

- [ ] **Step 2: Run it and verify**

```bash
cd "C:\Users\ThomasCortebeeck\wolfoil\wolf-match-it-up"
py -m pip install --quiet pillow numpy scipy
py _fix_transparency.py
```

Expected output: `engine: cleared ~589184 of 1080000 px (~54.5%)` and `packshot: removed 11853 px across labels [2]`.

- [ ] **Step 3: Visually confirm both fixes**

```bash
py -c "
from PIL import Image
for name, path in [('engine','public/parts/04_engine.png'), ('packshot','public/bottles/wolf_officialtech_5w30_ms_sfe.png')]:
    im = Image.open(path)
    bg = Image.new('RGB', im.size, (10,14,26))
    bg.paste(im, (0,0), im)
    bg.save(f'{name}-check.png')
"
```
Open both `engine-check.png` and `packshot-check.png` (Read tool) and confirm: the engine has no navy rectangle around it (some interior gap between hoses in the upper-left may still show a small dark sliver — that's a pre-existing minor artifact from the original photo composite, acceptable), and the packshot's handle triangle is fully see-through with no white block, while the `wolf` logo/label text are untouched.

- [ ] **Step 4: Delete the scratch script and check files**

```bash
rm "C:\Users\ThomasCortebeeck\wolfoil\wolf-match-it-up\_fix_transparency.py" engine-check.png packshot-check.png
```

- [ ] **Step 5: Document both recipes in `CLAUDE.md`**

Add to the "Assets pipeline" recipe bullets:

```markdown
  - **Removing a flat-fill background from an already-padded part PNG** —
    when a part image has a solid non-transparent fill (not the original
    PDF), border-connected flood-fill by color distance (`< 40` from the
    sampled fill color) is safe and fast via
    `scipy.ndimage.label` on a distance mask, keeping only components
    touching the image border.
  - **Stray opaque white patches inside an otherwise-transparent
    packshot** — some Wolf-supplied cutouts leave a solid white artifact
    behind (e.g. inside a die-cut handle hole). Find opaque near-white
    connected components (`ndimage.label`) and clear only the ones over
    ~5,000 px — real label/logo text on Wolf bottles tops out well under
    2,000 px per component, so a size threshold cleanly separates the
    artifact from legitimate white graphics.
```

- [ ] **Step 6: Commit**

```bash
git add public/parts/04_engine.png public/bottles/wolf_officialtech_5w30_ms_sfe.png CLAUDE.md
git commit -m "fix: remove stray backgrounds from HowToPlay engine and packshot images"
```

---

### Task 3: Landing top bar — WRC logo left, WL logo right

**Files:**
- Modify: `src/routes/Landing.tsx:22-31`

- [ ] **Step 1: Swap the two logos**

In `src/routes/Landing.tsx`, replace:

```tsx
              <WolfLogo className="h-8 w-auto" />
              <div
                className="font-display text-[10px] font-black tracking-[0.25em] text-white/70"
                aria-label="WRC"
              >
                {/* TODO(wolf-asset): swap for actual WRC logo. */}
                WRC
              </div>
```

with:

```tsx
              <img
                src="/logo/wrc-logo.png"
                alt="FIA World Rally Championship"
                className="h-6 w-auto"
                draggable={false}
              />
              <WolfLogo className="h-8 w-auto" />
```

- [ ] **Step 2: Verify**

```bash
npm run build
```
Expected: clean build. Then visually confirm in the dev server (Task 12 covers a full visual pass across all changes at once — no need to spin up the browser per task here).

- [ ] **Step 3: Commit**

```bash
git add src/routes/Landing.tsx
git commit -m "fix: swap Landing top bar to real WRC logo (left) and WL logo (right)"
```

---

### Task 4: Landing hero — new portrait video + subheadline copy + outline leaderboard button removed from CTA row

**Files:**
- Modify: `src/routes/Landing.tsx:39-76`
- Modify: `CLAUDE.md` (hero video filename reference)

- [ ] **Step 1: Swap the hero video**

Replace:

```tsx
              <video
                src="/brand/match-it-up.webm"
                poster="/brand/match-it-up-still.png"
                autoPlay
                loop
                muted
                playsInline
                preload="none"
                className="w-full max-w-[320px] rounded-xl drop-shadow-[0_8px_32px_rgba(0,183,255,0.25)]"
              />
```

with:

```tsx
              <video
                src="/brand/wrc-power-space-teaser.webm"
                poster="/brand/wrc-power-space-teaser-still.png"
                autoPlay
                loop
                muted
                playsInline
                preload="none"
                className="w-full max-w-[280px] rounded-xl drop-shadow-[0_8px_32px_rgba(0,183,255,0.25)]"
              />
```

(Portrait 720×1280 source reads narrower than the old landscape-ish clip at the same `max-w-[320px]`, so the max-width is trimmed slightly to `280px` to keep proportions comfortable — adjust after the visual check in Task 12 if it looks too small or too large.)

- [ ] **Step 2: Add the copy paragraph under the subheadline**

Replace:

```tsx
            <motion.p
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2, duration: 0.4 }}
              className="mt-6 text-center font-display text-[13px] font-bold uppercase tracking-[0.28em] text-wolf-cyan"
            >
              Match the parts, master the care
            </motion.p>
```

with:

```tsx
            <motion.p
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2, duration: 0.4 }}
              className="mt-6 text-center font-display text-[13px] font-bold uppercase tracking-[0.28em] text-wolf-cyan"
            >
              Match the parts, master the care
            </motion.p>
            <motion.p
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.24, duration: 0.4 }}
              className="mt-2 max-w-[280px] text-center text-[13px] leading-relaxed text-white/70"
            >
              Every car part needs the right product. Match them all before
              the clock runs out.
            </motion.p>
```

- [ ] **Step 3: Remove the inline "View leaderboard" link and add a hero-end sentinel**

Replace:

```tsx
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.28, duration: 0.4 }}
              className="mt-5 flex w-full flex-col items-center gap-2"
            >
              <Link to="/nickname" className="btn-primary w-full">
                LET'S GO
              </Link>
              <Link
                to="/leaderboard"
                className="text-xs uppercase tracking-[0.2em] text-white/60 hover:text-white"
              >
                View leaderboard
              </Link>
            </motion.div>
          </div>
```

with:

```tsx
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.28, duration: 0.4 }}
              className="mt-5 flex w-full flex-col items-center gap-2"
            >
              <Link to="/nickname" className="btn-primary w-full">
                LET'S GO
              </Link>
            </motion.div>
          </div>
          <div ref={heroEndRef} className="h-px w-full" aria-hidden />
```

(The `heroEndRef` sentinel and the floating button it controls are built in Task 5 — this task alone temporarily removes the leaderboard link from the page; that's fine, Task 5 lands in the same PR before anything ships.)

- [ ] **Step 4: Update `CLAUDE.md`'s hero video content rule**

Change:

```markdown
- **Hero on Landing** is a `<video autoplay loop muted playsinline>` of
  the Wolf-supplied `match-it-up.webm` (146 KB VP9), poster is a still
  from the same MP4. Do not swap without keeping both.
```

to:

```markdown
- **Hero on Landing** is a `<video autoplay loop muted playsinline>` of
  the Wolf-supplied `wrc-power-space-teaser.webm` (portrait 720×1280
  VP9, ~3 MB), poster is a still from the same MP4. Do not swap without
  keeping both.
```

- [ ] **Step 5: Verify and commit**

```bash
npm run build
git add src/routes/Landing.tsx CLAUDE.md
git commit -m "feat: swap Landing hero to portrait WRC teaser video, add subheadline copy"
```

---

### Task 5: Floating "View leaderboard" button, visible only above the fold

**Files:**
- Modify: `src/routes/Landing.tsx`

**Interfaces:**
- Consumes: the `heroEndRef` sentinel div added at the end of Task 4's hero block.
- Produces: nothing consumed by later tasks.

- [ ] **Step 1: Add the imports, ref, and IntersectionObserver state**

Replace the import line and component opening:

```tsx
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
```

with:

```tsx
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
```

Replace:

```tsx
export default function Landing() {
  return (
```

with:

```tsx
export default function Landing() {
  const heroEndRef = useRef<HTMLDivElement>(null);
  const [showFloatingLeaderboard, setShowFloatingLeaderboard] = useState(true);

  useEffect(() => {
    const el = heroEndRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => setShowFloatingLeaderboard(entry.isIntersecting),
      { threshold: 0 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
```

- [ ] **Step 2: Add the floating bar as a sibling of `<Background>`, outside the scroll container**

Replace the component's closing:

```tsx
        </div>
      </div>
    </Background>
  );
}
```

with:

```tsx
        </div>
      </div>
      <div
        className={`pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center px-5 pb-5 transition-opacity duration-300 ${
          showFloatingLeaderboard ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <Link
          to="/leaderboard"
          className={`btn-secondary w-full max-w-md md:max-w-xl ${
            showFloatingLeaderboard ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          View leaderboard
        </Link>
      </div>
    </Background>
  );
}
```

(`btn-secondary` — defined in `src/index.css:23-25` — is the existing white-outline button style: `border-2 border-white/30 bg-white/5 ... text-white`. This is the "previous version, white outlined" style the client asked to bring back, now applied to the floating bar instead of the removed inline link.)

- [ ] **Step 3: Verify and commit**

```bash
npm run build
git add src/routes/Landing.tsx
git commit -m "feat: add floating outline leaderboard button, visible only above the fold"
```

---

### Task 6: Fix the Landing scroll bug (sides not scrollable while center is)

Root cause (confirmed): `Background.tsx`'s outer `100dvh` wrapper is `overflow-hidden` and spans the full viewport width, but the *only* scrollable element is Landing's inner `overflow-y-auto` div, which is capped to the centered `max-w-md`/`max-w-xl` column. On desktop, the empty side gutters belong to the outer `overflow-hidden` div — a wheel scroll over a gutter hits nothing, while a wheel scroll over the centered column works fine. This is scoped to `Background`/`Landing` only in this task (Result.tsx and others share the identical inner-scroll-div pattern but weren't reported broken — flagged as a fast-follow, not fixed here, to keep this task's blast radius small).

**Files:**
- Modify: `src/components/Background.tsx`
- Modify: `src/routes/Landing.tsx`

**Interfaces:**
- Produces: `Background` gets a new optional prop `scrollable?: boolean` (default `false`, preserving current viewport-locked behavior for every other route — Game, HowToPlay, Nickname, Result, Leaderboard, Terms, Feedback are all unaffected since none of them pass `scrollable`).

- [ ] **Step 1: Add the `scrollable` prop to `Background`**

Replace the full contents of `src/components/Background.tsx`:

```tsx
import type { ReactNode } from 'react';

interface Props {
  children: ReactNode;
  scrollable?: boolean;
}

export function Background({ children, scrollable = false }: Props) {
  const position = scrollable ? 'fixed' : 'absolute';
  return (
    <div
      className={`relative min-h-[100dvh] w-full bg-wolf-primary ${
        scrollable ? 'overflow-y-auto scrollbar-hide' : 'h-[100dvh] overflow-hidden'
      }`}
    >
      <div
        className={`pointer-events-none ${position} inset-0 bg-[radial-gradient(circle_at_50%_-10%,rgba(0,183,255,0.30),transparent_55%)]`}
      />
      <div
        className={`pointer-events-none ${position} inset-x-0 top-0 h-1 bg-gradient-to-r from-wolf-cyan via-wolf-secondary to-wolf-teal`}
      />
      <div
        className={`pointer-events-none ${position} -left-32 top-40 h-96 w-96 rounded-full bg-wolf-secondary/20 blur-3xl`}
      />
      <div
        className={`pointer-events-none ${position} -right-32 bottom-0 h-96 w-96 rounded-full bg-wolf-teal/15 blur-3xl`}
      />
      <div className="relative mx-auto flex w-full max-w-md flex-col md:max-w-xl">
        {children}
      </div>
    </div>
  );
}
```

(When `scrollable`, the decorative gradient/blur divs switch from `absolute` to `fixed` so they stay pinned as a backdrop instead of scrolling away with content, and the outer div itself becomes the scroll container spanning the full viewport width — so a wheel scroll anywhere, including the desktop side gutters, now scrolls the page. `min-h-[100dvh]` replaces the previous `h-[100dvh]` so short content still fills the viewport but tall content can scroll and grow past it.)

- [ ] **Step 2: Use `scrollable` on Landing and drop its now-redundant inner scroll wrapper**

Replace:

```tsx
    <Background>
      <div className="flex h-full flex-col">
        <div className="scrollbar-hide flex-1 overflow-y-auto pb-8">
```

with:

```tsx
    <Background scrollable>
      <div className="pb-8">
```

And change the matching closing tags near the end of the file from:

```tsx
        </div>
      </div>
      <div
```

to:

```tsx
      </div>
      <div
```

(One `</div>` removed to match the one wrapper `<div>` now used instead of two.)

- [ ] **Step 3: Verify no other route regresses**

```bash
npm run build
npm test
```

Expected: both green. `Background` is called without `scrollable` everywhere except Landing, so `Game.tsx`, `HowToPlay.tsx`, `Nickname.tsx`, `Result.tsx`, `Leaderboard.tsx`, `Terms.tsx`, `Feedback.tsx` all keep today's exact `h-[100dvh] overflow-hidden` / `absolute` decorative-element behavior.

- [ ] **Step 4: Commit**

```bash
git add src/components/Background.tsx src/routes/Landing.tsx
git commit -m "fix: make the full viewport width scrollable on Landing, not just the centered column"
```

---

### Task 7: Add the "HOW DOES IT WORK" section

**Files:**
- Create: `src/components/HowItWorks.tsx`
- Modify: `src/routes/Landing.tsx`

- [ ] **Step 1: Create the component**

`src/components/HowItWorks.tsx`:

```tsx
import { Link } from 'react-router-dom';

export function HowItWorks() {
  return (
    <section className="mt-10 px-6">
      <h2 className="font-display text-2xl font-black tracking-tight text-white">
        How does it work
      </h2>
      <p className="mt-3 text-sm leading-relaxed text-white/70">
        Every car needs the right product for every part — and it's up to
        you to find the perfect match. Match It Up challenges you to pair
        the right Wolf product with the right application across the whole
        vehicle, fast. The better you know your range, the higher you
        score. Simple to play, tough to master.
      </p>
      <p className="mt-3 text-sm leading-relaxed text-white/70">
        Ready to level up? Visit us at the Wolf Power Space to train, test
        your skills, and become a true Wolf product master.
      </p>
      <Link to="/nickname" className="btn-primary mt-5">
        LET'S GO
      </Link>
    </section>
  );
}
```

- [ ] **Step 2: Wire it into Landing, right after the hero**

Add the import:

```tsx
import { HowItWorks } from '../components/HowItWorks';
```

Replace:

```tsx
          {/* Below the fold — long-form scroll content. */}
          <AmbassadorCallout />
```

with:

```tsx
          {/* Below the fold — long-form scroll content. */}
          <HowItWorks />
          <AmbassadorCallout />
```

- [ ] **Step 3: Verify and commit**

```bash
npm run build
git add src/components/HowItWorks.tsx src/routes/Landing.tsx
git commit -m "feat: add HOW DOES IT WORK section to Landing"
```

---

### Task 8: Ambassador/Marcus section — remove star, new bio copy, replace round chip with Wolf Power Space chip

**Files:**
- Modify: `src/components/AmbassadorCallout.tsx`

- [ ] **Step 1: Remove the star eyebrow line**

Replace:

```tsx
          <div className="min-w-0 flex-1 text-center sm:text-left">
            <div className="text-[10px] uppercase tracking-[0.3em] text-wolf-cyan">
              ★ Wolf Brand Ambassador
            </div>
            <h3 className="mt-1.5 font-display text-2xl font-black leading-tight text-white">
              Marcus Grönholm
            </h3>
```

with:

```tsx
          <div className="min-w-0 flex-1 text-center sm:text-left">
            <h3 className="font-display text-2xl font-black leading-tight text-white">
              Marcus Grönholm
            </h3>
```

- [ ] **Step 2: Replace the body copy**

Replace:

```tsx
            <p className="mt-2 text-[13px] leading-relaxed text-white/80">
              Two-time World Rally Champion. 30 rally victories. Meet him at
              the Wolf Power Space during {finland.fullName}.
            </p>
```

with:

```tsx
            <p className="mt-2 text-[13px] leading-relaxed text-white/80">
              As a two-time World Rally Champion and one of the most
              successful rally drivers of all time with 30 rally victories,
              Marcus Grönholm embodies the spirit of excellence and
              performance that drives us at Wolf.
            </p>
```

(`finland.fullName` is no longer referenced in this paragraph — it's still used below in the chip row, so the `finland` lookup at the top of the file stays as-is.)

- [ ] **Step 3: Replace the "Round X / 14" chip with the Wolf Power Space chip**

Replace:

```tsx
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-[10px] uppercase tracking-widest text-white/60 sm:justify-start">
              <span className="rounded-full bg-wolf-cyan px-2.5 py-1 font-bold text-wolf-primary">
                {finland.dates}
              </span>
              <span>Round {finland.round} / 14</span>
            </div>
```

with:

```tsx
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-[10px] uppercase tracking-widest sm:justify-start">
              <span className="rounded-full bg-wolf-cyan px-2.5 py-1 font-bold text-wolf-primary">
                {finland.dates}
              </span>
              <span className="font-bold text-wolf-cyan">
                Present at the Wolf Power Space
              </span>
            </div>
```

- [ ] **Step 4: Verify and commit**

```bash
npm run build
git add src/components/AmbassadorCallout.tsx
git commit -m "fix: update Marcus Grönholm bio copy, drop star and round chip, add Wolf Power Space chip"
```

---

### Task 9: WRC calendar — drop past rallies, rename headline, add Wolf Power Space label next to the star

**Files:**
- Modify: `src/components/WrcCalendar.tsx`

- [ ] **Step 1: Rename the headline and remove the "Match It Up on-site" eyebrow**

Replace:

```tsx
      <div className="flex items-baseline justify-between">
        <h2 className="font-display text-2xl font-black tracking-tight text-white">
          WRC 2026
        </h2>
        <span className="text-[10px] uppercase tracking-[0.3em] text-wolf-cyan">
          ★ Match It Up on-site
        </span>
      </div>
```

with:

```tsx
      <h2 className="font-display text-2xl font-black tracking-tight text-white">
        WRC CALENDAR 2026
      </h2>
```

- [ ] **Step 2: Drop past rallies and the divider entirely**

Replace:

```tsx
export function WrcCalendar() {
  const upcoming = WRC_RALLIES.filter((r) => r.status !== 'past');
  const past = WRC_RALLIES.filter((r) => r.status === 'past');

  return (
```

with:

```tsx
export function WrcCalendar() {
  const upcoming = WRC_RALLIES.filter((r) => r.status !== 'past');

  return (
```

Replace:

```tsx
      <div className="mt-4 space-y-2">
        {upcoming.map((r) => (
          <RallyRow key={r.id} r={r} />
        ))}
        {past.length > 0 && (
          <div className="flex items-center gap-3 pt-4 pb-1">
            <div className="h-px flex-1 bg-white/10" />
            <span className="text-[10px] uppercase tracking-[0.3em] text-white/40">
              Past rallies
            </span>
            <div className="h-px flex-1 bg-white/10" />
          </div>
        )}
        {past.map((r) => (
          <RallyRow key={r.id} r={r} />
        ))}
      </div>
```

with:

```tsx
      <div className="mt-4 space-y-2">
        {upcoming.map((r) => (
          <RallyRow key={r.id} r={r} />
        ))}
      </div>
```

(`RallyRow`'s `isPast` branch and the `past` variable are now always falsy/unused within `WrcCalendar` itself, but `RallyRow` is left as-is — it's a general-purpose row renderer and the dead `isPast` styling is harmless to leave for now since removing it isn't part of this request.)

- [ ] **Step 3: Add the "WOLF POWER SPACE" label next to the star**

Replace:

```tsx
      {wolf && (
        <span
          className={`shrink-0 text-2xl leading-none ${
            isPast ? 'text-white/40' : 'text-wolf-cyan'
          }`}
          aria-label="Wolf Power Space present"
          title="Wolf Power Space present"
        >
          ★
        </span>
      )}
```

with:

```tsx
      {wolf && (
        <span className="flex shrink-0 flex-col items-end gap-0.5 text-wolf-cyan">
          <span className="text-[8px] font-bold uppercase leading-none tracking-tighter">
            Wolf Power Space
          </span>
          <span
            className="text-2xl leading-none"
            aria-label="Wolf Power Space present"
            title="Wolf Power Space present"
          >
            ★
          </span>
        </span>
      )}
```

- [ ] **Step 4: Verify and commit**

```bash
npm run build
git add src/components/WrcCalendar.tsx
git commit -m "fix: WRC calendar drops past rallies, renames headline, labels Wolf Power Space rallies"
```

---

### Task 10: Rewrite About Wolf with the new copy and bottle image

**Files:**
- Modify: `src/components/AboutWolf.tsx`

- [ ] **Step 1: Replace the full component**

Replace the full contents of `src/components/AboutWolf.tsx`:

```tsx
export function AboutWolf() {
  return (
    <section className="mt-10 px-6">
      <h2 className="font-display text-2xl font-black tracking-tight text-white">
        About Wolf
      </h2>
      <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="flex-1">
          <p className="text-sm leading-relaxed text-white/70">
            With over 70 years of experience and expertise, Wolf Lubricants
            stands as a prominent independent manufacturer of cutting-edge
            lubricants in Europe. We cater to the latest generation of
            engines with cutting-edge lubricant products and additive
            technologies, delivering the highest levels of efficiency and
            performance, with products that set new standards of
            reliability and protection. Since 2019, we are the Official
            Lubricant Partner of WRC and Official Technical Partner of the
            Junior WRC. Both contribute to our continued drive for
            exceptional engineering by being our testing grounds, where we
            push ourselves to create products that aren't just for racing
            but work amazingly well everywhere, no matter the country,
            weather conditions, or vehicle type.
          </p>
          <a
            href="https://www.wolflubes.com"
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-wolf-cyan hover:underline"
          >
            wolflubes.com →
          </a>
        </div>
        <img
          src="/about/about-wolf-bottle.png"
          alt="Wolf Lubricants product bottle"
          className="mx-auto h-48 w-auto shrink-0 object-contain sm:mx-0 sm:h-56"
          draggable={false}
        />
      </div>
    </section>
  );
}
```

(Image placed on the right of the text on wider screens (`sm:flex-row`), stacked below the text on narrow mobile. The client asked to "test if left or right" — flipping it later is a one-line change: swap `flex-col gap-4 sm:flex-row` for `flex-col-reverse gap-4 sm:flex-row-reverse`, or reorder the two JSX children.)

- [ ] **Step 2: Verify and commit**

```bash
npm run build
git add src/components/AboutWolf.tsx
git commit -m "feat: rewrite About Wolf with client copy and bottle image"
```

---

### Task 11: Add the Wolf Power Stage section

**Files:**
- Create: `src/components/WolfPowerStage.tsx`
- Modify: `src/routes/Landing.tsx`

- [ ] **Step 1: Create the component**

`src/components/WolfPowerStage.tsx`:

```tsx
export function WolfPowerStage() {
  return (
    <section className="mt-10 px-6">
      <h2 className="font-display text-2xl font-black tracking-tight text-white">
        Wolf Power Stage
      </h2>
      <img
        src="/about/wolf-power-stage.webp"
        alt="Wolf Power Stage finish line"
        className="mt-3 w-full rounded-2xl object-cover"
        draggable={false}
      />
      <p className="mt-3 text-sm leading-relaxed text-white/70">
        Wolf is the proud presenter of the Wolf Power Stage. The Wolf Power
        Stage is the final leg of each rally where the five fastest
        drivers who go all out win additional world championship points.
        Needless to say, the Wolf Power Stage plays a crucial role in
        defining who will clinch the FIA World Rally Championship title!
      </p>
    </section>
  );
}
```

- [ ] **Step 2: Wire it into Landing, after About Wolf**

Add the import:

```tsx
import { WolfPowerStage } from '../components/WolfPowerStage';
```

Replace:

```tsx
          <HowItWorks />
          <AmbassadorCallout />
          <WrcCalendar />
          <AboutWolf />
```

with:

```tsx
          <HowItWorks />
          <AmbassadorCallout />
          <WrcCalendar />
          <AboutWolf />
          <WolfPowerStage />
```

- [ ] **Step 3: Verify and commit**

```bash
npm run build
git add src/components/WolfPowerStage.tsx src/routes/Landing.tsx
git commit -m "feat: add Wolf Power Stage section to Landing"
```

---

### Task 12: HowToPlay — tighten the gap, move the step number left of the title

**Files:**
- Modify: `src/routes/HowToPlay.tsx`

- [ ] **Step 1: Tighten the gap between the "How to play" heading and the slider**

Replace:

```tsx
        {/* Slider viewport */}
        <div
          ref={trackRef}
          className="relative mt-6 min-h-0 flex-1 overflow-hidden"
        >
```

with:

```tsx
        {/* Slider viewport */}
        <div
          ref={trackRef}
          className="relative mt-3 min-h-0 flex-1 overflow-hidden"
        >
```

- [ ] **Step 2: Move the step number to the left of the title, as a header row above the art**

Replace:

```tsx
              <div
                key={s.key}
                className="flex h-full shrink-0 flex-col items-center px-1"
                style={{ width: w || '100%' }}
              >
                <div className="mb-3 mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-wolf-cyan font-display text-lg font-black text-wolf-primary">
                  {i + 1}
                </div>
                <div className="mb-4 flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-white/5 p-3">
                  <img
                    src={s.art}
                    alt=""
                    className={
                      s.artAspect === 'portrait'
                        ? 'h-full max-h-full w-auto object-contain'
                        : 'max-h-full w-auto object-contain'
                    }
                    draggable={false}
                  />
                </div>
                <div className="shrink-0 text-center font-display text-3xl font-extrabold leading-tight text-white">
                  {s.title}
                </div>
                <p className="mt-2 shrink-0 max-w-[300px] text-center text-sm leading-relaxed text-white/70">
                  {s.body}
                </p>
              </div>
```

with:

```tsx
              <div
                key={s.key}
                className="flex h-full shrink-0 flex-col items-center px-1"
                style={{ width: w || '100%' }}
              >
                <div className="mb-4 flex w-full items-center gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-wolf-cyan font-display text-lg font-black text-wolf-primary">
                    {i + 1}
                  </div>
                  <div className="font-display text-2xl font-extrabold leading-tight text-white">
                    {s.title}
                  </div>
                </div>
                <div className="mb-4 flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-white/5 p-3">
                  {s.key === 'clock' ? (
                    <TutorialClock />
                  ) : (
                    <img
                      src={s.art}
                      alt=""
                      className={
                        s.artAspect === 'portrait'
                          ? 'h-full max-h-full w-auto object-contain'
                          : 'max-h-full w-auto object-contain'
                      }
                      draggable={false}
                    />
                  )}
                </div>
                <p className="shrink-0 max-w-[300px] text-center text-sm leading-relaxed text-white/70">
                  {s.body}
                </p>
              </div>
```

(`TutorialClock` is built in Task 13, which lands right after this one in the same file — until then this won't compile, so do Task 13 in the same sitting/commit if executing tasks strictly in order, or hold this task's commit until Task 13's component exists.)

- [ ] **Step 3: Commit is deferred to the end of Task 13** (same file, sequential edit — see Task 13 Step 3 for the combined verify + commit).

---

### Task 13: HowToPlay step 3 — replace the static brake-disc image with a live counting-down clock

**Files:**
- Modify: `src/routes/HowToPlay.tsx`

- [ ] **Step 1: Add the `TutorialClock` component above `HowToPlay`**

Add this new function above `export default function HowToPlay()`:

```tsx
function TutorialClock() {
  const [seconds, setSeconds] = useState(20);

  useEffect(() => {
    const id = setInterval(() => {
      setSeconds((s) => (s <= 1 ? 20 : s - 1));
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const pct = (seconds / 20) * 100;
  const danger = seconds <= 5;
  const warn = seconds <= 10;

  return (
    <div className="flex flex-col items-center justify-center gap-4">
      <div
        className={`font-display text-6xl font-black tabular-nums leading-none ${
          danger ? 'text-wolf-error' : warn ? 'text-amber-300' : 'text-wolf-cyan'
        }`}
      >
        {seconds}s
      </div>
      <div className="h-1.5 w-32 overflow-hidden rounded-full bg-white/15">
        <div
          className={`h-full transition-[width,background] duration-500 ${
            danger ? 'bg-wolf-error' : warn ? 'bg-amber-300' : 'bg-wolf-cyan'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
```

This is a standalone decorative countdown (not the real game `Timer` component — that one takes a `startedAt` timestamp and calls `onExpire` once, which isn't the right contract for a tutorial slide that should loop indefinitely for as long as it's on screen).

- [ ] **Step 2: Drop the now-unused `art`/`artAspect` for the `clock` slide**

The `clock` slide's `SLIDES` entry no longer renders an `<img>` (Task 12 Step 2 branches on `s.key === 'clock'`), but the `art`/`artAspect` fields stay in the object for type consistency with the other two slides — no change needed to the `SLIDES` array itself. (If a stricter typing is preferred, that's an optional follow-up, not required here.)

- [ ] **Step 3: Verify and commit (this task + Task 12 together, since they share one file)**

```bash
cd "C:\Users\ThomasCortebeeck\wolfoil\wolf-match-it-up"
npm run build
npm test
git add src/routes/HowToPlay.tsx
git commit -m "feat: HowToPlay layout — step number left of title, tighter gap, live countdown clock for step 3"
```

---

### Task 14: Full visual verification pass

- [ ] **Step 1: Start the dev server and open Landing**

Use the project's dev server (`npm run dev`, confirm the port `.claude/launch.json` currently points at) and open it in the browser tool. Check, in order:
1. Top bar: WRC logo left, WL logo right, both visible against navy.
2. Hero: new portrait video plays/loops, poster shows before first frame, subheadline + new copy paragraph both render, single `LET'S GO` button (no inline leaderboard link).
3. Scroll test on a desktop-width viewport (resize to `desktop` preset): move the mouse over the left/right gutters outside the centered column and confirm wheel-scroll now moves the page (this was the reported bug).
4. Floating "View leaderboard" button appears pinned to the bottom while the hero is on screen, then disappears once you scroll past the hero CTA.
5. "HOW DOES IT WORK" section renders with both paragraphs and its own `LET'S GO` button.
6. Marcus section: no star, new bio paragraph, dates chip + "Present at the Wolf Power Space" chip (no "Round 10 / 14").
7. WRC calendar: headline reads "WRC CALENDAR 2026", no past rallies/no divider, each `wolfBooth` row shows "WOLF POWER SPACE" next to its star.
8. About Wolf: new copy, bottle image alongside it, `wolflubes.com` link.
9. Wolf Power Stage: image + copy render.
10. Resize to `mobile` preset and re-check items 1-9 fit sensibly (this app is mobile-first — nothing here should look worse on mobile than desktop).

- [ ] **Step 2: Open `/how-to-play`**

Check: reduced gap under "How to play" heading, each slide's number badge sits to the left of its title (not centered above), step 1's engine image has no navy background box, step 2 shows the transparent packshot with no white patch, step 3 shows a live countdown ticking down from 20 in a loop instead of the static brake-disc image.

- [ ] **Step 3: Final full-suite check**

```bash
npm test
npm run build
cd functions && npm test && cd ..
```

Expected: all green — 21 client tests, clean `tsc + vite build`, 15 function tests (functions are untouched by this plan, just confirming no collateral damage).

- [ ] **Step 4: Report to the user**

Summarize what shipped, ask before pushing (per the global "every push needs explicit OK" rule) — do not run `git push` or open a PR until the user says so.
