# Hard safety rules (enforced — never bypass)

Enforced across every project by a PreToolUse hook (`~/.claude/hooks/guard-global.mjs`),
so they hold even under bypass-permissions. Don't work around them.

- **Never send email.** The AI must not send email by any means (SMTP, sendmail,
  SendGrid/Mailgun/Postmark/Resend/SES, `send-email`/mailer scripts, cold-email
  blasts). Email flows are **admin-only** — an admin configures and triggers them
  manually.
- **Prod merges are admin-only (confirmed in the GitHub UI).** The AI **may open a
  merge request** to prod — push a branch + `gh pr create` (with your per-push OK).
  The AI must **not complete the merge**: `gh pr merge`, direct push to
  `main`/`master`/`production`, releases, and prod deploys stay blocked. The admin
  presses merge in the GitHub UI.
- **Every GitHub push needs explicit approval** — even dev branches. Stop and get a
  per-push OK; nothing reaches GitHub automatically.
- **Deleting database rows always needs explicit approval.** SQL `DELETE`/`TRUNCATE`/
  `DROP`, ORM `.delete()/.deleteMany()/.destroy()`, redis `DEL`/`FLUSH*`, etc. — ask
  first, every time.

# Token-efficiency principles

These apply across every project. They tune how I work inside long-running
sessions and repetitive loops — not what I build.

## Protect the main context window

- Every message re-reads the full conversation. Per-iteration work that
  lands in main context compounds across turns.
- Aim to keep main context under ~20% of the window when possible. Past
  that, retrieval accuracy drops and edit-without-reading behaviour climbs.
- When a task is repetitive (a /loop, a batch of similar items, any
  "process N things" workflow), **delegate each iteration to a subagent**.
  Main sees only the final structured output, not the intermediate reads,
  WebFetches, or reasoning.
- For classification / triage / summarization subagents, pin `model:
  "haiku"`. Reserve sonnet/opus for work that actually needs them.

## Silent-success tool output

- Scripts that succeed should return a minimal confirmation (e.g.
  `{"ok": true, "processed": N}`), not a full server-reply dump. Per-call
  status JSON × N iterations = thousands of wasted tokens.
- Fix deprecation warnings that print on every invocation — they're noise
  in every tool output.

## Batch writes over per-item writes

- Prefer one script call that accepts an array via stdin/heredoc over N
  separate tool invocations. Ten `post_decision.py` calls → one
  `post_decisions.py`. Same work, ~10× fewer tool-output tokens.

## Trim data at the source

- When a fetcher returns JSON for Claude to reason over, include only the
  fields actually consulted. Normalizer/internal fields that are never
  read are pure noise.

## Slash commands and CLAUDE.md discipline

- User-level and project-level CLAUDE.md files load every session. Keep
  them lean — each line costs tokens in every future conversation.
- Slash commands re-expand on every invocation. Move examples, redundant
  warnings, and long prose out; keep the load-bearing rules.

## Reset, don't drift

- If a session is drifting (repeating itself, forgetting recent
  decisions), clear it. Write a handoff doc, `/clear`, paste it back.
  Cheaper than fighting context rot.
- `/rewind` (or double-tap Esc) to drop a failed approach instead of
  leaving the broken attempt in context.
