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
