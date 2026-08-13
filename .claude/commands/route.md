---
description: Enter a world with full context loaded
---

Enter world: $ARGUMENTS

1. Match the argument against the Worlds table in `CLAUDE.md` (fuzzy match ok; if ambiguous, ask).
2. Read, in order: `brain/worlds/<world>.md`, then the project's own CLAUDE.md at its canonical path (and AGENTS.md if referenced).
3. Check the do-not-use list — refuse to work in stale folders.
4. Report back in ≤10 lines: current status, branch (if git), open next actions, and any standing orders from the project's CLAUDE.md (e.g. novel-experience's Paperclip prohibition).
5. Then wait for instructions; do work inside the project folder, and log noteworthy outcomes back to the world note when done.
