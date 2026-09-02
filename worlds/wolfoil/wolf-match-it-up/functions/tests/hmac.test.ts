import { describe, it, expect } from 'vitest';
import { sign, verify, encodeToken, decodeToken } from '../src/hmac';

describe('hmac', () => {
  it('signs deterministically', () => {
    expect(sign('hello', 'secret')).toBe(sign('hello', 'secret'));
  });
  it('verify accepts valid signature', () => {
    const sig = sign('payload', 'secret');
    expect(verify('payload', sig, 'secret')).toBe(true);
  });
  it('verify rejects wrong secret', () => {
    const sig = sign('payload', 'secret');
    expect(verify('payload', sig, 'other')).toBe(false);
  });
  it('verify rejects tampered payload', () => {
    const sig = sign('payload', 'secret');
    expect(verify('PAYLOAD', sig, 'secret')).toBe(false);
  });
  it('verify rejects malformed signature', () => {
    expect(verify('p', 'zz', 'secret')).toBe(false);
  });
});

describe('session token', () => {
  it('round-trips a payload', () => {
    const payload = { startTimeMs: 1234567890, nonce: 'abc' };
    const t = encodeToken(payload, 'secret');
    expect(decodeToken(t, 'secret')).toEqual(payload);
  });
  it('rejects token signed with different secret', () => {
    const t = encodeToken({ startTimeMs: 1, nonce: 'a' }, 'one');
    expect(decodeToken(t, 'two')).toBeNull();
  });
  it('rejects garbage', () => {
    expect(decodeToken('not-a-token', 'secret')).toBeNull();
  });
});
