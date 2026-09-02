export type RallyStatus = 'past' | 'current' | 'upcoming';

export interface Rally {
  id: string;
  round: number;
  name: string;
  fullName: string;
  dates: string;
  month: string;
  status: RallyStatus;
  wolfBooth: boolean;
  ambassador?: string | null;
}

// Full FIA WRC 2026 calendar (14 rounds).
// Source: official WRC 2026 calendar image supplied by Wolf.
// wolfBooth = true → Wolf Power Space with the Match It Up game is on-site.
// The 7 wolfBooth rallies are the ones Toni confirmed by email.
export const WRC_RALLIES: Rally[] = [
  { id: 'monaco',       round: 1,  name: 'Monaco',       fullName: 'Rallye Monte-Carlo',        dates: '22–25 Jan', month: 'Jan', status: 'past',     wolfBooth: true },
  { id: 'sweden',       round: 2,  name: 'Sweden',       fullName: 'Rally Sweden',              dates: '12–15 Feb', month: 'Feb', status: 'past',     wolfBooth: true },
  { id: 'kenya',        round: 3,  name: 'Kenya',        fullName: 'Safari Rally Kenya',        dates: '12–15 Mar', month: 'Mar', status: 'past',     wolfBooth: false },
  { id: 'croatia',      round: 4,  name: 'Croatia',      fullName: 'Croatia Rally',             dates: '09–12 Apr', month: 'Apr', status: 'past',     wolfBooth: false },
  { id: 'canarias',     round: 5,  name: 'Gran Canaria', fullName: 'Rally Islas Canarias',      dates: '23–26 Apr', month: 'Apr', status: 'past',     wolfBooth: true },
  { id: 'portugal',     round: 6,  name: 'Portugal',     fullName: 'Vodafone Rally de Portugal',dates: '07–10 May', month: 'May', status: 'past',     wolfBooth: false },
  { id: 'japan',        round: 7,  name: 'Japan',        fullName: 'Rally Japan',               dates: '28–31 May', month: 'May', status: 'past',     wolfBooth: false },
  { id: 'greece',       round: 8,  name: 'Greece',       fullName: 'EKO Acropolis Rally Greece',dates: '25–28 Jun', month: 'Jun', status: 'past',     wolfBooth: true },
  { id: 'estonia',      round: 9,  name: 'Estonia',      fullName: 'Rally Estonia',             dates: '16–19 Jul', month: 'Jul', status: 'upcoming', wolfBooth: false },
  { id: 'finland',      round: 10, name: 'Finland',      fullName: 'Secto Rally Finland',       dates: '30 Jul – 02 Aug', month: 'Aug', status: 'upcoming', wolfBooth: true, ambassador: 'Marcus Grönholm' },
  { id: 'paraguay',     round: 11, name: 'Paraguay',     fullName: 'Ueno Rally del Paraguay',   dates: '27–30 Aug', month: 'Aug', status: 'upcoming', wolfBooth: true },
  { id: 'chile',        round: 12, name: 'Chile',        fullName: 'Rally Chile Bío Bío',       dates: '10–13 Sep', month: 'Sep', status: 'upcoming', wolfBooth: false },
  { id: 'italy',        round: 13, name: 'Italy',        fullName: 'Rally Italia (Sardinia)',   dates: '01–04 Oct', month: 'Oct', status: 'upcoming', wolfBooth: true },
  { id: 'saudi_arabia', round: 14, name: 'Saudi Arabia', fullName: 'Rally Saudi Arabia',        dates: '12–15 Nov', month: 'Nov', status: 'upcoming', wolfBooth: false },
];
