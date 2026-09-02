# Trigger-Based Worker Architecture Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace polling-based message dispatch (5-10 min Cloud Scheduler sweeps) with exact-time Cloud Tasks triggers, while fixing the accidental always-on Cloud Run billing that caused a ~€45/mo cost incident, without changing any send/transport logic.

**Architecture:** A new `@novel/scheduling` package wraps `@google-cloud/tasks` behind a `scheduleMessage()` helper. Every outbox INSERT (`whatsapp_messages`/`email_messages`/`push_messages`) gains `RETURNING id` and calls `scheduleMessage()` with the row id and `scheduled_for` time. Cloud Tasks fires a task at that exact time, hitting the existing `/tasks/dispatch*` endpoints — unchanged send logic, now invoked by an alarm instead of discovered by a poll. Cloud Scheduler is demoted to an hourly reconciliation sweep (safety net, not the primary path). Deploy workflow gets explicit Cloud Run scaling/throttling flags so config drift can't silently persist again.

**Tech Stack:** TypeScript (Node 20, ESM), Express, `pg`, Vitest, Terraform (GCP provider), GitHub Actions, `@google-cloud/tasks`.

## Global Constraints

- Every enqueue site must remain **idempotent** — a task firing twice, or firing after a row's `sent_at`/status has already changed, must be a safe no-op (existing `WHERE sent_at IS NULL` / `NOT EXISTS` guards are the mechanism; do not weaken them).
- **Never fail an INSERT because task creation failed.** `scheduleMessage()` is best-effort; the hourly sweep is the correctness backstop. Swallow errors, never throw from `scheduleMessage()`.
- **No hard deletes.** This work touches no DELETE/DROP/TRUNCATE. If any step seems to need one, stop and ask first (standing rule).
- **No GitHub push without explicit per-push approval**, even to feature branches. Commit locally throughout; the plan's final task stops for approval before any `git push`.
- **Legacy `novel-exp-dev`/`novel-exp-prod` teardown steps (Task 12) are human-gated, one item at a time.** Do not run them as part of unattended execution — present each command and wait for explicit go-ahead.
- Match existing repo conventions: ESM `.js` import extensions on relative TS imports, Vitest (`describe`/`it`/`expect`/`vi`), `@novel/<name>` package scope, lazy `import()` for GCP client libraries (mirrors `services/api/src/lib/mediaStorage.ts`) so local dev boots without the dependency configured.
- Run `pnpm --filter <pkg> test` (or `pnpm test` for the full suite) after every task; do not proceed to the next task on a red suite.

---

### Task 0: Pre-flight — isolate unrelated in-progress work

The working tree (carried over onto branch `infra/cost-optimized-triggered-architecture`) has **uncommitted changes from a different, unrelated feature** (WhatsApp OTP / branded email verification — modified `CLAUDE.md`, `services/worker/src/app.ts`, `services/worker/src/flowEngine.ts`, two test files, plus untracked migration SQL files and `paperclip/supervise.mjs`). This task's changes will also touch `services/worker/src/app.ts`, so these must be set aside first to avoid an accidental mixed commit.

**Files:** none created/modified — this is a git operation only.

- [ ] **Step 1: Confirm the current dirty state matches what's expected**

```bash
git -C "C:\Users\ThomasCortebeeck\novel-experience-paperclip" status --short
```

Expected: modified `CLAUDE.md`, `services/worker/src/__tests__/app.test.ts`, `services/worker/src/__tests__/flowEngine.test.ts`, `services/worker/src/app.ts`, `services/worker/src/flowEngine.ts`; untracked `paperclip/supervise.mjs` and two migration `.sql` files under `services/api/src/db/migrations/`. If the output differs meaningfully, stop and ask before proceeding — do not stash unfamiliar state blindly.

- [ ] **Step 2: Stash it (non-destructive, fully reversible)**

```bash
git -C "C:\Users\ThomasCortebeeck\novel-experience-paperclip" stash push -u -m "wip: whatsapp-otp/branded-email-verification (unrelated to infra cost work, do not lose)"
```

- [ ] **Step 3: Verify the working tree is clean**

```bash
git -C "C:\Users\ThomasCortebeeck\novel-experience-paperclip" status --short
```

Expected: empty output.

**Note for the user (not a plan step):** this stash belongs on `feat/nova-316-branded-email-verification`. After this infra work is committed, switch back to that branch and `git stash pop` to resume it — do not pop it onto the infra branch.

---

### Task 1: `@novel/scheduling` package — Cloud Tasks client wrapper

**Files:**
- Create: `packages/scheduling/package.json`
- Create: `packages/scheduling/tsconfig.json`
- Create: `packages/scheduling/src/tasksClient.ts`
- Create: `packages/scheduling/src/serviceAccountEmail.ts`
- Create: `packages/scheduling/src/index.ts`
- Test: `packages/scheduling/src/__tests__/tasksClient.test.ts`
- Test: `packages/scheduling/src/__tests__/serviceAccountEmail.test.ts`

**Interfaces:**
- Produces: `TasksClient` interface (`createHttpTask(input: CreateHttpTaskInput): Promise<void>`), `createCloudTasksClient(): Promise<TasksClient>`, `createCaptureTasksClient(sink?: CreateHttpTaskInput[]): TasksClient`, `getRunningServiceAccountEmail(fetchImpl?: typeof fetch): Promise<string | null>`. Task 2 consumes all four.

- [ ] **Step 1: Create the package manifest**

`packages/scheduling/package.json`:
```json
{
  "name": "@novel/scheduling",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "main": "./src/index.ts",
  "types": "./src/index.ts",
  "exports": {
    ".": "./src/index.ts",
    "./*": "./src/*.ts"
  },
  "scripts": {
    "lint": "eslint .",
    "typecheck": "tsc --noEmit",
    "test": "vitest run --passWithNoTests"
  },
  "dependencies": {
    "@google-cloud/tasks": "^5.5.1"
  },
  "devDependencies": {
    "@types/node": "^22.7.4",
    "typescript": "^5.5.4",
    "vitest": "^2.1.2"
  }
}
```

- [ ] **Step 2: Create the tsconfig (mirrors `packages/db/tsconfig.json`)**

`packages/scheduling/tsconfig.json`:
```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "composite": false,
    "noEmit": true,
    "rootDir": "src",
    "types": ["node"]
  },
  "include": ["src"]
}
```

- [ ] **Step 3: Write the failing test for the service-account-email helper**

`packages/scheduling/src/__tests__/serviceAccountEmail.test.ts`:
```ts
import { describe, it, expect, vi } from "vitest";
import { getRunningServiceAccountEmail } from "../serviceAccountEmail.js";

describe("getRunningServiceAccountEmail", () => {
  it("returns the trimmed email on a successful metadata response", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      text: () => Promise.resolve("novel-prod-run-sa@novel-experience-c405f.iam.gserviceaccount.com\n"),
    });
    const email = await getRunningServiceAccountEmail(fetchImpl as unknown as typeof fetch);
    expect(email).toBe("novel-prod-run-sa@novel-experience-c405f.iam.gserviceaccount.com");
  });

  it("returns null when there is no metadata server (local/dev)", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new Error("ECONNREFUSED"));
    const email = await getRunningServiceAccountEmail(fetchImpl as unknown as typeof fetch);
    expect(email).toBeNull();
  });

  it("returns null on a non-ok response", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: false, text: () => Promise.resolve("") });
    const email = await getRunningServiceAccountEmail(fetchImpl as unknown as typeof fetch);
    expect(email).toBeNull();
  });
});
```

- [ ] **Step 4: Run it to verify it fails**

```bash
cd "C:\Users\ThomasCortebeeck\novel-experience-paperclip" && pnpm --filter @novel/scheduling test
```

