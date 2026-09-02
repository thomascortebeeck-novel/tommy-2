# The web app orchestrates the skills via the local `claude` CLI

The app triggers the AI skills automatically instead of the operator running them by hand. On a webinar signup the app starts **analysis**; on the admin's "create assets" click it starts **asset generation**. Each trigger spawns the locally-installed `claude` CLI in headless print mode as a background job, in the project directory:

```
claude -p "<instruction to run the analyse-account / asset-account skill for <company>>" \
  --permission-mode bypassPermissions --add-dir .
```

The skill writes its outputs to disk as before. The app records job lifecycle in `output/<slug>/status.json` (`queued | analysing | analysed | assets_building | assets_ready | error`), and the admin panel polls it. This supersedes the "operator drives the skills" half of [ADR-0004](0004-interface-is-a-view-over-shared-files.md) and the "no programmatic AI" stance of [ADR-0005](0005-local-only-no-programmatic-ai-api.md), per the operator's decision ("we can add the Claude API if needed").

## Considered Options
- **Looping in-session Claude worker** — keeps the no-API rule but needs the operator to keep a `/loop` session running; rejected for a cleaner hands-off demo.
- **Deterministic-only analysis** — no AI brief/assets; rejected: loses the AI-written, on-brand copy that is the point.

## Consequences
- Requires the `claude` CLI on the machine and model access (online) at trigger time. Everything else still runs locally.
- The hard global rules (no email send, no push, no DB delete) are still enforced by the guard hook **even under `bypassPermissions`**, so the email-send gate (ADR-0002) is not weakened.
- `bypassPermissions` is used so the headless run is non-interactive; acceptable because this is a local single-user demo and the guard hook remains the backstop.
- The deterministic scripts (fetch, lint, build-email) still make no model calls — they run reliably regardless of the CLI job.
- Needs job timeouts + error surfacing (`status.json = error`) so a failed/long run shows in the admin panel rather than hanging.
