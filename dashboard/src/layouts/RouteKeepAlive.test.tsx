import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { describe, expect, it } from "vitest";

import RouteKeepAlive, { shouldKeepAlive } from "./RouteKeepAlive";

function Nav() {
  const navigate = useNavigate();
  return (
    <nav>
      <button onClick={() => navigate("/tasks")}>to-tasks</button>
      <button onClick={() => navigate("/experts")}>to-experts</button>
      <button onClick={() => navigate("/chat")}>to-chat</button>
    </nav>
  );
}

function Counter() {
  const [count, setCount] = useState(0);
  return (
    <div>
      <span data-testid="count">{count}</span>
      <button onClick={() => setCount((value) => value + 1)}>inc</button>
    </div>
  );
}

function Harness() {
  const location = useLocation();
  return (
    <>
      <Nav />
      <RouteKeepAlive
        location={location}
        render={(routeLocation) => (
          <Routes location={routeLocation}>
            <Route path="/tasks" element={<Counter />} />
            <Route
              path="/experts"
              element={<div data-testid="page-b">b</div>}
            />
            <Route
              path="/chat"
              element={<div data-testid="page-chat">chat</div>}
            />
          </Routes>
        )}
      />
    </>
  );
}

function renderApp(initialPath: string) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Harness />
    </MemoryRouter>,
  );
}

describe("RouteKeepAlive", () => {
  it("keeps a visited page mounted with its local state", () => {
    const { container } = renderApp("/tasks");
    fireEvent.click(screen.getByText("inc"));
    fireEvent.click(screen.getByText("inc"));
    expect(screen.getByTestId("count").textContent).toBe("2");

    fireEvent.click(screen.getByText("to-experts"));
    expect(screen.getByTestId("page-b")).toBeInTheDocument();
    const cached = container.querySelector<HTMLElement>(
      '[data-route-view="/tasks"]',
    );
    expect(cached).not.toBeNull();
    expect(cached).toHaveAttribute("aria-hidden", "true");
    expect(cached!.style.opacity).toBe("0");
    expect(cached!.style.clipPath).toBe("inset(100%)");
    expect(cached!.style.visibility).toBe("hidden");
    expect(cached).toHaveAttribute("inert");
    expect(screen.getByTestId("count").textContent).toBe("2");

    fireEvent.click(screen.getByText("to-tasks"));
    expect(cached).toHaveAttribute("aria-hidden", "false");
    expect(cached!.style.opacity).toBe("1");
    expect(cached!.style.clipPath).toBe("none");
    expect(cached).not.toHaveAttribute("inert");
    expect(screen.getByTestId("count").textContent).toBe("2");
  });

  it("does not keep live surfaces mounted", () => {
    const { container } = renderApp("/chat");
    expect(screen.getByTestId("page-chat")).toBeInTheDocument();
    fireEvent.click(screen.getByText("to-experts"));
    expect(
      container.querySelector('[data-route-view="/experts"]'),
    ).not.toBeNull();
    expect(screen.queryByTestId("page-chat")).not.toBeInTheDocument();
  });

  it("only caches whitelisted content routes", () => {
    expect(shouldKeepAlive("/tasks")).toBe(true);
    expect(shouldKeepAlive("/experts/main/skills")).toBe(true);
    expect(shouldKeepAlive("/chat")).toBe(false);
    expect(shouldKeepAlive("/chat/main/thread-1")).toBe(false);
    expect(shouldKeepAlive("/workbench/terminal")).toBe(false);
    expect(shouldKeepAlive("/bridge")).toBe(false);
  });
});
