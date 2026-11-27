import { describe, expect, it } from "vitest";

import { availableWorkbenchTabs } from "./index";

describe("availableWorkbenchTabs", () => {
  it("hides 云服务器 unless the env flag turns it on", () => {
    expect(availableWorkbenchTabs(false)).toEqual(["browser", "terminal"]);
    expect(availableWorkbenchTabs(true)).toEqual([
      "browser",
      "terminal",
      "cloud",
    ]);
  });
});
