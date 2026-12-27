/*! Copyright (c) 2026 WhaleLife contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/** 网页搜索方式：`mcp` 走 Magpie 原生搜索端点，`model` 通过 Messages API 指定代搜模型。 */
export type SearchMode = 'mcp' | 'model';

/** MCP 工具暴露方式：直连、插件按需（find_tools/call_tool），或透传 Magpie 自己的按需对。 */
export type McpMode = 'direct' | 'on-demand' | 'passthrough';

export type McpStatus = 'off' | 'connecting' | 'ready' | 'error';

export interface MagpieConfig {
  /** 带版本段的 OpenAI 兼容地址，例如 http://127.0.0.1:3425/v1。 */
  baseUrl: string;
  /** 网关凭据；只保存在插件 data 目录，不回传页面。 */
  apiKey: string;
  /** 是否把 Magpie MCP Hub 的工具接入 WhaleLife。 */
  mcpEnabled: boolean;
  /** Hub 地址里的 agent 段；`dsh` 为默认，`all` 表示走全应用地址。 */
  mcpAgent: string;
  /** 是否注册 magpie_search 工具。 */
  searchEnabled: boolean;
  searchMode: SearchMode;
  /** `model` 模式下使用的 Magpie 模型 ID。 */
  searchModel: string;
  /** `model` 模式下单次请求最多触发的 web_search 次数。 */
  searchMaxUses: number;
  /** 每次搜索期望的结果条数。 */
  searchResults: number;
  /** 普通请求（模型目录、探测）的超时。 */
  requestTimeoutMs: number;
  /** 单次 MCP 工具调用的超时。 */
  toolTimeoutMs: number;
  /** 是否启用休眠兼容模式；保存后需重载插件生效，默认关闭。 */
  hibernationCompatible: boolean;
}

export interface PublicConfig extends Omit<MagpieConfig, 'apiKey'> {
  hasApiKey: boolean;
}

export interface ModelSummary {
  id: string;
  name: string;
  contextWindow: number | null;
  maxOutputTokens: number | null;
  capabilities: string[];
  ownedBy?: string;
}

export interface SearchSource {
  url: string;
  title?: string;
  snippet?: string;
}

export interface SearchResult {
  content?: string;
  sources: SearchSource[];
  truncated: boolean;
}

export interface RawMcpTool {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

export interface McpCallResult {
  text: string;
  isError: boolean;
}

export interface McpState {
  status: McpStatus;
  mode: McpMode | null;
  hubToolCount: number;
  registeredCount: number;
  error?: string;
  hubOff?: boolean;
  tools: RawMcpTool[];
  refreshedAt?: string;
}

export interface RuntimeStatus {
  configured: boolean;
  configValid: boolean;
  baseUrl: string;
  mcp: {
    enabled: boolean;
    status: McpStatus;
    mode: McpMode | null;
    hubToolCount: number;
    registeredCount: number;
    hubOff?: boolean;
    error?: string;
  };
  search: {
    enabled: boolean;
    mode: SearchMode;
    model: string;
  };
  models: {
    count: number;
    fetchedAt?: string;
    error?: string;
    /** WhaleLife 模型服务里已经指向同一网关地址的条目。 */
    linked: { count: number; names: string[] };
  };
}

export interface ProbeOutcome {
  ok: boolean;
  toolNames: string[];
  toolCount: number;
  hubOff?: boolean;
  instructions?: string;
  error?: string;
}

export interface PublicState {
  config: PublicConfig;
  revision: string;
  status: RuntimeStatus;
  models: ModelSummary[];
  mcp: McpState;
}

/** 工具层需要的运行时能力；由 runtime 提供，便于测试时替换。 */
export interface ToolHost {
  status(): RuntimeStatus;
  listModels(signal?: AbortSignal): Promise<ModelSummary[]>;
  search(query: string, limit: number, signal?: AbortSignal): Promise<SearchResult>;
  hubTools(): RawMcpTool[];
  ensureHub(signal?: AbortSignal): Promise<void>;
  callHub(name: string, args: unknown, signal?: AbortSignal): Promise<McpCallResult>;
}