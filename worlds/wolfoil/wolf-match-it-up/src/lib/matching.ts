import type { Banner, BannerId, Bottle, BottleId } from '../types';

// 8 car parts (jerrycan intro card omitted per Wolf marketing).
export const BANNERS: Banner[] = [
  { id: '02_transmission',   label: 'Automatic transmission', image: '/parts/02_transmission.png' },
  { id: '03_brake_disc',     label: 'Brake disc',             image: '/parts/03_brake_disc.png' },
  { id: '04_engine',         label: 'Car engine',             image: '/parts/04_engine.png' },
  { id: '05_bearing',        label: 'Ball bearing',           image: '/parts/05_bearing.png' },
  { id: '06_ev_battery',     label: 'EV battery',             image: '/parts/06_ev_battery.png' },
  { id: '07_radiator',       label: 'Radiator',               image: '/parts/07_radiator.png' },
  { id: '08_steering_wheel', label: 'Steering wheel',         image: '/parts/08_steering_wheel.png' },
  { id: '09_windscreen',     label: 'Windscreen',             image: '/parts/09_windscreen.png' },
];

// 15 Wolf products (confirmed matrix from Wolf marketing, Jul 2026).
// `short` is the mobile card caption. Keep it under ~24 chars.
export const BOTTLES: Bottle[] = [
  { id: 'ecotech_0w8_glv1',              label: 'Wolf EcoTech 0W-8 GLV-1 5L',              short: 'EcoTech 0W-8 GLV-1',       image: '/bottles/wolf_ecotech_0w8_glv1.png' },
  { id: 'officialtech_5w30_ms_sfe',      label: 'Wolf OfficialTech 5W-30 MS-SFE 5L',       short: 'OfficialTech 5W-30',       image: '/bottles/wolf_officialtech_5w30_ms_sfe.png' },
  { id: 'racing_ester_0w40_ms',          label: 'Wolf Racing Ester 0W-40 MS 5L',           short: 'Racing Ester 0W-40',       image: '/bottles/wolf_racing_ester_0w40_ms.png' },
  { id: 'ecotech_multi_vehicle_atf_fe',  label: 'Wolf EcoTech Multi Vehicle ATF FE 1L',    short: 'EcoTech Multi ATF FE',     image: '/bottles/wolf_ecotech_multi_vehicle_atf_fe.png' },
  { id: 'ecotech_cvt_atf_fluid',         label: 'Wolf EcoTech CVT-ATF Fluid 1L',           short: 'EcoTech CVT-ATF',          image: '/bottles/wolf_ecotech_cvt_atf_fluid.png' },
  { id: 'officialtech_dct_fluid',        label: 'Wolf OfficialTech DCT Fluid 1L',          short: 'OfficialTech DCT',         image: '/bottles/wolf_officialtech_dct_fluid.png' },
  { id: 'anh_ca_grease_ep2',             label: 'Wolf ANH CA Grease EP 2 400G',            short: 'ANH CA Grease EP 2',       image: '/bottles/wolf_anh_ca_grease_ep2.png' },
  { id: 'brake_fluid_dot_5_1',           label: 'Wolf Brake Fluid DOT 5.1 1L',             short: 'Brake Fluid DOT 5.1',      image: '/bottles/wolf_brake_fluid_dot_5_1.png' },
  { id: 'electrum_coolant',              label: 'Wolf Electrum Coolant 5L',                short: 'Electrum Coolant',         image: '/bottles/wolf_electrum_coolant.png' },
  { id: 'electrum_lc_coolant_fcev',      label: 'Wolf Electrum LC Coolant FCEV 5L',        short: 'Electrum LC Coolant',      image: '/bottles/wolf_electrum_lc_coolant_fcev.png' },
  { id: 'coolant_evo_ll_36',             label: 'Wolf Coolant Evo LL -36°C 5L',            short: 'Coolant Evo LL -36°C',     image: '/bottles/wolf_coolant_evo_ll_36.png' },
  { id: 'central_hydraulic_fluid',       label: 'Wolf Central Hydraulic Fluid 1L',         short: 'Central Hydraulic Fluid',  image: '/bottles/wolf_central_hydraulic_fluid.png' },
  { id: 'mineral_fluid_lhm',             label: 'Wolf Mineral Fluid LHM 1L',               short: 'Mineral Fluid LHM',        image: '/bottles/wolf_mineral_fluid_lhm.png' },
  { id: 'windscreen_washer_22',          label: 'Wolf Windscreen Washer -22°C Ready 5L',   short: 'Windscreen -22°C',         image: '/bottles/wolf_windscreen_washer_22.png' },
  { id: 'windscreen_washer_summer',      label: 'Wolf Windscreen Washer Summer Ready 5L',  short: 'Windscreen Summer',        image: '/bottles/wolf_windscreen_washer_summer.png' },
];

// Matching matrix confirmed with Wolf marketing (Jul 2026).
// Multiple products per part → the game picks one at random each round,
// which lowers the odds of showing the same packshot twice in a session.
export const MATCHES: Record<BannerId, BottleId[]> = {
  '02_transmission':   ['ecotech_multi_vehicle_atf_fe', 'ecotech_cvt_atf_fluid', 'officialtech_dct_fluid'],
  '03_brake_disc':     ['brake_fluid_dot_5_1'],
  '04_engine':         ['ecotech_0w8_glv1', 'officialtech_5w30_ms_sfe', 'racing_ester_0w40_ms'],
  '05_bearing':        ['anh_ca_grease_ep2'],
  '06_ev_battery':     ['electrum_coolant', 'electrum_lc_coolant_fcev'],
  '07_radiator':       ['coolant_evo_ll_36'],
  '08_steering_wheel': ['central_hydraulic_fluid', 'mineral_fluid_lhm'],
  '09_windscreen':     ['windscreen_washer_22', 'windscreen_washer_summer'],
};

export function getBanner(id: BannerId): Banner {
  const b = BANNERS.find((x) => x.id === id);
  if (!b) throw new Error(`Unknown banner ${id}`);
  return b;
}

export function getBottle(id: BottleId): Bottle {
  const b = BOTTLES.find((x) => x.id === id);
  if (!b) throw new Error(`Unknown bottle ${id}`);
  return b;
}

export function isCorrectMatch(bannerId: BannerId, bottleId: BottleId): boolean {
  return MATCHES[bannerId].includes(bottleId);
}
