/**
 * Resolve workspace paths in model-authored Markdown to authenticated URLs.
 *
 * The model writes workspace-relative paths (``outbound/brief.html``) or
 * legacy absolute paths (``/Users/…/.octop/agents/<id>/outbound/brief.html``).
 * The dashboard never guesses from tool output: only Markdown links and
 * structured tool media reach these resolvers.
 */

import { agentMediaPreviewUrl, workspaceDownloadUrl } from "./toolMediaBlocks";
import { splitAgentHomePath } from "./agentHomePath";

export type ArtifactKind = "image" | "file";

export interface ArtifactTarget {
  /** Agent that owns the workspace the path belongs to. */
  agentId: string;
  /** Workspace-relative POSIX path (no leading slash, decoded). */
  relPath: string;
  /** Last path segment. */
  filename: string;
  kind: ArtifactKind;
  /** Authenticated preview URL for images. */
  previewUrl?: string;
  /** Authenticated download URL for every artifact. */
  downloadUrl: string;
}

const INTERNAL_ROOT_SEGMENTS = new Set([
  ".octop",
  "_builtin_skills",
  "agents",
  "sessions",
  "shared",
  "skills",
  "subagents",
  "teachers",
]);
const INTERNAL_ROOT_FILES = new Set([
  ".bootstrapped",
  ".env",
  "AGENTS.md",
  "BOOTSTRAP.md",
  "MEMORY.md",
  "PROACTIVE.md",
  "README.md",
  "SOUL.md",
  "USER.md",
  "checkpoints.sqlite",
  "manifest.json",
  "memory.sqlite",
  "memory.sqlite-shm",
  "memory.sqlite-wal",
]);
/** The only ``pinyu/`` file that belongs to the viewer (company archive). */
const VISIBLE_PINYU_FILES = new Set(["pinyu/企业档案.md"]);

