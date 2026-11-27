import { act, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useAsyncResource } from "./useAsyncResource";

function Probe({ fetcher }: { fetcher: () => Promise<string> }) {
  const { data, loading, refresh } = useAsyncResource("init", fetcher, []);
  return (
    <div>
      <span data-testid="data">{data}</span>
      <span data-testid="loading">{loading ? "yes" : "no"}</span>
      <button onClick={() => void refresh({ silent: true })}>silent</button>
    </div>
  );
}

describe("useAsyncResource", () => {
  it("revalidates silently without flipping the loading state", async () => {
    const fetcher = vi
      .fn<() => Promise<string>>()
      .mockResolvedValueOnce("first")
      .mockResolvedValueOnce("second");

    render(<Probe fetcher={fetcher} />);
    await waitFor(() =>
      expect(screen.getByTestId("data").textContent).toBe("first"),
    );
    expect(screen.getByTestId("loading").textContent).toBe("no");

    act(() => {
      screen.getByText("silent").click();
    });

    await waitFor(() =>
      expect(screen.getByTestId("data").textContent).toBe("second"),
    );
    expect(screen.getByTestId("loading").textContent).toBe("no");
  });
});
