/**
 * Per-user company context API.
 *
 * Every Markdown file in the user's shared `企业上下文/` folder is one tab.
 * All experts and agents acting for the user receive the same files.
 */

import { request } from "../request";

/** File key (Markdown filename, or a starter alias such as `profile`). */
export type CompanyContextKey = string;

export interface CompanyContextFile {
  key: CompanyContextKey;
  filename: string;
  label: string;
  content: string;
  updated_at: string | null;
  /** True when the file starts with the H1 used for context tabs. */
  is_tab: boolean;
}

export interface CompanyContextResponse {
  files: CompanyContextFile[];
  keys: CompanyContextKey[];
  /** Whether the context is injected into this user's experts and agents. */
  enabled: boolean;
}

export interface CompanyContextSettings {
  enabled: boolean;
}

export const companyContextApi = {
  get(): Promise<CompanyContextResponse> {
    return request<CompanyContextResponse>("/company-context");
  },

  save(key: CompanyContextKey, content: string): Promise<CompanyContextFile> {
    return request<CompanyContextFile>(
      `/company-context/${encodeURIComponent(key)}`,
      {
        method: "PUT",
        body: JSON.stringify({ content }),
      },
    );
  },

  remove(key: CompanyContextKey): Promise<{ deleted: boolean }> {
    return request<{ deleted: boolean }>(
      `/company-context/${encodeURIComponent(key)}`,
      { method: "DELETE" },
    );
  },

  saveSettings(enabled: boolean): Promise<CompanyContextSettings> {
    return request<CompanyContextSettings>("/company-context/settings", {
      method: "PUT",
      body: JSON.stringify({ enabled }),
    });
  },

  /** Capture the agent's `企业上下文/` workspace edits before re-reading. */
  sync(agentId: string): Promise<{ synced: boolean; agent_id: string }> {
    return request<{ synced: boolean; agent_id: string }>(
      "/company-context/sync",
      {
        method: "POST",
        body: JSON.stringify({ agent_id: agentId }),
      },
    );
  },
};
