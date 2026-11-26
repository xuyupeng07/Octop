/** Admin conversation audit API (`/api/admin/conversations`, admin role only). */

import { request, requestBlob } from "../request";

export interface AdminConversationFilters {
  window: string;
  user_id?: number;
  agent_id?: string;
  channel_type?: string;
  keyword?: string;
}

export interface AdminConversationFacetUser {
  id: number;
  username: string;
  display_name: string | null;
  avatar_icon: string | null;
  avatar_url: string | null;
}

export interface AdminConversationFacetAgent {
  agent_id: string;
  name: string;
  icon_name: string | null;
  icon_url: string | null;
  color: string | null;
}

export interface AdminConversationFacets {
  channel_types: string[];
  users: AdminConversationFacetUser[];
  agents: AdminConversationFacetAgent[];
}

export interface AdminConversationItem {
  thread_id: string;
  title: string | null;
  user_id: number;
  username: string;
  display_name: string | null;
  agent_id: string;
  agent_name: string;
  channel_type: string;
  created_at: number;
  last_active: number;
  message_count: number;
  user_message_count: number;
  assistant_message_count: number;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  model_calls: number;
  turns: number;
  projection_status: string;
  last_message_role: string | null;
  last_message_preview: string | null;
}

export interface AdminConversationSummary {
  conversations: number;
  active_users: number;
  experts: number;
  messages: number;
  user_messages: number;
  assistant_messages: number;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  model_calls: number;
  turns: number;
}

export interface AdminConversationPage {
  items: AdminConversationItem[];
  total: number;
  page: number;
  page_size: number;
  window: string;
  range_start: number;
  range_end: number;
  summary: AdminConversationSummary;
}

export interface AdminConversationTotals {
  input_tokens: number;
  uncached_input_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
  output_tokens: number;
  reasoning_tokens: number;
  total_tokens: number;
  model_calls: number;
  turns: number;
  models: string[];
}

export interface AdminConversationTurn {
  turn_index: number;
  started_at: number;
  ended_at: number | null;
  duration_ms: number | null;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  model_calls: number;
  models: string[];
  tool_call_count: number;
  status: "ok" | "error" | string;
  error_code: string | null;
}

/** One serialized LangChain history block (text / thinking / tool_use / tool_result). */
export interface AdminMessageBlock {
  type: string;
  text?: string;
  thinking?: string;
  name?: string;
  id?: string;
  input?: unknown;
  output?: unknown;
  [key: string]: unknown;
}

export interface AdminMessageAttachment {
  filename?: string;
  workspace_path?: string;
  [key: string]: unknown;
}

export interface AdminConversationMessage {
  seq: number;
  turn_index: number;
  role: string;
  content: AdminMessageBlock[];
  id?: string;
  timestamp?: number;
  status?: string;
  error_code?: string;
  duration_ms?: number;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    total_tokens?: number;
  };
  inbound_attachments?: AdminMessageAttachment[];
  [key: string]: unknown;
}

export interface AdminConversationDetail {
  thread: AdminConversationItem;
  totals: AdminConversationTotals;
  messages: AdminConversationMessage[];
  turns: AdminConversationTurn[];
  message_total: number;
  has_more: boolean;
  next_before_seq: number | null;
}

function buildQuery(filters: AdminConversationFilters): string {
  const params = new URLSearchParams({ window: filters.window });
  if (filters.user_id !== undefined)
    params.set("user_id", String(filters.user_id));
  if (filters.agent_id) params.set("agent_id", filters.agent_id);
  if (filters.channel_type) params.set("channel_type", filters.channel_type);
  const keyword = filters.keyword?.trim();
  if (keyword) params.set("keyword", keyword);
  return params.toString();
}

export const adminConversationsApi = {
  facets(): Promise<AdminConversationFacets> {
    return request<AdminConversationFacets>("/admin/conversations/facets");
  },

  list(
    filters: AdminConversationFilters,
    page: number,
    pageSize: number,
  ): Promise<AdminConversationPage> {
    const query = buildQuery(filters);
    return request<AdminConversationPage>(
      `/admin/conversations?${query}&page=${page}&page_size=${pageSize}`,
    );
  },

  detail(
    threadId: string,
    beforeSeq?: number | null,
    limit = 50,
  ): Promise<AdminConversationDetail> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (beforeSeq !== undefined && beforeSeq !== null) {
      params.set("before_seq", String(beforeSeq));
    }
    return request<AdminConversationDetail>(
      `/admin/conversations/${encodeURIComponent(
        threadId,
      )}?${params.toString()}`,
    );
  },

  exportList(filters: AdminConversationFilters): Promise<Blob> {
    return requestBlob(
      `/admin/conversations/export.xlsx?${buildQuery(filters)}`,
    );
  },

  exportDetail(threadId: string): Promise<Blob> {
    return requestBlob(
      `/admin/conversations/${encodeURIComponent(threadId)}/export.xlsx`,
    );
  },
};
