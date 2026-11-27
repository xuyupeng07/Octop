/**
 * Read-through query cache for dashboard GET APIs.
 *
 * Why not a full data-fetching library: ``request()`` already owns JWT,
 * setup-lockdown, desktop-session renewal and agent scoping. This module is a
 * small store underneath it so pages can paint cached data synchronously and
 * revalidate in the background.
 *
 * Contract:
 *  - Only allowlisted GET paths are stored (see ``cachePolicy.ts``).
 *  - Entries are scoped by user + active agent + locale.
 *  - Fresh entries are returned synchronously by ``request()``.
 *  - Stale entries stay available for instant paint; ``useQuery`` refreshes.
 *  - Writes invalidate resource prefixes; logout clears everything.
 *  - Shell-critical entries may be mirrored to sessionStorage (per tab).
 */

import { cachePolicyFor, type CachePolicy } from "./cachePolicy";

export interface CacheScope {
  userId?: number | null;
  agentId?: string | null;
  locale?: string | null;
}

export interface QuerySnapshot<T> {
  data: T | undefined;
  hasData: boolean;
  error: unknown;
  updatedAt: number;
  isFetching: boolean;
}

interface InternalEntry<T = unknown> {
  key: string;
  path: string;
  data: T | undefined;
  updatedAt: number;
  staleTime: number;
  persist: boolean;
  storageKey: string | null;
  promise: Promise<T> | null;
  error: unknown;
  revision: number;
  touchedAt: number;
  listeners: Set<(invalidated: boolean) => void>;
}

interface StoredEntry {
  key: string;
  path: string;
  data: unknown;
  updatedAt: number;
  staleTime: number;
  persist: boolean;
}

const DEFAULT_STALE_TIME = 30_000;
const MAX_ENTRIES = 120;
const MAX_STORED_CHARS = 300_000;
const STORAGE_PREFIX = "octop:qcache:v1:";

const entries = new Map<string, InternalEntry>();
let cacheUserId: number | null = null;

/**
 * Cross-tab invalidation. Mutations in one tab should not leave another tab's
 * mounted page on stale data. BroadcastChannel never echoes to the sender, so
 * this does not loop.
 */
const CACHE_CHANNEL = "octop:query-cache";
type CacheChannel = {
  postMessage: (message: unknown) => void;
  onmessage: ((event: MessageEvent) => void) | null;
};
let cacheChannel: CacheChannel | null = null;
let cacheChannelStarted = false;

function ensureCacheChannel(): CacheChannel | null {
  if (cacheChannelStarted) return cacheChannel;
  cacheChannelStarted = true;
  if (typeof window === "undefined") return null;
  const Ctor = (
    window as unknown as {
      BroadcastChannel?: new (name: string) => CacheChannel;
    }
  ).BroadcastChannel;
  if (!Ctor) return null;
  try {
    const channel = new Ctor(CACHE_CHANNEL);
    channel.onmessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; prefix?: string } | null;
      if (!data) return;
      if (data.type === "clear") {
        clearAllInternal();
        return;
      }
      if (data.type === "invalidate" && typeof data.prefix === "string") {
        invalidateQueryInternal(data.prefix);
      }
    };
    cacheChannel = channel;
  } catch {
    cacheChannel = null;
  }
  return cacheChannel;
}

function broadcast(message: unknown): void {
  try {
    ensureCacheChannel()?.postMessage(message);
  } catch {
    /* cross-tab sync is best-effort */
  }
}

/** Build the cache key for one request path in a given scope. */
export function buildCacheKey(path: string, scope: CacheScope = {}): string {
  return `${scope.userId ?? 0}|${scope.agentId ?? "-"}|${
    scope.locale ?? "-"
  }|${path}`;
}

export function getCacheUserId(): number | null {
  return cacheUserId;
}

/**
 * Bind the cache to the signed-in user. Changing (or clearing) the user wipes
 * every entry so a shared browser tab can never paint another account's data.
 */
export function setCacheUserId(next: number | null): void {
  if (cacheUserId === next) return;
  const previous = cacheUserId;
  cacheUserId = next;
  // A first sign-in (null -> id) must hydrate the tab's stored shell data, so
  // only clear when actually switching accounts or signing out.
  if (previous !== null && previous !== next) clearAll();
  if (next === null) clearAll();
  if (next !== null) hydratePersisted();
}

function now(): number {
  return Date.now();
}

function storageKeyFor(key: string): string {
  return `${STORAGE_PREFIX}${cacheUserId ?? 0}:${encodeURIComponent(key)}`;
}

