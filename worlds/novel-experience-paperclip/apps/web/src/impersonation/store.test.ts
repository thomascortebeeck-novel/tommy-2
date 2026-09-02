import { describe, it, expect, beforeEach } from "vitest";
import {
  startViewAs, exitViewAs, getImpersonationTarget,
  getImpersonationUserId, impersonationHeader, subscribeImpersonation,
} from "./store";

beforeEach(() => exitViewAs());

describe("impersonation store", () => {
  it("is empty by default", () => {
    expect(getImpersonationTarget()).toBeNull();
    expect(getImpersonationUserId()).toBeNull();
    expect(impersonationHeader()).toEqual({});
  });

  it("startViewAs sets the target and header", () => {
    startViewAs({ userId: 42, email: "t@x.com", name: "Tara Test" });
    expect(getImpersonationTarget()).toEqual({ userId: 42, email: "t@x.com", name: "Tara Test" });
    expect(getImpersonationUserId()).toBe("42");
    expect(impersonationHeader()).toEqual({ "X-Impersonate-User-Id": "42" });
  });

  it("exitViewAs clears everything", () => {
    startViewAs({ userId: 1, email: null, name: "X" });
    exitViewAs();
    expect(getImpersonationTarget()).toBeNull();
    expect(impersonationHeader()).toEqual({});
  });

  it("notifies subscribers on change", () => {
    let n = 0;
    const unsub = subscribeImpersonation(() => { n += 1; });
    startViewAs({ userId: 7, email: null, name: "Y" });
    exitViewAs();
    unsub();
    startViewAs({ userId: 8, email: null, name: "Z" });
    expect(n).toBe(2); // start + exit while subscribed; not after unsub
  });
});
