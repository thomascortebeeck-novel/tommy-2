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
    cachedClientPromise = createCloudTasksClient()
      .then((c) => {
        cachedClient = c;
        return c;
      })
      .catch((err) => {
        cachedClientPromise = null; // allow retry on the next call
        throw err;
      });
  }
  return cachedClientPromise;
}

/** Test-only: clears the client cache between test cases. */
export function __resetSchedulerClientCache(): void {
  cachedClient = null;
  cachedClientPromise = null;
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
    // 2026-07-21: always log — this failure mode was completely silent in
    // prod (confirmed via Cloud Logging: zero traces) when the Cloud Tasks
    // API/queue wasn't provisioned yet, making a real incident invisible.
    // The sweep still delivers the message; this is observability only.
    console.error(
      `[scheduleMessage] failed to enqueue ${input.channel} task for message ${input.messageId} — falling back to sweep:`,
      err
    );
    if (deps.onError) {
      try {
        deps.onError(err);
      } catch {
        // swallow — even a misbehaving onError must never break the "never throws" contract
      }
    }
    // swallow — sweep is the backstop, never fail the caller's insert
  }
}
