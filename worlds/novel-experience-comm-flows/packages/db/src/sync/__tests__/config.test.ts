import { describe, expect, it } from "vitest";
import { resolveSyncConfig } from "../config";

describe("resolveSyncConfig", () => {
  it("uses locked defaults when env is empty", () => {
    const c = resolveSyncConfig({});
    expect(c.prodProject).toBe("novel-experience-c405f");
    expect(c.prodInstance).toBe("novel-pg");
    expect(c.prodDb).toBe("novel");
    expect(c.localContainer).toBe("novel-db");
    expect(c.containerCmd).toBe("podman");
  });

  it("lets env override every field", () => {
    const c = resolveSyncConfig({
      NOVEL_PROD_PROJECT: "p", NOVEL_PROD_INSTANCE: "i", NOVEL_PROD_DB: "d",
      NOVEL_SYNC_BUCKET: "b", NOVEL_LOCAL_CONTAINER: "lc",
      NOVEL_LOCAL_DB: "ld", NOVEL_LOCAL_USER: "lu", NOVEL_CONTAINER_CMD: "docker",
    });
    expect(c).toEqual({
      prodProject: "p", prodInstance: "i", prodDb: "d", bucket: "b",
      localContainer: "lc", localDb: "ld", localUser: "lu", containerCmd: "docker",
    });
  });
});
