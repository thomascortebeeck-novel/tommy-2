import { describe, it, expect, vi } from "vitest";
import { buildVerificationLink, type VerificationAuth, enqueueVerificationEmail, type VerificationDeps, syncVerificationStatus } from "../email-verification.js";

function fakeAuth(link: string): VerificationAuth {
  return {
    generateEmailVerificationLink: vi.fn().mockResolvedValue(link),
    getUser: vi.fn(),
  };
}

describe("buildVerificationLink (NOVA-316)", () => {
  it("rebuilds the Firebase link against our own page, carrying the oobCode", async () => {
    const auth = fakeAuth(
      "https://novel-experience-c405f.firebaseapp.com/__/auth/action?mode=verifyEmail&oobCode=ABC123&apiKey=xyz",
    );
    const r = await buildVerificationLink(auth, "a@b.com", "https://app.novel-experience.com");
    expect(r.url).toBe("https://app.novel-experience.com/verify-email?oobCode=ABC123");
    expect(r.oobCode).toBe("ABC123");
  });

  it("never points at firebaseapp.com (the whole point of the change)", async () => {
    const auth = fakeAuth("https://x.firebaseapp.com/__/auth/action?oobCode=Q");
    const r = await buildVerificationLink(auth, "a@b.com", "https://app.novel-experience.com");
    expect(r.url).not.toContain("firebaseapp.com");
  });

  it("tolerates a trailing slash on the base url", async () => {
    const auth = fakeAuth("https://x.firebaseapp.com/__/auth/action?oobCode=Q");
    const r = await buildVerificationLink(auth, "a@b.com", "https://app.novel-experience.com/");
    expect(r.url).toBe("https://app.novel-experience.com/verify-email?oobCode=Q");
  });

  it("throws when the link carries no oobCode rather than mailing a dead link", async () => {
    const auth = fakeAuth("https://x.firebaseapp.com/__/auth/action?mode=verifyEmail");
    await expect(
      buildVerificationLink(auth, "a@b.com", "https://app.novel-experience.com"),
    ).rejects.toThrow(/oobCode/);
  });

  it("throws on an unparseable link rather than mailing a dead link", async () => {
    const auth = fakeAuth("not-a-url");
    await expect(
      buildVerificationLink(auth, "a@b.com", "https://app.novel-experience.com"),
    ).rejects.toThrow();
  });
});

const TEMPLATE_ROW = {
  template_key: "email_verification",
  kind: "transactional" as const,
  subject_nl: "Bevestig je e-mailadres",
  subject_en: "Confirm your email address",
  body_md_nl: "Hoi {{first_name}},\n\nBevestig hieronder.",
  body_md_en: "Hi {{first_name}},\n\nConfirm below.",
  cta_label_nl: "Bevestig mijn e-mailadres",
  cta_label_en: "Confirm my email address",
  cta_url: "https://app.novel-experience.com/verify-email",
  utm_campaign: "email_verification",
};

function depsWith(inserts: unknown[][]): VerificationDeps {
  return {
    auth: {
      generateEmailVerificationLink: vi
        .fn()
        .mockResolvedValue("https://x.firebaseapp.com/__/auth/action?oobCode=CODE1"),
      getUser: vi.fn(),
    },
    webBaseUrl: "https://app.novel-experience.com",
    query: vi.fn(async (sql: string, params?: unknown[]) => {
      if (sql.includes("FROM marketing_templates")) {
        return { rows: [TEMPLATE_ROW], rowCount: 1 };
      }
      inserts.push(params ?? []);
      return { rows: [], rowCount: 1 };
    }) as VerificationDeps["query"],
  };
}

