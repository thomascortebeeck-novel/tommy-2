# worlds/ — vendored copies

Snapshot copies of every non-Streamz world, taken 2026-09-02, so that one clone
of tommy-2 carries the whole picture.

## Read this before you edit anything in here

**These are copies. They are not the working repos.**

| | vendored copy (`tommy-2/worlds/<w>`) | original (`~/<w>`) |
|---|---|---|
| git history | none — nested `.git` was excluded | full |
| remote | none | yes (GitHub/GitLab) |
| authoritative for code | ✗ | ✓ |
| safe to edit | reference only | yes |

Nested `.git` directories are excluded on purpose: git would otherwise record
each world as a submodule pointer instead of files, which is not what this tree
is for. The consequence is that these copies have no history and cannot push.

**Do real work in `~/<world>`, not here.** The router in `../CLAUDE.md` still
points every world at its canonical `~` path, and rule 1 still applies — read the
project's own CLAUDE.md before working in it. This tree exists so the vault is
self-contained and readable, not so it can be built from.

The two trees drift apart the moment anyone commits in an original. Re-run the
vendor script to refresh.

## What was left out

Excluded from every copy: nested `.git`, `node_modules` and build output,
video/audio/archives/binaries, and any file over 25MB. `~/wolfoil` (89GB) and
`~/wolf-video` (60GB) are almost entirely video, and two Terraform provider
binaries in `novel-experience-paperclip` exceed GitHub's hard 100MB per-file
limit. Secrets (`.env`, keys, service-account JSON) are excluded too.

`_VENDOR-MANIFEST.md` lists what was skipped, per world.

## Not here at all

Streamz/employer material — `~/dbt-*`, `~/streamz-*`, `~/lambda_functions`,
`~/db` — is excluded by rule 4 and never copied. `~/dbt-job`'s working tree
currently holds third-party personal data; see `../brain/worlds/dbt.md`.

Also not vendored: non-world repos in `~` (pricey, trader, taskmate, video-gen,
directory-sites, and similar). They were never in the router's world table. Add
them there first if they should be carried along.
