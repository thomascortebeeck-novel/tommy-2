import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearPendingInvite, peekPendingInvite, rememberInvite } from './pendingInvite';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('pendingInvite', () => {
  it('remembers a code and hands it back', () => {
    rememberInvite('abcdefghjkmn');
    expect(peekPendingInvite()).toBe('abcdefghjkmn');
  });

  it('reads nothing when no code was ever remembered', () => {
    expect(peekPendingInvite()).toBeNull();
  });

  it('reading never consumes — a second peek still sees it', () => {
    rememberInvite('abcdefghjkmn');
    peekPendingInvite();
    expect(peekPendingInvite()).toBe('abcdefghjkmn');
  });

  it('forgets a code once cleared', () => {
    rememberInvite('abcdefghjkmn');
    clearPendingInvite();
    expect(peekPendingInvite()).toBeNull();
  });

  /*
   * The 2026-08-07 fix: sessionStorage lost the code every time iOS
   * reclaimed a backgrounded Safari tab, which has nothing to do with
   * installing anything — it happens to an ordinary tab that lost focus.
   * localStorage survives that. This asserts the actual mechanism used
   * rather than only its observable behaviour, so a regression back to
   * sessionStorage fails here even though the round-trip tests above would
   * still pass.
   */
  it('uses localStorage rather than sessionStorage, so a reclaimed tab does not lose it', () => {
    rememberInvite('abcdefghjkmn');
    expect(localStorage.getItem('luwte.pendingInvite')).toBe('abcdefghjkmn');
    expect(sessionStorage.getItem('luwte.pendingInvite')).toBeNull();
  });

  it('survives a write refusal — private browsing — without throwing', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(() => rememberInvite('abcdefghjkmn')).not.toThrow();
  });

  it('survives a read refusal without throwing, and reports no code rather than guessing', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    expect(() => peekPendingInvite()).not.toThrow();
    expect(peekPendingInvite()).toBeNull();
  });

  it('survives a clear refusal without throwing', () => {
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    expect(() => clearPendingInvite()).not.toThrow();
  });
});
