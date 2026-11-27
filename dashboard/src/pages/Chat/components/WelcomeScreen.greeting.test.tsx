import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../hooks/useCurrentUser", () => ({ useCurrentUser: () => null }));
vi.mock("./WelcomeQuickCards", () => ({
  default: () => null,
  WelcomeQuickCardProbe: () => null,
}));

import WelcomeScreen from "./WelcomeScreen";

function renderWelcome(greeting?: string | null) {
  return render(
    <MemoryRouter>
      <WelcomeScreen
        agentName="杨振天"
        greeting={greeting}
        quickCards={[]}
        onPromptClick={() => undefined}
      />
    </MemoryRouter>,
  );
}

function heading(container: HTMLElement): string {
  return container.querySelector("h1")?.textContent ?? "";
}

describe("WelcomeScreen greeting", () => {
  it("renders the expert-configured opening line", () => {
    const { container } = renderWelcome("嗨！我是你的专属绩效教练～");
    expect(heading(container)).toBe("嗨！我是你的专属绩效教练～");
  });

  it("falls back to the localized default greeting when blank", () => {
    const { container } = renderWelcome("   ");
    // Tests mock ``t()`` to return the i18n key; a blank value must not win.
    expect(heading(container)).toBe("chatWelcome.greeting");
  });
});
