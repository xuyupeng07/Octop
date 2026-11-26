import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("../../../../api/request", () => ({ request: vi.fn() }));

vi.mock("react-i18next", () => {
  const t = (key: string) => key;
  return {
    useTranslation: () => ({
      t,
      i18n: { language: "zh", changeLanguage: () => Promise.resolve() },
    }),
  };
});

vi.mock("@/utils/antdMessage", () => ({
  message: { warning: vi.fn(), success: vi.fn(), error: vi.fn() },
}));

import { request } from "../../../../api/request";
import { SkillFileTree } from "./SkillFileTree";

const requestMock = vi.mocked(request);

const ROOT_ENTRIES = [
  { path: "/skills/demo/references", is_dir: true },
  { path: "/skills/demo/SKILL.md", size: 1024 },
];

function renderTree(selectionDisabled = false) {
  return render(
    <SkillFileTree
      source={{
        type: "package",
        packageId: "pkg-1",
        slug: "demo",
        skillRoot: "/skills/demo",
      }}
      selectedPath={null}
      onSelectPath={vi.fn()}
      onCollapse={vi.fn()}
      selectionDisabled={selectionDisabled}
    />,
  );
}

describe("SkillFileTree folder click", () => {
  it("expands a folder when its name is clicked, and collapses it again", async () => {
    requestMock.mockImplementation((async (path: string) => {
      if (path.includes("path=references")) {
        return [{ path: "/skills/demo/references/guide.md", size: 12 }];
      }
      return ROOT_ENTRIES;
    }) as typeof request);

    renderTree();
    const folder = await screen.findByText("references");
    expect(requestMock).toHaveBeenCalledTimes(1);

    await userEvent.click(folder);
    expect(await screen.findByText("guide.md")).toBeTruthy();
    expect(requestMock).toHaveBeenCalledTimes(2);

    await userEvent.click(folder);
    await waitFor(() => {
      expect(screen.queryByText("guide.md")).toBeNull();
    });

    // Children stay cached, so re-expanding does not hit the API again.
    await userEvent.click(folder);
    expect(await screen.findByText("guide.md")).toBeTruthy();
    expect(requestMock).toHaveBeenCalledTimes(2);
  });

  it("still expands folders while file switching is disabled", async () => {
    requestMock.mockImplementation((async (path: string) => {
      if (path.includes("path=references")) {
        return [{ path: "/skills/demo/references/guide.md", size: 12 }];
      }
      return ROOT_ENTRIES;
    }) as typeof request);

    renderTree(true);
    const folder = await screen.findByText("references");

    await userEvent.click(folder);
    expect(await screen.findByText("guide.md")).toBeTruthy();
  });
});
