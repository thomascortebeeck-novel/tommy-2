# PII & commit policy (repo is private, but history is forever)

May be committed:
- Distilled notes, profiles, world notes, decisions, briefings where email
  content is reduced to subject + sender + one-line gist.

Never committed:
- Raw email bodies, Drive/Docs exports, Slack/Notion dumps → `brain/inbox/` only (gitignored).
- Secrets of any kind: API keys, OAuth client secrets, tokens, .env files.
- Anything from Streamz (employer): repos, data, queries, dashboards, names of
  internal systems beyond what's needed to route work.
- Third-party personal data (clients' customer lists, other people's health or
  financial details).

Extra care:
- `luwte` is a mental-health project — no user data, testimonials, or personal
  health details in the vault, ever.
- When in doubt: inbox/ first, ask Thomas before committing.
