/**
 * Agent-home path identity shared by dock lists, tabs, media previews, and
 * artifact links.
 *
 * One workspace can be reported in three shapes:
 *
 *   generated/a.md                                         workspace-relative
 *   /home/me/.octop/agents/FBTPFF/generated/a.md           owner home
 *   /home/me/.octop/agents/.users/FBTPFF/4/generated/a.md  per-viewer home
 *
 * The per-viewer layout (``infra/agents/workspace/scopes.py``) is a sibling of
 * the owner home: ``.users/<agent_id>/<user_id>/``. Every consumer that
 * derives list / tab identity must collapse all three to ``generated/a.md``;
 * otherwise the same file is listed under two different paths.
 */

export interface AgentHomeRef {
  agentId: string;
  /** Workspace-relative remainder; ``""`` when the path *is* the home root. */
  relPath: string;
}

/** ``…/.octop/agents/<id>/`` or ``…/.octop/agents/.users/<id>/<uid>/``. */
const AGENT_HOME_PREFIX =
  /(?:^|\/)\.octop\/agents\/(?:\.users\/([^/]+)\/\d+|([^/]+))(?=\/|$)/gi;

/** ``file://``, backslashes, and ``C:`` spellings → one posix form. */
function toPosixPath(raw: string): string {
  let posix = (raw ?? "").trim().replace(/\\/g, "/");
  if (posix.toLowerCase().startsWith("file://")) {
    posix = posix.slice("file://".length);
    if (posix.startsWith("//")) posix = posix.slice(1);
    if (!posix.startsWith("/") && !/^[A-Za-z]:/.test(posix)) {
      posix = `/${posix}`;
    }
  }
  if (/^[A-Za-z]:[^/]/.test(posix)) {
    posix = `${posix.slice(0, 2)}/${posix.slice(2)}`;
  }
  return posix;
}

/**
 * Last agent home in *posix* (virtual ``root_dir`` nests can carry a second
 * ``.octop/agents/…`` segment further down the same absolute path).
 */
function lastAgentHome(posix: string): { agentId: string; end: number } | null {
  const re = new RegExp(AGENT_HOME_PREFIX.source, "gi");
  let last: RegExpExecArray | null = null;
  for (let match = re.exec(posix); match; match = re.exec(posix)) {
    last = match;
  }
  if (!last) return null;
  const agentId = (last[1] || last[2] || "").trim();
  if (!agentId) return null;
  return { agentId, end: last.index + last[0].length };
}

/** Agent id + workspace-relative tail for any agent-home absolute path. */
export function splitAgentHomePath(raw: string): AgentHomeRef | null {
  const posix = toPosixPath(raw);
  if (!posix) return null;
  const home = lastAgentHome(posix);
  if (!home) return null;
  return {
    agentId: home.agentId,
    relPath: posix.slice(home.end).replace(/^\/+/, ""),
  };
}

/**
 * Workspace-relative tail of *raw* inside *agentId*'s home (owner or viewer
 * workspace), or ``null`` when it is not that agent's home. ``""`` means the
 * path is the workspace root itself.
 */
export function agentHomeTail(
  raw: string,
  agentId?: string | null,
): string | null {
  const id = (agentId ?? "").trim();
  if (!id) return null;
  const home = splitAgentHomePath(raw);
  if (!home) return null;
  return home.agentId.toLowerCase() === id.toLowerCase() ? home.relPath : null;
}

/**
 * Canonical identity of one workspace path.
 *
 * Agent-home spellings (owner home and per-viewer workspace) and the virtual
 * ``/workspace`` root collapse to the workspace-relative form; other host
 * paths keep their normalized spelling. ``""`` means the path *is* an agent
 * workspace root.
 *
 * Use this for list / tab / dedupe keys only — never for download or file API
 * paths (host absolutes must survive for virtual ``root_dir`` failback).
 */
export function canonicalWorkspacePath(
  raw: string,
  agentId?: string | null,
): string {
  const posix = toPosixPath(raw);
  if (!posix) return "";
  const ownTail = agentHomeTail(posix, agentId);
  if (ownTail !== null) return ownTail;
  const anyHome = splitAgentHomePath(posix);
  if (anyHome) return anyHome.relPath;
  if (posix === "/workspace") return "";
  if (posix.startsWith("/workspace/")) {
    return posix.slice("/workspace/".length);
  }
  return posix;
}
