import { useCallback, useEffect, useRef, useState } from "react";
import { usePageActivation } from "./usePageActivation";
import type { TFunction } from "i18next";
import { apiErrorMessage } from "../utils/apiError";

import { message } from "@/utils/antdMessage";

export interface AsyncResourceRefreshOptions {
  /** Revalidate without flipping the page-level loading state. */
  silent?: boolean;
}

export interface UseAsyncResourceOptions {
  /** When false, skips fetch and resets to initialValue. */
  enabled?: boolean;
  errorFallback?: string;
  t?: TFunction;
  logLabel?: string;
}

export function useAsyncResource<T>(
  initialValue: T,
  fetcher: () => Promise<T>,
  deps: React.DependencyList,
  options?: UseAsyncResourceOptions,
): {
  data: T;
  loading: boolean;
  refresh: (options?: AsyncResourceRefreshOptions) => Promise<void>;
  setData: React.Dispatch<React.SetStateAction<T>>;
} {
  const [data, setData] = useState<T>(initialValue);
  const [loading, setLoading] = useState(false);
  const initialRef = useRef(initialValue);
  initialRef.current = initialValue;
  const enabled = options?.enabled !== false;

  const refresh = useCallback(
    async (refreshOptions?: AsyncResourceRefreshOptions) => {
      if (!enabled) {
        setData(initialRef.current);
        return;
      }
      const silent = refreshOptions?.silent === true;
      if (!silent) setLoading(true);
      try {
        setData(await fetcher());
      } catch (error) {
        if (options?.logLabel) {
          console.error(`[${options.logLabel}]`, error);
        } else {
          console.error(error);
        }
        if (options?.errorFallback) {
          message.error(
            apiErrorMessage(error, options.errorFallback, options.t),
          );
        }
      } finally {
        if (!silent) setLoading(false);
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    },
    [enabled, ...deps],
  );

  // Keep-alive: revalidate quietly when the page becomes visible again.
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  usePageActivation(() => {
    void refreshRef.current({ silent: true });
  });

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { data, loading, refresh, setData };
}
