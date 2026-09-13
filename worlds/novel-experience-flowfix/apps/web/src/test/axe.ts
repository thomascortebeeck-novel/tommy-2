import { axe, type JestAxeConfigureOptions } from "jest-axe";

/**
 * Run an axe audit on a rendered fragment. The `region` (landmark) best-practice
 * rule is disabled because these are isolated component fragments, not whole pages
 * — a bare primitive legitimately has no surrounding `<main>`/`<nav>` landmark.
 * Everything else (accessible names, `aria-*`, contrast-affecting attributes) stays on.
 */
// Explicit return type (not the inferred axe-core result) keeps the declaration
// portable — `audit`'s result is only ever fed to `toHaveNoViolations()`.
export function audit(
  container: Element,
  options: JestAxeConfigureOptions = {}
): Promise<unknown> {
  return axe(container, {
    // jest-axe types `rules` as the global `Object`; narrow the spread so the
    // merged literal stays a plain record (spreading `Object` would surface an
    // optional `constructor` and break assignability).
    rules: { region: { enabled: false }, ...(options.rules as Record<string, unknown>) },
    ...options,
  });
}
