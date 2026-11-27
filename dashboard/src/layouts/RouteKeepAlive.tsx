import { Suspense, useEffect, useRef, type ReactNode } from "react";
import {
  UNSAFE_LocationContext,
  useNavigationType,
  type Location,
} from "react-router-dom";
import PageSkeleton from "../components/PageSkeleton";
import { PageActiveContext } from "../context/PageActiveContext";

interface RouteKeepAliveProps {
  location: Location;
  /** Build the route tree for one location. */
  render: (location: Location) => ReactNode;
  /** How many visited pages to keep mounted. */
  maxViews?: number;
}

type NavigationAction = ReturnType<typeof useNavigationType>;

interface LocationContextValue {
  location: Location;
  navigationType: NavigationAction;
}

interface CachedView {
  key: string;
  location: Location;
  contextValue: LocationContextValue;
  node: ReactNode;
  /** Path + search + hash the cached node was built for. */
  nodeKey: string;
  lastActive: number;
}

/**
 * Pages that keep their local state (filters, selection, scroll) while the
 * user moves around. Deliberately excludes live surfaces: chat streams,
 * terminals, browser/desktop streams and cloud-collab sockets must unmount so
 * background work and subscriptions stop.
 */
const KEEP_ALIVE_PREFIXES = [
  "/company-context",
  "/experts",
  "/tasks",
  "/connectors",
  "/skill-packages",
  "/knowledge-bases",
  "/token-usage",
  "/personalization",
  "/pwa-debug",
  "/admin/models",
  "/admin/users",
  "/admin/usage",
  "/admin/sso",
  "/admin/shared-models",
  "/admin/backend",
  "/admin/plugins",
  "/admin/voice",
  "/admin/security",
  "/admin/advanced",
  "/admin/updates",
];

const LIVE_PREFIXES = [
  "/chat",
  "/workbench",
  "/terminal",
  "/remote-browser",
  "/remote-desktop",
  "/remote-phone",
  "/remote-android",
  "/acp",
  "/bridge",
  "/personalization/acp",
];

function underPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** True when the route may stay mounted after the user navigates away. */
export function shouldKeepAlive(pathname: string): boolean {
  if (LIVE_PREFIXES.some((prefix) => underPrefix(pathname, prefix))) {
    return false;
  }
  return KEEP_ALIVE_PREFIXES.some((prefix) => underPrefix(pathname, prefix));
}

function locationKey(location: Location): string {
  return `${location.pathname}${location.search}${location.hash}`;
}

function contextFor(location: Location): LocationContextValue {
  return {
    location,
    navigationType: "POP" as NavigationAction,
  };
}

const hostStyle = {
  position: "relative",
  flex: 1,
  minWidth: 0,
  minHeight: 0,
  display: "flex",
  overflow: "hidden",
} as const;

const activeStyle = {
  position: "relative",
  flex: 1,
  minWidth: 0,
  minHeight: 0,
  display: "flex",
  flexDirection: "column",
  opacity: 1,
  clipPath: "none",
  zIndex: 1,
} as const;

/**
 * Hidden views keep their box and scroll offsets (``visibility`` instead of
 * ``display: none``), so returning to a page restores exactly what the user
 * left — without a remount, a skeleton or a refetch.
 */
const hiddenStyle = {
  ...activeStyle,
  position: "absolute",
  inset: 0,
  // Belt and braces: visibility alone can be overridden by a descendant that
  // sets visibility:visible, and fixed children can escape a plain wrapper.
  // opacity groups the subtree; clip-path also clips fixed descendants and
  // establishes a containing block without affecting layout/scroll offsets.
  visibility: "hidden",
  opacity: 0,
  clipPath: "inset(100%)",
  pointerEvents: "none",
  zIndex: 0,
} as const;

export default function RouteKeepAlive({
  location,
  render,
  maxViews = 8,
}: RouteKeepAliveProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewsRef = useRef<CachedView[]>([]);
  const activeKey = location.pathname;
  const keepAlive = shouldKeepAlive(activeKey);
  const currentKey = locationKey(location);

  let views = viewsRef.current;
  if (keepAlive) {
    const existing = views.find((view) => view.key === activeKey);
    if (existing) {
      existing.lastActive = Date.now();
      if (existing.nodeKey !== currentKey) {
        existing.location = location;
        existing.contextValue = contextFor(location);
        existing.nodeKey = currentKey;
        existing.node = render(location);
      }
    } else {
      const next: CachedView = {
        key: activeKey,
        location,
        contextValue: contextFor(location),
        node: render(location),
        nodeKey: currentKey,
        lastActive: Date.now(),
      };
      views = [...views, next];
      if (views.length > maxViews) {
        const victim = views
          .filter((view) => view.key !== activeKey)
          .sort((a, b) => a.lastActive - b.lastActive)[0];
        if (victim) views = views.filter((view) => view !== victim);
      }
      viewsRef.current = views;
    }
  }

  // ``inert`` is the correct offscreen contract: hidden pages must not take
  // focus, receive clicks or be announced by assistive technology.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    for (const element of host.querySelectorAll<HTMLElement>(
      "[data-route-view]",
    )) {
      if (element.getAttribute("aria-hidden") === "true") {
        element.setAttribute("inert", "");
      } else {
        element.removeAttribute("inert");
      }
    }
  });

  return (
    <div ref={hostRef} style={hostStyle} data-route-keepalive="">
      {views.map((view) => {
        const isActive = keepAlive && view.key === activeKey;
        return (
          <div
            key={view.key}
            data-route-view={view.key}
            aria-hidden={!isActive}
            style={isActive ? activeStyle : hiddenStyle}
          >
            <UNSAFE_LocationContext.Provider value={view.contextValue}>
              <PageActiveContext.Provider value={isActive}>
                <Suspense fallback={<PageSkeleton pathname={view.key} />}>
                  {view.node}
                </Suspense>
              </PageActiveContext.Provider>
            </UNSAFE_LocationContext.Provider>
          </div>
        );
      })}
      {!keepAlive && (
        <div style={activeStyle} data-route-view="__live__">
          <PageActiveContext.Provider value={true}>
            <Suspense fallback={<PageSkeleton pathname={activeKey} />}>
              {render(location)}
            </Suspense>
          </PageActiveContext.Provider>
        </div>
      )}
    </div>
  );
}
