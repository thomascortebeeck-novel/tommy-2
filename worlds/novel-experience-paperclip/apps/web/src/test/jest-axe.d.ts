// Teach Vitest's `expect` about jest-axe's matcher so `toHaveNoViolations()` is
// type-checked (jest-axe ships Jest types only). The `@types/jest-axe` package
// supplies the runtime `axe()`/`toHaveNoViolations` signatures we import.
import "vitest";

interface AxeMatchers<R = unknown> {
  toHaveNoViolations(): R;
}

declare module "vitest" {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface Assertion<T = unknown> extends AxeMatchers<T> {}
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface AsymmetricMatchersContaining extends AxeMatchers {}
}
