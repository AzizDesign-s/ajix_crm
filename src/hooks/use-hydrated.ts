import { useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};

/** True after hydration; false during SSR and the hydration render. */
export function useHydrated() {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}
