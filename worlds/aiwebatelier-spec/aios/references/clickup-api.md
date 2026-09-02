# ClickUp API v2 — Reference

## Why this file exists

Token-efficient alternative to the ClickUp MCP server. Researched once from the official developer portal, saved here forever. Future Claude sessions read this file instead of re-fetching docs or loading an MCP server worth of tool schemas. Optimized for Thomas's main use case: meeting transcript to ClickUp tasks, plus personal task automation.

## Authentication

Two methods. Solo use needs only the first.

### Personal API token (use this)

- Token format starts with `pk_`. Never expires.
- Header: `Authorization: pk_xxx` (the raw token, no `Bearer ` prefix, no quotes).
- Generate at: ClickUp avatar > Settings > Apps > API Token > Generate. Direct link: https://app.clickup.com/settings/apps.

```bash
curl -H "Authorization: pk_12345_ABCDEF" https://api.clickup.com/api/v2/user
```

### OAuth (skip for personal use)

- OAuth 2.0, Authorization Code grant. For apps other people install.
- Exchange `client_id`, `client_secret`, and `code` at the Get Access Token endpoint to receive an access token.
- Pass as `Authorization: Bearer {access_token}`. Access tokens currently do not expire (subject to change).
- Full spec: https://developer.clickup.com/docs/authentication

Source: https://developer.clickup.com/docs/authentication

## Base URL and versioning

- Base URL: `https://api.clickup.com/api/v2`
- Current public version: v2. v3 endpoints exist for select features (docs, chat) but task and list management live on v2.
- Content type: `application/json` on both request and response bodies. Always set `Content-Type: application/json` on POST/PUT.

## Rate limits

ClickUp applies a per-token limit per minute. Both personal and OAuth tokens are subject to the same scale.

| Workspace plan                  | Requests per minute per token |
| ------------------------------- | ----------------------------- |
| Free Forever, Unlimited, Business | 100                         |
| Business Plus                   | 1,000                         |
| Enterprise                      | 10,000                        |

Behavior. ClickUp uses a token bucket model. Each request consumes one token. The bucket refills over a 60 second window. Burst above the limit returns `HTTP 429`.

Response headers on a 429 (and on normal responses too):

- `X-RateLimit-Limit` — current limit for the token.
- `X-RateLimit-Remaining` — requests left in the current window.
- `X-RateLimit-Reset` — Unix timestamp when the bucket resets.

Strategy. Catch 429, sleep until `X-RateLimit-Reset`, retry. For batch workloads on the free plan keep client throughput under ~1.5 req/sec.

Source: https://developer.clickup.com/docs/rate-limits

## Pagination

- List endpoints accept `page` as a query parameter. Pages are zero-indexed (`page=0` is the first page).
- Default page size for tasks is 100. ClickUp does not expose a `per_page` parameter for the task endpoints.
- There is no `last_page` flag on most endpoints. The convention is "fetch until the returned array has fewer items than the page size, then stop." The `Get Tasks` and `Get Filtered Team Tasks` responses return a `last_page: true` boolean only on some accounts so do not rely on it. Loop until you get an empty or short page.
- A few endpoints (spaces, folders, lists, teams) return all results in one response with no pagination.

```bash
# pseudo-loop
page=0
while true; do
  fetch ?page=$page
  break if returned tasks < 100
  page=$((page+1))
done
```

## Hierarchy primer

ClickUp's object model is deeper than most PM tools. Memorize this.

```
Workspace (called "Team" in the API, team_id)
  └── Space (space_id)            ← logical group, e.g. "Personal", "Work"
       └── Folder (folder_id)     ← optional layer
       │    └── List (list_id)    ← tasks live here
       └── Folderless List (list_id)  ← Lists can also hang directly off a Space
            └── Task (task_id)
                 └── Subtask      ← also a Task, with `parent` set
```

Key gotchas:

- "Team" in the API means Workspace in the UI. Confusing but fixed.
- A List can sit in a Folder or directly in a Space (a folderless list).
- Subtasks are full tasks with `parent` populated. Same endpoints.
- Tasks live under exactly one List, but a task can also appear in multiple Lists via "Tasks in Multiple Lists" (see `include_timl` query param).

## Endpoints

All paths are relative to `https://api.clickup.com/api/v2`. Heavy-use endpoints marked 🔥.

### 1. Teams (Workspaces)

#### Get Authorized Workspaces 🔥

- `GET /team`
- Lists all workspaces the token can access. Use it once to grab your `team_id`.
- Response: `{ "teams": [{ "id": "123", "name": "...", "color": "...", "members": [...] }] }`

Source: https://developer.clickup.com/reference/getauthorizedteams

#### Get Team Members

- Members are returned inline on the Get Authorized Workspaces response under each team's `members` array. There is no separate "get members" endpoint on v2 for solo use.

