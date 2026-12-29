"use client";

import * as React from "react";

/**
 * Holds optimistic client state that resets automatically whenever a server
 * prop reference changes (e.g., after `router.refresh()`), without `useEffect`
 * or render-time `setState`.
 */
export function useSyncedState<T>(
  serverValue: T
): [T, React.Dispatch<React.SetStateAction<T>>] {
  const [state, setState] = React.useState<{ base: T; value: T }>({
    base: serverValue,
    value: serverValue,
  });

  const value = state.base === serverValue ? state.value : serverValue;

  const setValue = React.useCallback<React.Dispatch<React.SetStateAction<T>>>(
    (updater) => {
      setState((prev) => {
        const current = prev.base === serverValue ? prev.value : serverValue;
        const next =
          typeof updater === "function"
            ? (updater as (curr: T) => T)(current)
            : updater;
        return { base: serverValue, value: next };
      });
    },
    [serverValue]
  );

  return [value, setValue];
}
