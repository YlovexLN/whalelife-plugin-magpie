/*! Copyright (c) 2026 WhaleLife contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { MagpieError, safeError } from './errors.ts';
import { deriveGatewayBase, fetchText, httpError } from './http.ts';
import type { McpCallResult, ProbeOutcome, RawMcpTool } from './types.ts';

/** Magpie 把资源库里的 MCP 服务聚合成一个 Streamable HTTP 服务。 */
export const HUB_PATH = '/mcp/magpie/hub';
/** Magpie 原生网页搜索 MCP 端点。 */
export const SEARCH_PATH = '/mcp/magpie/web-search';
/** 超过这个数量就改为按需暴露，避免把整份 schema 塞进每次请求。 */
export const ON_DEMAND_OVER = 10;

const PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'] as const;
const MAX_HUB_TOOLS = 1000;
const MAX_HUB_DESCRIPTION = 8000;

/** 截断后展平为独立字符串，避免 V8 Sliced/Cons 字符串继续引用超长原文。 */
function clipHubDescription(value: string): string {
  if (value.length <= MAX_HUB_DESCRIPTION) return value;
  // 用 ASCII 省略号保持单字节字符串；JSON 往返得到不引用原串的扁平结果。
  const cut = `${value.slice(0, MAX_HUB_DESCRIPTION - 3)}...`;
  return JSON.parse(JSON.stringify(cut)) as string;
}
const CLIENT_INFO = { name: 'whalelife-plugin-magpie', version: '0.0.4' };

interface JsonRpcError {
  code?: unknown;
  message?: unknown;
}

interface JsonRpcReply {
  jsonrpc?: unknown;
  id?: unknown;
  result?: Record<string, unknown>;
  error?: JsonRpcError;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function errorText(error: JsonRpcError | undefined): string {
  if (error === undefined) return '未知 JSON-RPC 错误';
  const message = typeof error.message === 'string' ? error.message : '';
  if (message !== '') return message;
  return `JSON-RPC 错误 ${String(error.code ?? 'unknown')}`;
}

function parseSse(text: string): unknown[] {
  const messages: unknown[] = [];
  for (const block of text.split(/\r?\n\r?\n/u)) {
    const data = block
      .split(/\r?\n/u)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trimStart())
      .join('\n')
      .trim();
    if (data === '' || data === '[DONE]') continue;
    try {
      messages.push(JSON.parse(data) as unknown);
    } catch {
      // SSE 注释或非 JSON 事件忽略；真正的错误由「没有匹配响应」体现。
    }
  }
  return messages;
}

function parseReply(text: string, contentType: string | null, id: unknown): JsonRpcReply | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return undefined;
  const candidates = contentType !== null && contentType.includes('text/event-stream')
    ? parseSse(trimmed)
    : (() => {
        try {
          const parsed = JSON.parse(trimmed) as unknown;
          return Array.isArray(parsed) ? parsed : [parsed];
        } catch {
          throw new MagpieError('mcp_unavailable', 'MCP Hub 返回了非法 JSON');
        }
      })();
  const records = candidates.flatMap((item) => (Array.isArray(item) ? item : [item])).filter(isRecord) as JsonRpcReply[];
  const matched = records.find((record) => record.id === id);
  return matched ?? records.at(-1);
}

function textOf(result: Record<string, unknown> | undefined): string {
  if (result === undefined) return '';
  const content = result.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    const parts = content
      .map((block) => (isRecord(block) && typeof block.text === 'string' ? block.text : ''))
      .filter((part) => part !== '');
    if (parts.length > 0) return parts.join('\n');
  }
  if (result.structuredContent !== undefined) {
    try {
      return JSON.stringify(result.structuredContent);
    } catch {
      return '';
    }
  }
  return '';
}

/** Hub 地址：网关根 + /mcp/magpie/hub[/agent]；`all` 走全应用地址。 */
export function hubUrl(baseUrl: string, agent: string): string {
  const base = deriveGatewayBase(baseUrl);
  if (base === undefined) throw new MagpieError('config_invalid', '无效的网关地址');
  const segment = agent === '' || agent === 'all' ? '' : `/${encodeURIComponent(agent)}`;
  return `${base}${HUB_PATH}${segment}`;
}

export function searchUrl(baseUrl: string): string {
  const base = deriveGatewayBase(baseUrl);
  if (base === undefined) throw new MagpieError('config_invalid', '无效的网关地址');
  return `${base}${SEARCH_PATH}`;
}

function requestHeaders(apiKey: string, sessionId?: string): Record<string, string> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
  };
  if (apiKey !== '') headers.authorization = `Bearer ${apiKey}`;
  if (sessionId !== undefined && sessionId !== '') headers['mcp-session-id'] = sessionId;
  return headers;
}

/**
 * Magpie Hub 客户端。按 MCP Streamable HTTP 先 initialize，再复用会话调用；
 * 网关不签发会话时也能工作（不发送 Mcp-Session-Id）。
 */
export class McpHubClient {
  readonly url: string;
  readonly #apiKey: string;
  readonly #timeoutMs: number;
  #sessionId: string | undefined;
  #initialized = false;
  #nextId = 1;
  #instructions: string | undefined;

  constructor(baseUrl: string, apiKey: string, timeoutMs: number, agent: string) {
    this.url = hubUrl(baseUrl, agent);
    this.#apiKey = apiKey;
    this.#timeoutMs = timeoutMs;
  }

  get instructions(): string | undefined {
    return this.#instructions;
  }

