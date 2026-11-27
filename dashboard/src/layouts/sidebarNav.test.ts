import { describe, expect, it } from "vitest";
import {
  RETIRED_NAV_KEYS,
  SIDEBAR_GROUPED_NAV_KEYS,
  SIDEBAR_NAV_KEYS,
  buildNavSections,
  isGroupedNavKey,
} from "./sidebarNav";
import type { OctopUser } from "../api/modules/auth";
import { CLOUD_COLLAB_UI_ENABLED } from "../config/features";

const adminUser = {
  id: 1,
  username: "admin",
  role: "admin",
  permissions: ["*"],
} as OctopUser;

const fullCapabilities = {
  mobileEnabled: true,
  remoteDesktopEnabled: true,
  agentCollabEnabled: true,
};

describe("sidebarNav", () => {
  it("marks catalog keys as grouped", () => {
    for (const key of SIDEBAR_GROUPED_NAV_KEYS) {
      expect(isGroupedNavKey(key)).toBe(true);
    }
    expect(isGroupedNavKey("chat")).toBe(false);
    expect(isGroupedNavKey("resources")).toBe(false);
  });

  it("places grouped keys only under sections with groupKey", () => {
    const sections = buildNavSections(adminUser, fullCapabilities);
    const flatKeys = new Set(
      sections
        .filter((s) => !s.groupKey)
        .flatMap((s) => s.items.map((i) => i.key)),
    );
    const groupedKeys = new Set(
      sections
        .filter((s) => s.groupKey)
        .flatMap((s) => s.items.map((i) => i.key)),
    );
    for (const key of groupedKeys) {
      expect(isGroupedNavKey(key)).toBe(true);
      expect(flatKeys.has(key)).toBe(false);
    }
    for (const key of flatKeys) {
      expect(isGroupedNavKey(key)).toBe(false);
    }
  });

  it("exposes one merged 专家与资源 entry instead of the four sections", () => {
    const items = buildNavSections(adminUser, fullCapabilities).flatMap(
      (section) => section.items,
    );
    const keys = items.map((item) => item.key);
    expect(keys).toContain("resources");
    for (const retired of RETIRED_NAV_KEYS) {
      expect(keys).not.toContain(retired);
    }
    const resources = items.find((item) => item.key === "resources");
    expect(resources?.path).toBe("/experts");
    expect(resources?.labelKey).toBe("nav.resources");
  });

  it("shows the merged entry when the user can open any of its sections", () => {
    const kbOnly = {
      id: 3,
      username: "kim",
      role: "user",
      permissions: ["knowledge_bases"],
    } as OctopUser;
    const keys = buildNavSections(kbOnly, fullCapabilities).flatMap((section) =>
      section.items.map((item) => item.key),
    );
    expect(keys).toContain("resources");
  });

  it("covers every catalog key from the admin nav", () => {
    const keys = buildNavSections(adminUser, fullCapabilities).flatMap(
      (section) => section.items.map((item) => item.key),
    );
    expect(new Set(keys)).toEqual(
      new Set(
        SIDEBAR_NAV_KEYS.filter(
          // token-usage moved to the account menu; the saved-layout key stays.
          (key) =>
            key !== "token-usage" &&
            !(RETIRED_NAV_KEYS as readonly string[]).includes(key) &&
            (CLOUD_COLLAB_UI_ENABLED || key !== "bridge"),
        ),
      ),
    );
    const grouped = buildNavSections(adminUser, fullCapabilities).filter(
      (section) => section.id,
    );
    expect(grouped.map((section) => section.id)).toEqual(["control", "admin"]);
  });

  it("drops host-disabled surfaces from the catalog", () => {
    const keys = buildNavSections(adminUser, {
      mobileEnabled: true,
      remoteDesktopEnabled: false,
      agentCollabEnabled: false,
    }).flatMap((section) => section.items.map((item) => item.key));
    // The desktop hub also hosts the Remote Phone tab, so the whole entry goes.
    expect(keys).not.toContain("remote-desktop");
    expect(keys).not.toContain("acp");
  });
});
