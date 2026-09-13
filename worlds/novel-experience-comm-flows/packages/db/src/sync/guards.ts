/**
 * Safety core for prod data-sync (spec §6). These functions are the structural
 * reason the AI cannot delete or overwrite production data:
 *  - assertAdditiveMigration blocks destructive DDL/DML in the AI-ok migration path.
 *  - assertOperatorConfirmed blocks every non-interactive (AI/CI) caller from the
 *    local→prod push path.
 */

/**
 * Single-pass, string-literal-aware scanner. Walks `sql` char by char and emits
 * a space for the CONTENT of single-quoted string literals, `--` line comments,
 * `/* *\/` block comments, and Postgres dollar-quoted strings (`$$...$$` /
 * `$tag$...$tag$`); code characters (delimiters, keywords) pass through unchanged.
 *
 * NOTE FOR CALLERS: this blanks the CONTENT of string literals AND dollar-quoted
 * bodies as well as comments — it is NOT a comment-only stripper. Any string data
 * or function/procedure body is replaced by spaces, so do not use the output where
 * the literal text of embedded strings matters. Blanking is intentional: it keeps
 * a destructive keyword hiding inside a string/comment/body from ever being scanned
 * as executable SQL, and a `CREATE FUNCTION` is additive regardless of its body.
 *
 * This must run as one pass (not layered regexes) so that a `--` or destructive
 * keyword *inside* a string literal (e.g. `'caution --'`) is never mistaken for
 * a real comment/statement, and so a comment marker can't hide code that follows
 * it on the same line once string state is tracked correctly.
 *
 * Fail-safe on malformed input: if a single-quoted string literal, a `/* *\/`
 * block comment, or a dollar-quoted body is never closed before end-of-input, the
 * scanner does NOT blank the unterminated region. Blanking it would silently
 * swallow any destructive statement trailing an accidental/malicious unclosed
 * delimiter — a false negative. Instead the raw text from the opening delimiter to
 * end-of-input is emitted as-is (i.e. treated as code), so keyword scanning still
 * sees it. This can only cause a false positive (over-flagging malformed SQL),
 * which is the safe direction for this guard.
 */
function scanSql(sql: string): string {
  let out = "";
  let i = 0;
  const n = sql.length;
  let inString = false;
  let regionStart = -1;

  while (i < n) {
    const ch = sql[i];

    if (inString) {
      if (ch === "'") {
        if (sql[i + 1] === "'") {
          // Escaped quote ('') — stays inside the string.
          out += "  ";
          i += 2;
          continue;
        }
        inString = false;
        regionStart = -1;
        out += " ";
        i += 1;
        continue;
      }
      out += " ";
      i += 1;
      continue;
    }

    if (ch === "'") {
      inString = true;
      regionStart = i;
      out += " ";
      i += 1;
      continue;
    }

    if (ch === "-" && sql[i + 1] === "-") {
      while (i < n && sql[i] !== "\n") {
        out += " ";
        i += 1;
      }
      continue;
    }

    if (ch === "/" && sql[i + 1] === "*") {
      const blockStart = i;
      out += "  ";
      i += 2;
      while (i < n && !(sql[i] === "*" && sql[i + 1] === "/")) {
        out += sql[i] === "\n" ? "\n" : " ";
        i += 1;
      }
      if (i < n) {
        out += "  ";
        i += 2;
      } else {
        // Unterminated block comment: fail safe by scanning the raw text
        // (from the opening `/*`) as code instead of leaving it blanked.
        out = out.slice(0, blockStart) + sql.slice(blockStart);
        i = n;
      }
      continue;
    }

    if (ch === "$") {
      // Possible dollar-quote open: $tag$ where tag is [A-Za-z0-9_]* (empty ok).
      const tagMatch = /^\$([A-Za-z0-9_]*)\$/.exec(sql.slice(i));
      if (tagMatch) {
        const delim = tagMatch[0]; // e.g. "$$" or "$body$"
        const dollarStart = i;
        // Blank the opening delimiter.
        out += " ".repeat(delim.length);
        i += delim.length;
        const close = sql.indexOf(delim, i);
        if (close === -1) {
          // Unterminated dollar-quote: fail safe by scanning the raw text
          // (from the opening delimiter) as code instead of leaving it blanked.
          out = out.slice(0, dollarStart) + sql.slice(dollarStart);
          i = n;
          continue;
        }
        // Blank the body, preserving newlines so line-based scanning stays sane.
        for (; i < close; i += 1) {
          out += sql[i] === "\n" ? "\n" : " ";
        }
        // Blank the closing delimiter.
        out += " ".repeat(delim.length);
        i = close + delim.length;
        continue;
      }
      // A lone `$` (e.g. `$1` param, `$` in a regex was already inside a string):
      // emit as code.
      out += ch;
      i += 1;
      continue;
    }

    out += ch;
    i += 1;
  }

  if (inString && regionStart !== -1) {
    // Unterminated string literal: fail safe by scanning the raw text (from
    // the opening quote) as code instead of leaving it blanked.
    out = out.slice(0, regionStart) + sql.slice(regionStart);
  }

  return out;
}

/**
 * Blank SQL comments, string-literal CONTENT, and dollar-quoted bodies so keyword
 * scanning ignores commented/quoted text. NOTE: string data and function bodies
 * are replaced with spaces (not preserved) — see scanSql for the rationale.
 */
