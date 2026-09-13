import { useSyncExternalStore } from "react";
import {
  subscribeImpersonation, getSnapshot, startViewAs, exitViewAs,
  type ImpersonationTarget,
} from "./store";

export function useImpersonation(): {
  target: ImpersonationTarget | null;
  startViewAs: (t: ImpersonationTarget) => void;
  exitViewAs: () => void;
} {
  const target = useSyncExternalStore(subscribeImpersonation, getSnapshot, getSnapshot);
  return { target, startViewAs, exitViewAs };
}
