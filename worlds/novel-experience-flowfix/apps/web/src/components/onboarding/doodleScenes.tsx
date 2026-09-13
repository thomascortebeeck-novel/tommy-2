import React from "react";

/**
 * doodleScenes — the 25 hand-drawn "crayon doodle" scenes for the onboarding
 * taste scales (spec §8): 5 axes × 5 positions, each an authored visual joke.
 *
 * Character canon: round head whose face IS a big "?" (the mystery mark),
 * no hair (gender-neutral), thick round-cap ink strokes, exactly ONE magenta
 * accent prop per scene. Scenes are decorative (aria-hidden) — the radio
 * labels in DoodleScale carry the semantics.
 */

export const INK = "#2B1B45";
export const MAGENTA = "#C2187A";

export type DoodleAxisKey =
  | "active_calm"
  | "handson_spectator"
  | "novelty_comfort"
  | "heady_sensory"
  | "lively_intimate";

/** Shared stroke sets — the "crayon" look. */
const line = {
  fill: "none",
  stroke: INK,
  strokeWidth: 4.5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;
const thin = { ...line, strokeWidth: 2.5 } as const;

/** Hairless doodle head: wobbly circle + "?" face (the mystery mark IS the face). */
export function DoodleHead({
  cx,
  cy,
  r = 15,
  mark = "?",
  markSize = 15,
  accessory,
  tilt = 0,
}: {
  cx: number;
  cy: number;
  r?: number;
  mark?: string;
  markSize?: number;
  accessory?: "sunglasses" | "glasses3d" | "eyepatch";
  tilt?: number;
}) {
  return (
    <g transform={tilt ? `rotate(${tilt} ${cx} ${cy})` : undefined}>
      <circle cx={cx} cy={cy} r={r} {...line} />
      <text
        x={cx}
        y={cy + markSize * 0.36}
        fontSize={markSize}
        fontWeight={700}
        fill={INK}
        textAnchor="middle"
        style={{ fontFamily: "inherit" }}
      >
        {mark}
      </text>
      {accessory === "sunglasses" && (
        <g {...thin}>
          <rect x={cx - r * 0.85} y={cy - r * 0.45} width={r * 0.7} height={r * 0.5} rx={2} fill={INK} />
          <rect x={cx + r * 0.15} y={cy - r * 0.45} width={r * 0.7} height={r * 0.5} rx={2} fill={INK} />
          <path d={`M${cx - r * 0.15} ${cy - r * 0.2} h${r * 0.3}`} />
        </g>
      )}
      {accessory === "glasses3d" && (
        <g {...thin}>
          <rect x={cx - r * 0.85} y={cy - r * 0.4} width={r * 0.7} height={r * 0.5} rx={1} fill="#7C83EB" opacity={0.85} />
          <rect x={cx + r * 0.15} y={cy - r * 0.4} width={r * 0.7} height={r * 0.5} rx={1} fill={MAGENTA} opacity={0.85} />
          <path d={`M${cx - r * 0.15} ${cy - r * 0.15} h${r * 0.3}`} />
        </g>
      )}
      {accessory === "eyepatch" && (
        <g>
          <circle cx={cx - r * 0.4} cy={cy - r * 0.15} r={r * 0.32} fill={INK} />
          <path d={`M${cx - r} ${cy - r * 0.45} L${cx + r * 0.9} ${cy - r * 0.6}`} {...thin} />
        </g>
      )}
    </g>
  );
}

/** Scene shell: fixed stage, decorative, optional default ground squiggle. */
function Shell({ children, ground = true }: { children: React.ReactNode; ground?: boolean }) {
  return (
    <svg viewBox="0 0 240 170" aria-hidden="true" focusable="false" className="h-full w-auto">
      {ground && <path d="M36 152 q42 4 84 0 t84 0" stroke={`${INK}22`} strokeWidth={3} fill="none" strokeLinecap="round" />}
      {children}
    </svg>
  );
}

/* ────────────────────────── active_calm (Chill → Avontuurlijk) ────────────────────────── */

/** 1/5 — hammock on the beach, sunglasses on, cocktail in reach. */
function CalmHammock() {
  return (
    <Shell>
      <circle cx={210} cy={34} r={10} {...thin} />
      <g {...thin}>
        <path d="M210 18 v-6 M210 50 v6 M194 34 h-6 M226 34 h6 M199 23 l-4 -4 M221 23 l4 -4" />
      </g>
      <path d="M46 152 L52 108 M180 152 L174 104" {...line} />
      <path d="M52 112 C 90 142, 140 142, 174 108" {...line} />
      <DoodleHead cx={86} cy={114} r={13} accessory="sunglasses" tilt={-12} />
      <path d="M99 122 C 115 130, 130 130, 145 124" {...line} />
      <path d="M145 124 q10 -3 14 -9" {...line} />
      <path d="M104 128 q2 12 8 14" {...line} />
      <text x={58} y={84} fontSize={13} fontWeight={500} fill={INK}>z z</text>
      <path d="M196 152 v-20 M186 132 h20" {...thin} />
      <path d="M188 118 L204 118 L196 129 Z" fill={MAGENTA} stroke="none" />
      <path d="M196 129 v3 M200 114 l7 -9" {...thin} />
    </Shell>
  );
}

/** 2/5 — deck chair, feet up, book. */
function CalmDeckChair() {
  return (
    <Shell>
      <path d="M84 130 L70 100 M78 130 L132 127 M88 130 L96 152 M120 128 L112 152" {...line} />
      <DoodleHead cx={78} cy={84} r={14} tilt={-10} />
      <path d="M84 98 C 92 112, 100 118, 112 122" {...line} />
      <path d="M112 122 L146 115" {...line} />
      <path d="M138 129 h20 M148 129 v23" {...thin} />
      <path d="M92 106 q8 4 14 3" {...line} />
      <g fill="none" stroke={MAGENTA} strokeWidth={3} strokeLinecap="round">
        <path d="M104 102 q7 -6 13 0 q7 -6 13 0" />
        <path d="M104 102 v6 q7 -5 13 0 q7 -5 13 0 v-6" />
      </g>
    </Shell>
  );
}

/** 3/5 — strolling with an ice cream. */
function CalmStroll() {
  return (
    <Shell>
      <DoodleHead cx={116} cy={74} r={15} />
      <path d="M116 89 L114 124" {...line} />
      <path d="M114 124 L98 152 M114 124 q12 10 16 26" {...line} />
      <path d="M115 96 q-14 8 -18 16" {...line} />
      <path d="M115 98 q14 2 21 -7" {...line} />
      <path d="M136 90 L146 90 L141 103 Z" {...thin} />
      <circle cx={141} cy={84} r={6.5} fill={MAGENTA} stroke="none" />
      <path d="M88 148 q-9 3 -14 0" {...thin} />
    </Shell>
  );
}

/** 4/5 — proper hike: slope, backpack, stick, summit flag. */
function CalmHike() {
  return (
    <Shell ground={false}>
      <path d="M30 158 C 90 150, 150 118, 208 92" stroke={`${INK}22`} strokeWidth={3} fill="none" strokeLinecap="round" />
      <path d="M204 90 v-18 M204 72 l13 4 -13 5" {...thin} />
      <rect x={102} y={76} width={16} height={23} rx={7} fill={MAGENTA} stroke="none" />
      <DoodleHead cx={121} cy={58} r={14} tilt={8} />
      <path d="M121 72 L128 106" {...line} />
      <path d="M128 106 L143 121 M128 106 L114 133" {...line} />
      <path d="M123 84 q9 4 15 6" {...line} />
      <path d="M139 92 L151 128" {...thin} />
    </Shell>
  );
}

/** 5/5 — riding a huge wave, arms flailing. */
function CalmWave() {
  return (
    <Shell ground={false}>
      <path d="M14 148 C 20 92, 44 44, 88 40 C 116 38, 132 54, 128 70 C 125 82, 112 84, 106 76 C 102 70, 108 62, 114 66" {...line} />
      <path d="M14 148 C 60 138, 140 150, 226 144" {...line} />
      <g {...thin}>
        <path d="M36 108 q7 -8 2 -15 M56 76 q8 -7 3 -14 M92 50 q9 -3 8 -11" />
        <path d="M126 88 q7 3 6 9 M136 100 q7 3 6 9" />
      </g>
      <path d="M142 134 L204 118" stroke={MAGENTA} strokeWidth={6} strokeLinecap="round" fill="none" />
      <DoodleHead cx={176} cy={82} r={13} tilt={-10} />
      <path d="M176 95 q-4 12 -6 22" {...line} />
      <path d="M170 117 L156 129 M170 117 L186 125" {...line} />
      <path d="M175 100 q-15 -8 -14 -20" {...line} />
      <path d="M176 100 q16 -5 20 -15" {...line} />
      <g {...thin}>
        <path d="M150 60 l-4 -7 M164 52 l0 -8 M190 54 l5 -7" />
      </g>
    </Shell>
  );
}

/* ─────────────────── handson_spectator (Toeschouwer → Zelf doen) ─────────────────── */

/** 1/5 — slumped in the cinema, popcorn, 3D glasses. */
function SpecCinema() {
  return (
    <Shell>
      <rect x={98} y={110} width={44} height={40} rx={9} {...line} />
      <DoodleHead cx={121} cy={98} r={14} accessory="glasses3d" tilt={10} />
      <path d="M108 114 q12 7 24 0" {...thin} />
      <rect x={34} y={138} width={46} height={14} rx={6} {...thin} />
      <rect x={162} y={138} width={46} height={14} rx={6} {...thin} />
      <path d="M62 116 L68 94 L88 94 L94 116 Z M78 94 v22" {...thin} />
      <g fill={INK} stroke="none">
        <circle cx={70} cy={90} r={2.6} />
        <circle cx={78} cy={87} r={2.6} />
        <circle cx={86} cy={90} r={2.6} />
        <circle cx={74} cy={84} r={2.6} />
      </g>
    </Shell>
  );
}

/** 2/5 — polite clap on a stool by the stage. */
function SpecClap() {
  return (
    <Shell>
      <path d="M28 118 h36 M62 118 v34" {...thin} />
      <path d="M96 128 h30 M101 128 L95 152 M121 128 L127 152" {...line} />
      <DoodleHead cx={111} cy={84} r={14} />
      <path d="M111 98 L111 126" {...line} />
      <path d="M106 128 L100 152 M118 128 L124 152" {...line} />
      <path d="M111 104 q-13 -3 -15 -11" {...line} />
      <path d="M111 104 q13 -3 15 -11" {...line} />
      <g stroke={MAGENTA} strokeWidth={2.5} strokeLinecap="round" fill="none">
        <path d="M105 86 l-5 -5 M117 86 l5 -5 M111 83 v-6" />
      </g>
    </Shell>
  );
}

/** 3/5 — foot tapping, fingers snapping, one note out. */
function SpecFootTap() {
  return (
    <Shell>
      <DoodleHead cx={118} cy={76} r={15} />
      <path d="M118 91 L118 126" {...line} />
      <path d="M118 126 L106 152" {...line} />
      <path d="M118 126 q15 7 17 17" {...line} />
      <g {...thin}>
        <path d="M128 150 q7 4 13 0 M132 156 q6 3 11 0" />
      </g>
      <path d="M118 100 q-11 6 -8 15" {...line} />
      <path d="M118 100 q13 -4 17 -13" {...line} />
      <g {...thin}>
        <path d="M138 82 l5 -4 M141 87 l6 -2" />
      </g>
      <g fill={MAGENTA} stroke="none">
        <ellipse cx={152} cy={64} rx={4} ry={3.2} />
      </g>
      <path d="M155.6 63 V46 q5 2 6 7" stroke={MAGENTA} strokeWidth={2.5} fill="none" strokeLinecap="round" />
    </Shell>
  );
}

/** 4/5 — hands in the clay at the pottery wheel. */
function SpecPottery() {
  return (
    <Shell>
      <path d="M120 152 v-13" {...line} />
      <ellipse cx={120} cy={135} rx={27} ry={6.5} {...line} />
      <path d="M108 128 q3 -15 12 -15 q10 0 12 15 z" fill={MAGENTA} stroke="none" />
      <DoodleHead cx={76} cy={92} r={14} tilt={6} />
      <path d="M79 106 L86 130" {...line} />
      <path d="M86 130 L72 140 L83 152" {...line} />
      <path d="M82 112 q16 3 25 7" {...line} />
      <path d="M83 119 q14 5 23 6" {...line} />
      <g fill={INK} stroke="none">
        <circle cx={94} cy={104} r={2.2} />
        <circle cx={146} cy={112} r={2.2} />
        <circle cx={138} cy={100} r={2.2} />
        <circle cx={104} cy={96} r={2.2} />
      </g>
    </Shell>
  );
}

/** 5/5 — full breakdance headspin (on the "?" head, obviously). */
function SpecBreakdance() {
  return (
    <Shell>
      <circle cx={120} cy={98} r={54} {...thin} strokeDasharray="9 11" opacity={0.6} />
      <DoodleHead cx={120} cy={136} r={15} tilt={180} />
      <path d="M120 121 L122 92" {...line} />
      <path d="M122 92 L100 64 M122 92 L146 66" {...line} />
      <path d="M121 110 q-16 6 -26 2" {...line} />
      <path d="M121 106 q14 6 22 2" {...line} />
      <g fill={MAGENTA} stroke="none">
        <path d="M70 82 q-6 10 0 14 q6 -4 0 -14" />
        <path d="M172 76 q-6 10 0 14 q6 -4 0 -14" />
      </g>
    </Shell>
  );
}

/* ─────────────────── novelty_comfort (Vertrouwd → Verrassing) ─────────────────── */

/** 1/5 — the usual armchair: slippers, mug, map-pin already on the phone. */
function NovArmchair() {
  return (
    <Shell>
      <rect x={74} y={100} width={72} height={24} rx={9} {...line} />
      <rect x={58} y={112} width={17} height={38} rx={8} {...line} />
      <rect x={145} y={112} width={17} height={38} rx={8} {...line} />
      <path d="M76 136 h68" {...line} />
      <DoodleHead cx={110} cy={80} r={14} tilt={-4} />
      <path d="M100 138 q-2 8 -6 14 M120 138 q2 8 6 14" {...thin} />
      <ellipse cx={90} cy={154} rx={7} ry={3.2} {...thin} />
      <ellipse cx={130} cy={154} rx={7} ry={3.2} {...thin} />
      <path d="M124 96 q14 -2 24 -6" {...line} />
      <rect x={148} y={72} width={14} height={22} rx={3} {...thin} />
      <circle cx={155} cy={80} r={3.2} fill={MAGENTA} stroke="none" />
      <path d="M155 83 v5" stroke={MAGENTA} strokeWidth={2.5} strokeLinecap="round" fill="none" />
    </Shell>
  );
}

/** 2/5 — comfortably on-route, phone at the waist. */
function NovDottedLine() {
  return (
    <Shell ground={false}>
      <path
        d="M28 150 C 80 146, 160 146, 216 140"
        stroke={MAGENTA}
        strokeWidth={4}
        strokeLinecap="round"
        fill="none"
        strokeDasharray="0.1 12"
      />
      <DoodleHead cx={118} cy={78} r={15} />
      <path d="M118 93 L117 124" {...line} />
      <path d="M117 124 L105 150 M117 124 L133 148" {...line} />
      <path d="M118 100 q9 4 11 7" {...line} />
      <rect x={126} y={104} width={11} height={17} rx={3} {...thin} />
      <path d="M118 100 q-11 6 -13 13" {...line} />
    </Shell>
  );
}

/** 3/5 — a small detour: peeking past the signpost. */
function NovSignpost() {
  return (
    <Shell ground={false}>
      <path d="M96 152 C 120 142, 150 144, 182 132" stroke={`${INK}22`} strokeWidth={3} fill="none" strokeLinecap="round" />
      <path d="M92 150 C 66 140, 50 126, 40 110" stroke={`${INK}33`} strokeWidth={3} fill="none" strokeLinecap="round" strokeDasharray="7 9" />
      <path d="M74 152 V84" {...line} />
      <path d="M74 90 h42 l9 6 -9 6 h-42 z" fill={MAGENTA} stroke="none" />
      <path d="M74 112 h-28 l-9 6 9 6 h28 z" {...thin} />
      <DoodleHead cx={130} cy={84} r={14} tilt={-14} />
      <path d="M130 98 L130 130" {...line} />
      <path d="M130 130 L120 152 M130 130 L142 152" {...line} />
      <path d="M130 104 q-9 -6 -7 -13" {...line} />
      <path d="M130 108 q10 4 12 10" {...line} />
    </Shell>
  );
}

/** 4/5 — off the beaten path, compass out, knees high. */
function NovBushwhack() {
  return (
    <Shell>
      <g {...thin}>
        <path d="M40 150 q4 -14 14 -10 q4 -10 14 -4 q8 -6 10 4 q6 2 2 10" />
        <path d="M96 152 q4 -12 12 -9 q4 -9 13 -3 q7 -5 9 4" />
        <path d="M168 150 q4 -13 13 -9 q4 -9 13 -3 q7 -5 9 5 q5 3 1 7" />
      </g>
      <DoodleHead cx={126} cy={68} r={14} tilt={6} />
      <path d="M126 82 L124 108" {...line} />
      <path d="M124 108 q17 1 19 14 M124 108 L112 140" {...line} />
      <path d="M125 88 q14 1 18 7" {...line} />
      <path d="M125 92 q-12 4 -14 10" {...line} />
      <circle cx={151} cy={98} r={7} {...thin} />
      <path d="M148 101 L154 95" stroke={MAGENTA} strokeWidth={2.5} strokeLinecap="round" fill="none" />
    </Shell>
  );
}

/** 5/5 — eyepatch on, map out, shovel at the X. */
function NovPirateX() {
  return (
    <Shell>
      <path d="M40 148 C 78 140, 126 146, 156 140" {...thin} strokeDasharray="7 9" opacity={0.6} />
      <DoodleHead cx={100} cy={72} r={15} accessory="eyepatch" />
      <path d="M100 87 L100 124" {...line} />
      <path d="M100 124 L88 152 M100 124 L114 150" {...line} />
      <path d="M100 94 q-12 4 -16 10" {...line} />
      <path d="M100 94 q14 4 18 10" {...line} />
      <rect x={74} y={100} width={48} height={32} rx={2} {...thin} />
      <path d="M74 100 q-5 4 -2 8 M122 132 q5 -4 2 -8" {...thin} />
      <path d="M84 112 q10 8 18 2 q8 -6 14 2" {...thin} strokeDasharray="4 5" />
      <g stroke={MAGENTA} strokeWidth={5} strokeLinecap="round" fill="none">
        <path d="M162 132 l16 16 M178 132 l-16 16" />
      </g>
      <path d="M196 104 L204 132 M191 100 l10 7" {...thin} />
      <path d="M204 132 q9 2 8 10 q-1 8 -10 6 q-6 -2 -4 -9 z" {...thin} />
    </Shell>
  );
}

/* ─────────────────── heady_sensory (Zintuiglijk → Intellectueel) ─────────────────── */

/** 1/5 — head fully inside a comically oversized wine glass. */
function HeadWineNose() {
  return (
    <Shell>
      <path d="M92 54 q0 46 30 46 q30 0 30 -46" {...thin} />
      <path d="M92 54 h60" {...thin} />
      <path d="M122 100 v34 M104 136 h36" {...thin} />
      <path d="M100 74 h44" stroke={MAGENTA} strokeWidth={4} strokeLinecap="round" fill="none" />
      <DoodleHead cx={124} cy={74} r={12} tilt={18} markSize={13} />
      <path d="M158 122 C 150 106, 142 92, 136 82" {...line} />
      <path d="M158 122 L152 152 M158 122 L172 148" {...line} />
      <path d="M150 106 q-15 -4 -23 -10" {...line} />
      <g {...thin}>
        <path d="M104 46 q4 -8 0 -14 M120 42 q4 -8 0 -13 M138 46 q4 -8 0 -14" />
      </g>
    </Shell>
  );
}

/** 2/5 — eyes closed, smelling a flower. */
function HeadFlower() {
  return (
    <Shell>
      <DoodleHead cx={112} cy={80} r={15} tilt={-8} />
      <path d="M112 95 L112 128" {...line} />
      <path d="M112 128 L102 152 M112 128 L124 152" {...line} />
      <path d="M112 102 q-14 -4 -17 -13" {...line} />
      <path d="M112 106 q9 4 10 10" {...line} />
      <g stroke={MAGENTA} strokeWidth={2.5} strokeLinecap="round" fill="none">
        <path d="M88 82 q-6 -6 0 -10 q-8 -2 -4 -9 q6 -4 9 2 q4 -7 9 -1 q6 4 0 9 q6 5 -2 9 q-4 5 -9 1 z" />
      </g>
      <circle cx={90} cy={74} r={2.5} fill={INK} stroke="none" />
      <path d="M92 86 v10" {...thin} />
      <g {...thin}>
        <path d="M98 62 q4 -7 0 -12 M106 58 q4 -7 0 -12" />
      </g>
    </Shell>
  );
}

/** 3/5 — chin-scratch: a ?-head thinking "?". */
function HeadHmm() {
  return (
    <Shell>
      <DoodleHead cx={120} cy={84} r={15} tilt={6} />
      <path d="M120 99 L120 130" {...line} />
      <path d="M120 130 L108 152 M120 130 L132 152" {...line} />
      <path d="M120 106 q-8 -4 -6 -12" {...line} />
      <path d="M110 114 h20" {...line} />
      <circle cx={142} cy={62} r={2.5} fill={INK} stroke="none" />
      <circle cx={150} cy={50} r={3.5} fill={INK} stroke="none" />
      <ellipse cx={166} cy={34} rx={19} ry={14} {...thin} />
      <text x={166} y={40} fontSize={16} fontWeight={700} fill={MAGENTA} textAnchor="middle" style={{ fontFamily: "inherit" }}>
        ?
      </text>
    </Shell>
  );
}

/** 4/5 — hunched over the puzzle, gears turning, bulb coming on. */
function HeadPuzzle() {
  return (
    <Shell>
      <path d="M76 128 h88 M84 128 v24 M156 128 v24" {...thin} />
      <DoodleHead cx={102} cy={92} r={14} tilt={12} />
      <path d="M106 106 q7 10 8 20" {...line} />
      <path d="M110 112 q12 8 20 12" {...line} />
      <g {...thin}>
        <rect x={132} y={116} width={13} height={11} rx={2} />
        <circle cx={138.5} cy={114} r={2.6} />
        <rect x={150} y={118} width={12} height={9} rx={2} />
        <circle cx={162} cy={122} r={2.4} />
      </g>
      <g {...thin}>
        <circle cx={72} cy={56} r={9} />
        <path d="M72 44 v-4 M72 68 v4 M60 56 h-4 M84 56 h4 M63 47 l-3 -3 M81 65 l3 3 M63 65 l-3 3 M81 47 l3 -3" />
        <circle cx={92} cy={42} r={6} />
        <path d="M92 33 v-3 M92 51 v3 M83 42 h-3 M101 42 h3" />
      </g>
      <g stroke={MAGENTA} strokeWidth={2.5} strokeLinecap="round" fill="none">
        <circle cx={130} cy={50} r={6.5} />
        <path d="M127 57 h6 M128 61 h4 M130 38 v-5 M119 44 l-4 -3 M141 44 l4 -3" />
      </g>
    </Shell>
  );
}

/** 5/5 — burst through the door, key raised, padlock beaten. */
function HeadEscape() {
  return (
    <Shell>
      <path d="M42 152 V72 L84 64 V148 Z" {...thin} />
      <path d="M84 146 q28 8 42 6" {...thin} strokeDasharray="6 8" opacity={0.6} />
      <DoodleHead cx={140} cy={72} r={15} tilt={-6} />
      <path d="M140 87 L140 116" {...line} />
      <path d="M140 116 L122 140 M140 116 L162 134" {...line} />
      <path d="M140 94 q16 -10 19 -21" {...line} />
      <path d="M140 98 q-12 2 -17 8" {...line} />
      <g stroke={MAGENTA} strokeWidth={2.5} strokeLinecap="round" fill="none">
        <circle cx={160} cy={64} r={4.5} />
        <path d="M164 66 l12 3 M172 68 v5 M176 69 v4" />
      </g>
      <g {...thin}>
        <rect x={190} y={136} width={14} height={11} rx={2} />
        <path d="M193 136 v-6 q0 -6 6 -6 q5 0 6 4" />
      </g>
      <g fill={INK} stroke="none">
        <circle cx={112} cy={52} r={2.2} />
        <circle cx={166} cy={44} r={2.2} />
        <circle cx={122} cy={38} r={2.2} />
        <circle cx={182} cy={92} r={2.2} />
      </g>
    </Shell>
  );
}

/* ─────────────────── lively_intimate (Intiem → Levendig) ─────────────────── */

/** 1/5 — a tiny table, one candle, just the two of them. */
function LivCandle() {
  return (
    <Shell>
      <ellipse cx={120} cy={124} rx={20} ry={5} {...line} />
      <path d="M120 129 v23" {...thin} />
      <rect x={117} y={105} width={6} height={17} rx={2.5} fill={MAGENTA} stroke="none" />
      <path d="M120 98 q-3 5 0 8 q3 -3 0 -8" {...thin} />
      <DoodleHead cx={82} cy={96} r={14} tilt={10} />
      <path d="M84 110 L86 140" {...line} />
      <path d="M86 118 q12 4 15 6" {...line} />
      <DoodleHead cx={158} cy={96} r={13} tilt={-10} markSize={13} />
      <path d="M156 109 L154 140" {...line} />
      <path d="M155 118 q-12 4 -15 6" {...line} />
    </Shell>
  );
}

/** 2/5 — two under one blanket, two mugs. */
function LivBlanket() {
  return (
    <Shell>
      <rect x={56} y={110} width={128} height={17} rx={8} {...thin} />
      <path d="M60 144 h120 M62 144 v8 M178 144 v8" {...thin} />
      <DoodleHead cx={96} cy={100} r={14} tilt={6} />
      <DoodleHead cx={134} cy={100} r={13} tilt={-6} markSize={13} />
      <path d="M72 144 C 76 120, 106 114, 118 120 C 134 110, 162 120, 166 144" stroke={MAGENTA} strokeWidth={3.5} strokeLinecap="round" fill="#C2187A14" />
      <g {...thin}>
        <rect x={84} y={112} width={10} height={9} rx={2} />
        <rect x={144} y={112} width={10} height={9} rx={2} />
        <path d="M89 108 q3 -5 0 -8 M149 108 q3 -5 0 -8" />
      </g>
    </Shell>
  );
}

/** 3/5 — three glasses meet in the middle. */
function LivClink() {
  return (
    <Shell>
      <DoodleHead cx={64} cy={92} r={13} tilt={10} markSize={13} />
      <path d="M66 105 L66 138 M66 138 L58 152 M66 138 L76 152" {...line} />
      <DoodleHead cx={120} cy={78} r={14} />
      <path d="M120 92 L120 130 M120 130 L110 152 M120 130 L130 152" {...line} />
      <DoodleHead cx={176} cy={92} r={13} tilt={-10} markSize={13} />
      <path d="M174 105 L174 138 M174 138 L166 152 M174 138 L184 152" {...line} />
      <path d="M70 112 q24 -10 36 -6" {...line} />
      <path d="M170 112 q-24 -10 -36 -6" {...line} />
      <path d="M120 98 q1 3 1 6" {...line} />
      <g {...thin}>
        <path d="M104 96 l5 10 M110 94 l-1 12 M136 96 l-5 10 M130 94 l1 12 M121 90 v14" />
      </g>
      <g stroke={MAGENTA} strokeWidth={2.5} strokeLinecap="round" fill="none">
        <path d="M114 82 l-4 -6 M126 82 l4 -6 M120 80 v-8" />
      </g>
    </Shell>
  );
}

/** 4/5 — a bit of buzz at the bar. */
function LivBar() {
  return (
    <Shell>
      <path d="M40 120 h160 M46 120 v32 M194 120 v32" {...thin} />
      <ellipse cx={86} cy={136} rx={9} ry={3} {...thin} />
      <path d="M86 139 v13" {...thin} />
      <DoodleHead cx={86} cy={94} r={14} />
      <path d="M86 108 L86 132" {...line} />
      <path d="M86 114 q11 2 14 4" {...line} />
      <circle cx={142} cy={102} r={10} {...thin} />
      <path d="M134 112 q8 6 16 0" {...thin} />
      <circle cx={172} cy={98} r={10} {...thin} />
      <path d="M164 108 q8 6 16 0" {...thin} />
      <g {...thin}>
        <rect x={104} y={110} width={8} height={10} rx={1.5} />
        <rect x={126} y={112} width={7} height={8} rx={1.5} />
      </g>
      <g fill={MAGENTA} stroke="none">
        <ellipse cx={54} cy={70} rx={3.6} ry={3} />
        <ellipse cx={198} cy={62} rx={3.6} ry={3} />
      </g>
      <g stroke={MAGENTA} strokeWidth={2.5} strokeLinecap="round" fill="none">
        <path d="M57.3 69 V54 q4 2 5 6 M201.3 61 V46 q4 2 5 6" />
      </g>
    </Shell>
  );
}

/** 5/5 — crowd-surfing under the disco ball. */
function LivCrowdSurf() {
  return (
    <Shell ground={false}>
      <path d="M120 14 v12" {...thin} />
      <g stroke={MAGENTA} strokeWidth={2.5} strokeLinecap="round" fill="none">
        <circle cx={120} cy={38} r={12} />
        <path d="M108 38 h24 M120 26 v24 M111 31 q9 6 18 0 M111 45 q9 -6 18 0" />
      </g>
      <g {...thin}>
        <path d="M100 32 l-5 -3 M140 32 l5 -3 M104 48 l-5 4 M136 48 l5 4" />
      </g>
      {[52, 86, 120, 154, 188].map((x, i) => (
        <g key={x}>
          <circle cx={x} cy={136 + (i % 2) * 4} r={8.5} {...thin} />
          <path d={`M${x - 4} ${128 + (i % 2) * 4} L${x - 12} ${106 + (i % 2) * 4}`} {...thin} />
          <path d={`M${x + 4} ${128 + (i % 2) * 4} L${x + 12} ${106 + (i % 2) * 4}`} {...thin} />
        </g>
      ))}
      <DoodleHead cx={74} cy={86} r={13} tilt={-14} markSize={13} />
      <path d="M87 90 C 105 94, 125 92, 142 88" {...line} />
      <path d="M142 88 q12 -4 16 -10 M142 88 q11 3 15 0" {...line} />
      <path d="M100 92 q-3 11 -9 13" {...line} />
      <path d="M120 90 q5 -12 12 -13" {...line} />
    </Shell>
  );
}

/* ────────────────────────────── registry ────────────────────────────── */

export const DOODLE_SCENES: Record<DoodleAxisKey, Array<() => React.JSX.Element>> = {
  active_calm: [CalmHammock, CalmDeckChair, CalmStroll, CalmHike, CalmWave],
  handson_spectator: [SpecCinema, SpecClap, SpecFootTap, SpecPottery, SpecBreakdance],
  novelty_comfort: [NovArmchair, NovDottedLine, NovSignpost, NovBushwhack, NovPirateX],
  heady_sensory: [HeadWineNose, HeadFlower, HeadHmm, HeadPuzzle, HeadEscape],
  lively_intimate: [LivCandle, LivBlanket, LivClink, LivBar, LivCrowdSurf],
};