function ensureEntry(
  key: string,
  path: string,
  policy: CachePolicy | null,
): InternalEntry {
  let entry = entries.get(key);
  if (!entry) {
    entry = {
      key,
      path,
      data: undefined,
      updatedAt: 0,
      staleTime: policy?.ttl ?? DEFAULT_STALE_TIME,
      persist: policy?.persist === true,
      storageKey: null,
      promise: null,
      error: undefined,
      revision: 0,
      touchedAt: now(),
      listeners: new Set(),
    };
    entries.set(key, entry);
  } else {
    if (path) entry.path = path;
    if (policy) {
      entry.staleTime = policy.ttl;
      entry.persist = policy.persist === true;
    }
  }
  return entry;
}

function isFresh(entry: InternalEntry): boolean {
  return entry.data !== undefined && now() - entry.updatedAt < entry.staleTime;
}

function notify(entry: InternalEntry, invalidated = false): void {
  for (const listener of entry.listeners) {
    try {
      listener(invalidated);
    } catch {
      /* a broken subscriber must not block the rest */
    }
  }
}

function persistEntry(entry: InternalEntry): void {
  if (!entry.persist || entry.data === undefined || cacheUserId === null)
    return;
  if (typeof sessionStorage === "undefined") return;
  try {
    const payload: StoredEntry = {
      key: entry.key,
      path: entry.path,
      data: entry.data,
      updatedAt: entry.updatedAt,
      staleTime: entry.staleTime,
      persist: entry.persist,
    };
    const raw = JSON.stringify(payload);
    if (raw.length > MAX_STORED_CHARS) return;
    const storageKey = storageKeyFor(entry.key);
    sessionStorage.setItem(storageKey, raw);
    entry.storageKey = storageKey;
  } catch {
    /* private mode / quota — persistence is best-effort */
  }
}

function removePersisted(entry: InternalEntry): void {
  if (!entry.storageKey) return;
  try {
    sessionStorage.removeItem(entry.storageKey);
  } catch {
    /* ignore */
  }
  entry.storageKey = null;
}

function hydratePersisted(): void {
  if (typeof sessionStorage === "undefined" || cacheUserId === null) return;
  const prefix = `${STORAGE_PREFIX}${cacheUserId}:`;
  const storageKeys: string[] = [];
  try {
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const key = sessionStorage.key(i);
      if (key?.startsWith(prefix)) storageKeys.push(key);
    }
  } catch {
    return;
  }

  for (const storageKey of storageKeys) {
    try {
      const raw = sessionStorage.getItem(storageKey);
      if (!raw) continue;
      const stored = JSON.parse(raw) as StoredEntry;
      if (
        typeof stored.key !== "string" ||
        typeof stored.path !== "string" ||
        stored.data === undefined ||
        typeof stored.updatedAt !== "number"
      ) {
        sessionStorage.removeItem(storageKey);
        continue;
      }
      const staleTime =
        typeof stored.staleTime === "number"
          ? stored.staleTime
          : DEFAULT_STALE_TIME;
      const entry = ensureEntry(stored.key, stored.path, {
        ttl: staleTime,
        persist: stored.persist === true,
      });
      entry.data = stored.data;
      entry.updatedAt = stored.updatedAt;
      entry.storageKey = storageKey;
      entry.touchedAt = now();
    } catch {
      try {
        sessionStorage.removeItem(storageKey);
      } catch {
        /* ignore */
      }
    }
  }
}

function evictIfNeeded(): void {
  if (entries.size <= MAX_ENTRIES) return;
  const candidates = [...entries.values()]
    .filter((entry) => entry.listeners.size === 0)
    .sort((a, b) => a.touchedAt - b.touchedAt);
  for (const entry of candidates) {
    if (entries.size <= MAX_ENTRIES) break;
    removePersisted(entry);
    entries.delete(entry.key);
  }
}

/** Snapshot for hook rendering. Never mutates the entry. */
export function getQuerySnapshot<T>(key: string): QuerySnapshot<T> {
  const entry = entries.get(key) as InternalEntry<T> | undefined;
  if (!entry) {
    return {
      data: undefined,
      hasData: false,
      error: undefined,
      updatedAt: 0,
      isFetching: false,
    };
  }
  return {
    data: entry.data,
    hasData: entry.data !== undefined,
    error: entry.error,
    updatedAt: entry.updatedAt,
    isFetching: entry.promise !== null,
  };
}

