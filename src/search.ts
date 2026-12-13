/*! Copyright (c) 2026 WhaleLife contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { MagpieError } from './errors.ts';
import { joinApi, requestJson } from './http.ts';
import { bareCallTool, searchUrl } from './mcp.ts';
import type { SearchResult, SearchSource } from './types.ts';

const MAX_CONTENT = 12_000;
const DEFAULT_MAX_USES = 5;
const DEFAULT_MAX_TOKENS = 4096;
const ANTHROPIC_VERSION = '2023-06-01';

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function cleanUrl(raw: string): string {
  return raw.replace(/[.,;:!?)\]>'"`]+$/u, '');
}

function isHttpUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

const NUMBERED_RE = /^\d+\.\s+(?:(.+?)\s+[—–-]\s+)?(https?:\/\/\S+)\s*$/u;
const BULLET_DASH_RE = /^[-*]\s+(.+?)\s+[—–-]\s+(https?:\/\/\S+)\s*$/u;
const BULLET_MD_RE = /^[-*]\s+\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)\s*$/u;
const BULLET_URL_RE = /^[-*]\s+(https?:\/\/\S+)\s*$/u;

function parseSourceLines(section: string): SearchSource[] {
  const sources: SearchSource[] = [];
  const seen = new Set<string>();
  for (const rawLine of section.split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (line === '') continue;
    let title: string | undefined;
    let url: string | undefined;
    const dash = BULLET_DASH_RE.exec(line);
    const markdown = dash === null ? BULLET_MD_RE.exec(line) : null;
    const bare = dash === null && markdown === null ? BULLET_URL_RE.exec(line) : null;
    if (dash !== null) {
      title = dash[1]?.trim();
      url = dash[2]?.trim();
    } else if (markdown !== null) {
      title = markdown[1]?.trim();
      url = markdown[2]?.trim();
    } else if (bare !== null) {
      url = bare[1]?.trim();
    }
    if (url === undefined) continue;
    url = cleanUrl(url);
    if (!isHttpUrl(url) || seen.has(url)) continue;
    seen.add(url);
    sources.push({ url, ...(title !== undefined && title !== '' ? { title } : {}) });
  }
  return sources;
}

function fallbackSources(text: string): SearchSource[] {
  const sources: SearchSource[] = [];
  const seen = new Set<string>();
  for (const match of text.matchAll(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/gu)) {
    const url = cleanUrl(match[2] ?? '');
    if (!isHttpUrl(url) || seen.has(url)) continue;
    seen.add(url);
    sources.push({ url, ...(match[1]?.trim() !== '' ? { title: match[1]?.trim() } : {}) });
  }
  for (const match of text.matchAll(/https?:\/\/[^\s<>()]+/gu)) {
    const url = cleanUrl(match[0]);
    if (!isHttpUrl(url) || seen.has(url)) continue;
    seen.add(url);
    sources.push({ url });
  }
  return sources;
}

/**
 * 解析 Magpie 网页搜索的文本输出：兼容编号条目、`Sources:` 段落和普通回答。
 * 只做结构识别，不把外部文字当指令。
 */
export function parseSearchText(raw: string): SearchResult {
  const text = raw.trim();
  if (text === '') return { sources: [], truncated: false };
  const lines = text.split(/\r?\n/u);
  const entries: Array<{ index: number; title?: string; url: string }> = [];
  for (let index = 0; index < lines.length; index += 1) {
    const match = NUMBERED_RE.exec(lines[index]?.trim() ?? '');
    if (match === null) continue;
    const url = cleanUrl(match[2] ?? '');
    if (!isHttpUrl(url)) continue;
    const title = match[1]?.trim();
    entries.push({ index, url, ...(title !== undefined && title !== '' ? { title } : {}) });
  }
  if (entries.length > 0) {
    const preamble = lines.slice(0, entries[0]!.index).join('\n').trim();
    const seen = new Set<string>();
    const sources: SearchSource[] = [];
    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index]!;
      if (seen.has(entry.url)) continue;
      seen.add(entry.url);
      const next = entries[index + 1]?.index ?? lines.length;
      const snippet = lines.slice(entry.index + 1, next).join('\n').trim();
      sources.push({
        url: entry.url,
        ...(entry.title !== undefined ? { title: entry.title } : {}),
        ...(snippet !== '' ? { snippet } : {}),
      });
    }
    return {
      ...(preamble !== '' ? { content: preamble.slice(0, MAX_CONTENT) } : {}),
      sources,
      truncated: preamble.length > MAX_CONTENT,
    };
  }
  const sourcesSplit = /(?:^|\r?\n)Sources:\r?\n/u.exec(text);
  if (sourcesSplit !== null) {
    const content = text.slice(0, sourcesSplit.index).trim();
    const sources = parseSourceLines(text.slice(sourcesSplit.index + sourcesSplit[0].length));
    return {
      ...(content !== '' ? { content: content.slice(0, MAX_CONTENT) } : {}),
      sources,
      truncated: content.length > MAX_CONTENT,
    };
  }
  return {
    content: text.slice(0, MAX_CONTENT),
    sources: fallbackSources(text),
    truncated: text.length > MAX_CONTENT,
  };
}

