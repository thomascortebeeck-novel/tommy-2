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
| novel-experience-flowfix | 16M | worktree copy |
| korea | 15M | itinerary pptx/pdf/xlsx |
| novel-experience-comm-flows | 14M | worktree copy |
| aiwebatelier-video-studio | 9.5M | newest active repo |
| techwolf | 8.3M | |
| aiwebatelier | 7.0M | |
| waypoint | 6.6M | |
| ora-retreats | 5.7M | `Tommy/Beeldmateriaal/` dropped on request |
| techwolf-presentation | 4.4M | |
| luwte | 2.4M | |
| momento | 1.2M | |
| aiwebatelier-spec | 1.1M | |
| novel-experience-design | 248K | |

## What was excluded, and why

**1. Nested `.git` directories.** Git would record each world as a submodule
pointer instead of files. Consequence: no per-project history in these copies.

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

Non-world repos in `~` — pricey, trader, taskmate, video-gen, directory-sites,
contract-agent and similar. They were never in the router's world table. Add
them there first if they should be carried along.

## Refreshing

Re-run `vendor-worlds.sh` then `purge-ignored.sh`. The second pass is not
optional — it is what keeps gitignored credentials out.
