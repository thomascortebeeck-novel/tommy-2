import { useSyncExternalStore } from "react";
import { getConsent, subscribe, type ConsentState } from "../consent";

/**
 * React binding for the consent store (NOVA-269). `useSyncExternalStore` keeps the
 * component in sync with the same store the analytics util reads, so the banner and
 * the analytics gate can never disagree. `getConsent` returns a stable reference
 * until a choice changes, which is what the (server snapshot reuses the same fn).
 */
export function useConsent(): ConsentState {
  return useSyncExternalStore(subscribe, getConsent, getConsent);
}