### 2. Spaces

#### Get Spaces

- `GET /team/{team_id}/space`
- Query: `archived` (boolean, default false).
- Response: `{ "spaces": [{ "id", "name", "private", "statuses": [...], "features": {...} }] }`

#### Create Space

- `POST /team/{team_id}/space`
- Body required: `name` (string).
- Body optional: `multiple_assignees` (boolean), `features` (object: due_dates, time_tracking, tags, time_estimates, checklists, custom_fields, remap_dependencies, dependency_warning, portfolios).

#### Get / Update / Delete Space

- `GET /space/{space_id}`
- `PUT /space/{space_id}` — body keys mirror create.
- `DELETE /space/{space_id}`

Source: https://developer.clickup.com/reference/getspaces, /createspace

### 3. Folders

#### Get Folders

- `GET /space/{space_id}/folder`
- Query: `archived` (boolean).
- Response: `{ "folders": [{ "id", "name", "lists": [...] }] }`

#### Create Folder

- `POST /space/{space_id}/folder`
- Body required: `name` (string).

#### Get / Update / Delete Folder

- `GET /folder/{folder_id}`
- `PUT /folder/{folder_id}` — body `name`.
- `DELETE /folder/{folder_id}`

Source: https://developer.clickup.com/reference/getfolders, /createfolder

### 4. Lists 🔥

#### Get Lists in a Folder

- `GET /folder/{folder_id}/list`
- Query: `archived` (boolean).

#### Get Folderless Lists 🔥

- `GET /space/{space_id}/folderless_list`
- Query: `archived` (boolean).
- Use this when your Lists hang directly off the Space (a common pattern for solo workspaces).

#### Create List in Folder

- `POST /folder/{folder_id}/list`
- Body required: `name`.
- Body optional: `content` (description), `due_date`, `due_date_time`, `priority`, `assignee` (default assignee user_id), `status`.

#### Create Folderless List

- `POST /space/{space_id}/list`
- Same body shape as Create List in Folder.

#### Get / Update / Delete List 🔥

- `GET /list/{list_id}`
- `PUT /list/{list_id}` — body keys mirror create plus `unset_status` (boolean).
- `DELETE /list/{list_id}`

Source: https://developer.clickup.com/reference/getlists, /getfolderlesslists, /createlist

### 5. Tasks 🔥

The high-priority group. All paths.

#### Get Tasks (in a list) 🔥

- `GET /list/{list_id}/task`
- Query params (most useful):
  - `archived` (boolean, default false)
  - `include_markdown_description` (boolean) — return `markdown_description` in response
  - `page` (int, zero-indexed)
  - `order_by` — one of `id`, `created`, `updated`, `due_date`
  - `reverse` (boolean)
  - `subtasks` (boolean, default false)
  - `statuses[]` — repeated. URL-encode spaces as `%20`. Example: `?statuses[]=to%20do&statuses[]=in%20progress`
  - `include_closed` (boolean, default false)
  - `assignees[]` — array of user_ids
  - `tags[]`, `due_date_gt`, `due_date_lt`, `date_created_gt`, `date_created_lt`, `date_updated_gt`, `date_updated_lt`, `date_done_gt`, `date_done_lt`
  - `custom_fields` — JSON array of `{field_id, operator, value}` filters
  - `include_timl` (boolean) — include tasks in multiple lists
  - `custom_items[]` — filter by custom task type
- Response: `{ "tasks": [Task, ...] }`. Default page size 100.

#### Get Filtered Team Tasks 🔥 (the underrated one)

- `GET /team/{team_id}/task`
- The only way to query tasks across spaces/folders/lists in one call. Most people miss this.
- Query params: same as Get Tasks plus:
  - `space_ids[]`, `project_ids[]` (Folders), `list_ids[]`
  - `parent` — only subtasks of a given task
- Useful for "all my tasks across the workspace" queries.

Source: https://developer.clickup.com/reference/getfilteredteamtasks

#### Get Task

- `GET /task/{task_id}`
- Query: `custom_task_ids`, `team_id` (required when `custom_task_ids=true`), `include_subtasks`, `include_markdown_description`, `custom_fields`.

#### Create Task 🔥

- `POST /list/{list_id}/task`
- Body required: `name` (string).
- Body optional:
  - `description` (string, plain text)
  - `markdown_content` (string, takes precedence over `description`)
  - `assignees` (array of integer user_ids)
  - `group_assignees` (array of strings)
  - `tags` (array of strings, must already exist on the Space)
  - `status` (string, must match a status in the List)
  - `priority` (1=urgent, 2=high, 3=normal, 4=low, or null)
  - `due_date` (int, Unix ms)
  - `due_date_time` (boolean — true means include time component)
  - `time_estimate` (int, milliseconds)
  - `start_date` (int, Unix ms), `start_date_time` (boolean)
  - `points` (number, sprint points)
  - `notify_all` (boolean)
  - `parent` (string, existing task_id to make this a subtask, must be in the same List)
  - `links_to` (string, task_id to create a linked dependency)
  - `check_required_custom_fields` (boolean, default false)
  - `custom_fields` (array of `{id, value}`)
  - `custom_item_id` (number, custom task type; `0` is standard)
