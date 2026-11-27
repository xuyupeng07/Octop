import { describe, expect, it } from "vitest";
import { getSlashTokenAtEnd, isSlashCommandText } from "./slashText";

describe("getSlashTokenAtEnd", () => {
  it("finds a command at the start", () => {
    expect(getSlashTokenAtEnd("/st")).toEqual({ query: "st", start: 0 });
    expect(getSlashTokenAtEnd("/")).toEqual({ query: "", start: 0 });
  });

  it("finds a command on a later line or after a space", () => {
    expect(getSlashTokenAtEnd("21312321\n/")).toEqual({
      query: "",
      start: 9,
    });
    expect(getSlashTokenAtEnd("hello /st")).toEqual({
      query: "st",
      start: 6,
    });
  });

  it("ignores paths and commands that are not at the caret", () => {
    expect(getSlashTokenAtEnd("a/b")).toBeNull();
    expect(getSlashTokenAtEnd("hello /st more")).toBeNull();
    expect(getSlashTokenAtEnd("no command")).toBeNull();
  });
});

describe("isSlashCommandText", () => {
  it("keeps whole-text command detection", () => {
    expect(isSlashCommandText("/status")).toBe(true);
    expect(isSlashCommandText("hello /status")).toBe(false);
  });
});
