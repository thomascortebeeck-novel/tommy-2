export type BannerId =
  | '02_transmission'
  | '03_brake_disc'
  | '04_engine'
  | '05_bearing'
  | '06_ev_battery'
  | '07_radiator'
  | '08_steering_wheel'
  | '09_windscreen';

export type BottleId =
  // Engine (5L)
  | 'ecotech_0w8_glv1'
  | 'officialtech_5w30_ms_sfe'
  | 'racing_ester_0w40_ms'
  // Automatic transmission (1L)
  | 'ecotech_multi_vehicle_atf_fe'
  | 'ecotech_cvt_atf_fluid'
  | 'officialtech_dct_fluid'
  // Ball bearing (400G)
  | 'anh_ca_grease_ep2'
  // Brake disc (1L)
  | 'brake_fluid_dot_5_1'
  // EV battery (5L)
  | 'electrum_coolant'
  | 'electrum_lc_coolant_fcev'
  // Radiator (5L)
  | 'coolant_evo_ll_36'
  // Steering (1L)
  | 'central_hydraulic_fluid'
  | 'mineral_fluid_lhm'
  // Windscreen (5L)
  | 'windscreen_washer_22'
  | 'windscreen_washer_summer';

export interface Banner {
  id: BannerId;
  label: string;
  image: string;
}

export interface Bottle {
  id: BottleId;
  label: string;   // full product name — used on Result review row + a11y
  short: string;   // 1–2 line card caption (e.g. "EcoTech 0W-8 GLV-1")
  image: string;
}

export type Answer = BottleId | null;

export interface ScoreResult {
  correct: number;
  wrong: number;
  unanswered: number;
}

export type EndReason = 'completed' | 'timeout';

export interface LeaderboardEntry {
  id?: string;
  nickname: string;
  correctMatches: number;
  timeMs: number;
  bannerSet: BannerId[];
  createdAt: number;
}

export type Medal = 'gold' | 'silver' | 'bronze' | null;

export interface SubmitScoreResult {
  ok: true;
  entryId: string;
  rank: number;
  totalPlays: number;
  percentile: number | null;
  isBest: boolean;
  stub?: boolean;
}

export function medalFor(correct: number): Medal {
  if (correct >= 5) return 'gold';
  if (correct === 4) return 'silver';
  if (correct === 3) return 'bronze';
  return null;
}
