# Vendor manifest — 2026-09-02

What was copied into `worlds/`, and what was deliberately left on disk.

**Result:** 12,090 files, 498 MB. Largest single file 10.1 MB
(`kidsnovel/public/hero_image.png`) — well inside GitHub's 100 MB hard limit.

## Per world

| World | Size | Notes |
|---|---:|---|
| wolfoil | 213M | workbooks, scripts, run-logs, fonts — raster assets stripped |
| kidsnovel | 151M | mostly 380 PNG story/product assets |
| wolf-video | 30M | pipeline scripts + manifests — raster assets stripped |
| novel-experience-paperclip | 16M | 127M → 16M once its own `.gitignore` was honoured |
| novel-experience-flowfix | 15M | re-vendored 2026-09-13 from `novel-experience-new` @ `0646b4e` (gitlink repair) |
| korea | 15M | itinerary pptx/pdf/xlsx |
| novel-experience-comm-flows | 12M | re-vendored 2026-09-13 from `novel-experience-new` @ `02cc9b2` (gitlink repair) |
| aiwebatelier-video-studio | 8.8M | re-vendored 2026-09-13 from `aios` @ `8119a28` (gitlink repair) |
| techwolf | 8.3M | |
| aiwebatelier | 7.0M | |
| waypoint | 6.6M | |
| ora-retreats | 5.7M | `Tommy/Beeldmateriaal/` dropped on request |
| techwolf-presentation | 4.4M | |
| luwte | 2.4M | |
| momento | 1.2M | |
| aiwebatelier-spec | 1.1M | |
| video-gen | 1.1M | added 2026-09-13 — vendored from GitHub, not from disk (see below) |
| novel-experience-design | 248K | |

## What was excluded, and why

**1. Nested `.git` directories.** Git would record each world as a submodule
pointer instead of files. Consequence: no per-project history in these copies.

> **This backfired on three worlds, and was repaired on 2026-09-13.**
> Excluding the nested `.git` did not stop git from seeing those folders as
> submodules — `aiwebatelier-video-studio`, `novel-experience-comm-flows` and
> `novel-experience-flowfix` were committed as bare gitlinks pointing at commits
> this repo does not contain. The sizes claimed for them in the table above were
> never actually in the commit: a fresh clone got **zero files** for all three,
> silently. See "Gitlink repair" below.

**2. Files each project's own `.gitignore` excludes — 7,325 files.**
The first copy pass walked the filesystem and bypassed per-project ignore rules.
That pulled in credentials the projects had deliberately excluded:

- `wolf-video/01_work/frameio/` — Adobe/Frame.io OAuth **client secret and a
  live access token**. Removed. Never committed in the original repo either;
  its `.gitignore` had it right.
- `kidsnovel/android/app/google-services.json`, `ios/.../GoogleService-Info.plist`
- `waypoint/ios/Runner/GoogleService-Info.plist`, `web/maps_key_local.txt`
  (a raw `AIza…` Google Maps key)

Biggest purges: novel-experience-paperclip 4,852 · wolf-video 2,034 ·
kidsnovel 223 · aiwebatelier 105.

Firebase config that projects *do* track (`momento/lib/firebase_options.dart`,
`momento/android/app/google-services.json`, `waypoint/lib/firebase_options.dart`)
was kept — those `AIza…` values are public client identifiers restricted by
security rules, and are normal to commit.

**3. Raster assets in `wolfoil` and `wolf-video` only — 3,620 files, 8.4 GB.**
TIFF masters (427 files averaging 12 MB) and PNG frame exports. These two worlds
are media pipelines; their value here is the scripts, workbooks, manifests and
docs. Every other world kept its images.

**4. Video/audio/archives/binaries and any file over 25 MB**, everywhere.
Includes two Terraform provider binaries in `novel-experience-paperclip`
(106 MB, 100 MB) that exceed GitHub's hard per-file limit.

**5. Build output and dependency trees** — `node_modules`, `dist`, `build`,
`.next`, `.venv`, `.terraform`, `Pods`, `.dart_tool`, and similar. Plus debug
logs (`.paperclip-server.log` 11 MB, `firestore-debug.log` 9.8 MB).

**6. `ora-retreats/Tommy/Beeldmateriaal/`** — 198 MB of raw retreat
photography, dropped on request. Originals untouched at `~/ora-retreats`.

**7. All Streamz/employer material** — `~/dbt-*`, `~/streamz-*`,
`~/lambda_functions`, `~/db`. Never copied at any stage (rule 4).
`~/dbt-job`'s working tree holds third-party personal data.

## Size reduction

    raw source folders            ~150 GB   (wolfoil 89G + wolf-video 60G)
    after media/size filter          9.0 GB
    after stripping raster assets     744 MB
    after honouring .gitignore        498 MB

