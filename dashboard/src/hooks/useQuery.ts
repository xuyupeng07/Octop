import { useCallback, useContext, useEffect, useReducer, useRef } from "react";
import { queryCacheKey, request } from "../api/request";
import {
  getQuerySnapshot,
  isQueryStale,
  loadQuery,
  subscribeQuery,
} from "../api/queryCache";
import { PageActiveContext } from "../context/PageActiveContext";

export interface UseQueryOptions<T> {
  /** Skip fetching while false (dependent queries). Default true. */
  enabled?: boolean;
  /** Override the policy TTL for this caller. */
  staleTime?: number;
  /** Show this value while the first request is in flight. */
  placeholderData?: T;
  /** Revalidate when the tab regains focus. Default true. */
  revalidateOnFocus?: boolean;
}

export interface UseQueryResult<T> {
  data: T | undefined;
  error: unknown;
  /** True only when there is no data to paint yet. */
  isLoading: boolean;
  /** True while a network revalidation is in flight. */
  isFetching: boolean;
  /** Cached timestamp; 0 when never loaded. */
  updatedAt: number;
  refetch: () => Promise<T | undefined>;
}

/**
 * SWR-style GET hook backed by ``queryCache``.
 *
 * The snapshot is read during render, so a cached value paints on the first
 * frame — no ``setLoading(true)`` flash on a page the user already visited.
 */
export function useQuery<T>(
  path: string,
  options: UseQueryOptions<T> = {},
): UseQueryResult<T> {
  const enabled = options.enabled !== false;
  const active = useContext(PageActiveContext);
  const key = queryCacheKey(path);
  const [, forceRender] = useReducer((value: number) => value + 1, 0);

  const activeRef = useRef(active);
  activeRef.current = active;
  const refetchRef = useRef<() => Promise<T | undefined>>(
    async () => undefined,
  );

  const refetch = useCallback(async (): Promise<T | undefined> => {
    if (!enabled) return getQuerySnapshot<T>(key).data;
    try {
      return await loadQuery<T>(
        key,
        path,
        () => request<T>(path, { cache: "no-store" }),
        { staleTime: options.staleTime, force: true },
      );
    } catch {
      return getQuerySnapshot<T>(key).data;
    }
  }, [enabled, key, path, options.staleTime]);
  refetchRef.current = refetch;

  useEffect(() => {
    return subscribeQuery(key, (invalidated) => {
      forceRender();
      // Only an explicit invalidation (a write) should trigger a refetch.
      // A failed load also notifies; refetching there would retry forever.
      if (invalidated && activeRef.current) {
        void refetchRef.current();
      }
    });
  }, [key]);

  // First mount + page activation: fetch when there is no data or it is stale.
  useEffect(() => {
    if (!enabled) return;
    if (isQueryStale(key)) {
      void loadQuery<T>(
        key,
        path,
        () => request<T>(path, { cache: "no-store" }),
        { staleTime: options.staleTime },
      ).catch(() => undefined);
    }
  }, [enabled, key, path, active, options.staleTime]);

  useEffect(() => {
    if (!enabled || options.revalidateOnFocus === false) return;
    const onFocus = () => {
      if (activeRef.current && isQueryStale(key)) {
        void refetchRef.current();
      }
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [enabled, key, options.revalidateOnFocus]);

  const snapshot = getQuerySnapshot<T>(key);
  const data = snapshot.hasData
    ? snapshot.data
    : (options.placeholderData as T | undefined);

  return {
    data,
    error: snapshot.error,
    isLoading: enabled && data === undefined,
    isFetching: snapshot.isFetching,
    updatedAt: snapshot.updatedAt,
    refetch,
  };
}