- Response: full Task object including the assigned `id`.

Source: https://developer.clickup.com/reference/createtask

#### Update Task

- `PUT /task/{task_id}`
- Body: any subset of create fields. Plus:
  - `assignees: { "add": [int...], "rem": [int...] }` — note the diff shape for updates.
  - `group_assignees: { "add": [], "rem": [] }`
  - `watchers: { "add": [], "rem": [] }`
  - `archived` (boolean)
- Query: `custom_task_ids`, `team_id`.

#### Delete Task

- `DELETE /task/{task_id}` — returns 204.
- Query: `custom_task_ids`, `team_id`.

#### Bulk operations

ClickUp has no native bulk-create endpoint. Loop client-side. For bulk status updates use the v2 multi-task endpoints documented at https://developer.clickup.com/reference under "Bulk Tasks Update" (Business Plus+).

### 6. Task fields

#### Custom fields

- `GET /list/{list_id}/field` — list accessible custom fields for a List.
- `POST /task/{task_id}/field/{field_id}` — set value on a task. Body: `{ "value": <value> }` (shape depends on field type: number, string, dropdown id, etc).
- `DELETE /task/{task_id}/field/{field_id}` — clear value.

Source: https://developer.clickup.com/reference/setcustomfieldvalue

#### Tags

- `POST /task/{task_id}/tag/{tag_name}` — add tag to task. Tag must already exist on the Space.
- `DELETE /task/{task_id}/tag/{tag_name}` — remove tag.
- `GET /space/{space_id}/tag` — list tags. `POST /space/{space_id}/tag` to create.

#### Dependencies

- `POST /task/{task_id}/dependency` — body: `{ "depends_on": "<task_id>" }` or `{ "dependency_of": "<task_id>" }`.
- `DELETE /task/{task_id}/dependency?depends_on=<id>&dependency_of=<id>`.

#### Comments

- `GET /task/{task_id}/comment` — list. Query: `start` (timestamp), `start_id` for pagination.
- `POST /task/{task_id}/comment` — body required: `comment_text`, `notify_all` (boolean). Optional: `assignee` (user_id), `group_assignee`.

Source: https://developer.clickup.com/reference/createtaskcomment

#### Attachments

- `POST /task/{task_id}/attachment`
- Multipart form upload. Field name: `attachment`.
- Optional query: `custom_task_ids`, `team_id`.

### 7. Time tracking

#### Get time entries in a date range

- `GET /team/{team_id}/time_entries`
- Query: `start_date`, `end_date` (Unix ms), `assignee` (comma-separated user_ids — admin only for others), `space_id`, `folder_id`, `list_id`, `task_id`, `include_task_tags`, `include_location_names`, `is_billable`.

#### Start a timer

- `POST /team/{team_id}/time_entries/start`
- Body: `tid` (task_id), `description`, `tags`, `billable`.

#### Stop the timer

- `POST /team/{team_id}/time_entries/stop`

#### Create a manual time entry

- `POST /team/{team_id}/time_entries`
- Body: `start` (Unix ms), `duration` (ms), `tid`, `description`, `tags`, `billable`.

Source: https://developer.clickup.com/reference/gettimeentrieswithinadaterange

### 8. Webhooks 🔥 (for AIOS reactivity)

#### Create Webhook

- `POST /team/{team_id}/webhook`
- Body required: `endpoint` (string, your HTTPS URL), `events` (array of event names or `["*"]` for all).
- Body optional (scope to one location): `space_id`, `folder_id`, `list_id`, `task_id`.
- Common events: `taskCreated`, `taskUpdated`, `taskDeleted`, `taskStatusUpdated`, `taskAssigneeUpdated`, `taskDueDateUpdated`, `taskTagUpdated`, `taskCommentPosted`, `listCreated`, `listUpdated`, `spaceCreated`. Full list: https://developer.clickup.com/docs/webhooks#task-webhooks.
- ClickUp signs payloads with HMAC SHA-256 using the secret returned at creation. Verify the `X-Signature` header.

#### Get Webhooks

- `GET /team/{team_id}/webhook` — returns webhooks created by the authorized user.

#### Update / Delete Webhook

- `PUT /webhook/{webhook_id}` — body: `endpoint`, `events`, `status` (active/inactive).
- `DELETE /webhook/{webhook_id}`.

Source: https://developer.clickup.com/reference/createwebhook

### 9. Goals (low priority)

