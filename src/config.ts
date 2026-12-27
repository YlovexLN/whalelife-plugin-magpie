/*! Copyright (c) 2026 WhaleLife contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { MagpieError } from './errors.ts';
import type { MagpieConfig, PublicConfig, SearchMode } from './types.ts';

export const defaults: MagpieConfig = {
  baseUrl: 'http://127.0.0.1:3425/v1',
  apiKey: '',
  mcpEnabled: false,
  mcpAgent: 'dsh',
  searchEnabled: true,
  searchMode: 'mcp',
  searchModel: '',
  searchMaxUses: 5,
  searchResults: 8,
  requestTimeoutMs: 15_000,
  toolTimeoutMs: 120_000,
  hibernationCompatible: false,
};

const MAX_URL = 2048;
const MAX_KEY = 2048;
const MAX_MODEL = 200;
const AGENT_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u;

function object(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new MagpieError('config_invalid');
  return input as Record<string, unknown>;
}

function text(input: unknown, max: number): string {
  if (typeof input !== 'string') throw new MagpieError('config_invalid');
  const value = input.trim();
  if (value.length > max || /[\u0000-\u001f\u007f]/u.test(value)) throw new MagpieError('config_invalid');
  return value;
}

/** 规范化网关地址：必须是 http(s)，保留路径（版本段是请求前缀），去掉末尾斜杠。 */
export function normalizeBaseUrl(input: unknown): string {
  const value = text(input, MAX_URL);
  if (value === '') throw new MagpieError('config_invalid');
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new MagpieError('config_invalid');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new MagpieError('config_invalid');
  if (url.search !== '' || url.hash !== '' || url.username !== '' || url.password !== '') throw new MagpieError('config_invalid');
  return `${url.origin}${url.pathname.replace(/\/+$/u, '')}`;
}

function integer(input: unknown, low: number, high: number): number {
  if (typeof input !== 'number' || !Number.isInteger(input) || input < low || input > high) {
    throw new MagpieError('config_invalid');
  }
  return input;
}

function bool(input: unknown): boolean {
  if (typeof input !== 'boolean') throw new MagpieError('config_invalid');
  return input;
}

function searchMode(input: unknown): SearchMode {
  if (input !== 'mcp' && input !== 'model') throw new MagpieError('config_invalid');
  return input;
}

export function parseConfig(value: unknown): MagpieConfig {
  if (value === undefined || value === null) return { ...defaults };
  const input = object(value);
  const result: MagpieConfig = { ...defaults };
  if (input.baseUrl !== undefined) result.baseUrl = normalizeBaseUrl(input.baseUrl);
  if (input.apiKey !== undefined) {
    const key = text(input.apiKey, MAX_KEY);
    result.apiKey = key;
  }
  if (input.mcpEnabled !== undefined) result.mcpEnabled = bool(input.mcpEnabled);
  if (input.mcpAgent !== undefined) {
    const agent = text(input.mcpAgent, 64);
    if (agent === '') result.mcpAgent = 'dsh';
    else if (agent === 'all') result.mcpAgent = 'all';
    else if (AGENT_RE.test(agent)) result.mcpAgent = agent;
    else throw new MagpieError('config_invalid');
  }
  if (input.searchEnabled !== undefined) result.searchEnabled = bool(input.searchEnabled);
  if (input.searchMode !== undefined) result.searchMode = searchMode(input.searchMode);
  if (input.searchModel !== undefined) result.searchModel = text(input.searchModel, MAX_MODEL);
  if (input.searchMaxUses !== undefined) result.searchMaxUses = integer(input.searchMaxUses, 1, 20);
  if (input.searchResults !== undefined) result.searchResults = integer(input.searchResults, 1, 20);
  if (input.requestTimeoutMs !== undefined) result.requestTimeoutMs = integer(input.requestTimeoutMs, 1_000, 120_000);
  if (input.toolTimeoutMs !== undefined) result.toolTimeoutMs = integer(input.toolTimeoutMs, 1_000, 600_000);
  if (input.hibernationCompatible !== undefined) result.hibernationCompatible = bool(input.hibernationCompatible);
  return result;
}

/** 页面保存：留空的 Key 保留原值，显式 clearApiKey 才清除。 */
export function updateConfig(value: unknown, current: MagpieConfig): MagpieConfig {
  const input = { ...object(value) };
  const clear = input.clearApiKey;
  if (clear !== undefined && typeof clear !== 'boolean') throw new MagpieError('config_invalid');
  if (clear === true && typeof input.apiKey === 'string' && input.apiKey !== '') throw new MagpieError('config_invalid');
  input.apiKey = clear === true ? '' : (input.apiKey === undefined || input.apiKey === '' ? current.apiKey : input.apiKey);
  delete input.clearApiKey;
  return parseConfig({ ...current, ...input });
}

export function publicConfig(config: MagpieConfig): PublicConfig {
  const { apiKey, ...rest } = config;
  return { ...rest, hasApiKey: apiKey !== '' };
}

export function isConfigured(config: MagpieConfig): boolean {
  try {
    normalizeBaseUrl(config.baseUrl);
    return true;
  } catch {
    return false;
  }
}