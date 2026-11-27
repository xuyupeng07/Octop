import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Sidebar's import graph reaches pdfjs, which reads DOMMatrix at load time.
vi.hoisted(() => {
  if (typeof globalThis.DOMMatrix === "undefined") {
    globalThis.DOMMatrix = class DOMMatrix {} as unknown as typeof DOMMatrix;
  }
});
import { LayoutModeProvider } from "../context/LayoutModeContext";
import { NEW_CHAT_EVENT } from "../pages/Chat/chatRailEvents";
import { LAYOUT_MODE_KEY } from "./layoutModeStorage";
import Sidebar from "./Sidebar";
import styles from "./Sidebar.module.less";

vi.mock("../components/AvatarDropdown", () => ({
  default: () => null,
}));
vi.mock("../components/AppVersionBadge", () => ({
  default: () => null,
}));
vi.mock("../hooks/useUpdateStatus", () => ({
  useUpdateStatus: () => ({ hasUpdate: false }),
}));
vi.mock("../hooks/useServerCapabilities", () => ({
  useServerCapabilities: () => ({ mobileEnabled: false, loading: false }),
}));

function renderSidebar(opts: {
  collapsed: boolean;
  onToggle?: () => void;
  onNavFold?: () => void;
  isMobile?: boolean;
  railWidth?: number;
  isRailResizing?: boolean;
}) {
  return render(
    <LayoutModeProvider>
      <MemoryRouter initialEntries={["/chat"]}>
        <Sidebar
          selectedKey="chat"
          collapsed={opts.collapsed}
          onToggle={opts.onToggle ?? (() => undefined)}
          onNavFold={opts.onNavFold}
          isMobile={opts.isMobile ?? false}
          railWidth={opts.railWidth}
          isRailResizing={opts.isRailResizing}
        />
      </MemoryRouter>
    </LayoutModeProvider>,
  );
}

/**
 * Desktop fold control sits at the end of the brand row, against the rail's
 * right edge.
 */
describe("nav rail fold control", () => {
  beforeEach(() => {
    localStorage.removeItem(LAYOUT_MODE_KEY);
  });

  it("places the fold button at the end of the brand row", async () => {
    const onNavFold = vi.fn();
    const { container } = render(
      <LayoutModeProvider>
        <MemoryRouter initialEntries={["/chat"]}>
          <Sidebar
            selectedKey="chat"
            collapsed={false}
            onToggle={() => undefined}
            onNavFold={onNavFold}
            isMobile={false}
          />
        </MemoryRouter>
      </LayoutModeProvider>,
    );
    const button = screen.getByRole("button", { name: "收起导航栏" });
    const row = container.querySelector(`.${styles.brandRow}`);
    expect(row?.lastElementChild).toBe(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(button.querySelector("svg")?.getAttribute("class")).toContain(
      "panel-left-close",
    );

    await userEvent.setup().click(button);
    expect(onNavFold).toHaveBeenCalledTimes(1);
  });

  it("turns the collapsed mark into the expand control", async () => {
    const onNavFold = vi.fn();
    const { container } = renderSidebar({ collapsed: true, onNavFold });
    const button = screen.getByRole("button", { name: "展开导航栏" });
    const row = container.querySelector(`.${styles.brandRow}`);
    expect(row).toContainElement(button);
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveClass(styles.brandExpand);
    expect(button.querySelector("img")).toBeTruthy();
    expect(button.querySelector("svg")?.getAttribute("class")).toContain(
      "panel-left-open",
    );

    await userEvent.setup().click(button);
    expect(onNavFold).toHaveBeenCalledTimes(1);
  });

  it("leaves room for the traffic lights", () => {
    const { container } = renderSidebar({ collapsed: true });
    const rail = container.querySelector<HTMLElement>(`.${styles.navRail}`)!;
    expect(rail.style.minWidth).toContain(
      "var(--window-controls-inset-start, 0px)",
    );
    expect(rail.style.paddingLeft).toBe("");
    expect(
      container.querySelector(`.${styles.brandMarkCollapsed}`),
    ).toBeTruthy();
  });

  it("starts a new task from the chat nav entry on a chat route", async () => {
    const onNewTask = vi.fn();
    window.addEventListener(NEW_CHAT_EVENT, onNewTask);
    try {
      renderSidebar({ collapsed: false });
      await userEvent
        .setup()
        .click(screen.getByRole("button", { name: "nav.newTask" }));
      expect(onNewTask).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener(NEW_CHAT_EVENT, onNewTask);
    }
  });

  it("navigates to chat with the new-task intent from another route", async () => {
    function LocationProbe() {
      const location = useLocation();
      return (
        <div data-testid="location-probe">
          {location.pathname} {JSON.stringify(location.state)}
        </div>
      );
    }

    render(
      <LayoutModeProvider>
        <MemoryRouter initialEntries={["/tasks"]}>
          <Sidebar
            selectedKey="tasks"
            collapsed={false}
            onToggle={() => undefined}
            isMobile={false}
          />
          <Routes>
            <Route path="*" element={<LocationProbe />} />
          </Routes>
        </MemoryRouter>
      </LayoutModeProvider>,
    );

    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "nav.newTask" }));
    expect(screen.getByTestId("location-probe")).toHaveTextContent(
      /\/chat\s+null$/,
    );
  });

  it("keeps the mobile close control in its drawer header", async () => {
    const onToggle = vi.fn();
    renderSidebar({ collapsed: false, isMobile: true, onToggle });
    expect(
      screen.queryByRole("button", { name: /收起导航栏|展开导航栏/ }),
    ).not.toBeInTheDocument();

    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "nav.collapseSidebar" }));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("applies the chosen width and drops the traffic-light floor while dragging", () => {
    const { container, unmount } = renderSidebar({
      collapsed: false,
      railWidth: 300,
    });
    const rail = container.querySelector<HTMLElement>(`.${styles.navRail}`)!;
    expect(rail.style.width).toBe("300px");
    expect(rail.style.minWidth).toContain("300px");
    unmount();

    const { container: dragging } = renderSidebar({
      collapsed: false,
      railWidth: 300,
      isRailResizing: true,
    });
    const draggedRail = dragging.querySelector<HTMLElement>(
      `.${styles.navRail}`,
    )!;
    expect(draggedRail.style.minWidth).not.toContain(
      "var(--window-controls-inset-start",
    );
    expect(draggedRail.style.transition).toBe("none");
  });
});
