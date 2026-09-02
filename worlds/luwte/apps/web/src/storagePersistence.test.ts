import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestPersistentStorage } from './storagePersistence';

/**
 * jsdom does not implement `navigator.storage`, which already covers the
 * "browser never heard of this API" branch honestly — no stubbing needed
 * for that case. The other branches are stubbed explicitly.
 */
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('requestPersistentStorage', () => {
  it('asks for persistence and reports what the browser granted', async () => {
    const persist = vi.fn().mockResolvedValue(true);
    vi.stubGlobal('navigator', { storage: { persist } });

    await expect(requestPersistentStorage()).resolves.toBe(true);
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it('reports a plain refusal the same way, no error involved', async () => {
    vi.stubGlobal('navigator', { storage: { persist: vi.fn().mockResolvedValue(false) } });
    await expect(requestPersistentStorage()).resolves.toBe(false);
  });

  it('does nothing, and does not throw, on a browser with no Storage API at all', async () => {
    // The real jsdom navigator, unmodified — this is what "never heard of
    // navigator.storage" actually looks like, not a hand-built stand-in.
    await expect(requestPersistentStorage()).resolves.toBe(false);
  });

  it('does not throw when persist() itself is missing from storage', async () => {
    vi.stubGlobal('navigator', { storage: {} });
    await expect(requestPersistentStorage()).resolves.toBe(false);
  });

  it('never lets a rejected persist() reach the caller as a rejection', async () => {
    // This runs on the way to signing somebody in; a Storage API failure
    // must never become the reason sign-in itself appears to break.
    vi.stubGlobal('navigator', {
      storage: { persist: vi.fn().mockRejectedValue(new Error('boom')) },
    });
    await expect(requestPersistentStorage()).resolves.toBe(false);
  });

  it('survives persist() throwing synchronously rather than rejecting', async () => {
    vi.stubGlobal('navigator', {
      storage: {
        persist: () => {
          throw new Error('boom');
        },
      },
    });
    await expect(requestPersistentStorage()).resolves.toBe(false);
  });
});
