import { describe, it, expect } from "vitest";
import { md5Hex } from "../md5";
import { sha256Hex, normalizeEmail, hashIdentifier } from "../hash";

/**
 * GTM `purchase` event attribution (marketing-attribution-gtm) hashes user_id and
 * email as sha256 + md5 before they leave the browser. These are known-vector tests
 * against the standard RFC 1321 (md5) / FIPS 180-4 (sha256) test strings, plus the
 * email-normalization contract these hashes are keyed on.
 */
describe("md5Hex", () => {
  it("hashes the empty string to the known MD5 vector", () => {
    expect(md5Hex("")).toBe("d41d8cd98f00b204e9800998ecf8427e");
  });

  it("hashes 'abc' to the known MD5 vector", () => {
    expect(md5Hex("abc")).toBe("900150983cd24fb0d6963f7d28e17f72");
  });
});

describe("sha256Hex", () => {
  it("hashes the empty string to the known SHA-256 vector", async () => {
    expect(await sha256Hex("")).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
  });

  it("hashes 'abc' to the known SHA-256 vector", async () => {
    expect(await sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});

describe("normalizeEmail", () => {
  it("trims whitespace and lowercases", () => {
    expect(normalizeEmail(" Foo@Bar.COM ")).toBe("foo@bar.com");
  });
});

describe("hashIdentifier", () => {
  it("returns both sha256 and md5 digests for the raw input", async () => {
    const result = await hashIdentifier("foo@bar.com");
    expect(result).toEqual({
      sha256: await sha256Hex("foo@bar.com"),
      md5: md5Hex("foo@bar.com"),
    });
  });
});
