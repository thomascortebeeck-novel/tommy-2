/**
 * Partnership lifecycle for a discovered venue (2026-08-06, operator decision:
 * "partnership-first" — a venue is only published once it has agreed to the
 * pay-on-location arrangement).
 *
 * This is deliberately SEPARATE from `venue_suggestions.status` (the extraction
 * pipeline: suggested → approved → extracting → needs_review → published). The two
 * advance independently: a venue can be fully extracted and still be waiting on a
 * reply, and a self-service venue can be published without ever being pitched.
 *
 *   unknown ──► pitching ──► agreed      (publishable)
 *      │            │
 *      │            ├──────► declined    (archive)
 *      │            └──────► unreachable (no email found / bounced)
 *      │
 *      └───────────────────► agreed      (self-service: nothing to negotiate)
 */

export const PARTNERSHIP_STATUSES = [
  "unknown",
  "pitching",
  "agreed",
  "declined",
  "unreachable",
] as const;

export type PartnershipStatus = (typeof PARTNERSHIP_STATUSES)[number];

const ALLOWED: Readonly<Record<PartnershipStatus, readonly PartnershipStatus[]>> = {
  // Self-service venues jump straight to `agreed` — there is nothing to negotiate.
  unknown: ["pitching", "agreed", "unreachable"],
  pitching: ["agreed", "declined", "unreachable"],
  // Terminal-ish: a venue can always be re-pitched later (they reopen, change owner).
  agreed: ["declined"],
  declined: ["pitching"],
  unreachable: ["pitching"],
};

export function canTransitionPartnership(
  from: PartnershipStatus,
  to: PartnershipStatus
): boolean {
  if (from === to) return true;
  return ALLOWED[from].includes(to);
}

export function assertPartnershipTransition(
  from: PartnershipStatus,
  to: PartnershipStatus
): void {
  if (!canTransitionPartnership(from, to)) {
    throw new Error(`invalid partnership transition: ${from} -> ${to}`);
  }
}

/**
 * The publish gate. A venue may only become bookable once the partnership is
 * settled — otherwise a guest could be sent somewhere that demands payment at the
 * door, which is the exact thing this pipeline exists to prevent.
 */
export function isPublishable(status: PartnershipStatus): boolean {
  return status === "agreed";
}