const FILE_EXT_RE = /\.[A-Za-z0-9][A-Za-z0-9._+-]{0,11}$/;
const SENSITIVE_ABSOLUTE_PREFIXES = [
  "/etc/",
  "/proc/",
  "/sys/",
  "/dev/",
  "/private/etc/",
  "/var/root/",
  "/system/",
  "/windows/",
];

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function stripQueryAndFragment(value: string): string {
  const cut = value.search(/[?#]/);
  return cut >= 0 ? value.slice(0, cut) : value;
}

function normalizeSeparators(value: string): string {
  return value.replace(/\\/g, "/").trim();
}

function stripFileScheme(value: string): string {
  if (!value.toLowerCase().startsWith("file://")) return value;
  let raw = value.slice("file://".length);
  if (raw.startsWith("//")) raw = raw.slice(1);
  if (!raw.startsWith("/") && !/^[A-Za-z]:/.test(raw)) raw = `/${raw}`;
  return raw;
}

function splitAgentPath(
  path: string,
): { agentId: string; relPath: string } | null {
  const home = splitAgentHomePath(path);
  if (!home?.relPath) return null;
  return home;
}

function isSafeRelativePath(relPath: string): boolean {
  if (!relPath || relPath.startsWith("/") || /^[A-Za-z]:/.test(relPath)) {
    return false;
  }
  const segments = relPath.split("/").filter(Boolean);
  if (segments.length === 0) return false;
  for (const segment of segments) {
    if (segment === "." || segment === "..") return false;
    if (segment.startsWith(".")) return false;
    if (INTERNAL_ROOT_SEGMENTS.has(segment.toLowerCase())) return false;
  }
  // ``pinyu/`` holds shared method documents; only the viewer archive is theirs.
  if (segments[0].toLowerCase() === "pinyu") {
    return VISIBLE_PINYU_FILES.has(segments.join("/"));
  }
  const base = segments[segments.length - 1];
  if (INTERNAL_ROOT_FILES.has(base)) return false;
  return FILE_EXT_RE.test(base);
}

function toWorkspaceRelative(
  rawHref: string,
): { agentId: string; relPath: string } | null {
  let value = rawHref.trim();
  if (!value) return null;
  value = stripQueryAndFragment(value);
  value = normalizeSeparators(value);
  value = stripFileScheme(value);
  value = safeDecode(value);
  if (!value) return null;

  // Legacy workspace keys: /outbound/… and /inbound/… are not host absolutes.
  if (/^\/(?:outbound|inbound)\//i.test(value)) {
    return { agentId: "", relPath: value.replace(/^\/+/, "") };
  }

  if (value.startsWith("/") || /^[A-Za-z]:/.test(value)) {
    return splitAgentPath(value) || { agentId: "", relPath: value };
  }

  const relPath = value.replace(/^\.\/+/, "");
  return { agentId: "", relPath };
}

/**
 * Resolve a Markdown href/src to a workspace artifact.
 *
 * Returns ``null`` for external URLs, anchors, API URLs, internal system
 * files, directory traversal, and host paths outside an agent workspace.
 */
export function resolveArtifactTarget(
  href: string | null | undefined,
  agentId: string | null | undefined,
  kind: ArtifactKind = "file",
): ArtifactTarget | null {
  if (!href) return null;
  const trimmed = href.trim();
  if (!trimmed || trimmed.startsWith("#")) return null;
  if (/^(?:https?:|mailto:|data:|tel:|blob:)/i.test(trimmed)) return null;
  if (trimmed.startsWith("/api/")) return null;

  const parsed = toWorkspaceRelative(trimmed);
  if (!parsed) return null;

  const owner = (parsed.agentId || agentId || "").trim();
  if (!owner) return null;

  const isAbsolute = /^(?:\/|[A-Za-z]:)/.test(parsed.relPath);
  if (isAbsolute) {
    if (!isSafeAbsoluteArtifactPath(parsed.relPath)) return null;
  } else if (!isSafeRelativePath(parsed.relPath)) {
    return null;
  }

  const path = isAbsolute ? parsed.relPath : parsed.relPath.replace(/^\/+/, "");
  const filename = path.split("/").filter(Boolean).pop() || path;
  return {
    agentId: owner,
    relPath: path,
    filename,
    kind,
    ...(kind === "image"
      ? { previewUrl: agentMediaPreviewUrl(owner, path) }
      : {}),
    downloadUrl: workspaceDownloadUrl(owner, path),
  };
}

function isSafeAbsoluteArtifactPath(path: string): boolean {
  const lower = path.toLowerCase();
  if (SENSITIVE_ABSOLUTE_PREFIXES.some((prefix) => lower.startsWith(prefix))) {
    return false;
  }
  const segments = path.split("/").filter(Boolean);
  if (segments.some((segment) => segment === ".." || segment === ".")) {
    return false;
  }
  if (segments.some((segment) => segment.toLowerCase() === "_builtin_skills")) {
    return false;
  }
  if (segments.some((segment) => segment.toLowerCase() === ".ssh")) {
    return false;
  }
  const base = segments[segments.length - 1] || "";
  if (!base || base.startsWith(".") || INTERNAL_ROOT_FILES.has(base)) {
    return false;
  }
  return FILE_EXT_RE.test(base);
}

/** True when a workspace path is safe to list as a user-facing output. */
export function isDeliverablePath(path: string | null | undefined): boolean {
  if (!path) return false;
  const normalized = safeDecode(normalizeSeparators(path));
  if (!normalized) return false;
  const agentPath = splitAgentPath(normalized);
  if (normalized.startsWith("/") || /^[A-Za-z]:/.test(normalized)) {
    if (agentPath) return isSafeRelativePath(agentPath.relPath);
    // Host-absolute writes (for example an explicitly requested Desktop path)
    // are still outputs the user can download; the backend enforces storage
    // policy on the actual read.
    return isSafeAbsoluteArtifactPath(normalized);
  }
  const relPath = normalized.replace(/^\.\/+/, "");
  return isSafeRelativePath(relPath);
}
