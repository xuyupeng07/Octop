import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetQueryCache, setCacheUserId } from "../api/queryCache";
import { useQuery } from "./useQuery";

const requestMock = vi.hoisted(() => vi.fn());

vi.mock("../api/request", () => ({
  queryCacheKey: (path: string) => `1|-|zh|${path}`,
  request: requestMock,
}));

function Probe() {
  const query = useQuery<Array<{ agent_id: string }>>("/agents");
  if (query.isLoading) return <div data-testid="out">loading</div>;
  return <div data-testid="out">{query.data?.length ?? 0}</div>;
}

beforeEach(() => {
  sessionStorage.clear();
  resetQueryCache();
  setCacheUserId(1);
  requestMock.mockReset();
  requestMock.mockResolvedValue([{ agent_id: "a" }]);
});

afterEach(() => {
  resetQueryCache();
  sessionStorage.clear();
});

describe("useQuery", () => {
  it("paints cached data on the first frame after revisit", async () => {
    const first = render(<Probe />);
    expect(screen.getByTestId("out").textContent).toBe("loading");
    await waitFor(() =>
      expect(screen.getByTestId("out").textContent).toBe("1"),
    );
    expect(requestMock).toHaveBeenCalledTimes(1);

    first.unmount();
    render(<Probe />);
    expect(screen.getByTestId("out").textContent).toBe("1");
    expect(requestMock).toHaveBeenCalledTimes(1);
  });

  it("refetches when the cached entry is invalidated", async () => {
    render(<Probe />);
    await waitFor(() =>
      expect(screen.getByTestId("out").textContent).toBe("1"),
    );

    const { invalidateQuery } = await import("../api/queryCache");
    const { act } = await import("@testing-library/react");
    act(() => {
      invalidateQuery("/agents");
    });

    await waitFor(() => expect(requestMock).toHaveBeenCalledTimes(2));
  });
});
