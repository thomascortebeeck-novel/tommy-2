/**
 * Shared marketing audience filter builder (Task 5). Extracted from
 * routes/marketing.ts so both the route (estimate + WhatsApp send paths) and the
 * email enqueue pipeline (lib/marketing-enqueue.ts) can use it without a circular
 * import. routes/marketing.ts re-exports it for backward compatibility.
 *
 * Allowlist-based — every branch appends a parameterized condition, so there is
 * no raw SQL-injection surface. The suppression exclusion is applied
 * unconditionally so every marketing audience query drops active deliverability
 * suppressions; marketing_opt_in=true stays forced by the caller.
 */
export function buildAudienceFilter(
  filterExpr: Record<string, unknown>,
  startIdx: number,
): { clause: string; params: unknown[] } {
  const conds: string[] = [];
  const params: unknown[] = [];
  let i = startIdx;

  if (typeof filterExpr["language"] === "string") {
    conds.push("u.language = $" + String(i++));
    params.push(filterExpr["language"]);
  }
  if (typeof filterExpr["city"] === "string") {
    conds.push("u.city = $" + String(i++));
    params.push(filterExpr["city"]);
  }
  if (typeof filterExpr["createdAfter"] === "string") {
    conds.push("u.created_at >= $" + String(i++));
    params.push(filterExpr["createdAfter"]);
  }
  if (typeof filterExpr["createdBefore"] === "string") {
    conds.push("u.created_at <= $" + String(i++));
    params.push(filterExpr["createdBefore"]);
  }
  // Task 5: hasBooked references u.user_id directly (no param needed) —
  // true = at least one booking row exists, false = none do.
  if (typeof filterExpr["hasBooked"] === "boolean") {
    const existsKeyword = filterExpr["hasBooked"] ? "EXISTS" : "NOT EXISTS";
    conds.push(existsKeyword + " (SELECT 1 FROM bookings b WHERE b.user_id = u.user_id)");
  }

  // Suppression exclusion (Task 5) — applied unconditionally, independent of
  // filterExpr, so every marketing audience query (estimate + send paths, and
  // any future caller of this builder) automatically excludes deliverability
  // suppressions. email_suppressions.email is stored lowercased (Task 1); only
  // ACTIVE suppressions (lifted_at IS NULL) exclude. marketing_opt_in=true stays
  // forced by the caller — untouched here.
  conds.push(
    "lower(u.email) NOT IN (SELECT email FROM email_suppressions WHERE lifted_at IS NULL)",
  );

  return {
    clause: conds.length > 0 ? "AND " + conds.join(" AND ") : "",
    params,
  };
}
