import { CloudTasksClient, protos } from '@google-cloud/tasks';

// Cloud Tasks client. The client picks up Application Default Credentials
// automatically inside Cloud Run (the runtime SA is the default identity),
// so nothing to wire up here — as long as that SA has roles/cloudtasks.enqueuer
// and roles/iam.serviceAccountUser on the invoker SA.
let client: CloudTasksClient | null = null;

function getClient(): CloudTasksClient {
  if (!client) client = new CloudTasksClient();
  return client;
}

/**
 * Enqueue a Cloud Task that will POST to the story-generation worker endpoint.
 *
 * The task carries an OIDC token signed for the `invokerSa` service account
 * with `aud = workerBaseUrl`. The worker's middleware verifies both the
 * signature and the email, so only this queue can invoke the worker.
 *
 * Task name is deterministic (`story-<id>`) so Cloud Tasks dedupes: a second
 * call with the same storyId within the dedup window returns ALREADY_EXISTS,
 * which we swallow — the first task is already on the queue.
 */
export async function enqueueStoryGenerationJob(
  storyId: string,
  userId: string,
): Promise<void> {
  const project = process.env.GOOGLE_CLOUD_PROJECT_ID;
  const location = process.env.TASKS_LOCATION || 'europe-west1';
  const queue = process.env.TASKS_QUEUE || 'story-generation';
  const workerBaseUrl = process.env.TASKS_WORKER_URL;
  const invokerSa = process.env.TASKS_INVOKER_SA;

  if (!project) throw new Error('GOOGLE_CLOUD_PROJECT_ID not set');
  if (!workerBaseUrl) throw new Error('TASKS_WORKER_URL not set');
  if (!invokerSa) throw new Error('TASKS_INVOKER_SA not set');

  const c = getClient();
  const parent = c.queuePath(project, location, queue);
  const workerUrl = `${workerBaseUrl.replace(/\/$/, '')}/jobs/story/generate/${storyId}`;

  // Deterministic name → Cloud Tasks rejects duplicates for ~1h after the
  // task runs or is deleted. Prevents a double-approve race from enqueuing
  // twice. Task names are formatted as projects/.../queues/.../tasks/<id>
  // and only accept [a-zA-Z0-9_-], which UUIDs satisfy.
  const taskName = `${parent}/tasks/story-${storyId}`;

  const task: protos.google.cloud.tasks.v2.ITask = {
    name: taskName,
    httpRequest: {
      httpMethod: 'POST',
      url: workerUrl,
      headers: { 'Content-Type': 'application/json' },
      body: Buffer.from(JSON.stringify({ userId })).toString('base64'),
      oidcToken: {
        serviceAccountEmail: invokerSa,
        audience: workerBaseUrl,
      },
    },
  };

  try {
    await c.createTask({ parent, task });
    console.log(`[tasks] enqueued story-${storyId} → ${workerUrl}`);
  } catch (err: any) {
    // ALREADY_EXISTS (6) → the same task was already enqueued. Treat as
    // success — the first task will run and do the work.
    if (err?.code === 6) {
      console.log(`[tasks] task story-${storyId} already enqueued (dedup hit)`);
      return;
    }
    throw err;
  }
}
