import { createContext, useContext } from "react";

/**
 * Whether the page subtree that contains this component is the visible route.
 *
 * Route keep-alive keeps visited pages mounted but hidden, so hooks that poll
 * or revalidate must not treat a hidden page as active. Pages rendered outside
 * the keep-alive host (tests, login, setup) default to active.
 */
export const PageActiveContext = createContext(true);

export function usePageActive(): boolean {
  return useContext(PageActiveContext);
}
