import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../hooks/useCurrentUser", () => ({ useCurrentUser: () => null }));
vi.mock("./WelcomeQuickCards", () => ({
  default: () => null,
  WelcomeQuickCardProbe: () => null,
}));

import WelcomeScreen, { type WelcomeAgentAvatar } from "./WelcomeScreen";

function renderWelcome(agentAvatar?: WelcomeAgentAvatar | null) {
  return render(
    <MemoryRouter>
      <WelcomeScreen
        agentName="杨振天"
        agentAvatar={agentAvatar}
        quickCards={[]}
        onPromptClick={() => undefined}
      />
    </MemoryRouter>,
  );
}

/** The brand mark is the fallback when the expert has no avatar of its own. */
function brandMark(container: HTMLElement) {
  return container.querySelector('img[src="/logo_mark.svg"]');
}

describe("WelcomeScreen avatar", () => {
  it("shows the active expert avatar instead of the brand mark", () => {
    const { container } = renderWelcome({
      iconName: "cpu",
      color: "#e70013",
    });

    expect(brandMark(container)).toBeNull();
  });

  it("falls back to the brand mark when the expert has no avatar", () => {
    const { container } = renderWelcome({ iconName: null, iconUrl: null });

    expect(brandMark(container)).not.toBeNull();
  });
});