describe("enqueueVerificationEmail (NOVA-316)", () => {
  it("inserts a branded transactional row carrying the per-user link", async () => {
    const inserts: unknown[][] = [];
    const deps = depsWith(inserts);
    await enqueueVerificationEmail(deps, {
      userId: 7,
      uid: "uid7",
      email: "a@b.com",
      firstName: "Tom",
      lang: "en",
    });

    expect(inserts).toHaveLength(1);
    const [userId, toEmail, subject, html, , templateKey, kind, dedupeKey] = inserts[0]!;
    expect(userId).toBe(7);
    expect(toEmail).toBe("a@b.com");
    expect(subject).toBe("Confirm your email address");
    expect(templateKey).toBe("email_verification");
    expect(kind).toBe("transactional");
    expect(dedupeKey).toBe("verify:uid7:CODE1");
    // branded shell present
    expect(html).toContain("novel?");
    expect(html).toContain("#7c3aed");
    // per-user link present, firebase link absent
    expect(html).toContain("https://app.novel-experience.com/verify-email?oobCode=CODE1");
    expect(html).not.toContain("firebaseapp.com");
  });

  it("never renders an unsubscribe footer (transactional auth mail must not offer opt-out)", async () => {
    const inserts: unknown[][] = [];
    await enqueueVerificationEmail(depsWith(inserts), {
      userId: 7,
      uid: "uid7",
      email: "a@b.com",
      firstName: "Tom",
      lang: "en",
    });
    const html = inserts[0]![3] as string;
    expect(html).toContain("novel?");
    expect(html).toContain("verify-email?oobCode=");
    expect(html).not.toMatch(/unsubscribe/i);
    expect(html).not.toMatch(/uitschrijven|schrijf je hier uit/i);
  });

  it("renders Dutch when lang is nl", async () => {
    const inserts: unknown[][] = [];
    await enqueueVerificationEmail(depsWith(inserts), {
      userId: 7,
      uid: "uid7",
      email: "a@b.com",
      firstName: "Tom",
      lang: "nl",
    });
    expect(inserts[0]![2]).toBe("Bevestig je e-mailadres");
  });

  it("throws when the seeded template row is missing (loud, not silent)", async () => {
    const deps = depsWith([]);
    deps.query = vi.fn(async () => ({ rows: [], rowCount: 0 })) as VerificationDeps["query"];
    await expect(
      enqueueVerificationEmail(deps, {
        userId: 7,
        uid: "uid7",
        email: "a@b.com",
        firstName: "Tom",
        lang: "en",
      }),
    ).rejects.toThrow(/email_verification/);
  });
});

describe("syncVerificationStatus (NOVA-316)", () => {
  function syncDeps(emailVerified: boolean) {
    const calls: string[] = [];
    const deps = {
      auth: {
        generateEmailVerificationLink: vi.fn(),
        getUser: vi.fn().mockResolvedValue({ emailVerified }),
      },
      webBaseUrl: "https://app.novel-experience.com",
      query: vi.fn(async (sql: string) => {
        calls.push(sql);
        return { rows: [], rowCount: 1 };
      }),
    } as unknown as VerificationDeps;
    return { deps, calls };
  }

  it("writes the timestamp when Firebase says verified", async () => {
    const { deps, calls } = syncDeps(true);
    await expect(syncVerificationStatus(deps, "uid7")).resolves.toBe(true);
    expect(calls.some((s) => /UPDATE users/.test(s) && /email_verified_at/.test(s))).toBe(true);
  });

  it("writes NOTHING when Firebase says not verified — a client cannot fake it", async () => {
    const { deps, calls } = syncDeps(false);
    await expect(syncVerificationStatus(deps, "uid7")).resolves.toBe(false);
    expect(calls.some((s) => /UPDATE users/.test(s))).toBe(false);
  });

  it("guards the UPDATE with AND email_verified_at IS NULL so a re-sync cannot move or widen the write", async () => {
    // True behavioural idempotency (a second sync leaving an already-set timestamp alone)
    // is proven by the live-DB integration suite. This unit test's query is mocked and
    // always returns rowCount 1, so it can only pin the SQL's shape.
    const { deps, calls } = syncDeps(true);
    await syncVerificationStatus(deps, "uid7");
    const update = calls.find((s) => /UPDATE users/.test(s))!;
    expect(update).toMatch(/WHERE\s+firebase_uid\s*=\s*\$1\s+AND\s+email_verified_at\s+IS\s+NULL/);
  });
});
