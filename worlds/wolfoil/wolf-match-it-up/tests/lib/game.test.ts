import { describe, it, expect } from 'vitest';
import {
  score,
  shuffle,
  pickRoundBanners,
  pickRoundBottles,
  ROUND_COUNT,
} from '../../src/lib/game';
import { BANNERS, BOTTLES, MATCHES } from '../../src/lib/matching';
import type { Answer, BannerId } from '../../src/types';

describe('shuffle', () => {
  it('returns a permutation', () => {
    const arr = [1, 2, 3, 4, 5];
    const out = shuffle(arr);
    expect(out.sort()).toEqual([1, 2, 3, 4, 5]);
  });
  it('does not mutate input', () => {
    const arr = [1, 2, 3];
    shuffle(arr);
    expect(arr).toEqual([1, 2, 3]);
  });
  it('is deterministic with a fixed rng', () => {
    const rng = () => 0;
    const a = shuffle([1, 2, 3, 4], rng);
    const b = shuffle([1, 2, 3, 4], rng);
    expect(a).toEqual(b);
  });
});

describe('pickRoundBanners', () => {
  it('returns ROUND_COUNT banners', () => {
    const picks = pickRoundBanners(BANNERS);
    expect(picks).toHaveLength(ROUND_COUNT);
  });
  it('picks unique banners', () => {
    const picks = pickRoundBanners(BANNERS);
    const ids = new Set(picks.map((p) => p.id));
    expect(ids.size).toBe(ROUND_COUNT);
  });
  it('throws when pool is too small', () => {
    expect(() => pickRoundBanners(BANNERS.slice(0, 1), 3)).toThrow();
  });
});

describe('pickRoundBottles', () => {
  it('returns one triplet per banner', () => {
    const banners = pickRoundBanners(BANNERS);
    const triplets = pickRoundBottles(banners, MATCHES, BOTTLES);
    expect(triplets).toHaveLength(banners.length);
    for (const t of triplets) expect(t).toHaveLength(3);
  });
  it('each triplet contains exactly one correct product', () => {
    const banners = pickRoundBanners(BANNERS);
    const triplets = pickRoundBottles(banners, MATCHES, BOTTLES);
    banners.forEach((banner, i) => {
      const correctSet = new Set(MATCHES[banner.id]);
      const correctInTriplet = triplets[i].filter((b) => correctSet.has(b.id));
      expect(correctInTriplet).toHaveLength(1);
    });
  });
});

describe('score', () => {
  const banners: { id: BannerId }[] = [
    { id: '04_engine' },
    { id: '02_transmission' },
    { id: '03_brake_disc' },
  ];

  it('counts all correct (any product from the matrix set counts)', () => {
    const answers: Answer[] = [
      'racing_ester_0w40_ms',           // engine ok
      'ecotech_multi_vehicle_atf_fe',   // transmission ok
      'brake_fluid_dot_5_1',            // brake ok
    ];
    expect(score(banners, answers, MATCHES)).toEqual({
      correct: 3,
      wrong: 0,
      unanswered: 0,
    });
  });

  it('counts mixed', () => {
    const answers: Answer[] = [
      'officialtech_5w30_ms_sfe', // engine ok
      'officialtech_5w30_ms_sfe', // wrong for transmission
      null,                       // unanswered
    ];
    expect(score(banners, answers, MATCHES)).toEqual({
      correct: 1,
      wrong: 1,
      unanswered: 1,
    });
  });

  it('counts all unanswered', () => {
    const answers: Answer[] = [null, null, null];
    expect(score(banners, answers, MATCHES)).toEqual({
      correct: 0,
      wrong: 0,
      unanswered: 3,
    });
  });
});
