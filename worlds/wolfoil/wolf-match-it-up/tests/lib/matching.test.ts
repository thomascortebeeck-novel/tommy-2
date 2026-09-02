import { describe, it, expect } from 'vitest';
import { BANNERS, BOTTLES, MATCHES, getBanner, getBottle } from '../../src/lib/matching';

describe('matching data', () => {
  it('every banner has a match', () => {
    for (const b of BANNERS) {
      expect(MATCHES[b.id]).toBeDefined();
    }
  });
  it('every match points at known bottles', () => {
    const ids = new Set(BOTTLES.map((b) => b.id));
    for (const arr of Object.values(MATCHES)) {
      expect(arr.length).toBeGreaterThan(0);
      for (const v of arr) expect(ids.has(v)).toBe(true);
    }
  });
  it('throws for unknown banner', () => {
    expect(() => getBanner('xx' as never)).toThrow();
  });
  it('throws for unknown bottle', () => {
    expect(() => getBottle('xx' as never)).toThrow();
  });
});
