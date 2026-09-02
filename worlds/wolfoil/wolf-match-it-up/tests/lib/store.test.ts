import { describe, it, expect, beforeEach } from 'vitest';
import { useGame } from '../../src/lib/store';
import { ROUND_COUNT } from '../../src/lib/game';

describe('useGame', () => {
  beforeEach(() => {
    useGame.getState().reset();
  });

  it('starts with ROUND_COUNT banners selected', () => {
    useGame.getState().start();
    const s = useGame.getState();
    expect(s.banners).toHaveLength(ROUND_COUNT);
    expect(s.roundBottles).toHaveLength(ROUND_COUNT);
    expect(s.roundBottles.every((t) => t.length === 3)).toBe(true);
    expect(s.currentRound).toBe(0);
    expect(s.answers).toHaveLength(ROUND_COUNT);
    expect(s.answers.every((a) => a === null)).toBe(true);
    expect(s.startedAt).toBeTypeOf('number');
  });

  it('records an answer and advances', () => {
    useGame.getState().start();
    useGame.getState().answer('officialtech_5w30_ms_sfe');
    const s = useGame.getState();
    expect(s.answers[0]).toBe('officialtech_5w30_ms_sfe');
    expect(s.currentRound).toBe(1);
  });

  it('back navigation goes to previous round without losing prior answer', () => {
    useGame.getState().start();
    useGame.getState().answer('officialtech_5w30_ms_sfe');
    useGame.getState().answer('ecotech_cvt_atf_fluid');
    useGame.getState().back();
    const s = useGame.getState();
    expect(s.currentRound).toBe(1);
    expect(s.answers[1]).toBe('ecotech_cvt_atf_fluid');
  });

  it('back at round 0 is a no-op', () => {
    useGame.getState().start();
    useGame.getState().back();
    expect(useGame.getState().currentRound).toBe(0);
  });

  it('endNow stamps endedAt and reason', () => {
    useGame.getState().start();
    useGame.getState().endNow('completed');
    const s = useGame.getState();
    expect(s.endedAt).toBeTypeOf('number');
    expect(s.endReason).toBe('completed');
  });

  it('endNow is idempotent', () => {
    useGame.getState().start();
    useGame.getState().endNow('completed');
    const first = useGame.getState().endedAt;
    useGame.getState().endNow('timeout');
    expect(useGame.getState().endedAt).toBe(first);
    expect(useGame.getState().endReason).toBe('completed');
  });
});
