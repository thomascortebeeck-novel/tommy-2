# Google Workspace CLI (`gws`) — Reference

## Why this file exists

`gws` is the single CLI that covers every Google Workspace API (Gmail, Calendar, Drive, Docs, Sheets, Slides, Meet, Tasks, Keep, Chat, more). It reads Google's Discovery Service at runtime so new endpoints appear without an update. Token-efficient like the ClickUp API reference: the AIOS shells out to `gws`, gets structured JSON back, no per-session schema overhead.

> ⚠️ Not officially supported by Google. Lives at https://github.com/googleworkspace/cli under the googleworkspace org.

## Install state (2026-05-31)

- Version: `gws 0.22.5`
- Installed via: `npm install -g @googleworkspace/cli`
- Binary: `C:\Users\ThomasCortebeeck\AppData\Roaming\npm\gws.cmd`
- Auth: **pending — Thomas needs to run `gws auth setup` once**
- gcloud detected ✅ (Google Cloud SDK at `C:\Users\ThomasCortebeeck\AppData\Local\Google\Cloud SDK\`), so `gws auth setup` can automate the GCP project creation.

## Authentication (one-time setup)

### Recommended path — automated (gcloud-assisted)

```bash
gws auth setup       # creates a GCP project, enables APIs, opens a browser to log in
gws auth login       # later: re-auth or add scopes
```

Run in your own terminal — these are interactive (browser-based OAuth).

### Manual fallback (if `gws auth setup` errors)

1. Open https://console.cloud.google.com/apis/credentials/consent — set app type **External**, add your `thomas@aiwebatelier.com` under Test users.
2. Open https://console.cloud.google.com/apis/credentials — create an OAuth client of type **Desktop app**.
3. Download the client JSON. Save it to `C:\Users\ThomasCortebeeck\.config\gws\client_secret.json`.
4. Run `gws auth login`.

### Credentials lookup order (highest priority first)

| # | Source | Set via |
|---|---|---|
| 1 | Access token | `GOOGLE_WORKSPACE_CLI_TOKEN` env var |
| 2 | Credentials file | `GOOGLE_WORKSPACE_CLI_CREDENTIALS_FILE` env var |
| 3 | Encrypted credentials | `gws auth login` (stored in `~/.config/gws/`) |
| 4 | Plaintext credentials | `~/.config/gws/credentials.json` |

For personal AIOS use, the default `gws auth login` flow (path 3) is the right choice — encrypted on disk, no env-var juggling.

## Command shape

```bash
gws <service> <resource> [sub-resource] <method> [flags]
gws schema <service.resource.method>           # show the exact schema before calling
```

All output is structured JSON (or table/yaml/csv via `--format`). Exit codes are typed so scripts can branch on failure type without parsing stderr.

### ⚠️ Windows PowerShell quoting (read this every time)

PowerShell 5.1 does NOT escape inner `"` characters when handing a string to a native exe. So the bash-style `--params '{"key":"val"}'` arrives at gws as `{key:val}` and fails with `Invalid --params JSON: key must be a string at line 1 column 2`.

**The fix — single quotes outside, backslash-escape inner double quotes:**

```powershell
gws calendar events list --params '{\"calendarId\":\"primary\",\"maxResults\":3}'
```

Why: outer single quotes make it a literal PowerShell string, content `{\"calendarId\":\"primary\",\"maxResults\":3}` passes through unchanged. Windows MSVCRT then converts each `\"` → `"` when building gws's argv. gws sees valid JSON. ✅

**Do NOT use `--%` (stop-parsing token).** It joins everything after into one argument and gws treats it as a single service name. This is wrong:
```powershell
gws --% calendar events list --params "{\"calendarId\":\"primary\",...}"  # BROKEN
```

**Helper function — recommended for repeated use.** Add to your PowerShell profile (`$PROFILE`):

```powershell
function Invoke-Gws {
    param([Parameter(Mandatory)][string]$Service, [Parameter(Mandatory)][string]$Resource,
          [string]$Method = "list", [hashtable]$Params, [hashtable]$Json)
    $args = @($Service, $Resource, $Method)
    if ($Params) { $args += "--params"; $args += (($Params | ConvertTo-Json -Compress) -replace '"', '\"') }
    if ($Json)   { $args += "--json";   $args += (($Json   | ConvertTo-Json -Compress) -replace '"', '\"') }
    & gws @args
}

# Usage:
Invoke-Gws calendar events list -Params @{ calendarId="primary"; maxResults=3 }
```

**This quirk does NOT affect** Git Bash, WSL, cmd.exe, or PowerShell 7 with `$PSNativeCommandArgumentPassing = 'Standard'`. If you live in PowerShell, the backslash-escape pattern above is the durable answer.

### Universal flags worth knowing

| Flag | What it does |
|---|---|
| `--params <JSON>` | URL / query params as a JSON object |
| `--json <JSON>` | Request body (for POST/PATCH/PUT) |
| `--format json\|table\|yaml\|csv` | Output format (default JSON) |
| `--page-all` | Auto-paginate, one JSON line per page (NDJSON) |
| `--page-limit <N>` | Max pages with `--page-all` (default 10) |
| `--upload <PATH>` | Upload a local file (for Drive, Gmail attachments, etc.) |
| `--output <PATH>` | Save binary response to disk |
| `--api-version <VER>` | Pin a specific API version |

## The four surfaces Thomas chose

### Calendar 📅

```bash
# What's on my calendar today and tomorrow
gws calendar events list --params '{
  "calendarId": "primary",
  "timeMin": "2026-05-31T00:00:00Z",
  "timeMax": "2026-06-02T00:00:00Z",
  "singleEvents": true,
  "orderBy": "startTime"
}'

# Create an event
gws calendar events insert --params '{"calendarId":"primary"}' --json '{
  "summary": "Deep work — KidsNovel MVP",
  "start": {"dateTime": "2026-06-02T09:00:00+02:00"},
  "end":   {"dateTime": "2026-06-02T11:00:00+02:00"}
}'
```

### Gmail ✉️

```bash
# List unread, primary tab, last 7 days
gws gmail users messages list --params '{
  "userId": "me",
  "q": "is:unread category:primary newer_than:7d"
}'

# Get one message (returns base64 body parts — decode in your client)
gws gmail users messages get --params '{"userId":"me","id":"<MSG_ID>","format":"full"}'

# Send a reply (raw RFC822, base64url-encoded)
gws gmail users messages send --params '{"userId":"me"}' --json '{"raw":"<BASE64URL>"}'
```

### Drive + Docs 📁

```bash
# Search Drive
gws drive files list --params '{
  "q": "name contains '\''KidsNovel'\'' and trashed=false",
  "fields": "files(id,name,mimeType,modifiedTime)",
  "pageSize": 25
}'

# Read a Doc as plain text
gws docs documents get --params '{"documentId":"<DOC_ID>"}'

# Create a new Doc
gws docs documents create --json '{"title":"Weekly AIOS brief — 2026-05-31"}'

# Upload a local file to Drive
gws drive files create --json '{"name":"transcript.txt","parents":["<FOLDER_ID>"]}' \
  --upload transcript.txt
```

### Meet 🎥 (transcripts — top pain Q7)

```bash
# List conference records (past meetings you joined)
gws meet conferenceRecords list --params '{"pageSize": 20}'

# Get transcripts for one conference record
gws meet conferenceRecords transcripts list --params '{"parent": "conferenceRecords/<ID>"}'

# Fetch the transcript entries (the actual lines)
gws meet conferenceRecords transcripts entries list --params '{
  "parent": "conferenceRecords/<ID>/transcripts/<TRANSCRIPT_ID>"
}' --page-all
```

> Meet only exposes transcripts for meetings that had transcription turned on (Workspace edition + host setting). For Teams transcripts (Streamz side) this CLI does not help — that's a separate Microsoft Graph path.

## Cookbook — recipes that map to Thomas's priorities

### 1. Meeting transcript → ClickUp tasks (the top-pain flow)

```bash
# 1. Find the most recent Meet conference
CONF=$(gws meet conferenceRecords list --params '{"pageSize":1}' | jq -r '.conferenceRecords[0].name')

# 2. Pull its transcript
TRANS=$(gws meet conferenceRecords transcripts list --params "{\"parent\":\"$CONF\"}" | jq -r '.transcripts[0].name')
gws meet conferenceRecords transcripts entries list --params "{\"parent\":\"$TRANS\"}" --page-all > transcript.ndjson

# 3. Summarize → action items (Claude does this part inside an AIOS skill)
# 4. POST each action item to ClickUp /list/{CLICKUP_DEFAULT_LIST_ID}/task (see references/clickup-api.md)
```

This is the candidate `/level-up` started scoping (Candidate A — Transcript-to-tasks). Now both halves of the chain are reachable.

### 2. Morning brief — calendar + tasks due today

```bash
gws calendar events list --params '{"calendarId":"primary","timeMin":"<TODAY_ISO>","timeMax":"<TOMORROW_ISO>","singleEvents":true,"orderBy":"startTime"}'
# Combine with ClickUp's "Get Filtered Team Tasks" filtered to due_date=today
```

### 3. Send weekly LinkedIn-draft email to self

```bash
# Pull this week's decisions/log entries, draft a post in PERSONALITY.md voice, send to thomas@aiwebatelier.com
gws gmail users messages send --params '{"userId":"me"}' --json '{"raw":"<BASE64URL_RFC822>"}'
```

### 4. Stash an AIOS artifact in Drive

```bash
gws drive files create --json '{"name":"AIOS audit 2026-05-31.md","parents":["<AIOS_FOLDER_ID>"]}' \
  --upload audits/audit-2026-05-31.md
```

## Environment variables

Set in `.env` (gitignored). Most users only need to populate after `gws auth setup`.

| Variable | Purpose |
|---|---|
| `GOOGLE_WORKSPACE_PROJECT_ID` | GCP project ID — useful to pin once set up |
| `GOOGLE_WORKSPACE_CLI_TOKEN` | Pre-obtained OAuth access token (overrides everything) |
| `GOOGLE_WORKSPACE_CLI_CREDENTIALS_FILE` | Path to OAuth credentials JSON |
| `GOOGLE_WORKSPACE_CLI_CLIENT_ID` | OAuth client ID (alternative to client_secret.json) |
| `GOOGLE_WORKSPACE_CLI_CLIENT_SECRET` | OAuth client secret (paired with `CLIENT_ID`) |
| `GOOGLE_WORKSPACE_CLI_CONFIG_DIR` | Override config directory (default `~/.config/gws`) |
| `GOOGLE_WORKSPACE_CLI_LOG` | Stderr log level (e.g., `gws=debug`) |

## Discovering anything not documented above

```bash
gws <service> --help                              # what methods exist on a service
gws schema gmail.users.messages.list              # full input + output schema for one method
gws schema drive.files.create --resolve-refs      # expand $ref pointers
```

The CLI ships 100+ "Agent Skills" (one per supported API, plus higher-level helpers and 50 curated recipes). They live in the repo at `skills/gws-*`. To pull them into a Claude Code skills folder later: `ln -s <gws-repo>/skills/gws-* ~/.openclaw/skills/`.

## Sources

- Repo: https://github.com/googleworkspace/cli
- README: indexed locally on 2026-05-31, version `gws 0.22.5`
- Last checked: 2026-05-31
