#!/usr/bin/env node
/**
 * i18n completeness gate (NOVA-13). Deterministic, no LLM — fails CI when the two
 * locales drift out of sync or when the key surface and the code diverge. Catches
 * the exact bug class behind "fallback gaps": a string that renders in one
 * language but silently falls back (or shows a raw key) in the other.
 *
 * Four failure classes:
 *   1. PARITY   — a key present in one locale but missing in the other. This is
 *                 both "missing" (untranslated) and "orphaned" (dangling) keys, the
 *                 two directions of a locale mismatch.
 *   2. BLANK    — a key whose value is an empty string in any locale. An empty string
 *                 renders as nothing at all — harder to spot than a raw key, so we
 *                 catch it here rather than in a visual review.
 *   3. UNDEFINED — a static `t("a.b.c")` referenced in code with no matching key in
 *                 the locale files (a typo or a removed key → renders the raw id).
 *   4. ORPHANED — a locale key never referenced in code, neither by a static key
 *                 nor by a dynamic-prefix usage (`t(`a.b.${x}`)`). Dead weight.
 *   5. DUPLICATE — the same key twice within one object in the RAW file text.
 *                 JSON.parse silently keeps the last value, so a duplicate can
 *                 shadow a whole sub-tree without any other class firing (the
 *                 2026-07-08 `admin.status` incident: an object collided with a
 *                 same-named string and every lookup under it rendered raw keys).
 *
 * Dynamic keys (`t(`home.status.${s}`)`) can't be resolved statically, so each is
 * reduced to a (prefix, suffix) matcher: any locale key that starts with the prefix
 * and ends with the suffix counts as referenced. This is deliberately conservative
 * (it under-reports orphans rather than over-reporting), so the gate never fails on
 * a key that is actually reachable at runtime.
 *
 * Run: `node scripts/check-i18n.mjs` (or `pnpm --filter @novel/web i18n:check`).
 * Importable: `import { auditI18n } from "./check-i18n.mjs"` returns the report
 * without exiting, so the vitest suite can assert on it inside `pnpm verify`.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = join(HERE, "..");
const LOCALES_DIR = join(WEB_ROOT, "src", "i18n", "locales");
const SRC_DIR = join(WEB_ROOT, "src");
const LOCALES = ["en", "nl"];

/** Flatten a nested resource object to dotted leaf keys (string values only). */
function flatten(obj, prefix = "", out = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) flatten(v, key, out);
    else out[key] = v;
  }
  return out;
}

function loadLocale(name) {
  return flatten(JSON.parse(readFileSync(join(LOCALES_DIR, `${name}.json`), "utf8")));
}

/**
 * Duplicate-key scan over the RAW json text (JSON.parse hides these: last one
 * wins). Minimal tokenizer: strings are scanned with escape handling; a string
 * followed by `:` inside an object scope is a key. Objects/arrays are tracked
 * as a stack so each object scope has its own seen-set and dotted path.
 */
export function findDuplicateKeys(raw) {
  const dups = [];
  const scopes = []; // Set (object scope) or null (array scope)
  const names = []; // container name per scope, aligned with `scopes`
  let pendingName = "";
  let line = 1;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "\n") { line++; continue; }
    if (ch === '"') {
      let j = i + 1;
      let s = "";
      while (j < raw.length) {
        const c = raw[j];
        if (c === "\\") { s += c + (raw[j + 1] ?? ""); j += 2; continue; }
        if (c === '"') break;
        s += c;
        j++;
      }
      let k = j + 1;
      while (k < raw.length && /\s/.test(raw[k])) k++;
      const top = scopes[scopes.length - 1];
      if (raw[k] === ":" && top instanceof Set) {
        const path = [...names.filter(Boolean), s].join(".");
        if (top.has(s)) dups.push({ path, line });
        top.add(s);
        pendingName = s;
      }
      i = j; // loop increment steps past the closing quote
      continue;
    }
    if (ch === "{") { scopes.push(new Set()); names.push(pendingName); pendingName = ""; continue; }
    if (ch === "[") { scopes.push(null); names.push(pendingName); pendingName = ""; continue; }
    if (ch === "}" || ch === "]") { scopes.pop(); names.pop(); continue; }
  }
  return dups;
}

/** Recursively collect every .ts/.tsx source file (skipping declarations). */
function collectSources(dir, files = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      collectSources(full, files);
    } else if (/\.(ts|tsx)$/.test(entry) && !entry.endsWith(".d.ts")) {
      files.push(full);
    }
  }
  return files;
}

