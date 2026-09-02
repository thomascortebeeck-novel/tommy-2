import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createCaptureTasksClient, type CreateHttpTaskInput } from "../tasksClient.js";
import { scheduleMessage, configureScheduler, __resetSchedulerClientCache } from "../scheduleMessage.js";

vi.mock("../tasksClient.js", async () => {
  const actual = await vi.importActual<typeof import("../tasksClient.js")>("../tasksClient.js");
  return { ...actual, createCloudTasksClient: vi.fn() };
});

const CONFIG = {
  projectId: "novel-experience-c405f",
  location: "europe-west1",
  queue: "message-dispatch",
  workerUrl: "https://novel-worker.example",
  workerSharedSecret: "shh",
};

describe("scheduleMessage", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    configureScheduler(null);
    __resetSchedulerClientCache();
    // scheduleMessage always logs failures (2026-07-21) — suppress by default so
    // expected-failure-path tests stay pristine; the dedicated logging test below
    // re-asserts on this same spy.
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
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

  it("always logs a failure to console.error, even with no onError callback — the 2026-07-21 silent-failure gap", async () => {
    configureScheduler(CONFIG);
    const failingClient = { createHttpTask: () => Promise.reject(new Error("queue does not exist")) };
    await scheduleMessage(
      { channel: "email", messageId: 55, scheduledFor: new Date() },
      { client: failingClient, oidcServiceAccountEmail: "sa@example.iam.gserviceaccount.com" }
    );
    expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
    const [message, err] = consoleErrorSpy.mock.calls[0]!;
    expect(message).toContain("email");
    expect(message).toContain("55");
    expect((err as Error).message).toBe("queue does not exist");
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

  it("does not throw even if the onError callback itself throws", async () => {
    configureScheduler(CONFIG);
    const failingClient = { createHttpTask: () => Promise.reject(new Error("boom")) };
    const throwingOnError = () => {
      throw new Error("onError threw!");
    };
    await expect(
      scheduleMessage(
        { channel: "whatsapp", messageId: 1, scheduledFor: new Date() },
        { client: failingClient, oidcServiceAccountEmail: "sa@example.iam.gserviceaccount.com", onError: throwingOnError }
      )
    ).resolves.toBeUndefined();
  });

  it("does not permanently cache a rejected client promise — retry succeeds after one failure", async () => {
    const { createCloudTasksClient } = await import("../tasksClient.js");
    __resetSchedulerClientCache();
    configureScheduler(CONFIG);

    const sink: CreateHttpTaskInput[] = [];
    vi.mocked(createCloudTasksClient)
      .mockRejectedValueOnce(new Error("transient failure"))
      .mockResolvedValueOnce(createCaptureTasksClient(sink));

    // First call: getClient() rejects, scheduleMessage swallows it, sink stays empty
    await scheduleMessage(
      { channel: "whatsapp", messageId: 1, scheduledFor: new Date() },
      { oidcServiceAccountEmail: "sa@example.iam.gserviceaccount.com" }
    );
    expect(sink).toHaveLength(0);

    // Second call: if the cache were poisoned, this would reuse the rejected
    // promise and swallow again with sink still empty. With the reset fix,
    // getClient() retries createCloudTasksClient(), gets the resolved client,
    // and the task is actually created.
    await scheduleMessage(
      { channel: "whatsapp", messageId: 2, scheduledFor: new Date() },
      { oidcServiceAccountEmail: "sa@example.iam.gserviceaccount.com" }
    );
    expect(sink).toHaveLength(1);
    expect(sink[0]?.taskName).toBe("wa-2");
  });
});
