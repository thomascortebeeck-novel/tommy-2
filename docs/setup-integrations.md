# Integration setup — Thomas's checklist

The config is already in place (`.mcp.json`, deny rules in
`.claude/settings.json`). These are the steps only you can do.
Tick them off in `connections.md` as you go.

## 1. Google Workspace MCP (~10 min, one-time)

1. Go to https://console.cloud.google.com → create project `tommy-2`.
2. **APIs & Services → Library**: enable **Gmail API, Google Drive API, Docs
   API, Sheets API, Slides API, Calendar API**.
3. **OAuth consent screen**: External → app name `tommy-2` → add
   `thomas@novel-experience.com` as a test user.
4. **Credentials → Create credentials → OAuth client ID → Desktop app** →
   copy the Client ID and Client Secret.
5. Set them as user environment variables (PowerShell):

```bash
setx GOOGLE_OAUTH_CLIENT_ID "your-client-id"
```

```bash
setx GOOGLE_OAUTH_CLIENT_SECRET "your-client-secret"
```

6. Restart Claude Code (env vars load at start). First Google tool call opens
   a browser OAuth consent — approve with your novel-experience account.

Never put the client secret in any file in this repo (PII policy).
Note: Gmail send/reply/forward tools are denied client-side in
`.claude/settings.json` — the brain drafts, you send.

## 2. Gmail + Calendar connectors (optional complement, ~2 min)

In the Claude app: Settings → Connectors → add **Gmail** and
**Google Calendar** → OAuth. (Drive is already connected.)

## 3. Notion (~2 min)

1. In Claude Code run `/mcp` → select **notion** → authenticate.
2. In the OAuth screen, grant access ONLY to the pages/workspaces you want
   the brain to see. Writes are denied client-side.

## 4. Slack (~5 min, per workspace)

1. In Claude Code run `/mcp` → select **slack** → OAuth with the workspace.
2. Needs workspace admin approval — fine for your own workspaces.
3. **Never connect the Streamz workspace** (decision 7).

## 5. After connecting Slack/Notion/Google — tell Claude to verify deny rules

The deny lists in `.claude/settings.json` use expected tool names. Once the
servers are live, ask Claude to list the actual tool names and fix any
mismatches (especially Slack post/send tools and Gmail send tools).