/** Fresh synchronous hit used by ``request()``. */
export function readFreshQuery<T>(
  key: string,
): { hit: true; data: T } | { hit: false } {
  const entry = entries.get(key);
  if (!entry || !isFresh(entry)) return { hit: false };
  entry.touchedAt = now();
  return { hit: true, data: entry.data as T };
}

export function isQueryStale(key: string): boolean {
  const entry = entries.get(key);
  return !entry || !isFresh(entry);
}

/** Store a response and notify subscribers. */
export function writeQueryData<T>(
  key: string,
  path: string,
  data: T,
  policy: CachePolicy,
): void {
  const entry = ensureEntry(key, path, policy);
  entry.data = data;
  entry.updatedAt = now();
  entry.error = undefined;
  entry.persist = policy.persist === true;
  entry.touchedAt = now();
  persistEntry(entry);
  notify(entry);
  evictIfNeeded();
}

/**
 * Deduplicated load used by ``useQuery``. Returns cached data when fresh,
 * joins an in-flight request, otherwise calls ``fetcher``.
 */
export async function loadQuery<T>(
  key: string,
  path: string,
  fetcher: () => Promise<T>,
  options?: { staleTime?: number; force?: boolean },
): Promise<T> {
  const entry = ensureEntry(key, path, null);
  if (options?.staleTime !== undefined) entry.staleTime = options.staleTime;
  if (!options?.force && isFresh(entry)) return entry.data as T;
  if (entry.promise) return entry.promise as Promise<T>;

  const revision = entry.revision;
  const request = (async () => {
    try {
      const data = await fetcher();
      // A write may have invalidated this entry while the request was in
      // flight; do not resurrect stale data.
      if (entry.revision === revision) {
        entry.data = data;
        entry.updatedAt = now();
        entry.error = undefined;
        entry.touchedAt = now();
        persistEntry(entry);
      }
      return data;
    } catch (error) {
      if (entry.revision === revision) entry.error = error;
      throw error;
    } finally {
      if (entry.revision === revision) entry.promise = null;
      notify(entry);
      evictIfNeeded();
    }
  })();
  entry.promise = request;
  notify(entry);
  return request;
}

/** Subscribe to any cache change for one key. */
export function subscribeQuery(
  key: string,
  listener: (invalidated: boolean) => void,
): () => void {
  const entry = ensureEntry(key, "", null);
  entry.listeners.add(listener);
  return () => {
    entry.listeners.delete(listener);
  };
}

function invalidateQueryInternal(prefix: string | RegExp): void {
  for (const entry of entries.values()) {
    // Compare the pathname, not the full path: cached list entries keep their
    // query string (e.g. ``/agents?scope=all``) but invalidate by resource root.
    const entryPath = entry.path.split("?", 1)[0];
    const matches =
      typeof prefix === "string"
        ? entryPath === prefix || entryPath.startsWith(`${prefix}/`)
        : prefix.test(entryPath);
    if (!matches) continue;
    entry.updatedAt = 0;
    entry.revision += 1;
    entry.promise = null;
    removePersisted(entry);
    notify(entry, true);
  }
}

/** Mark entries matching a prefix (or regex) stale; keeps data for paint. */
export function invalidateQuery(prefix: string | RegExp): void {
  invalidateQueryInternal(prefix);
  if (typeof prefix === "string") {
    broadcast({ type: "invalidate", prefix });
  }
}

function clearAllInternal(): void {
  for (const entry of entries.values()) removePersisted(entry);
  entries.clear();
  if (typeof sessionStorage === "undefined") return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const key = sessionStorage.key(i);
      if (key?.startsWith(STORAGE_PREFIX)) keys.push(key);
    }
    for (const key of keys) sessionStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

/** Remove every entry (memory + sessionStorage) in this tab and its peers. */
export function clearAll(): void {
  clearAllInternal();
  broadcast({ type: "clear" });
}

/** Cache introspection for the dev console / tests. */
export function getCacheStats(): {
  size: number;
  entries: Array<{ path: string; ageMs: number; stale: boolean }>;
} {
  return {
    size: entries.size,
    entries: [...entries.values()].map((entry) => ({
      path: entry.path,
      ageMs: entry.updatedAt ? now() - entry.updatedAt : 0,
      stale: !isFresh(entry),
    })),
  };
}

/** Test-only reset that also drops the user binding. */
export function resetQueryCache(): void {
  clearAll();
  cacheUserId = null;
}

/** Convenience for callers that only have a path. */
export function queryPolicy(path: string): CachePolicy | null {
  return cachePolicyFor(path);
}