  clearInstructions(): void {
    this.#instructions = undefined;
  }

  async #post(payload: Record<string, unknown>, signal?: AbortSignal): Promise<JsonRpcReply | undefined> {
    const response = await fetchText(
      this.url,
      {
        method: 'POST',
        headers: requestHeaders(this.#apiKey, this.#sessionId),
        body: JSON.stringify(payload),
      },
      { timeoutMs: this.#timeoutMs, signal },
    );
    const session = response.headers.get('mcp-session-id');
    if (session !== null && session !== '') this.#sessionId = session;
    if (!response.ok) throw httpError(response.status, response.text);
    return parseReply(response.text, response.headers.get('content-type'), payload.id);
  }

  async #initialize(signal?: AbortSignal): Promise<void> {
    if (this.#initialized) return;
    let last = 'MCP initialize 失败';
    for (const version of PROTOCOL_VERSIONS) {
      const reply = await this.#post(
        {
          jsonrpc: '2.0',
          id: this.#nextId++,
          method: 'initialize',
          params: { protocolVersion: version, capabilities: {}, clientInfo: CLIENT_INFO },
        },
        signal,
      );
      if (reply?.error === undefined) {
        this.#initialized = true;
        if (typeof reply?.result?.instructions === 'string') this.#instructions = reply.result.instructions;
        await this.#post({ jsonrpc: '2.0', method: 'notifications/initialized' }, signal).catch(() => undefined);
        return;
      }
      last = errorText(reply.error);
      if (!/protocol|version/iu.test(last)) break;
    }
    throw new MagpieError('mcp_unavailable', last);
  }

  async #rpc(method: string, params: Record<string, unknown>, signal?: AbortSignal): Promise<JsonRpcReply> {
    const reply = await this.#post({ jsonrpc: '2.0', id: this.#nextId++, method, params }, signal);
    if (reply === undefined) throw new MagpieError('mcp_unavailable', `MCP ${method} 没有返回响应`);
    if (reply.error !== undefined) throw new MagpieError('mcp_unavailable', errorText(reply.error));
    return reply;
  }

  async listTools(signal?: AbortSignal): Promise<RawMcpTool[]> {
    await this.#initialize(signal);
    const reply = await this.#rpc('tools/list', {}, signal);
    const result = reply.result ?? {};
    const tools = Array.isArray(result.tools) ? result.tools : [];
    const normalized: RawMcpTool[] = [];
    for (const raw of tools) {
      if (normalized.length >= MAX_HUB_TOOLS) break;
      if (!isRecord(raw) || typeof raw.name !== 'string' || raw.name === '') continue;
      const description = typeof raw.description === 'string' && raw.description !== '' ? clipHubDescription(raw.description) : undefined;
      normalized.push({
        name: raw.name,
        ...(description !== undefined ? { description } : {}),
        ...(isRecord(raw.inputSchema) ? { inputSchema: raw.inputSchema } : {}),
      });
    }
    return normalized;
  }

  async callTool(name: string, args: unknown, signal?: AbortSignal): Promise<McpCallResult> {
    await this.#initialize(signal);
    const reply = await this.#rpc('tools/call', { name, arguments: isRecord(args) ? args : {} }, signal);
    const result = reply.result ?? {};
    return { text: textOf(result), isError: result.isError === true };
  }

  /** 设置页「测试 MCP」：只探测，不注册工具。 */
  async probe(signal?: AbortSignal): Promise<ProbeOutcome> {
    try {
      await this.#initialize(signal);
      const tools = await this.listTools(signal);
      const instructions = this.#instructions;
      const hubOff = instructions !== undefined && /hub is off|MCP hub is off/iu.test(instructions);
      return {
        ok: true,
        toolNames: tools.map((tool) => tool.name).slice(0, 50),
        toolCount: tools.length,
        ...(hubOff ? { hubOff: true } : {}),
        ...(instructions !== undefined ? { instructions } : {}),
      };
    } catch (error) {
      const safe = safeError(error);
      return {
        ok: false,
        toolNames: [],
        toolCount: 0,
        error: `${safe.message}${safe.detail === undefined ? '' : `（${safe.detail}）`}`,
      };
    }
  }
}

/** 无会话的裸 tools/call，供 Magpie 原生 web-search 端点使用。 */
export async function bareCallTool(
  url: string,
  apiKey: string,
  name: string,
  args: unknown,
  options: { timeoutMs: number; signal?: AbortSignal },
): Promise<McpCallResult> {
  const response = await fetchText(
    url,
    {
      method: 'POST',
      headers: requestHeaders(apiKey),
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
    },
    { timeoutMs: options.timeoutMs, signal: options.signal },
  );
  if (!response.ok) throw httpError(response.status, response.text);
  const reply = parseReply(response.text, response.headers.get('content-type'), 1);
  if (reply === undefined) throw new MagpieError('mcp_unavailable', '搜索端点没有返回响应');
  if (reply.error !== undefined) throw new MagpieError('search_unavailable', errorText(reply.error));
  const result = reply.result ?? {};
  return { text: textOf(result), isError: result.isError === true };
}

/** 判断 tools/list 返回的是不是 Magpie 自己的按需代理对。 */
export function isOnDemandPair(tools: readonly RawMcpTool[]): boolean {
  if (tools.length === 0) return false;
  const names = new Set(tools.map((tool) => tool.name));
  if (!names.has('find_tools') || !names.has('call_tool')) return false;
  return [...names].every((name) => name === 'find_tools' || name === 'call_tool' || name === 'run_code');
}