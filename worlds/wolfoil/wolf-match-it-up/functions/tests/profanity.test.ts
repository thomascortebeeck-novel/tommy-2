import { describe, it, expect } from 'vitest';
import { isClean } from '../src/profanity';

describe('isClean', () => {
  it('accepts normal nicknames', () => {
    expect(isClean('Thomas')).toBe(true);
    expect(isClean('IGNACE 99')).toBe(true);
    expect(isClean('AB')).toBe(true);
  });
  it('rejects too short', () => {
    expect(isClean('A')).toBe(false);
  });
  it('rejects too long', () => {
    expect(isClean('A'.repeat(21))).toBe(false);
  });
  it('rejects illegal characters', () => {
    expect(isClean('hi@there')).toBe(false);
    expect(isClean('hi-there')).toBe(false);
    expect(isClean('emoji 🌶')).toBe(false);
  });
  it('rejects English profanity', () => {
    expect(isClean('shit')).toBe(false);
    expect(isClean('say fuck')).toBe(false);
  });
  it('rejects NL profanity', () => {
    expect(isClean('kut')).toBe(false);
    expect(isClean('hello kanker')).toBe(false);
  });
  it('rejects FR profanity', () => {
    expect(isClean('merde')).toBe(false);
    expect(isClean('putain')).toBe(false);
  });
});
