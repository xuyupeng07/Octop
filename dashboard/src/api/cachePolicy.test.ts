import { describe, expect, it } from "vitest";

import { cachePolicyFor, invalidationPrefixesFor } from "./cachePolicy";

describe("cachePolicy", () => {
  it("caches read-only list endpoints regardless of query string", () => {
    expect(cachePolicyFor("/agents")?.ttl).toBe(30_000);
    expect(cachePolicyFor("/agents?scope=all")?.ttl).toBe(30_000);
    expect(cachePolicyFor("/users")?.ttl).toBe(30_000);
    expect(cachePolicyFor("/admin/providers")?.ttl).toBe(30_000);
    expect(cachePolicyFor("/providers/presets")?.ttl).toBe(300_000);
    expect(cachePolicyFor("/knowledge-bases/capability")?.ttl).toBe(300_000);
  });

  it("never caches live, auth or setup endpoints", () => {
    expect(cachePolicyFor("/auth/me")).toBeNull();
    expect(cachePolicyFor("/setup/status")).toBeNull();
    expect(cachePolicyFor("/config/channels/status")).toBeNull();
    expect(cachePolicyFor("/cloud/instances")).toBeNull();
    expect(cachePolicyFor("/chats/thread-1")).toBeNull();
    expect(cachePolicyFor("/browser/sessions")).toBeNull();
    expect(cachePolicyFor("/admin/audit")).toBeNull();
  });

  it("invalidates an agent's cron list without dropping the whole agent list", () => {
    expect(invalidationPrefixesFor("/agents/main/cron/job-1")).toEqual(
      expect.arrayContaining(["/agents/main/cron"]),
    );
    expect(invalidationPrefixesFor("/agents/main/cron/job-1")).not.toContain(
      "/agents",
    );
  });

  it("invalidates the agent list on lifecycle edits", () => {
    expect(invalidationPrefixesFor("/agents/main/start")).toContain("/agents");
    expect(invalidationPrefixesFor("/agents/main")).toContain("/agents");
    expect(invalidationPrefixesFor("/agents")).toContain("/agents");
  });

  it("invalidates users/providers after writes", () => {
    expect(invalidationPrefixesFor("/users")).toContain("/users");
    expect(invalidationPrefixesFor("/users/7")).toContain("/users");
    expect(invalidationPrefixesFor("/admin/providers")).toContain(
      "/admin/providers",
    );
    expect(invalidationPrefixesFor("/providers/presets")).toContain(
      "/providers",
    );
  });
});
