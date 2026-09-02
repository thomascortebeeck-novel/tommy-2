import { describe, it, expect, vi, beforeEach } from "vitest";
import { getRunningServiceAccountEmail, __resetServiceAccountEmailCache } from "../serviceAccountEmail.js";

beforeEach(() => {
  __resetServiceAccountEmailCache();
});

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
