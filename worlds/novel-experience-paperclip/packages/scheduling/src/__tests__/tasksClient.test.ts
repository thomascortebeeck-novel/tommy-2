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
