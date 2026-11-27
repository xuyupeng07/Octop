import { useEffect, useState } from "react";
import { octopSettingsApi } from "../api/modules/settings";

export interface ServerCapabilities {
  mobileEnabled: boolean;
  /** Remote Desktop pages/routes; hidden unless the host enables them. */
  remoteDesktopEnabled: boolean;
  /** Agent collaboration (ACP) pages/routes; hidden unless the host enables them. */
  agentCollabEnabled: boolean;
}

const DEFAULT_CAPABILITIES: ServerCapabilities = {
  mobileEnabled: false,
  remoteDesktopEnabled: false,
  agentCollabEnabled: false,
};

/** One fetch per page load; Header + Sidebar + route guards share it. */
let inFlight: Promise<ServerCapabilities> | null = null;
/** Last resolved value so later mounts paint without a loading frame. */
let lastResolved: ServerCapabilities | null = null;

function loadCapabilities(): Promise<ServerCapabilities> {
  if (inFlight) return inFlight;
  inFlight = octopSettingsApi
    .capabilities()
    .then((data) => {
      lastResolved = {
        mobileEnabled: Boolean(data.mobile?.enabled),
        remoteDesktopEnabled: Boolean(data.remote_desktop),
        agentCollabEnabled: Boolean(data.agent_collab),
      };
      return lastResolved;
    })
    .catch(() => DEFAULT_CAPABILITIES)
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

export function useServerCapabilities() {
  const [capabilities, setCapabilities] = useState<ServerCapabilities>(
    lastResolved ?? DEFAULT_CAPABILITIES,
  );
  const [loading, setLoading] = useState(lastResolved === null);

  useEffect(() => {
    let cancelled = false;
    void loadCapabilities().then((next) => {
      if (!cancelled) {
        setCapabilities(next);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return { ...capabilities, loading };
}
