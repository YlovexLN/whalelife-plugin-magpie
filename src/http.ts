/*! Copyright (c) 2026 WhaleLife contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { MagpieError, redact } from './errors.ts';

export interface RequestOptions {
  timeoutMs: number;
  signal?: AbortSignal;
  maxBytes?: number;
}

export interface TimedSignal {
  signal: AbortSignal;
  timedOut(): boolean;
  cleanup(): void;
}

/** 把外部取消与本次超时合成一个信号，并区分「外部取消」与「自己超时」。 */
export function createRequestSignal(timeoutMs: number, external?: AbortSignal): TimedSignal {
  const controller = new AbortController();
  let expired = false;
  const onAbort = (): void => controller.abort(external?.reason);
  if (external !== undefined) {
    if (external.aborted) controller.abort(external.reason);
    else external.addEventListener('abort', onAbort, { once: true });
  }
  const timer = timeoutMs > 0
    ? setTimeout(() => {
        expired = true;
        controller.abort(new Error('timeout'));
      }, timeoutMs)
    : undefined;
  return {
    signal: controller.signal,
    timedOut: () => expired,
    cleanup: () => {
      if (timer !== undefined) clearTimeout(timer);
      external?.removeEventListener('abort', onAbort);
    },
  };
}

async function readLimited(response: Response, maxBytes: number): Promise<string> {
  if (response.body === null) return '';
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value === undefined) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new MagpieError('http_error', `响应超过 ${Math.round(maxBytes / 1024)} KiB 上限`);
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks).toString('utf8');
}

export interface RawResponse {
  ok: boolean;
  status: number;
  headers: Headers;
  text: string;
}

/** 发一次请求并读回受限文本；网络错误、超时和外部取消分别归一为稳定错误码。 */
export async function fetchText(
  url: string,
  init: RequestInit,
  options: RequestOptions,
): Promise<RawResponse> {
  const guarded = createRequestSignal(options.timeoutMs, options.signal);
  try {
    let response: Response;
    try {
      response = await fetch(url, { ...init, redirect: 'error', signal: guarded.signal });
    } catch (error) {
      if (options.signal?.aborted) throw new MagpieError('cancelled');
      if (guarded.timedOut() || (error instanceof Error && error.name === 'TimeoutError')) {
        throw new MagpieError('timeout', `${url} 超过 ${options.timeoutMs}ms`);
      }
      throw new MagpieError('network_error', error instanceof Error ? redact(error.message) : undefined);
    }
    let text: string;
    try {
      text = await readLimited(response, options.maxBytes ?? 2 * 1024 * 1024);
    } catch (error) {
      if (error instanceof MagpieError) throw error;
      if (options.signal?.aborted) throw new MagpieError('cancelled');
      if (guarded.timedOut()) throw new MagpieError('timeout', `${url} 超过 ${options.timeoutMs}ms`);
      throw new MagpieError('http_error', error instanceof Error ? redact(error.message) : undefined);
    }
    return { ok: response.ok, status: response.status, headers: response.headers, text };
  } finally {
    guarded.cleanup();
  }
}

export function statusHint(status: number): string {
  switch (status) {
    case 401:
      return '（Key 无效或缺失）';
    case 403:
      return '（网关拒绝访问：检查 Magpie 的「局域网共享」与 Key 权限）';
    case 404:
      return '（地址或路径不存在：确认 API 地址带版本段，且网关暴露了对应端点）';
    case 429:
      return '（网关限流）';
    default:
      return '';
  }
}

export function httpError(status: number, text: string): MagpieError {
  const detail = text.trim();
  return new MagpieError('http_error', `HTTP ${status}${statusHint(status)}${detail === '' ? '' : `: ${detail.slice(0, 300)}`}`);
}

export async function requestJson<T = unknown>(
  url: string,
  init: RequestInit,
  options: RequestOptions,
): Promise<T> {
  const response = await fetchText(url, init, options);
  if (!response.ok) throw httpError(response.status, response.text);
  try {
    return JSON.parse(response.text) as T;
  } catch {
    throw new MagpieError('http_error', '返回内容不是合法 JSON');
  }
}

/** 去掉末尾斜杠的 API 根地址，用于拼接 /models、/messages 等资源。 */
export function joinApi(baseUrl: string, resource: string): string {
  return `${baseUrl.replace(/\/+$/u, '')}/${resource.replace(/^\/+/u, '')}`;
}

/** 网关根地址：去掉 API 地址末尾的版本段（/v1、/v2…），MCP 端点挂在根上。 */
export function deriveGatewayBase(baseUrl: string): string | undefined {
  try {
    const url = new URL(baseUrl);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
    const path = url.pathname.replace(/\/+$/u, '').replace(/\/v\d+$/iu, '');
    return `${url.origin}${path}`;
  } catch {
    return undefined;
  }
}

/** 读取并限制 JSON 请求体（设置页 POST 用）。 */
export async function readJsonBody(req: import('node:http').IncomingMessage, maxBytes = 64 * 1024): Promise<unknown> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
    total += buffer.byteLength;
    if (total > maxBytes) throw new MagpieError('invalid_input', '请求体超过大小限制');
    chunks.push(buffer);
  }
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new MagpieError('invalid_input');
  }
}
