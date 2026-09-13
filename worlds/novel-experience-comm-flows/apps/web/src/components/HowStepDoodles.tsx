import React from "react";

/**
 * HowStepDoodles — four mini crayon-doodle scenes for the landing "how it
 * works" steps (operator direction 2026-07-05: visuals per step, not just
 * numbers). Same canon as the onboarding scenes: ink strokes, round caps,
 * exactly one magenta accent, mystery "?" where a face would be.
 */

const INK = "#2B1B45";
const MAGENTA = "#C2187A";
const line = { fill: "none", stroke: INK, strokeWidth: 4, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const thin = { ...line, strokeWidth: 2.5 } as const;

/** 1 — tell us your taste: a 5-dot scale with the ?-thumb mid-slide. */
function StepTaste() {
  return (
    <svg viewBox="0 0 120 90" aria-hidden="true" focusable="false" className="h-full w-auto">
      <path d="M18 52 H102" {...line} />
      {[18, 39, 60, 81, 102].map((x) => (
        <circle key={x} cx={x} cy={52} r={3} fill={INK} stroke="none" />
      ))}
      <circle cx={74} cy={52} r={12} {...thin} fill="#fff" />
      <text x={74} y={57} fontSize={13} fontWeight={700} fill={MAGENTA} textAnchor="middle">?</text>
      <path d="M22 30 q4 -8 10 -3 q6 -5 9 2 q2 6 -9 13 q-11 -7 -10 -12 z" {...thin} />
      <path d="M88 24 l-6 12 h9 l-7 13" {...thin} />
    </svg>
  );
}

/** 2 — pick a budget: a small stack of € coins. */
function StepBudget() {
  return (
    <svg viewBox="0 0 120 90" aria-hidden="true" focusable="false" className="h-full w-auto">
      <ellipse cx={48} cy={64} rx={22} ry={9} {...line} />
      <ellipse cx={48} cy={54} rx={22} ry={9} {...line} fill="#fff" />
      <circle cx={82} cy={38} r={16} fill="#fff" stroke={MAGENTA} strokeWidth={4} />
      <text x={82} y={44} fontSize={17} fontWeight={700} fill={MAGENTA} textAnchor="middle">€</text>
      <text x={48} y={59} fontSize={13} fontWeight={700} fill={INK} textAnchor="middle">€</text>
      <path d="M30 24 l4 4 M36 20 l1 5" {...thin} />
    </svg>
  );
}

/** 3 — pick a date: calendar page, one day circled in magenta. */
function StepDate() {
  return (
    <svg viewBox="0 0 120 90" aria-hidden="true" focusable="false" className="h-full w-auto">
      <rect x={28} y={22} width={64} height={52} rx={8} {...line} fill="#fff" />
      <path d="M28 38 H92" {...thin} />
      <path d="M42 16 v12 M78 16 v12" {...line} />
      <g fill={INK} stroke="none">
        <circle cx={44} cy={50} r={2.5} />
        <circle cx={60} cy={50} r={2.5} />
        <circle cx={44} cy={63} r={2.5} />
        <circle cx={60} cy={63} r={2.5} />
      </g>
      <circle cx={77} cy={61} r={9} fill="none" stroke={MAGENTA} strokeWidth={3.5} />
    </svg>
  );
}

/** 4 — we arrange the rest: sealed envelope, "?" wax seal, sparkles. */
function StepSealed() {
  return (
    <svg viewBox="0 0 120 90" aria-hidden="true" focusable="false" className="h-full w-auto">
      <rect x={26} y={28} width={68} height={44} rx={7} {...line} fill="#fff" />
      <path d="M26 32 L60 54 L94 32" {...line} />
      <circle cx={60} cy={54} r={11} fill={MAGENTA} stroke="none" />
      <text x={60} y={59} fontSize={13} fontWeight={800} fill="#fff" textAnchor="middle">?</text>
      <path d="M100 22 l3 3 M106 18 l1 4 M14 60 l4 2" {...thin} />
    </svg>
  );
}

export const STEP_DOODLES = [StepTaste, StepBudget, StepDate, StepSealed] as const;