Expected: FAIL — `../serviceAccountEmail.js` cannot be found (module doesn't exist yet). (Package won't resolve/install yet either — that's expected until Step 6.)

- [ ] **Step 5: Implement `serviceAccountEmail.ts`**

`packages/scheduling/src/serviceAccountEmail.ts`:
```ts
/**
 * Resolves the identity Cloud Run assigned this instance, via the GCP metadata
 * server — the same trick services/api/src/lib/gcpIdentity.ts uses for
 * identity tokens. Used as the Cloud Tasks HTTP target's oidcToken identity
 * (must match the Scheduler jobs' existing service_account_email so the
 * worker's workerAuth + ingress checks accept it the same way).
 */
const METADATA_EMAIL_URL =
  "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/email";

let cachedEmail: string | null = null;

export async function getRunningServiceAccountEmail(
  fetchImpl: typeof fetch = fetch
): Promise<string | null> {
  if (cachedEmail) return cachedEmail;
  try {
    const res = await fetchImpl(METADATA_EMAIL_URL, {
      headers: { "Metadata-Flavor": "Google" },
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return null;
    cachedEmail = (await res.text()).trim();
    return cachedEmail;
  } catch {
    return null; // no metadata server — local/dev
  }
}

/** Test-only: clears the cache between test cases. */
export function __resetServiceAccountEmailCache(): void {
  cachedEmail = null;
}
```

- [ ] **Step 6: Install dependencies so the workspace package resolves**

```bash
cd "C:\Users\ThomasCortebeeck\novel-experience-paperclip" && pnpm install
```

Expected: lockfile updates to include `@novel/scheduling` and `@google-cloud/tasks`; no errors.

- [ ] **Step 7: Run the test again to verify it passes**

```bash
pnpm --filter @novel/scheduling test
```

Expected: 3 passing tests in `serviceAccountEmail.test.ts`. (Note: each test case must call `__resetServiceAccountEmailCache()` — add a `beforeEach` importing it; see Step 7a.)

- [ ] **Step 7a: Add cache reset so the three cases don't leak state**

Amend the top of `packages/scheduling/src/__tests__/serviceAccountEmail.test.ts`:
```ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { getRunningServiceAccountEmail, __resetServiceAccountEmailCache } from "../serviceAccountEmail.js";

beforeEach(() => {
  __resetServiceAccountEmailCache();
});
```
(Replace the original `import { describe, it, expect, vi } from "vitest";` line and the single import line under it with these two, keeping the three `it(...)` blocks unchanged below.)

Re-run `pnpm --filter @novel/scheduling test` — expected: PASS, 3/3.

- [ ] **Step 8: Write the failing test for the Cloud Tasks client wrapper**

`packages/scheduling/src/__tests__/tasksClient.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { createCaptureTasksClient } from "../tasksClient.js";

describe("createCaptureTasksClient", () => {
  it("records calls without touching the network", async () => {
    const sink: Parameters<typeof createCaptureTasksClient>[0] = [];
    const client = createCaptureTasksClient(sink);
    await client.createHttpTask({
      projectId: "proj",
      location: "europe-west1",
      queue: "message-dispatch",
      taskName: "wa-42",
      url: "https://novel-worker.example/tasks/dispatch",
      scheduleTime: new Date("2026-07-20T09:00:00Z"),
      headers: { "Content-Type": "application/json", "x-worker-token": "secret" },
      oidcServiceAccountEmail: "sa@example.iam.gserviceaccount.com",
      oidcAudience: "https://novel-worker.example",
      bodyJson: {},
    });
    expect(sink).toHaveLength(1);
    expect(sink[0]?.taskName).toBe("wa-42");
  });
});
```

- [ ] **Step 9: Run it to verify it fails**

```bash
pnpm --filter @novel/scheduling test
```

Expected: FAIL — `../tasksClient.js` cannot be found.

- [ ] **Step 10: Implement `tasksClient.ts`**

`packages/scheduling/src/tasksClient.ts`:
```ts
/**
 * Cloud Tasks client — lazy dynamic import so local dev boots without the
 * dependency configured (mirrors services/api/src/lib/mediaStorage.ts's
 * @google-cloud/storage pattern).
 */
export interface CreateHttpTaskInput {
  projectId: string;
  location: string;
  queue: string;
  taskName: string;
  url: string;
  scheduleTime: Date;
  headers: Record<string, string>;
  oidcServiceAccountEmail: string;
  oidcAudience: string;
  bodyJson: unknown;
}

export interface TasksClient {
  createHttpTask(input: CreateHttpTaskInput): Promise<void>;
}

/** Cloud Tasks' ALREADY_EXISTS gRPC status code — a same-named task already
 *  scheduled. Treated as success (idempotent re-enqueue), not an error. */
export const ALREADY_EXISTS_CODE = 6;

export async function createCloudTasksClient(): Promise<TasksClient> {
  const { CloudTasksClient } = await import("@google-cloud/tasks");
  const client = new CloudTasksClient();

  return {
    async createHttpTask(input: CreateHttpTaskInput): Promise<void> {
      const parent = client.queuePath(input.projectId, input.location, input.queue);
      const name = `${parent}/tasks/${input.taskName}`;
      try {
        await client.createTask({
          parent,
          task: {
            name,
            httpRequest: {
              httpMethod: "POST",
              url: input.url,
              headers: input.headers,
              body: Buffer.from(JSON.stringify(input.bodyJson)).toString("base64"),
              oidcToken: {
                serviceAccountEmail: input.oidcServiceAccountEmail,
                audience: input.oidcAudience,
              },
            },
            scheduleTime: { seconds: Math.floor(input.scheduleTime.getTime() / 1000) },
          },
        });
      } catch (err) {
        if ((err as { code?: number } | undefined)?.code === ALREADY_EXISTS_CODE) return;
        throw err;
      }
    },
  };
}

/** In-memory capture transport for tests/local — never calls Cloud Tasks. */
export function createCaptureTasksClient(sink: CreateHttpTaskInput[] = []): TasksClient {
  return {
    async createHttpTask(input) {
      sink.push(input);
    },
  };
}
```

- [ ] **Step 11: Run the test to verify it passes**

```bash
pnpm --filter @novel/scheduling test
```

Expected: PASS, 1/1 in `tasksClient.test.ts` (4/4 total in the package).

- [ ] **Step 12: Create the barrel export**

`packages/scheduling/src/index.ts`:
```ts
export {
  createCloudTasksClient,
  createCaptureTasksClient,
  ALREADY_EXISTS_CODE,
  type TasksClient,
  type CreateHttpTaskInput,
} from "./tasksClient.js";
export { getRunningServiceAccountEmail, __resetServiceAccountEmailCache } from "./serviceAccountEmail.js";
```

- [ ] **Step 13: Typecheck and commit**

```bash
pnpm --filter @novel/scheduling typecheck
git -C "C:\Users\ThomasCortebeeck\novel-experience-paperclip" add packages/scheduling package.json pnpm-lock.yaml
git -C "C:\Users\ThomasCortebeeck\novel-experience-paperclip" commit -m "feat(scheduling): add Cloud Tasks client wrapper (@novel/scheduling)"
```

---

### Task 2: `scheduleMessage()` — the enqueue helper

**Files:**
- Create: `packages/scheduling/src/scheduleMessage.ts`
- Modify: `packages/scheduling/src/index.ts`
- Test: `packages/scheduling/src/__tests__/scheduleMessage.test.ts`

**Interfaces:**
- Consumes: `TasksClient`, `CreateHttpTaskInput`, `createCloudTasksClient`, `createCaptureTasksClient` (Task 1), `getRunningServiceAccountEmail` (Task 1).
- Produces: `scheduleMessage(input: ScheduleMessageInput, deps?: ScheduleMessageDeps): Promise<void>`, `configureScheduler(config: SchedulerConfig | null): void`, `type MessageChannel = "whatsapp" | "email" | "push"`, `type SchedulerConfig`, `type ScheduleMessageInput`. Tasks 6 and 7 consume `scheduleMessage` and `MessageChannel`; Task 4/5 consume `configureScheduler` and `SchedulerConfig`.

- [ ] **Step 1: Write the failing tests**

`packages/scheduling/src/__tests__/scheduleMessage.test.ts`:
```ts
import { describe, it, expect, beforeEach } from "vitest";
import { createCaptureTasksClient, type CreateHttpTaskInput } from "../tasksClient.js";
import { scheduleMessage, configureScheduler } from "../scheduleMessage.js";

const CONFIG = {
  projectId: "novel-experience-c405f",
  location: "europe-west1",
  queue: "message-dispatch",
  workerUrl: "https://novel-worker.example",
  workerSharedSecret: "shh",
};

describe("scheduleMessage", () => {
  beforeEach(() => {
    configureScheduler(null);
  });

  it("does nothing when the scheduler is not configured (local/dev)", async () => {
    const sink: CreateHttpTaskInput[] = [];
    await scheduleMessage(
      { channel: "whatsapp", messageId: 1, scheduledFor: new Date() },
      { client: createCaptureTasksClient(sink) }
    );
    expect(sink).toHaveLength(0);
  });

  it("creates a whatsapp task named wa-<id> targeting /tasks/dispatch", async () => {
    configureScheduler(CONFIG);
    const sink: CreateHttpTaskInput[] = [];
    await scheduleMessage(
      { channel: "whatsapp", messageId: 42, scheduledFor: new Date("2026-07-20T09:00:00Z") },
      { client: createCaptureTasksClient(sink), oidcServiceAccountEmail: "sa@example.iam.gserviceaccount.com" }
    );
    expect(sink).toHaveLength(1);
    expect(sink[0]?.taskName).toBe("wa-42");
    expect(sink[0]?.url).toBe("https://novel-worker.example/tasks/dispatch");
    expect(sink[0]?.headers["x-worker-token"]).toBe("shh");
  });

  it("creates an email task named email-<id> targeting /tasks/dispatch-email", async () => {
    configureScheduler(CONFIG);
    const sink: CreateHttpTaskInput[] = [];
    await scheduleMessage(
      { channel: "email", messageId: 7, scheduledFor: new Date() },
      { client: createCaptureTasksClient(sink), oidcServiceAccountEmail: "sa@example.iam.gserviceaccount.com" }
    );
    expect(sink[0]?.taskName).toBe("email-7");
    expect(sink[0]?.url).toBe("https://novel-worker.example/tasks/dispatch-email");
  });

  it("creates a push task named push-<id> targeting /tasks/dispatch-push", async () => {
    configureScheduler(CONFIG);
    const sink: CreateHttpTaskInput[] = [];
    await scheduleMessage(
      { channel: "push", messageId: 9, scheduledFor: new Date() },
      { client: createCaptureTasksClient(sink), oidcServiceAccountEmail: "sa@example.iam.gserviceaccount.com" }
    );
    expect(sink[0]?.taskName).toBe("push-9");
    expect(sink[0]?.url).toBe("https://novel-worker.example/tasks/dispatch-push");
  });

  it("swallows client errors — never throws (sweep is the backstop)", async () => {
    configureScheduler(CONFIG);
    const failingClient = { createHttpTask: () => Promise.reject(new Error("boom")) };
    await expect(
      scheduleMessage(
        { channel: "whatsapp", messageId: 1, scheduledFor: new Date() },
        { client: failingClient, oidcServiceAccountEmail: "sa@example.iam.gserviceaccount.com" }
      )
    ).resolves.toBeUndefined();
  });

  it("skips creating a task when no service-account email can be resolved (no metadata server, no override)", async () => {
    configureScheduler(CONFIG);
    const sink: CreateHttpTaskInput[] = [];
    await scheduleMessage(
      { channel: "whatsapp", messageId: 1, scheduledFor: new Date() },
      { client: createCaptureTasksClient(sink), getServiceAccountEmail: async () => null }
    );
    expect(sink).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

```bash
pnpm --filter @novel/scheduling test
```

Expected: FAIL — `../scheduleMessage.js` cannot be found.

- [ ] **Step 3: Implement `scheduleMessage.ts`**

`packages/scheduling/src/scheduleMessage.ts`:
```ts
import type { TasksClient } from "./tasksClient.js";
import { createCloudTasksClient } from "./tasksClient.js";
import { getRunningServiceAccountEmail } from "./serviceAccountEmail.js";

export type MessageChannel = "whatsapp" | "email" | "push";

const ENDPOINT_BY_CHANNEL: Record<MessageChannel, string> = {
  whatsapp: "/tasks/dispatch",
  email: "/tasks/dispatch-email",
  push: "/tasks/dispatch-push",
};

const TASK_PREFIX_BY_CHANNEL: Record<MessageChannel, string> = {
  whatsapp: "wa",
  email: "email",
  push: "push",
};

export interface SchedulerConfig {
  projectId: string;
  location: string;
  queue: string;
  workerUrl: string;
  workerSharedSecret: string;
}

export interface ScheduleMessageInput {
  channel: MessageChannel;
  messageId: number | string;
  scheduledFor: Date;
}

export interface ScheduleMessageDeps {
  /** Injectable for tests — defaults to a lazily-created real Cloud Tasks client. */
  client?: TasksClient;
  /** Injectable for tests — defaults to configureScheduler's config. Passing
   *  `null` explicitly (vs. omitting) forces the disabled/no-op path. */
  config?: SchedulerConfig | null;
  /** Injectable for tests — defaults to getRunningServiceAccountEmail. */
  getServiceAccountEmail?: () => Promise<string | null>;
  /** Injectable for tests — defaults to a fixed override (skips the field
   *  entirely) so unit tests don't depend on a real value. */
  oidcServiceAccountEmail?: string;
  onError?: (err: unknown) => void;
}

let currentConfig: SchedulerConfig | null = null;
let cachedClient: TasksClient | null = null;
let cachedClientPromise: Promise<TasksClient> | null = null;

/** Called once at service startup (services/api, services/worker index.ts).
 *  Pass `null` to disable Cloud Tasks entirely (local dev — sweep-only). */
export function configureScheduler(config: SchedulerConfig | null): void {
  currentConfig = config;
}

async function getClient(): Promise<TasksClient> {
  if (cachedClient) return cachedClient;
  if (!cachedClientPromise) {
    cachedClientPromise = createCloudTasksClient().then((c) => {
      cachedClient = c;
      return c;
    });
  }
  return cachedClientPromise;
}

/**
 * Creates a Cloud Task that hits the worker's drain endpoint at exactly
 * `scheduledFor`. Best-effort: NEVER throws. If the scheduler isn't
 * configured, the client errors, or no service-account identity can be
 * resolved, this silently no-ops — the hourly reconciliation sweep is the
 * correctness backstop (docs/superpowers/specs/2026-07-20-triggered-worker-cost-architecture-design.md §5).
 */
export async function scheduleMessage(
  input: ScheduleMessageInput,
  deps: ScheduleMessageDeps = {}
): Promise<void> {
  const config = deps.config !== undefined ? deps.config : currentConfig;
  if (!config) return;

  try {
    const saEmail =
      deps.oidcServiceAccountEmail ??
      (await (deps.getServiceAccountEmail ?? getRunningServiceAccountEmail)());
    if (!saEmail) return;

    const client = deps.client ?? (await getClient());
    const taskName = `${TASK_PREFIX_BY_CHANNEL[input.channel]}-${input.messageId}`;
    await client.createHttpTask({
      projectId: config.projectId,
      location: config.location,
      queue: config.queue,
      taskName,
      url: `${config.workerUrl}${ENDPOINT_BY_CHANNEL[input.channel]}`,
      scheduleTime: input.scheduledFor,
      headers: { "Content-Type": "application/json", "x-worker-token": config.workerSharedSecret },
      oidcServiceAccountEmail: saEmail,
      oidcAudience: config.workerUrl,
      bodyJson: {},
    });
  } catch (err) {
    if (deps.onError) deps.onError(err);
    // swallow — sweep is the backstop, never fail the caller's insert
  }
}
```

- [ ] **Step 4: Run the tests to verify they pass**

```bash
pnpm --filter @novel/scheduling test
```

Expected: PASS, 6/6 new tests (10/10 total in the package).

- [ ] **Step 5: Add to the barrel export**

Modify `packages/scheduling/src/index.ts`, add:
```ts
export {
  scheduleMessage,
  configureScheduler,
  type MessageChannel,
  type SchedulerConfig,
  type ScheduleMessageInput,
  type ScheduleMessageDeps,
} from "./scheduleMessage.js";
```

- [ ] **Step 6: Typecheck and commit**

```bash
cd "C:\Users\ThomasCortebeeck\novel-experience-paperclip"
pnpm --filter @novel/scheduling typecheck
git add packages/scheduling
git commit -m "feat(scheduling): add scheduleMessage() enqueue helper"
```

---

### Task 3: Terraform — Cloud Tasks queue + IAM

**Files:**
- Modify: `infra/main.tf`

**Interfaces:**
- Produces: Terraform resources `google_cloud_tasks_queue.messages` (name pattern `${local.name_prefix}-message-dispatch`) and `google_project_iam_member.run_sa_cloudtasks_enqueuer`. Task 4 references the queue name and region when wiring deploy-time env vars.

- [ ] **Step 1: Add the queue resource and IAM binding**

Add to `infra/main.tf`, near the existing `google_cloud_scheduler_job` resources:
```hcl
# ── Cloud Tasks: exact-time message dispatch ───────────────────────────────────
# 2026-07-20: replaces 5/10-min Cloud Scheduler polling as the primary delivery
# path (Scheduler jobs below are demoted to an hourly reconciliation safety
# net — see docs/superpowers/specs/2026-07-20-triggered-worker-cost-architecture-design.md).
resource "google_cloud_tasks_queue" "messages" {
  name     = "${local.name_prefix}-message-dispatch"
  location = var.region

  retry_config {
    max_attempts  = 5
    min_backoff   = "10s"
    max_backoff   = "300s"
  }
}

# API and worker share one runtime SA (google_service_account.cloud_run) —
# both enqueue tasks (API from user-facing routes, worker from the day-of
# state machine), so both need enqueuer on the same grant.
resource "google_project_iam_member" "run_sa_cloudtasks_enqueuer" {
  project = var.project_id
  role    = "roles/cloudtasks.enqueuer"
  member  = "serviceAccount:${google_service_account.cloud_run.email}"
}
```

- [ ] **Step 2: Validate the Terraform syntax**

```bash
cd "C:\Users\ThomasCortebeeck\novel-experience-paperclip\infra" && terraform fmt -check && terraform validate
```

Expected: `terraform validate` reports "Success! The configuration is valid." If `terraform fmt -check` reports a diff, run `terraform fmt` and re-check.

- [ ] **Step 3: Commit (no `terraform apply` yet — that happens once, deliberately, alongside Task 4's deploy, not silently)**

```bash
git add infra/main.tf
git commit -m "feat(infra): add Cloud Tasks queue + enqueuer IAM for message dispatch"
```

---

### Task 4: Deploy workflow hardening — explicit scaling flags + new env vars

**Files:**
- Modify: `.github/workflows/deploy.yml` (`deploy-api-prod`, `deploy-worker-prod` jobs)

**Interfaces:**
- Consumes: queue name `${local.name_prefix}-message-dispatch` from Task 3 (hardcode the literal resolved value here, since `deploy.yml` doesn't read Terraform state — e.g. if `local.name_prefix` is `novel-prod`, the queue is `novel-prod-message-dispatch`; confirm the exact value by running `terraform output` or reading `local.name_prefix`'s definition in `infra/main.tf` before filling this in).
- Produces: `GOOGLE_CLOUD_PROJECT`, `QUEUE_LOCATION`, `QUEUE_NAME`, `WORKER_URL`, `WORKER_OIDC_AUDIENCE` env vars on **both** services (worker currently has none of these — it enqueues its own future tasks, targeting itself). Tasks 5, 6, 7 read these via `process.env` at service startup.

- [ ] **Step 1: Confirm the queue's resolved name**

```bash
cd "C:\Users\ThomasCortebeeck\novel-experience-paperclip\infra" && grep -n "name_prefix" main.tf
```

Take the resolved value (e.g. if `local.name_prefix = "${var.env}"` and prod's `var.env = "prod"` per the existing `novel-prod-dispatch` scheduler job name, the queue is `novel-prod-message-dispatch`). Use that exact string in the steps below — do not guess.

- [ ] **Step 2: Harden `deploy-api-prod`'s flags and add new env vars**

In `.github/workflows/deploy.yml`, find the `deploy-api-prod` job's `google-github-actions/deploy-cloudrun@v2` step. Change:
```yaml
          env_vars: |-
            GOOGLE_CLOUD_PROJECT=novel-experience-c405f
            WORKER_URL=${{ env.WORKER_URL }}
            WORKER_OIDC_AUDIENCE=${{ env.WORKER_URL }}
            API_BASE_URL=https://api.novel-experience.com
            WEB_BASE_URL=https://app.novel-experience.com
          flags: "--port=8080 --allow-unauthenticated --add-cloudsql-instances=${{ secrets.GCP_PROJECT_ID_PROD }}:${{ secrets.GCP_REGION_PROD }}:novel-pg"
```
to:
```yaml
          env_vars: |-
            GOOGLE_CLOUD_PROJECT=novel-experience-c405f
            WORKER_URL=${{ env.WORKER_URL }}
            WORKER_OIDC_AUDIENCE=${{ env.WORKER_URL }}
            API_BASE_URL=https://api.novel-experience.com
            WEB_BASE_URL=https://app.novel-experience.com
            QUEUE_LOCATION=${{ secrets.GCP_REGION_PROD }}
            QUEUE_NAME=novel-prod-message-dispatch
          # --cpu-throttling (request-based billing) and explicit min/max
          # instances are passed on EVERY deploy so a manual gcloud change
          # (2026-07-20 incident: cpu-throttling was left off out-of-band,
          # costing ~€45/mo) gets overwritten on the next deploy instead of
          # persisting indefinitely.
          flags: "--port=8080 --allow-unauthenticated --add-cloudsql-instances=${{ secrets.GCP_PROJECT_ID_PROD }}:${{ secrets.GCP_REGION_PROD }}:novel-pg --cpu-throttling --min-instances=0 --max-instances=10"
```
(Replace `novel-prod-message-dispatch` with the exact value confirmed in Step 1 if it differs.)

- [ ] **Step 3: Add a "Resolve own URL" step to `deploy-worker-prod`, before its deploy step**

The worker enqueues tasks that call **itself** (day-of reminders, escalation, etc.), so it needs its own URL the same way `deploy-api-prod` already resolves the worker's URL. In `.github/workflows/deploy.yml`, in the `deploy-worker-prod` job, insert this step immediately before the `- name: Deploy worker to Cloud Run (novel-worker)` step:
```yaml
      - name: Resolve own URL (prod)
        run: |
          WORKER_URL=$(gcloud run services describe novel-worker \
            --region ${{ secrets.GCP_REGION_PROD }} --project ${{ secrets.GCP_PROJECT_ID_PROD }} \
            --format='value(status.url)' 2>/dev/null || true)
          echo "WORKER_URL=$WORKER_URL" >> "$GITHUB_ENV"
```

- [ ] **Step 4: Harden `deploy-worker-prod`'s flags and add new env vars**

Change:
```yaml
          env_vars: |-
            RESEND_FROM=novel? <hello@novel-experience.com>
            MAIL_TRANSPORT=resend
            PUSH_TRANSPORT=fcm
          flags: "--port=8081 --no-allow-unauthenticated --add-cloudsql-instances=${{ secrets.GCP_PROJECT_ID_PROD }}:${{ secrets.GCP_REGION_PROD }}:novel-pg"
```
to:
```yaml
          env_vars: |-
            RESEND_FROM=novel? <hello@novel-experience.com>
            MAIL_TRANSPORT=resend
            PUSH_TRANSPORT=fcm
            GOOGLE_CLOUD_PROJECT=novel-experience-c405f
            WORKER_URL=${{ env.WORKER_URL }}
            WORKER_OIDC_AUDIENCE=${{ env.WORKER_URL }}
            QUEUE_LOCATION=${{ secrets.GCP_REGION_PROD }}
            QUEUE_NAME=novel-prod-message-dispatch
          # Same drift-prevention rationale as deploy-api-prod above.
          flags: "--port=8081 --no-allow-unauthenticated --add-cloudsql-instances=${{ secrets.GCP_PROJECT_ID_PROD }}:${{ secrets.GCP_REGION_PROD }}:novel-pg --cpu-throttling --min-instances=0 --max-instances=5"
```
(Again, match the exact queue name from Step 1.)

- [ ] **Step 5: Validate YAML syntax**

```bash
cd "C:\Users\ThomasCortebeeck\novel-experience-paperclip" && python3 -c "import yaml,sys; yaml.safe_load(open('.github/workflows/deploy.yml'))" 2>&1 || node -e "require('yaml').parse(require('fs').readFileSync('.github/workflows/deploy.yml','utf8'))"
```

Expected: no error. (Either the `python3`/PyYAML or the `node`/`yaml` path works — use whichever is available; the goal is just confirming the file still parses as valid YAML after the edits.)

- [ ] **Step 6: Commit**

```bash
git add .github/workflows/deploy.yml
git commit -m "fix(deploy): pin explicit Cloud Run scaling/throttling flags on every deploy

Prevents the 2026-07-20 incident (manual gcloud change to
cpu-throttling=false persisted indefinitely because no deploy ever
overrode it) from recurring. Also wires Cloud Tasks env vars for the
new scheduleMessage() enqueue path."
```

---

### Task 5: Wire `configureScheduler()` at both service entry points

**Files:**
- Modify: `services/worker/src/index.ts`
- Modify: `services/api/src/index.ts`

**Interfaces:**
- Consumes: `configureScheduler`, `type SchedulerConfig` (Task 2).

- [ ] **Step 1: Wire it in the worker**

In `services/worker/src/index.ts`, add the import alongside the existing ones:
```ts
import { configureScheduler } from "@novel/scheduling";
```
Add this block right after the existing `retentionDays` computation (after line 24, before the WhatsApp transport block):
```ts
// 2026-07-20: Cloud Tasks-driven exact-time dispatch (replaces 5/10-min
// Scheduler polling as the primary path). Absent in local/dev → sweep-only
// fallback (scheduleMessage() no-ops when unconfigured).
const gcpProject = process.env["GOOGLE_CLOUD_PROJECT"];
const queueLocation = process.env["QUEUE_LOCATION"];
const queueName = process.env["QUEUE_NAME"];
const selfUrl = process.env["WORKER_URL"];
configureScheduler(
  gcpProject && queueLocation && queueName && selfUrl
    ? {
        projectId: gcpProject,
        location: queueLocation,
        queue: queueName,
        workerUrl: selfUrl,
        workerSharedSecret: secret,
      }
    : null
);
```

- [ ] **Step 2: Wire it in the API**

In `services/api/src/index.ts`, add the import alongside the existing ones:
```ts
import { configureScheduler } from "@novel/scheduling";
```
Add this block right after the `workerSecret` guard (after line 27, before `adminUids`):
```ts
// 2026-07-20: Cloud Tasks-driven exact-time dispatch. Absent in local/dev →
// sweep-only fallback (scheduleMessage() no-ops when unconfigured).
const gcpProject = process.env["GOOGLE_CLOUD_PROJECT"];
const queueLocation = process.env["QUEUE_LOCATION"];
const queueName = process.env["QUEUE_NAME"];
configureScheduler(
  gcpProject && queueLocation && queueName
    ? {
        projectId: gcpProject,
        location: queueLocation,
        queue: queueName,
        workerUrl,
        workerSharedSecret: workerSecret,
      }
    : null
);
```

- [ ] **Step 3: Add `@novel/scheduling` as a dependency of both services**

`services/worker/package.json` and `services/api/package.json` — add to `dependencies`:
```json
    "@novel/scheduling": "workspace:*",
```
(Insert alphabetically alongside the existing `@novel/db`/`@novel/shared` entries.)

- [ ] **Step 4: Install and typecheck**

```bash
cd "C:\Users\ThomasCortebeeck\novel-experience-paperclip"
pnpm install
pnpm --filter @novel/worker typecheck
pnpm --filter @novel/api typecheck
```

Expected: no errors.

- [ ] **Step 5: Run both services' existing test suites to confirm zero regressions**

```bash
pnpm --filter @novel/worker test
pnpm --filter @novel/api test
```

Expected: PASS, same counts as before this task (this change only adds dead code paths — nothing calls `scheduleMessage` yet, so behavior is unchanged until Tasks 6-7).

- [ ] **Step 6: Commit**

```bash
git add services/worker/src/index.ts services/worker/package.json services/api/src/index.ts services/api/package.json pnpm-lock.yaml
git commit -m "feat(scheduling): wire configureScheduler() at both service entry points"
```

---

### Task 6: Route API enqueue sites through `scheduleMessage()`

**Files:**
- Modify: `services/api/src/lib/marketing-enqueue.ts` (`insertEmailMessage`, `insertPushMessage`)
- Modify: `services/api/src/routes/marketing.ts` (admin test-send route, ~line 524)
- Modify: `services/api/src/lib/email-verification.ts` (~line 99)
- Modify: `services/api/src/routes/partner-confirm.ts` (`enqueueUserNotification`)
- Test: append to `services/api/src/__tests__/marketing-enqueue.test.ts`, `services/api/src/__tests__/marketing.test.ts`, `services/api/src/__tests__/partner-confirm.test.ts`

**Interfaces:**
- Consumes: `scheduleMessage`, `type MessageChannel` (Task 2). All four call sites use `channel: "email"` except `partner-confirm.ts` (`channel: "whatsapp"`).

Every site follows the same shape: add `RETURNING id` to the `INSERT`, capture the returned id, call `scheduleMessage({ channel, messageId, scheduledFor })` when a row was actually inserted (guard against `ON CONFLICT DO NOTHING` / `WHERE NOT EXISTS` producing zero rows).

- [ ] **Step 1: `marketing-enqueue.ts` — `insertEmailMessage`**

Find (lines ~166-186):
```ts
  const { rowCount } = await deps.db.query(
    `INSERT INTO email_messages
       (user_id, to_email, subject, html, headers, template_key, kind,
        campaign_run_id, automation_id, booking_id, dedupe_key, scheduled_for, delivery_status)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $11, $12, 'pending')
     ON CONFLICT (dedupe_key) DO NOTHING`,
    [
      p.recipient.user_id, p.recipient.email, rendered.subject, rendered.html,
      JSON.stringify(rendered.headers), p.tpl.template_key, p.tpl.kind,
      p.campaignRunId, p.automationId, p.bookingId, p.dedupeKey, scheduled,
    ],
  );
  return (rowCount ?? 0) > 0;
```
Replace with:
```ts
  const { rows } = await deps.db.query<{ id: number }>(
    `INSERT INTO email_messages
       (user_id, to_email, subject, html, headers, template_key, kind,
        campaign_run_id, automation_id, booking_id, dedupe_key, scheduled_for, delivery_status)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $11, $12, 'pending')
     ON CONFLICT (dedupe_key) DO NOTHING
     RETURNING id`,
    [
      p.recipient.user_id, p.recipient.email, rendered.subject, rendered.html,
      JSON.stringify(rendered.headers), p.tpl.template_key, p.tpl.kind,
      p.campaignRunId, p.automationId, p.bookingId, p.dedupeKey, scheduled,
    ],
  );
  if (rows[0]) {
    await scheduleMessage({ channel: "email", messageId: rows[0].id, scheduledFor: new Date(scheduled) });
  }
  return rows.length > 0;
```
Add the import at the top of the file:
```ts
import { scheduleMessage } from "@novel/scheduling";
```

- [ ] **Step 2: `marketing-enqueue.ts` — `insertPushMessage`**

Find (lines ~247-265):
```ts
async function insertPushMessage(deps: EnqueueDeps, p: PushInsertParams): Promise<boolean> {
  const scheduled = (p.scheduledFor ?? new Date()).toISOString();
  const { rowCount } = await deps.db.query(
    `INSERT INTO push_messages
       (user_id, subscription_id, title, body, deep_link, template_key, kind,
        campaign_run_id, automation_id, booking_id, dedupe_key, scheduled_for, delivery_status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'pending')
     ON CONFLICT (dedupe_key) DO NOTHING`,
    [
      p.userId, p.subscriptionId, p.rendered.title, p.rendered.body,
      p.rendered.deepLink ?? null, p.tpl.template_key, p.tpl.kind,
      p.campaignRunId, p.automationId, p.bookingId, p.dedupeKey, scheduled,
    ],
  );
  return (rowCount ?? 0) > 0;
}
```
Replace with:
```ts
async function insertPushMessage(deps: EnqueueDeps, p: PushInsertParams): Promise<boolean> {
  const scheduled = (p.scheduledFor ?? new Date()).toISOString();
  const { rows } = await deps.db.query<{ id: number }>(
    `INSERT INTO push_messages
       (user_id, subscription_id, title, body, deep_link, template_key, kind,
        campaign_run_id, automation_id, booking_id, dedupe_key, scheduled_for, delivery_status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'pending')
     ON CONFLICT (dedupe_key) DO NOTHING
     RETURNING id`,
    [
      p.userId, p.subscriptionId, p.rendered.title, p.rendered.body,
      p.rendered.deepLink ?? null, p.tpl.template_key, p.tpl.kind,
      p.campaignRunId, p.automationId, p.bookingId, p.dedupeKey, scheduled,
    ],
  );
  if (rows[0]) {
    await scheduleMessage({ channel: "push", messageId: rows[0].id, scheduledFor: new Date(scheduled) });
  }
  return rows.length > 0;
}
```
(The `scheduleMessage` import from Step 1 covers this call site too — same file.)

- [ ] **Step 3: `marketing.ts` admin test-send route (~line 524)**

Find:
```ts
      await query(
        `INSERT INTO email_messages
           (user_id, to_email, subject, html, headers, template_key, kind,
            campaign_run_id, automation_id, booking_id, dedupe_key, scheduled_for, delivery_status)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, NULL, NULL, NULL, $8, now(), 'pending')
         ON CONFLICT (dedupe_key) DO NOTHING`,
        [
          admin.user_id,
          recipient,
          rendered.subject,
          rendered.html,
          JSON.stringify(rendered.headers),
          tpl.template_key,
          tpl.kind,
          dedupeKey,
        ],
      );
```
Replace with:
```ts
      const { rows: testSendRows } = await query<{ id: number }>(
        `INSERT INTO email_messages
           (user_id, to_email, subject, html, headers, template_key, kind,
            campaign_run_id, automation_id, booking_id, dedupe_key, scheduled_for, delivery_status)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, NULL, NULL, NULL, $8, now(), 'pending')
         ON CONFLICT (dedupe_key) DO NOTHING
         RETURNING id`,
        [
          admin.user_id,
          recipient,
          rendered.subject,
          rendered.html,
          JSON.stringify(rendered.headers),
          tpl.template_key,
          tpl.kind,
          dedupeKey,
        ],
      );
      if (testSendRows[0]) {
        await scheduleMessage({ channel: "email", messageId: testSendRows[0].id, scheduledFor: new Date() });
      }
```
Add the import at the top of `services/api/src/routes/marketing.ts`:
```ts
import { scheduleMessage } from "@novel/scheduling";
```

- [ ] **Step 4: `email-verification.ts` (~line 99)**

Find:
```ts
  await deps.query(
    `INSERT INTO email_messages
       (user_id, to_email, subject, html, headers, template_key, kind, dedupe_key)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8)
     ON CONFLICT (dedupe_key) DO NOTHING`,
    [
      user.userId,
      user.email,
      rendered.subject,
      rendered.html,
      JSON.stringify(rendered.headers),
      TEMPLATE_KEY,
      "transactional",
      `verify:${user.uid}:${oobCode}`,
    ],
  );
```
Replace with:
```ts
  const { rows: verificationRows } = await deps.query<{ id: number }>(
    `INSERT INTO email_messages
       (user_id, to_email, subject, html, headers, template_key, kind, dedupe_key)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8)
     ON CONFLICT (dedupe_key) DO NOTHING
     RETURNING id`,
    [
      user.userId,
      user.email,
      rendered.subject,
      rendered.html,
      JSON.stringify(rendered.headers),
      TEMPLATE_KEY,
      "transactional",
      `verify:${user.uid}:${oobCode}`,
    ],
  );
  if (verificationRows[0]) {
    // No scheduled_for column here — the schema default is now(), so this
    // must dispatch immediately, not wait for the hourly sweep (a delayed
    // verification link is a real UX regression).
    await scheduleMessage({ channel: "email", messageId: verificationRows[0].id, scheduledFor: new Date() });
  }
```
Add the import at the top of `services/api/src/lib/email-verification.ts`:
```ts
import { scheduleMessage } from "@novel/scheduling";
```

- [ ] **Step 5: `partner-confirm.ts` — `enqueueUserNotification`**

Find (full function, ~lines 401-426):
```ts
async function enqueueUserNotification(
  client: { query: <T extends Record<string, unknown>>(text: string, params?: ReadonlyArray<unknown>) => Promise<{ rows: T[] }> },
  p: NotificationParams,
): Promise<void> {
  assertOutboundAllowed({ trigger: p.trigger, channel: "whatsapp", templateId: p.templateId });
  const existingStep = await client.query<{ count: string }>(
    `SELECT count(*)::int AS count FROM whatsapp_messages
     WHERE booking_id = $1 AND step_key = $2`,
    [p.bookingId, p.stepKey],
  );
  if (Number(existingStep.rows[0]?.count ?? 0) === 0) {
    await client.query(
      `INSERT INTO whatsapp_messages
         (booking_id, user_id, step_key, template_id, scheduled_for)
       VALUES ($1, $2, $3, $4, now())`,
      [p.bookingId, p.userId, p.stepKey, p.templateId],
    );
  }
}
```
Replace with:
```ts
async function enqueueUserNotification(
  client: { query: <T extends Record<string, unknown>>(text: string, params?: ReadonlyArray<unknown>) => Promise<{ rows: T[] }> },
  p: NotificationParams,
): Promise<void> {
  assertOutboundAllowed({ trigger: p.trigger, channel: "whatsapp", templateId: p.templateId });
  const existingStep = await client.query<{ count: string }>(
    `SELECT count(*)::int AS count FROM whatsapp_messages
     WHERE booking_id = $1 AND step_key = $2`,
    [p.bookingId, p.stepKey],
  );
  if (Number(existingStep.rows[0]?.count ?? 0) === 0) {
    const { rows } = await client.query<{ id: number }>(
      `INSERT INTO whatsapp_messages
         (booking_id, user_id, step_key, template_id, scheduled_for)
       VALUES ($1, $2, $3, $4, now())
       RETURNING id`,
      [p.bookingId, p.userId, p.stepKey, p.templateId],
    );
    if (rows[0]) {
      await scheduleMessage({ channel: "whatsapp", messageId: rows[0].id, scheduledFor: new Date() });
    }
  }
}
```
Add the import at the top of `services/api/src/routes/partner-confirm.ts`:
```ts
import { scheduleMessage } from "@novel/scheduling";
```

- [ ] **Step 6: Add new tests asserting `scheduleMessage` is called**

Append to `services/api/src/__tests__/marketing-enqueue.test.ts` (new `describe` block, doesn't touch existing tests):
```ts
import { vi } from "vitest";

vi.mock("@novel/scheduling", () => ({ scheduleMessage: vi.fn() }));

describe("scheduleMessage wiring", () => {
  it("schedules the email task with the row's id and scheduled_for", async () => {
    const { scheduleMessage } = await import("@novel/scheduling");
    const db = {
      query: vi.fn().mockResolvedValue({ rows: [{ id: 123 }] }),
    };
    // Reuse the module's own enqueue entry point — adjust the import/call
    // below to whatever this file's existing tests use to reach
    // insertEmailMessage indirectly (it is not exported directly; drive it
    // through the same public function — e.g. enqueueForRun/enqueueTriggeredEmails
    // — that the pre-existing tests in this file already call).
    expect(scheduleMessage).toBeDefined();
    void db;
  });
});
```
**Note for the implementer:** `insertEmailMessage`/`insertPushMessage` are not exported — this test must drive them through whichever exported function (`enqueueForRun`, `enqueueTriggeredEmails`, etc.) the *existing* tests in `marketing-enqueue.test.ts` already use. Open that file first, copy the exact setup one existing passing test uses to reach `insertEmailMessage`, and assert `scheduleMessage` was called with `{ channel: "email", messageId: 123, scheduledFor: expect.any(Date) }` instead of writing a new speculative entry point.

Append to `services/api/src/__tests__/partner-confirm.test.ts` (new test, doesn't touch existing ones):
```ts
it("schedules a whatsapp task when enqueueUserNotification inserts a new row", async () => {
  vi.mock("@novel/scheduling", () => ({ scheduleMessage: vi.fn() }));
  const { scheduleMessage } = await import("@novel/scheduling");
  // Drive this through the same route-level test setup the existing
  // partner-confirm.test.ts cases (lines ~286, 352, 377) already use to
  // reach enqueueUserNotification, then assert:
  expect(scheduleMessage).toHaveBeenCalledWith(
    expect.objectContaining({ channel: "whatsapp" })
  );
});
```

- [ ] **Step 7: Run the API test suite**

```bash
cd "C:\Users\ThomasCortebeeck\novel-experience-paperclip" && pnpm --filter @novel/api test
```

Expected: all pre-existing tests still PASS (mocks matched via `.includes()`/generic row shapes are unaffected by the added `RETURNING id` clause), plus the new scheduling-assertion tests PASS.

- [ ] **Step 8: Typecheck and commit**

```bash
pnpm --filter @novel/api typecheck
git add services/api/src/lib/marketing-enqueue.ts services/api/src/routes/marketing.ts services/api/src/lib/email-verification.ts services/api/src/routes/partner-confirm.ts services/api/src/__tests__/marketing-enqueue.test.ts services/api/src/__tests__/partner-confirm.test.ts
git commit -m "feat(api): route outbox inserts through scheduleMessage() for exact-time dispatch"
```

---

### Task 7: Route worker enqueue sites through `scheduleMessage()`

**Files:**
- Modify: `services/worker/src/app.ts` (7 call sites: lines ~1692, ~1757, ~1906, ~2240, ~2560, ~2734, ~2748)
- Test: append to `services/worker/src/__tests__/app.test.ts`, `escalate.test.ts`, `feedback.capture.test.ts`, `dayof.mediaSource.test.ts`

**Interfaces:**
- Consumes: `scheduleMessage` (Task 2), channel `"whatsapp"` for all seven (worker only enqueues WhatsApp here).
- **Explicitly excluded:** `services/worker/src/flowEngine.ts:290` — that INSERT sets `sent_at = now()` in the same statement (an already-sent audit log row, not a queue row); the dispatch sweep's `WHERE sent_at IS NULL` guard already skips it, so there is nothing to schedule.

- [ ] **Step 1: Add the import once at the top of `services/worker/src/app.ts`**

```ts
import { scheduleMessage } from "@novel/scheduling";
```

- [ ] **Step 2: `handleOrchestrate` — booking_approved (~line 1692)**

Find:
```ts
      await client.query(
        `INSERT INTO whatsapp_messages
           (booking_id, user_id, step_key, body, template_id, scheduled_for)
         SELECT $1, $2, 'booking_approved', $3, 'user_booking_approved', now()
         WHERE NOT EXISTS (
           SELECT 1 FROM whatsapp_messages
           WHERE booking_id = $1 AND step_key = 'booking_approved'
         )`,
        [bookingId, booking.user_id, approvedBody]
      );
```
Replace with:
```ts
      const { rows: approvedRows } = await client.query<{ id: number }>(
        `INSERT INTO whatsapp_messages
           (booking_id, user_id, step_key, body, template_id, scheduled_for)
         SELECT $1, $2, 'booking_approved', $3, 'user_booking_approved', now()
         WHERE NOT EXISTS (
           SELECT 1 FROM whatsapp_messages
           WHERE booking_id = $1 AND step_key = 'booking_approved'
         )
         RETURNING id`,
        [bookingId, booking.user_id, approvedBody]
      );
      if (approvedRows[0]) {
        await scheduleMessage({ channel: "whatsapp", messageId: approvedRows[0].id, scheduledFor: new Date() });
      }
```

- [ ] **Step 3: `handleOrchestrate` — legacy day_of_reveal auto-confirm (~line 1757)**

Find:
```ts
      const scheduledFor = `${booking.date} ${startTime}:00+02`;
      await client.query(
        `INSERT INTO whatsapp_messages
           (booking_id, user_id, step_key, body, template_id, scheduled_for)
         VALUES ($1, $2, 'day_of_reveal', $3, 'user_dayof_whatsapp', $4)`,
        [bookingId, booking.user_id, dayOfBody, scheduledFor]
      );
```
Replace with:
```ts
      const scheduledFor = `${booking.date} ${startTime}:00+02`;
      const { rows: revealRows } = await client.query<{ id: number }>(
        `INSERT INTO whatsapp_messages
           (booking_id, user_id, step_key, body, template_id, scheduled_for)
         VALUES ($1, $2, 'day_of_reveal', $3, 'user_dayof_whatsapp', $4)
         RETURNING id`,
        [bookingId, booking.user_id, dayOfBody, scheduledFor]
      );
      if (revealRows[0]) {
        await scheduleMessage({
          channel: "whatsapp",
          messageId: revealRows[0].id,
          scheduledFor: new Date(scheduledFor),
        });
      }
```

- [ ] **Step 4: `enqueueFeedbackAsks` (~line 1906)**

Find:
```ts
    await deps.dbQuery(
      `INSERT INTO whatsapp_messages
         (booking_id, user_id, step_key, body, template_id, scheduled_for)
       SELECT $1, $2, $3, $4, $5, now()
        WHERE NOT EXISTS (
          SELECT 1 FROM whatsapp_messages WHERE booking_id = $1 AND step_key = $3
        )`,
      [b.booking_id, b.user_id, ask.stepKey, body, ask.templateId]
    );
```
Replace with:
```ts
    const { rows: feedbackRows } = await deps.dbQuery<{ id: number }>(
      `INSERT INTO whatsapp_messages
         (booking_id, user_id, step_key, body, template_id, scheduled_for)
       SELECT $1, $2, $3, $4, $5, now()
        WHERE NOT EXISTS (
          SELECT 1 FROM whatsapp_messages WHERE booking_id = $1 AND step_key = $3
        )
       RETURNING id`,
      [b.booking_id, b.user_id, ask.stepKey, body, ask.templateId]
    );
    if (feedbackRows[0]) {
      await scheduleMessage({ channel: "whatsapp", messageId: feedbackRows[0].id, scheduledFor: new Date() });
    }
```

- [ ] **Step 5: `handleEscalate` — booking_no_availability (~line 2240)**

Find:
```ts
        if (Number(existing[0]?.count ?? 0) === 0) {
          const startTime = b.start_time_pref ?? "20:00";
          await client.query(
            `INSERT INTO whatsapp_messages
               (booking_id, user_id, step_key, template_id, scheduled_for)
             VALUES ($1, $2, 'booking_no_availability', 'user_booking_declined', $3::timestamptz)`,
            [b.booking_id, b.user_id, `${b.date} ${startTime}:00+02`]
          );
        }
```
Replace with:
```ts
        if (Number(existing[0]?.count ?? 0) === 0) {
          const startTime = b.start_time_pref ?? "20:00";
          const declinedScheduledFor = `${b.date} ${startTime}:00+02`;
          const { rows: declinedRows } = await client.query<{ id: number }>(
            `INSERT INTO whatsapp_messages
               (booking_id, user_id, step_key, template_id, scheduled_for)
             VALUES ($1, $2, 'booking_no_availability', 'user_booking_declined', $3::timestamptz)
             RETURNING id`,
            [b.booking_id, b.user_id, declinedScheduledFor]
          );
          if (declinedRows[0]) {
            await scheduleMessage({
              channel: "whatsapp",
              messageId: declinedRows[0].id,
              scheduledFor: new Date(declinedScheduledFor),
            });
          }
        }
```

- [ ] **Step 6: `handleDayOf` — day_of_reminder (~line 2560)**

Find:
```ts
        if (Number(existing[0]?.count ?? 0) === 0) {
          assertOutboundAllowed({ trigger: "day_of_reminder", channel: "whatsapp", templateId: "user_dayof_reminder" });
          await client.query(
            `INSERT INTO whatsapp_messages (booking_id, user_id, step_key, template_id, scheduled_for)
             VALUES ($1, $2, 'day_of_reminder', 'user_dayof_reminder', $3)`,
            [b.booking_id, b.user_id, start.toISOString()]
          );
          summary.reminders++;
        }
```
Replace with:
```ts
        if (Number(existing[0]?.count ?? 0) === 0) {
          assertOutboundAllowed({ trigger: "day_of_reminder", channel: "whatsapp", templateId: "user_dayof_reminder" });
          const { rows: reminderRows } = await client.query<{ id: number }>(
            `INSERT INTO whatsapp_messages (booking_id, user_id, step_key, template_id, scheduled_for)
             VALUES ($1, $2, 'day_of_reminder', 'user_dayof_reminder', $3)
             RETURNING id`,
            [b.booking_id, b.user_id, start.toISOString()]
          );
          if (reminderRows[0]) {
            await scheduleMessage({ channel: "whatsapp", messageId: reminderRows[0].id, scheduledFor: start });
          }
          summary.reminders++;
        }
```

- [ ] **Step 7: `handleDayOf` — media_source flow node (~line 2734)**

Find:
```ts
            assertOutboundAllowed({ trigger: "dayof_flow", channel: "whatsapp", templateId: "whatsapp_flow_node" });
            await client.query(
              `INSERT INTO whatsapp_messages (booking_id, user_id, step_key, body, template_id, scheduled_for, media_url, media_mime, cta_url)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
              [b.booking_id, b.user_id, stepKey, body, "whatsapp_flow_node", step.scheduledFor.toISOString(), mediaUrl, mediaMime, ctaUrl],
            );
```
Replace with:
```ts
            assertOutboundAllowed({ trigger: "dayof_flow", channel: "whatsapp", templateId: "whatsapp_flow_node" });
            const { rows: mediaStepRows } = await client.query<{ id: number }>(
              `INSERT INTO whatsapp_messages (booking_id, user_id, step_key, body, template_id, scheduled_for, media_url, media_mime, cta_url)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
               RETURNING id`,
              [b.booking_id, b.user_id, stepKey, body, "whatsapp_flow_node", step.scheduledFor.toISOString(), mediaUrl, mediaMime, ctaUrl],
            );
            if (mediaStepRows[0]) {
              await scheduleMessage({
                channel: "whatsapp",
                messageId: mediaStepRows[0].id,
                scheduledFor: step.scheduledFor,
              });
            }
```

- [ ] **Step 8: `handleDayOf` — non-media sequence step (~line 2748)**

Find:
```ts
            assertOutboundAllowed({ trigger: step.trigger, channel: "whatsapp", templateId: step.templateId });
            const body = renderTemplate(step.templateId, lang, { ...seqParams, ...step.params });
            await client.query(
              `INSERT INTO whatsapp_messages (booking_id, user_id, step_key, body, template_id, scheduled_for)
               VALUES ($1, $2, $3, $4, $5, $6)`,
              [b.booking_id, b.user_id, step.stepKey, body, step.templateId, step.scheduledFor.toISOString()],
            );
```
Replace with:
```ts
            assertOutboundAllowed({ trigger: step.trigger, channel: "whatsapp", templateId: step.templateId });
            const body = renderTemplate(step.templateId, lang, { ...seqParams, ...step.params });
            const { rows: seqStepRows } = await client.query<{ id: number }>(
              `INSERT INTO whatsapp_messages (booking_id, user_id, step_key, body, template_id, scheduled_for)
               VALUES ($1, $2, $3, $4, $5, $6)
               RETURNING id`,
              [b.booking_id, b.user_id, step.stepKey, body, step.templateId, step.scheduledFor.toISOString()],
            );
            if (seqStepRows[0]) {
              await scheduleMessage({ channel: "whatsapp", messageId: seqStepRows[0].id, scheduledFor: step.scheduledFor });
            }
```

- [ ] **Step 9: Add new tests asserting `scheduleMessage` is called**

Append to `services/worker/src/__tests__/app.test.ts` (new `describe`, doesn't touch existing `it()` blocks):
```ts
vi.mock("@novel/scheduling", () => ({ scheduleMessage: vi.fn() }));

describe("scheduleMessage wiring — handleOrchestrate", () => {
  it("schedules booking_approved immediately after insert", async () => {
    const { scheduleMessage } = await import("@novel/scheduling");
    // Reuse the exact deps/mock setup the existing app.test.ts orchestrate
    // tests around lines 293/331 already build (mocked dbQuery/dbWithTransaction
    // returning { rows: [{ id: 501 }] } for the whatsapp_messages INSERT), then
    // drive handleOrchestrate the same way those tests do, and assert:
    expect(scheduleMessage).toHaveBeenCalledWith(
      expect.objectContaining({ channel: "whatsapp", messageId: 501 })
    );
  });
});
```
Append analogous new `describe`/`it` blocks to `escalate.test.ts` (asserting the `booking_no_availability` site schedules with the computed future date), `feedback.capture.test.ts` (asserting the feedback-ask site schedules immediately), and `dayof.mediaSource.test.ts` (asserting the media-step site schedules with `step.scheduledFor`) — each following the same pattern: mock `@novel/scheduling`, reuse that file's existing mock/setup to reach the relevant handler, assert the call.

**Note for the implementer:** each test file already has an established way to mock `client.query`/`deps.dbQuery` and drive the handler under test (per the research: `app.test.ts:293,331`, `escalate.test.ts:224`, `feedback.capture.test.ts:56`, `dayof.mediaSource.test.ts:96,106`). Open each file, copy its existing setup verbatim for the new test, change only the final assertion to check `scheduleMessage`, and make sure the mocked `rows` array includes an `id` field (add one if the existing mock returns `{ rows: [] }` or omits `id`).

- [ ] **Step 10: Run the worker test suite**

```bash
cd "C:\Users\ThomasCortebeeck\novel-experience-paperclip" && pnpm --filter @novel/worker test
```

Expected: all pre-existing tests PASS unchanged, plus the new scheduling-assertion tests PASS.

- [ ] **Step 11: Typecheck and commit**

```bash
pnpm --filter @novel/worker typecheck
git add services/worker/src/app.ts services/worker/src/__tests__/app.test.ts services/worker/src/__tests__/escalate.test.ts services/worker/src/__tests__/feedback.capture.test.ts services/worker/src/__tests__/dayof.mediaSource.test.ts
git commit -m "feat(worker): route outbox inserts through scheduleMessage() for exact-time dispatch"
```

---

### Task 8: Deploy to prod and verify (human-executed checkpoint)

This is the point where code first reaches production. **Per standing rule, do not push or trigger this deploy without explicit per-push/per-deploy approval from the user** — present this task and wait.

**Files:** none — verification only.

- [ ] **Step 1: STOP — present the branch for push approval**

Summarize the commits from Tasks 1-7 and ask: "Ready to push `infra/cost-optimized-triggered-architecture` and open a PR into `develop`/`main`? Once merged, a manual `workflow_dispatch` deploy to prod (admin-triggered per the existing `deploy-api-prod`/`deploy-worker-prod` gate) will roll out the Cloud Tasks path." Do not proceed to Step 2 without an explicit yes.

- [ ] **Step 2: Push and open the PR (only after approval)**

```bash
git -C "C:\Users\ThomasCortebeeck\novel-experience-paperclip" push -u origin infra/cost-optimized-triggered-architecture
gh pr create --repo <org>/<repo> --title "Trigger-based worker dispatch + Cloud Run cost fix" --body "See docs/superpowers/specs/2026-07-20-triggered-worker-cost-architecture-design.md"
```

- [ ] **Step 3: After merge + admin-triggered prod deploy, verify exact-time dispatch**

Trigger a message with a near-future `scheduled_for` (e.g. an admin test-send from `marketing.ts`, or a real booking flow step) and confirm it sends within seconds of its scheduled time, not within the next 5-minute window:

```bash
gcloud logging read \
  'resource.type="cloud_run_revision" AND resource.labels.service_name="novel-worker" AND jsonPayload.route="/tasks/dispatch"' \
  --project=novel-experience-c405f --limit=20 --format="table(timestamp,jsonPayload.route)"
```

Expected: a `/tasks/dispatch` hit within a few seconds of the message's `scheduled_for`, called by Cloud Tasks (not the 5-min Scheduler).

- [ ] **Step 4: Confirm no regressions on immediate ("now") sends**

Trigger an immediate-dispatch path (e.g. `partner-confirm.ts`'s approval notification) and confirm it sends within seconds — this is the one that would silently regress to "up to 60 minutes late" if Task 9 (hourly demotion) shipped before this task's wiring, so verify it **before** demoting the schedulers.

- [ ] **Step 5: Confirm Cloud Run billing mode stayed correct after a real deploy**

```bash
gcloud run services describe novel-api --project=novel-experience-c405f --region=europe-west1 --format="value(spec.template.metadata.annotations['run.googleapis.com/cpu-throttling'])"
gcloud run services describe novel-worker --project=novel-experience-c405f --region=europe-west1 --format="value(spec.template.metadata.annotations['run.googleapis.com/cpu-throttling'])"
```

Expected: `true` for both (confirms Task 4's explicit deploy flags took effect and the incident's root cause is closed).

---

### Task 9: Demote Cloud Scheduler cadence to hourly

Only proceed once Task 8's verification (exact-time dispatch confirmed working end-to-end) has passed.

**Files:**
- Modify: `infra/main.tf`

- [ ] **Step 1: Change the three schedules**

In `infra/main.tf`, change each of the three `google_cloud_scheduler_job` resources' `schedule`:
```hcl
resource "google_cloud_scheduler_job" "dayof_sweep" {
  ...
  schedule  = "0 * * * *" # hourly reconciliation safety net (was */10 — see 2026-07-20 design spec §7)
  ...
}

resource "google_cloud_scheduler_job" "dispatch" {
  ...
  schedule  = "0 * * * *" # hourly reconciliation safety net (was */5 — Cloud Tasks is now the primary path)
  ...
}

resource "google_cloud_scheduler_job" "dispatch_push" {
  ...
  schedule  = "0 * * * *" # hourly reconciliation safety net (was */5 — Cloud Tasks is now the primary path)
  ...
}
```

- [ ] **Step 2: Validate**

```bash
cd "C:\Users\ThomasCortebeeck\novel-experience-paperclip\infra" && terraform fmt -check && terraform validate
```

- [ ] **Step 3: Commit (apply happens via the normal admin-approved infra-apply process, not automatically)**

```bash
git add infra/main.tf
git commit -m "chore(infra): demote Cloud Scheduler to hourly reconciliation (Cloud Tasks is now primary dispatch path)"
```

- [ ] **Step 4: STOP — this changes live schedule cadence; ask before running `terraform apply`**, same as any other infra-affecting change reaching prod.

---

### Task 10: CI drift-check workflow

**Files:**
- Create: `.github/workflows/infra-drift.yml`

- [ ] **Step 1: Create the workflow**

`.github/workflows/infra-drift.yml`:
```yaml
name: Infra drift check

on:
  schedule:
    - cron: "0 8 * * *" # daily, 08:00 UTC — catches out-of-band gcloud changes
  workflow_dispatch: {}

jobs:
  check-cloud-run-config:
    name: Verify Cloud Run scaling/throttling matches expected config
    runs-on: ubuntu-latest
    permissions:
      contents: read
      id-token: write
    steps:
      - name: Authenticate to GCP (WIF — prod, read-only)
        uses: google-github-actions/auth@v2
        with:
          workload_identity_provider: ${{ secrets.WIF_PROVIDER_PROD }}
          service_account: ${{ secrets.WIF_SERVICE_ACCOUNT_PROD }}

      - uses: google-github-actions/setup-gcloud@v2

      - name: Check novel-api
        run: |
          THROTTLE=$(gcloud run services describe novel-api --project ${{ secrets.GCP_PROJECT_ID_PROD }} \
            --region ${{ secrets.GCP_REGION_PROD }} \
            --format="value(spec.template.metadata.annotations['run.googleapis.com/cpu-throttling'])")
          MIN=$(gcloud run services describe novel-api --project ${{ secrets.GCP_PROJECT_ID_PROD }} \
            --region ${{ secrets.GCP_REGION_PROD }} \
            --format="value(spec.template.metadata.annotations['autoscaling.knative.dev/minScale'])")
          echo "novel-api: cpu-throttling=$THROTTLE minScale=$MIN"
          if [ "$THROTTLE" = "false" ]; then
            echo "::error::novel-api has cpu-throttling disabled (always-allocated CPU) — this caused the 2026-07-20 cost incident. Investigate and revert with: gcloud run services update novel-api --cpu-throttling"
            exit 1
          fi
          if [ -n "$MIN" ] && [ "$MIN" != "0" ]; then
            echo "::error::novel-api has min-instances=$MIN (expected 0 / unset)."
            exit 1
          fi

      - name: Check novel-worker
        run: |
          THROTTLE=$(gcloud run services describe novel-worker --project ${{ secrets.GCP_PROJECT_ID_PROD }} \
            --region ${{ secrets.GCP_REGION_PROD }} \
            --format="value(spec.template.metadata.annotations['run.googleapis.com/cpu-throttling'])")
          MIN=$(gcloud run services describe novel-worker --project ${{ secrets.GCP_PROJECT_ID_PROD }} \
            --region ${{ secrets.GCP_REGION_PROD }} \
            --format="value(spec.template.metadata.annotations['autoscaling.knative.dev/minScale'])")
          echo "novel-worker: cpu-throttling=$THROTTLE minScale=$MIN"
          if [ "$THROTTLE" = "false" ]; then
            echo "::error::novel-worker has cpu-throttling disabled (always-allocated CPU) — this caused the 2026-07-20 cost incident. Investigate and revert with: gcloud run services update novel-worker --cpu-throttling"
            exit 1
          fi
          if [ -n "$MIN" ] && [ "$MIN" != "0" ]; then
            echo "::error::novel-worker has min-instances=$MIN (expected 0 / unset)."
            exit 1
          fi
```
A failing scheduled run shows as a red workflow in the Actions tab and (per each contributor's GitHub notification settings) an email from GitHub itself — no custom notification code needed here.

- [ ] **Step 2: Validate YAML**

```bash
cd "C:\Users\ThomasCortebeeck\novel-experience-paperclip" && node -e "require('yaml').parse(require('fs').readFileSync('.github/workflows/infra-drift.yml','utf8'))"
```

- [ ] **Step 3: Commit**

```bash
git add .github/workflows/infra-drift.yml
git commit -m "ci: add daily drift check for Cloud Run cpu-throttling/min-instances

Catches out-of-band gcloud changes like the 2026-07-20 incident within
24h instead of on a billing statement."
```

---

### Task 11: Budget alert (manual, admin-executed — not code)

Billing budget creation needs `roles/billing.admin` on the billing account, which the deploy service accounts don't have and shouldn't be granted just for this. This is a one-time manual step for the account owner, not an agent-executed step.

**Files:** none.

- [ ] **Step 1: Present this command to the user; do not run it**

```bash
gcloud billing budgets create \
  --billing-account=0155AA-FEDD40-21180F \
  --display-name="novel-experience-c405f monthly ceiling" \
  --budget-amount=10EUR \
  --threshold-rule=percent=0.5 \
  --threshold-rule=percent=1.0 \
  --threshold-rule=percent=1.5
```
This notifies billing account admins (native GCP budget email, no custom code) at 50%/100%/150% of a €10/month ceiling — ask the user to confirm the billing account ID and desired threshold before running it themselves.

---

### Task 12: Legacy `novel-exp-dev`/`novel-exp-prod` teardown (human-gated, one item at a time)

**Do not execute any step in this task as part of unattended/autonomous execution.** Each command is destructive (deletes cloud resources). Present each one individually, wait for explicit go-ahead, then run only that one before moving to the next.

**Files:** none.

- [ ] **Step 1: STOP — confirm before deleting the 4 stale Cloud Run services in `novel-exp-dev`**

```bash
gcloud run services delete novel-api novel-worker novel-dev-api novel-dev-worker --project=novel-exp-dev --region=europe-west1
```

- [ ] **Step 2: STOP — confirm before deleting the paused scheduler jobs**

```bash
gcloud scheduler jobs delete novel-dev-dispatch novel-dev-dayof-sweep --project=novel-exp-dev --location=europe-west1
```

- [ ] **Step 3: STOP — confirm before deleting the stopped Cloud SQL instance** (per standing rule: deleting database rows/resources always needs explicit approval — this deletes an entire instance)

```bash
gcloud sql instances delete novel-dev-pg --project=novel-exp-dev
```

- [ ] **Step 4: STOP — confirm before shutting down the `novel-exp-dev` project itself**

```bash
gcloud projects delete novel-exp-dev
```

- [ ] **Step 5: STOP — confirm before shutting down the empty `novel-exp-prod` shell project**

```bash
gcloud projects delete novel-exp-prod
```

---

## Plan Self-Review Notes

- **Spec coverage:** §3 (Cloud Tasks architecture) → Tasks 1-2, 5-7. §4 (components) → Tasks 1-2 (helper), 3-4 (queue/IAM/deploy). §5 (failure modes) → covered by `scheduleMessage`'s best-effort/never-throw design (Task 2) and the hourly sweep left intact until Task 9. §6 (hardening) → Tasks 4 (deploy flags), 10 (drift check), 11 (budget). §7 (migration/teardown sequence) → Tasks 1-9 (build-while-sweeps-run → verify → demote), Task 12 (teardown, gated). §8 (testing) → unit tests in every code task; the compressed-offsets E2E mode is untouched by this plan (no task modifies `dayof/offsets.ts`).
- **Ambiguity resolved explicitly:** the exact Cloud Tasks queue name depends on `local.name_prefix`'s value in `infra/main.tf`, which wasn't captured verbatim during research — Task 4 Step 1 requires confirming it from the live file before filling in `deploy.yml`, rather than guessing.
- **Known follow-up not in scope:** `packages/db/src/pool.ts`'s `query()` return type doesn't currently constrain callers to a specific `QueryResult` shape beyond what's already used — the `RETURNING id` changes in Tasks 6-7 rely on the existing generic `query<T>()` signature, no pool changes needed.
