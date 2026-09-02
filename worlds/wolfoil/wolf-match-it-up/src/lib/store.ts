import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Answer, Banner, Bottle, EndReason } from '../types';
import { BANNERS, BOTTLES, MATCHES } from './matching';
import { ROUND_COUNT, pickRoundBanners, pickRoundBottles } from './game';

// ---------- Player slice (persisted) ----------

interface PlayerState {
  nickname: string;
  setNickname: (n: string) => void;
}

export const usePlayer = create<PlayerState>()(
  persist(
    (set) => ({
      nickname: '',
      setNickname: (n) => set({ nickname: n.trim() }),
    }),
    { name: 'wolf-match-player' },
  ),
);

// ---------- Game slice (in-memory) ----------

interface GameState {
  banners: Banner[];
  roundBottles: Bottle[][];   // 5 triplets, one per round
  currentRound: number;
  answers: Answer[];
  startedAt: number | null;
  endedAt: number | null;
  endReason: EndReason | null;
  sessionToken: string | null;
  start: () => void;
  setSessionToken: (t: string) => void;
  answer: (bottle: Answer) => void;
  back: () => void;
  endNow: (reason: EndReason) => void;
  reset: () => void;
}

const blankAnswers = (): Answer[] => Array.from({ length: ROUND_COUNT }, () => null);

export const useGame = create<GameState>((set, get) => ({
  banners: [],
  roundBottles: [],
  currentRound: 0,
  answers: blankAnswers(),
  startedAt: null,
  endedAt: null,
  endReason: null,
  sessionToken: null,
  start: () => {
    const banners = pickRoundBanners(BANNERS, ROUND_COUNT);
    const roundBottles = pickRoundBottles(banners, MATCHES, BOTTLES);
    set({
      banners,
      roundBottles,
      currentRound: 0,
      answers: blankAnswers(),
      startedAt: Date.now(),
      endedAt: null,
      endReason: null,
    });
  },
  setSessionToken: (t) => set({ sessionToken: t }),
  answer: (bottle) => {
    const { currentRound, answers } = get();
    if (currentRound >= ROUND_COUNT) return;
    const next = [...answers];
    next[currentRound] = bottle;
    set({ answers: next, currentRound: currentRound + 1 });
  },
  back: () => {
    const { currentRound } = get();
    if (currentRound === 0) return;
    set({ currentRound: currentRound - 1 });
  },
  endNow: (reason) => {
    if (get().endedAt) return;
    set({ endedAt: Date.now(), endReason: reason });
  },
  reset: () =>
    set({
      banners: [],
      roundBottles: [],
      currentRound: 0,
      answers: blankAnswers(),
      startedAt: null,
      endedAt: null,
      endReason: null,
      sessionToken: null,
    }),
}));
