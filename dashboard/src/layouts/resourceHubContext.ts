import { createContext, useContext } from "react";

/**
 * True when the page is rendered inside {@link ResourceHub}. PageShell uses it
 * to drop its own title row and outer padding: the hub owns that chrome so the
 * section tabs stay above every page in the hub.
 */
export const ResourceHubEmbeddedContext = createContext(false);

export function useEmbeddedInResourceHub(): boolean {
  return useContext(ResourceHubEmbeddedContext);
}