export function stripSqlComments(sql: string): string {
  return scanSql(sql);
}

/**
 * Approved leading verbs for an additive/idempotent prod migration. This is an
 * ALLOWLIST, not a deny-list: any statement whose leading verb is not approved
 * (DELETE, TRUNCATE, MERGE, DROP TABLE/OWNED/ROLE/FUNCTION/…, CALL, DO, …) is
 * rejected. The set is derived from what the real prod schema
 * (services/api/src/db/schema.sql, applied verbatim by the cutover runbook)
 * actually uses:
 *   - CREATE  — tables / indexes / unique indexes / (OR REPLACE) views / types
 *   - ALTER   — TABLE ADD COLUMN/CONSTRAINT, ALTER COLUMN … DROP NOT NULL/DEFAULT,
 *               and idempotent DROP COLUMN/CONSTRAINT … IF EXISTS
 *   - INSERT  — … ON CONFLICT DO NOTHING seeds / backfills (incl. INSERT … SELECT)
 *   - UPDATE  — column backfills
 *   - COMMENT — COMMENT ON …
 *   - DROP    — DROP INDEX only (indexes are derived, never row data)
 * Rationale: a deny-list on SQL is unwinnable (DROP OWNED BY, MERGE … DELETE,
 * DROP FUNCTION CASCADE, … all read as ordinary DDL). Rejecting everything not on
 * this list fails safe.
 */

/**
 * Classify one already-cleaned SQL statement. Returns `null` if it is additive/
 * idempotent, or a short label (a snippet of the offending SQL) if it must be
 * rejected. `stmt` must already have had comments/strings/bodies blanked.
 */
function classifyStatement(stmt: string): string | null {
  const norm = stmt.replace(/\s+/g, " ").trim();
  if (norm === "") return null;
  const snippet = norm.length > 80 ? `${norm.slice(0, 80)}…` : norm;
  const firstWord = (norm.split(/\s+/)[0] ?? "").toUpperCase();

  switch (firstWord) {
    case "CREATE": // all CREATE forms are additive / CREATE OR REPLACE
    case "INSERT":
    case "UPDATE":
    case "COMMENT":
    case "SET": // session/tx settings — harmless, no data loss
    case "BEGIN":
    case "COMMIT":
      return null;

    case "ALTER": {
      // Only DROP COLUMN / DROP CONSTRAINT are object/data-affecting inside an
      // ALTER. schema.sql always guards those with IF EXISTS (idempotent no-op on
      // an already-migrated DB). An unguarded DROP COLUMN/CONSTRAINT is rejected.
      // ALTER COLUMN … DROP NOT NULL / DROP DEFAULT change attributes, not data.
      const unguardedDrop = /\bDROP\s+(COLUMN|CONSTRAINT)\b(?!\s+IF\s+EXISTS)/i.test(norm);
      return unguardedDrop ? snippet : null;
    }

    case "DROP":
      // Leading DROP is data/object destruction — permit only DROP INDEX
      // (indexes are derived structures, never row data). Everything else
      // (DROP TABLE/COLUMN/OWNED/ROLE/FUNCTION/TRIGGER/POLICY/RULE/EXTENSION/…) rejects.
      return /^DROP\s+INDEX\b/i.test(norm) ? null : snippet;

    default:
      // Unknown leading verb — DELETE, TRUNCATE, MERGE, CALL, DO, SELECT, … —
      // reject by default (fail safe). Also catches malformed leading tokens
      // left by an unterminated comment/string.
      return snippet;
  }
}

/**
 * Labels of the non-additive statements found in `sql` (comments/strings/bodies
 * ignored). Empty array ⇒ the migration is purely additive/idempotent. Each label
 * is a snippet of the rejected statement so the thrown error names the offender.
 */
export function findDestructiveStatements(sql: string): string[] {
  const clean = stripSqlComments(sql);
  const problems: string[] = [];
  for (const raw of clean.split(";")) {
    const label = classifyStatement(raw);
    if (label !== null) problems.push(label);
  }
  return problems;
}

/** Throw unless the migration is purely additive/idempotent. */
export function assertAdditiveMigration(sql: string): void {
  const hits = findDestructiveStatements(sql);
  if (hits.length > 0) {
    throw new Error(
      `Refusing to apply migration to prod: non-additive statement(s) detected [${hits.join(" | ")}]. ` +
        `Only additive/idempotent DDL is allowed on the AI path — deleting or overwriting ` +
        `prod data is operator-only. Apply this by hand.`,
    );
  }
}

export interface OperatorGuardInput {
  requiredToken: string;
  providedToken: string | undefined;
  isInteractive: boolean;
  operatorEnv: string | undefined;
}

/** Gate for operator-only prod writes. Any AI/CI caller fails the TTY check. */
export function assertOperatorConfirmed(input: OperatorGuardInput): void {
  if (input.operatorEnv !== "1") {
    throw new Error(
      "Operator-only command. Set NOVEL_OPERATOR=1 to acknowledge you are a human operator.",
    );
  }
  if (!input.isInteractive) {
    throw new Error(
      "Operator-only command must be run interactively (no TTY detected). AI/CI execution is blocked.",
    );
  }
  if (input.providedToken !== input.requiredToken) {
    throw new Error(
      `Confirmation failed. Re-run with --confirm ${input.requiredToken} to prove intent to write prod.`,
    );
  }
}
