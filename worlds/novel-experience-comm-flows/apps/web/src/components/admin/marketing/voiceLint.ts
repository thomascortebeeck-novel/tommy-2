/**
 * voiceLint (Task 10, Part A). A tiny, non-blocking style check for
 * admin-authored marketing copy — never a hard validator, just a nudge
 * rendered inline under the field it flags. Returns i18n KEYS (not literal
 * strings) so the warning renders in the admin's current language.
 *
 * Rules:
 *  - em dash / en dash (—, –): the brand voice writes it out instead.
 *  - raw ISO date (YYYY-MM-DD): admin copy should read as a date, not a
 *    machine timestamp.
 */
const DASH_RE = /[—–]/;
const ISO_DATE_RE = /\d{4}-\d{2}-\d{2}/;

export function voiceLint(text: string): string[] {
  const warnings: string[] = [];
  if (DASH_RE.test(text)) warnings.push("admin.marketing.lint.dash");
  if (ISO_DATE_RE.test(text)) warnings.push("admin.marketing.lint.isoDate");
  return warnings;
}