## Not vendored

Non-world repos in `~` — pricey, trader, taskmate, directory-sites,
contract-agent and similar. They were never in the router's world table. Add
them there first if they should be carried along.

`video-gen` **was** on this list until 2026-09-13; it is now a world.

## video-gen — added 2026-09-13

Vendored differently from every world above, and deliberately so: it was
copied from **`git archive HEAD`** of a fresh clone of
`github.com/thomascortebeeck-novel/video-gen` (`main` @ `d8b3b28`), not from
the working copy at `~/video-gen`.

That sidesteps both traps the 2026-09-02 pass hit. `git archive` emits only
tracked files, so there is no nested `.git` to turn the folder into a broken
gitlink, and no gitignored file can ride along — the purge pass is structurally
unnecessary rather than merely remembered. 55 files, 1.1 MB, nothing over 25 MB
and no media to strip.

Two `.env`-shaped files are kept on purpose, against the vendor script's
`! -name '.env'` filter. Upstream tracks both, and its `.gitignore` carries an
explicit `!functions/.env` negation saying so. `functions/.env` holds engine
selection only (`VIDEO_ENGINE`, `ARK_BASE_URL`, image quality); `web/.env.example`
is an empty template. Both were read in full and scanned for live key patterns
before copying. Every real credential lives in Google Secret Manager, and
`functions/.secret.local` — which holds the real ARK key — is gitignored
upstream and therefore never existed in the archive.

**Refreshing this one does not use `vendor-worlds.sh`.** Re-run the archive:
`git clone <repo> tmp && git -C tmp archive HEAD | tar -x -C worlds/video-gen`
(clear the folder first). The two shell scripts are still Windows-path-bound
(`SRC_ROOT=/c/Users/ThomasCortebeeck`) and do not run on the Mac at all.

## Refreshing

Re-run `vendor-worlds.sh` then `purge-ignored.sh`. The second pass is not
optional — it is what keeps gitignored credentials out.

## Gitlink repair — 2026-09-13

Three worlds were committed on 2026-09-02 as gitlinks (mode `160000`) rather
than files. A gitlink is a bare commit id; the content lives in the *other*
repo, so a clone of tommy-2 materialises an empty folder and says nothing is
wrong. `git status` stays clean, which is why this went unnoticed.

| World | Recorded commit | Re-vendored from | Files |
|---|---|---|---:|
| aiwebatelier-video-studio | `8119a28` | `thomas-aiwebatelier/aios` | 476 |
| novel-experience-comm-flows | `02cc9b2` | `thomascortebeeck-novel/novel-experience-new` | 553 |
| novel-experience-flowfix | `0646b4e` | `thomascortebeeck-novel/novel-experience-new` | 798 |

Every gitlink turned out to be recoverable: each commit still exists on its
remote, so the repair reproduces the exact state the 2026-09-02 pass meant to
capture rather than approximating it from disk. Method is the `video-gen` one —
`git archive <sha> | tar -x` — which cannot reintroduce a nested `.git`.

Two deliberate deviations from the recorded commits:

- `aiwebatelier-video-studio` is `8119a28` **minus** `apps/agency-site/public/
  video_logo.mp4` (635K), per the media rule. That is why 476 files, not 477.
  `aios` `main` has since moved on to `4e5fb735`; this copy is the commit the
  gitlink named, not today's head.
- Both `novel-experience-*` copies are missing `apps/web/.env.e2e`, held out by
  this repo's own `worlds/**/.env.*` rule. The file is test-only
  (`VITE_E2E=true`, a localhost API base, and a comment saying no secrets), but
  the blanket rule is a safety net worth more than the file. Left excluded on
  purpose.

**One root-`.gitignore` bug was found and fixed in the process.** `worlds/**/
build/` (meant for build output) also matched
`aiwebatelier-video-studio/apps/admin/app/(admin)/build/` — a Next.js
app-router route named `build`, which is source. A negation now exempts
`worlds/**/app/**/build/`. It has to negate the *directory*: git does not
descend into an excluded directory, so re-including a file under it cannot
work. No previously-committed world was affected — `worlds/aiwebatelier` sits
on an older branch that has no such route.

### The five remaining gitlinks are a different problem

`worlds/kidsnovel/.claude/worktrees/*` (4) and
`worlds/wolfoil/wolf-match-it-up/.claude/worktrees/feat+uat-round-3` are still
gitlinks, and they stay that way. These point at *local git worktrees* that
never had a remote, so unlike the three above there is nowhere to recover the
content from. They are leftovers from Claude Code worktree sessions on the
Windows machine and carry no value — the right fix is to delete the entries,
which is a decision for Thomas.
