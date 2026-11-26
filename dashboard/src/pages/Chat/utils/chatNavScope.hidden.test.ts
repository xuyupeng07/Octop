import { describe, expect, it } from "vitest";
import { CHAT_NAV_SCOPES, matchesChatNavScope } from "./chatNavScope";

const localExpert = { agent_id: "e1", kind: "expert" };
const cloudExpert = { agent_id: "bridge:c1:e2", kind: "expert", bridge: true };
const localTeam = { agent_id: "t1", kind: "team" };
const cloudTeam = { agent_id: "bridge:c1:t2", kind: "team", bridge: true };

describe("chat nav scopes with cloud collaboration hidden", () => {
  it("drops the cloud tab", () => {
    expect(CHAT_NAV_SCOPES).toEqual(["experts", "teams"]);
  });

  it("hides remote experts and teams from every tab", () => {
    expect(matchesChatNavScope(localExpert, "experts")).toBe(true);
    expect(matchesChatNavScope(cloudExpert, "experts")).toBe(false);
    expect(matchesChatNavScope(localTeam, "teams")).toBe(true);
    expect(matchesChatNavScope(cloudTeam, "teams")).toBe(false);
    expect(matchesChatNavScope(cloudExpert, "cloud")).toBe(false);
    expect(matchesChatNavScope(cloudTeam, "cloud")).toBe(false);
  });
});
