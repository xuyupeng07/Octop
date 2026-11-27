import { useCallback, useEffect, useState } from "react";
import { isDeliverablePath } from "../../../utils/artifactLinks";
import {
  collectToolMediaFromToolData,
  workspacePathFromAccessUrl,
} from "../../../utils/toolMediaBlocks";
import { isWriteToolName } from "../constants";
import {
  canonicalizeDockFilePath,
  dedupeDockFilePaths,
  normalizeDockFilePath,
} from "../utils/dockFilePath";
import type { ChatMessage } from "./useChat";

/**
 * Candidate JSON keys that may carry a workspace file path.
 * Harness tool schemas differ across versions, so we accept several names.
 */
const PATH_KEYS = [
  "path",
  "file_path",
  "filepath",
  "filename",
  "dest",
  "target_path",
  "output_path",
  "source",
] as const;

/** A conservative file-name suffix used as a last-resort path fallback. */
const PATH_EXT_RE = /\.[A-Za-z][A-Za-z0-9._+-]{0,11}$/;

function pickPathFromObject(parsed: Record<string, unknown>): string {
  for (const key of PATH_KEYS) {
    const value = parsed[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

/** Reject version tokens (``1.0.2``) and built-in skill docs from the list. */
function isDockListablePath(path: string): boolean {
  const posix = path.replace(/\\/g, "/");
  if (!posix) return false;
  if (/(^|\/)_builtin_skills(\/|$)/i.test(posix)) return false;
  const base = posix.split("/").filter(Boolean).pop() || posix;
  if (/^[\d.]+$/.test(base)) return false;
  if (!PATH_EXT_RE.test(base)) return false;
  return true;
}

/**
 * Read a path-like key from tool arguments (object or JSON string).
 * Does not scan free text — that is a last-resort fallback.
 */
function pathFromStructuredArgs(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  if (typeof raw === "object") {
    return pickPathFromObject(raw as Record<string, unknown>);
  }
  if (typeof raw === "string") {
    const s = raw.trim();
    if (!s) return "";
    try {
      const parsed = JSON.parse(s) as Record<string, unknown>;
      if (parsed && typeof parsed === "object") {
        return pickPathFromObject(parsed);
      }
    } catch {
      return "";
    }
  }
  return "";
}

function extractWriteToolPath(message: ChatMessage): string | null {
  const name = message.toolData?.name ?? "";
  if (!isWriteToolName(name)) return null;
  // Structured arguments only.  Tool output may mention unrelated paths
  // (for example ``ls`` listing an avatar) and must not become a file tab.
  return pathFromStructuredArgs(message.toolData?.arguments) || null;
}

function addPath(
  paths: string[],
  path: string | null,
  agentId?: string | null,
) {
  if (!path) return;
  const key = canonicalizeDockFilePath(path, agentId);
  // Harness state (``.octop/**``, persona files) is never a user deliverable:
  // shared viewers cannot even read it through the workspace API.
  if (!key || !isDockListablePath(key) || !isDeliverablePath(path)) return;
  // Keep the original (richer) path for folder display; dedupe collapses later.
  paths.push(normalizeDockFilePath(path) || key);
}

/**
 * Collect workspace file paths from the active thread so the docked file
 * panel can switch among written / previewable / attached files together.
 */
export function useChatFileDetection(
  _activeThreadId: string | null,
  messages: ChatMessage[],
  agentId?: string | null,
) {
  const [filePaths, setFilePaths] = useState<string[]>([]);
  const collect = useCallback(
    (msgs: ChatMessage[]): string[] => collectChatFilePaths(msgs, agentId),
    [agentId],
  );

  useEffect(() => {
    setFilePaths(collect(messages));
  }, [messages, collect]);

  return { filePaths };
}

/** Collect unique workspace file paths from a slice of chat messages. */
export function collectChatFilePaths(
  messages: ChatMessage[],
  agentId?: string | null,
): string[] {
  const paths: string[] = [];
  for (const m of messages) {
    const ownerId = m.speakerAgentId?.trim() || agentId;
    addPath(paths, extractWriteToolPath(m), ownerId);
    for (const path of m.editedFiles ?? []) {
      addPath(paths, path, ownerId);
    }
    for (const att of m.attachments ?? []) {
      if (att.workspacePath) {
        addPath(paths, att.workspacePath, ownerId);
      } else if (att.url) {
        addPath(paths, workspacePathFromAccessUrl(att.url) ?? null, ownerId);
      }
    }
    const media = collectToolMediaFromToolData(
      m.toolData,
      ownerId,
      m.attachments,
    );
    for (const file of media.files) {
      addPath(paths, workspacePathFromAccessUrl(file.url) ?? null, ownerId);
    }
    for (const img of media.images) {
      addPath(paths, workspacePathFromAccessUrl(img.url) ?? null, ownerId);
    }
    for (const video of media.videos) {
      addPath(paths, workspacePathFromAccessUrl(video.url) ?? null, ownerId);
    }
  }
  return dedupeDockFilePaths(paths, agentId);
}
