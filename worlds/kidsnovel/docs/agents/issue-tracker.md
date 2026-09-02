# Issue Tracker — kidsnovel

This project tracks work as **GitHub Issues** on the `thomascortebeeck-kidsnovel/kidsnovel-232100a0` repo.

## CLI

- Use the `gh` CLI for all issue operations.
- Active GitHub account for this repo must be `thomascortebeeck-kidsnovel`.
  Switch if needed:
  ```sh
  gh auth switch --user thomascortebeeck-kidsnovel
  ```

## Skills that read this

- `to-issues` → creates one issue per vertical slice, plus a final QA issue
- `to-prd` → writes the PRD as a GitHub issue (it becomes the parent)
- `triage` → manages issue state via labels
- `qa` / final-QA issue → closes the loop after implementation

## Conventions

- Each child issue references the parent PRD by issue number.
- `blocked by` is expressed in the issue body as `Blocked by #N`.
- Use the **triage label vocabulary** in `docs/agents/triage-labels.md`.