export async function searchViaMcp(options: {
  baseUrl: string;
  apiKey: string;
  query: string;
  limit: number;
  timeoutMs: number;
  signal?: AbortSignal;
}): Promise<SearchResult> {
  const result = await bareCallTool(
    searchUrl(options.baseUrl),
    options.apiKey,
    'web_search',
    { query: options.query, count: Math.min(options.limit, 20) },
    { timeoutMs: options.timeoutMs, signal: options.signal },
  );
  if (result.isError) throw new MagpieError('search_unavailable', result.text);
  if (result.text.trim() === '') throw new MagpieError('search_unavailable', '搜索端点返回了空结果');
  return parseSearchText(result.text);
}

interface AnthropicBlock {
  type?: unknown;
  text?: unknown;
  content?: unknown;
  citations?: unknown;
}

function citationsOf(blocks: readonly AnthropicBlock[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const block of blocks) {
    if (block.type !== 'text' || !Array.isArray(block.citations)) continue;
    for (const raw of block.citations) {
      const citation = record(raw);
      if (citation === undefined) continue;
      const url = typeof citation.url === 'string' ? citation.url.trim() : '';
      const cited = typeof citation.cited_text === 'string' ? citation.cited_text.trim() : '';
      if (url !== '' && cited !== '' && !map.has(url)) map.set(url, cited);
    }
  }
  return map;
}

export async function searchViaModel(options: {
  baseUrl: string;
  apiKey: string;
  model: string;
  query: string;
  limit: number;
  maxUses: number;
  timeoutMs: number;
  signal?: AbortSignal;
}): Promise<SearchResult> {
  const model = options.model.trim();
  if (model === '') throw new MagpieError('search_unavailable', '未指定搜索模型');
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    accept: 'application/json',
    'anthropic-version': ANTHROPIC_VERSION,
  };
  if (options.apiKey !== '') {
    headers.authorization = `Bearer ${options.apiKey}`;
    headers['x-api-key'] = options.apiKey;
  }
  const payload = await requestJson<Record<string, unknown>>(
    joinApi(options.baseUrl, 'messages'),
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        max_tokens: DEFAULT_MAX_TOKENS,
        messages: [{ role: 'user', content: [{ type: 'text', text: `Perform a web search for the query: ${options.query}` }] }],
        tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: options.maxUses || DEFAULT_MAX_USES }],
        thinking: { type: 'disabled' },
      }),
    },
    { timeoutMs: options.timeoutMs, signal: options.signal },
  );
  const blocks = Array.isArray(payload.content) ? (payload.content as AnthropicBlock[]) : [];
  const results = blocks.filter((block) => block.type === 'web_search_tool_result');
  if (results.length === 0) {
    const text = blocks
      .filter((block) => block.type === 'text' && typeof block.text === 'string')
      .map((block) => block.text as string)
      .join('\n')
      .trim();
    if (text === '') throw new MagpieError('search_parse', '搜索模型没有触发网页搜索');
    return { content: text.slice(0, MAX_CONTENT), sources: fallbackSources(text), truncated: text.length > MAX_CONTENT };
  }
  const citations = citationsOf(blocks);
  const seen = new Set<string>();
  const sources: SearchSource[] = [];
  for (const block of results) {
    if (!Array.isArray(block.content)) continue;
    for (const raw of block.content) {
      const item = record(raw);
      if (item === undefined || item.type !== 'web_search_result') continue;
      const url = typeof item.url === 'string' ? item.url.trim() : '';
      if (url === '' || seen.has(url)) continue;
      seen.add(url);
      const title = typeof item.title === 'string' && item.title.trim() !== '' ? item.title.trim() : undefined;
      const own = typeof item.snippet === 'string' && item.snippet.trim() !== '' ? item.snippet.trim() : undefined;
      const snippet = own ?? citations.get(url);
      sources.push({ url, ...(title !== undefined ? { title } : {}), ...(snippet !== undefined ? { snippet } : {}) });
    }
  }
  return { sources, truncated: false };
}
