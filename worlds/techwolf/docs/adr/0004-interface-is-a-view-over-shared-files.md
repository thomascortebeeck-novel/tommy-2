# The interface is a view-and-form over shared files; the operator drives the skills

> **Status: partially superseded by [ADR-0008](0008-app-orchestrates-skills-via-claude-cli.md).** The "interface is a view over shared files" principle still holds, but the "operator drives the skills / the interface does not invoke skills" part is reversed: the app now triggers the skills automatically via the local `claude` CLI. The file-based contracts below remain accurate.

The web interface does **not** invoke skills. Skills run inside Claude Code, driven by the operator in the terminal. The Node/Express app is a presentation surface that reads the files the skills write and renders them (acquisition form, analysis view, review/approve view, publish action, Let's-talk page, dashboard), auto-refreshing as files change. The only handshake from web to skill is a request file: submitting the acquisition form writes `output/<company>/request.json`; the operator then runs the relevant skill, which reads it and writes its outputs back to disk; the interface reflects them.

Each skill writes two artifacts per output: a machine-readable JSON (the contract the next skill and the interface consume) and a human-readable markdown (what the operator reviews).

## Considered Options

- **Interface appears to trigger skills directly** (web → headless `claude` CLI, or hidden automation) — rejected: fragile on a live stage, and it hides the Claude Code internals the demo exists to showcase.

## Consequences

- The terminal (the "AI playbook" surface) stays the star of the demo; the browser is the polished surface the audience watches update.
- No brittle web→Claude plumbing; the human is the deliberate bridge, which also reinforces the human-in-the-loop gate.
- File-based contracts (`request.json`, `insight-brief.json`, etc.) are the integration glue — consistent with the file-based, no-database choice in ADR-0001.
