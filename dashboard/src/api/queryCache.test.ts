import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  buildCacheKey,
  clearAll,
  getQuerySnapshot,
  invalidateQuery,
  readFreshQuery,
  resetQueryCache,
  setCacheUserId,
  writeQueryData,
} from "./queryCache";

const key = (path: string) =>
  buildCacheKey(path, { userId: 1, agentId: null, locale: "zh" });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
  sessionStorage.clear();
  resetQueryCache();
  setCacheUserId(1);
});

afterEach(() => {
  resetQueryCache();
  sessionStorage.clear();
  vi.useRealTimers();
});

describe("queryCache", () => {
  it("serves fresh data synchronously and keeps stale data for paint", () => {
    const path = "/agents";
    writeQueryData(key(path), path, [{ agent_id: "a" }], { ttl: 1000 });

    expect(readFreshQuery(key(path))).toEqual({
      hit: true,
      data: [{ agent_id: "a" }],
    });

    vi.advanceTimersByTime(1001);
    expect(readFreshQuery(key(path)).hit).toBe(false);
    expect(getQuerySnapshot(key(path)).data).toEqual([{ agent_id: "a" }]);
    expect(getQuerySnapshot(key(path)).hasData).toBe(true);
  });

  it("invalidates by prefix but keeps the cached bytes paintable", () => {
    writeQueryData(key("/agents"), "/agents", ["a"], { ttl: 60_000 });
    writeQueryData(key("/agents/main/cron"), "/agents/main/cron", ["c"], {
      ttl: 60_000,
    });

    invalidateQuery("/agents/main/cron");

    expect(readFreshQuery(key("/agents/main/cron")).hit).toBe(false);
    expect(getQuerySnapshot(key("/agents/main/cron")).data).toEqual(["c"]);
    expect(readFreshQuery(key("/agents")).hit).toBe(true);
  });

  it("invalidates query-string variants by resource prefix", () => {
    writeQueryData(key("/agents?scope=all"), "/agents?scope=all", ["all"], {
      ttl: 60_000,
    });
    invalidateQuery("/agents");
    expect(readFreshQuery(key("/agents?scope=all")).hit).toBe(false);
    expect(getQuerySnapshot(key("/agents?scope=all")).data).toEqual(["all"]);
  });

  it("clears everything when the signed-in user changes", () => {
    writeQueryData(key("/agents"), "/agents", ["a"], {
      ttl: 60_000,
      persist: true,
    });
    expect(sessionStorage.length).toBeGreaterThan(0);

    setCacheUserId(2);

    expect(getQuerySnapshot(key("/agents")).hasData).toBe(false);
    expect(sessionStorage.length).toBe(0);
  });

  it("hydrates persisted shell data for the same user", () => {
    const path = "/agents";
    writeQueryData(key(path), path, ["a"], { ttl: 60_000, persist: true });

    const storedKey = Array.from({ length: sessionStorage.length })
      .map((_, index) => sessionStorage.key(index))
      .find((candidate) => candidate?.startsWith("octop:qcache:v1:1:"));
    expect(storedKey).toBeTruthy();
    const stored = sessionStorage.getItem(storedKey!);
    expect(stored).toBeTruthy();

    resetQueryCache();
    sessionStorage.clear();
    sessionStorage.setItem(storedKey!, stored!);
    setCacheUserId(1);

    expect(getQuerySnapshot(key(path)).data).toEqual(["a"]);
  });

  it("ignores malformed persisted entries", () => {
    sessionStorage.setItem("octop:qcache:v1:1:broken", "{not-json");
    resetQueryCache();
    sessionStorage.setItem("octop:qcache:v1:1:broken", "{not-json");
    setCacheUserId(1);
    expect(getQuerySnapshot(key("/agents")).hasData).toBe(false);
    expect(sessionStorage.getItem("octop:qcache:v1:1:broken")).toBeNull();
  });

  it("clearAll removes memory and persisted data", () => {
    writeQueryData(key("/agents"), "/agents", ["a"], {
      ttl: 60_000,
      persist: true,
    });
    clearAll();
    expect(getQuerySnapshot(key("/agents")).hasData).toBe(false);
    expect(sessionStorage.length).toBe(0);
  });
});
