import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import WelcomeQuickCards from "./WelcomeQuickCards";
import type { WelcomeQuickCard } from "./WelcomeScreen";

const cards: WelcomeQuickCard[] = [
  {
    title: "总结长文",
    description: "提炼要点",
    prompt: "总结",
    color: "#ef4444",
  },
  {
    title: "写一封邮件",
    description: "起草邮件",
    prompt: "邮件",
    color: "#f59e0b",
  },
];

function renderCards(
  overrides: Partial<React.ComponentProps<typeof WelcomeQuickCards>> = {},
) {
  return render(
    <WelcomeQuickCards
      cards={cards}
      showToggle={false}
      expanded={false}
      onToggle={() => undefined}
      onPromptClick={() => undefined}
      sectionTitleRef={null}
      fillSlots={4}
      {...overrides}
    />,
  );
}

describe("WelcomeQuickCards layout stability", () => {
  it("pads the collapsed grid to the reserved slot count", () => {
    renderCards();
    // Two real cards + two invisible fillers, each filler renders 2 probes.
    expect(screen.getAllByRole("button")).toHaveLength(2);
    expect(screen.getAllByText("probe")).toHaveLength(4);
  });

  it("keeps the toggle slot even when there is nothing to expand", () => {
    renderCards({ showToggle: false });
    expect(screen.getByTestId("quick-toggle-slot")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "chatWelcome.showMore" }),
    ).not.toBeInTheDocument();
  });

  it("keeps the same grid when the toggle is shown", () => {
    renderCards({ showToggle: true });
    expect(screen.getByTestId("quick-toggle-slot")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "chatWelcome.showMore" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("probe")).toHaveLength(4);
  });

  it("does not pad the grid while expanded", () => {
    renderCards({ expanded: true, showToggle: true });
    expect(screen.queryByText("probe")).not.toBeInTheDocument();
  });
});