// `t("a.b")` / `t('a.b')` / `i18n.t(...)` / the ErrorBoundary `translate("a.b", …)`
// helper — every fully-resolved key reference, whatever the accessor is named.
const STATIC_RE = /\b(?:t|translate)\(\s*["']([^"'\n]+)["']/g;
// `t(`a.b.${x}`)` or a pure-literal `t(`a.b`)` — template-string reference.
const TEMPLATE_RE = /\bt\(\s*`([^`]*)`/g;

/** Scan all source files for static keys and dynamic (prefix, suffix) matchers. */
function scanUsage() {
  const staticKeys = new Set();
  const matchers = [];
  for (const file of collectSources(SRC_DIR)) {
    const code = readFileSync(file, "utf8");
    for (const m of code.matchAll(STATIC_RE)) staticKeys.add(m[1]);
    for (const m of code.matchAll(TEMPLATE_RE)) {
      const tpl = m[1];
      const open = tpl.indexOf("${");
      if (open === -1) {
        staticKeys.add(tpl); // backtick literal with no interpolation
        continue;
      }
      const close = tpl.lastIndexOf("}");
      matchers.push({ prefix: tpl.slice(0, open), suffix: tpl.slice(close + 1) });
    }
  }
  return { staticKeys, matchers };
}

function isReferenced(key, staticKeys, matchers) {
  if (staticKeys.has(key)) return true;
  return matchers.some(
    ({ prefix, suffix }) =>
      key.length >= prefix.length + suffix.length &&
      key.startsWith(prefix) &&
      key.endsWith(suffix),
  );
}

/**
 * Run the full audit and return a structured report (no process exit) so tests can
 * assert on it. `ok` is true only when every failure list is empty.
 */
export function auditI18n() {
  const localeKeys = Object.fromEntries(LOCALES.map((l) => [l, loadLocale(l)]));
  const reference = LOCALES[0]; // en is the canonical key surface
  const refKeys = new Set(Object.keys(localeKeys[reference]));

  // 1. PARITY — symmetric difference between every locale and the reference.
  const parity = [];
  for (const locale of LOCALES) {
    const keys = new Set(Object.keys(localeKeys[locale]));
    for (const k of refKeys) if (!keys.has(k)) parity.push({ key: k, missingIn: locale });
    for (const k of keys) if (!refKeys.has(k)) parity.push({ key: k, orphanIn: `${locale} (not in ${reference})` });
  }

  // 2. BLANK — empty-string values in any locale.
  const blank = [];
  for (const locale of LOCALES) {
    for (const [k, v] of Object.entries(localeKeys[locale])) {
      if (v === "") blank.push({ key: k, locale });
    }
  }

  // 5. DUPLICATE — same key twice in one object, in the raw file text.
  const duplicates = [];
  for (const locale of LOCALES) {
    const raw = readFileSync(join(LOCALES_DIR, `${locale}.json`), "utf8");
    for (const { path, line } of findDuplicateKeys(raw)) {
      duplicates.push({ key: path, locale, line });
    }
  }

  const { staticKeys, matchers } = scanUsage();

  // 3. UNDEFINED — static refs in code with no matching reference key.
  // i18next plurals: t("k", {count}) resolves to k_one/k_other — a base ref
  // is satisfied when its plural forms exist (added 2026-07-23 for the home
  // dashboard's countdown/moreUpcoming keys).
  const hasKeyOrPlural = (k) =>
    refKeys.has(k) || (refKeys.has(k + "_one") && refKeys.has(k + "_other"));
  const undefinedRefs = [...staticKeys].filter((k) => !hasKeyOrPlural(k)).sort();

  // 4. ORPHANED — reference keys never reached by code.
  const orphaned = [...refKeys].filter((k) => !isReferenced(k, staticKeys, matchers)).sort();

  const ok =
    parity.length === 0 &&
    blank.length === 0 &&
    undefinedRefs.length === 0 &&
    orphaned.length === 0 &&
    duplicates.length === 0;
  return { ok, parity, blank, undefinedRefs, orphaned, duplicates };
}

// CLI entry — print a readable report and exit non-zero on any failure.
if (import.meta.url === `file://${process.argv[1]}` || process.argv[1] === fileURLToPath(import.meta.url)) {
  const { ok, parity, blank, undefinedRefs, orphaned, duplicates } = auditI18n();
  if (parity.length) {
    console.error(`\n✗ Locale parity (${parity.length}):`);
    for (const p of parity) {
      console.error(p.missingIn ? `  - "${p.key}" missing in ${p.missingIn}` : `  - "${p.key}" orphaned: ${p.orphanIn}`);
    }
  }
  if (blank.length) {
    console.error(`\n✗ Blank values (${blank.length}):`);
    for (const { key, locale } of blank) console.error(`  - "${key}" is empty in ${locale}`);
  }
  if (undefinedRefs.length) {
    console.error(`\n✗ Undefined keys referenced in code (${undefinedRefs.length}):`);
    for (const k of undefinedRefs) console.error(`  - t("${k}") has no entry in en.json`);
  }
  if (orphaned.length) {
    console.error(`\n✗ Orphaned keys (defined but never used) (${orphaned.length}):`);
    for (const k of orphaned) console.error(`  - "${k}"`);
  }
  if (duplicates.length) {
    console.error(`\n✗ Duplicate keys in raw JSON (last one silently wins) (${duplicates.length}):`);
    for (const { key, locale, line } of duplicates) {
      console.error(`  - "${key}" duplicated in ${locale}.json:${line}`);
    }
  }
  if (ok) {
    console.log("✓ i18n: locales in parity, no undefined or orphaned keys.");
    process.exit(0);
  }
  console.error("\n✗ i18n check failed — fix the keys above (see scripts/check-i18n.mjs).");
  process.exit(1);
}