- `GET /team/{team_id}/goal` — list goals. Query: `include_completed` (boolean).
- `GET /goal/{goal_id}` — single goal.
- `POST /team/{team_id}/goal` — body: `name`, `due_date`, `description`, `multiple_owners`, `owners` (array of user_ids), `color`.
- `PUT /goal/{goal_id}`, `DELETE /goal/{goal_id}`.

### 10. Users

#### Get Authorized User

- `GET /user`
- Returns `{ "user": { "id", "username", "email", "color", "profilePicture", "timezone" } }`. Useful to identify "me" for self-filtering.

## Common patterns / cookbook

### 1. Create a task from a meeting transcript 🔥

```bash
curl -X POST "https://api.clickup.com/api/v2/list/$LIST_ID/task" \
  -H "Authorization: $CLICKUP_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Follow up with Acme on pricing",
    "markdown_content": "## Context\nFrom 2026-05-31 sync with John...\n\n## Action\n- Email pricing v3\n- Schedule call next week",
    "assignees": [12345],
    "tags": ["meeting-followup"],
    "priority": 2,
    "due_date": 1717113600000,
    "due_date_time": false
  }'
```

Notes. `due_date` is Unix ms. `priority` 2 is high. Tags must pre-exist on the Space or the call silently drops them.

### 2. Find a list by name (resolve name to list_id)

Most endpoints want `list_id` not a name. There's no "search list by name" endpoint so walk the hierarchy.

```
GET /team                              → pick team_id
GET /team/{team_id}/space              → loop spaces
  GET /space/{space_id}/folderless_list → check name matches
  GET /space/{space_id}/folder         → loop folders
    GET /folder/{folder_id}/list       → check name matches
```

Cache the resolved id in your `.env` as `CLICKUP_DEFAULT_LIST_ID` after the first walk.

### 3. Bulk-create tasks with custom fields

No bulk endpoint. Loop client-side, throttle to your plan's rate limit.

```python
for action in actions:
  task = POST /list/{list_id}/task   # see body in recipe 1
  for field_id, value in action.custom_fields.items():
    POST /task/{task['id']}/field/{field_id}  body: {"value": value}
```

Two requests per task. Free plan caps you at ~50 tasks per minute. For larger batches request Business Plus or queue and sleep.

### 4. Webhook on task created

```bash
curl -X POST "https://api.clickup.com/api/v2/team/$TEAM_ID/webhook" \
  -H "Authorization: $CLICKUP_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "endpoint": "https://aios.thomas.dev/hooks/clickup",
    "events": ["taskCreated"],
    "list_id": 901234567
  }'
```

Response includes `id` and `secret`. Store the secret. Verify each incoming POST with HMAC SHA-256 using header `X-Signature`.

### 5. Monday-morning query: my open tasks due in next 7 days

```bash
NOW=$(date +%s)000
WEEK=$(( ($(date +%s) + 7*86400) ))000
ME=12345

curl "https://api.clickup.com/api/v2/team/$TEAM_ID/task?\
assignees[]=$ME&\
due_date_gt=$NOW&\
due_date_lt=$WEEK&\
include_closed=false&\
subtasks=true&\
order_by=due_date" \
  -H "Authorization: $CLICKUP_API_TOKEN"
```

Uses `Get Filtered Team Tasks` to span all spaces. `include_closed=false` is default but explicit. `subtasks=true` so action items nested under epics show up.

## Environment variables expected

The AIOS scaffold should expect:

```env
# required
CLICKUP_API_TOKEN=pk_xxxxxxxx

# recommended (resolve once, cache forever)
CLICKUP_TEAM_ID=1234567

# optional (for "drop into inbox" flow)
CLICKUP_DEFAULT_LIST_ID=901234567

# optional (your own user_id for self-filtering)
CLICKUP_USER_ID=12345
```

## Error responses

JSON shape on errors: `{ "err": "<message>", "ECODE": "<short_code>" }`.

| Status | Meaning |
| ------ | ------- |
| 400 | Bad request body or missing required field. Read `err`. |
| 401 | Missing or invalid token. Check `Authorization` header has no `Bearer ` prefix for personal tokens. |
| 403 | Token valid but lacks permission for that workspace/space/list. |
| 404 | Resource not found. Often a stale list_id or task_id. |
| 429 | Rate limited. Read `X-RateLimit-Reset`, sleep, retry. |
| 500 | Server error. Retry with exponential backoff. |

## Sources and last checked

- Developer portal: https://developer.clickup.com
- Authentication: https://developer.clickup.com/docs/authentication
- Rate limits: https://developer.clickup.com/docs/rate-limits
- Webhooks: https://developer.clickup.com/docs/webhooks
- API reference index: https://developer.clickup.com/reference
- Last checked: 2026-05-31. API version: v2.
