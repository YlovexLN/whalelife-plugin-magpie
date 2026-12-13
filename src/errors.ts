/*! Copyright (c) 2026 WhaleLife contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export const messages = {
  config_invalid: '配置无效，请检查填写内容。',
  config_conflict: '配置已被其他页面修改，请刷新后再保存。',
  not_configured: '尚未配置 Magpie 网关地址，请先在设置页填写。',
  invalid_input: '参数无效。',
  network_error: '连接 Magpie 失败；未自动重试。',
  timeout: '请求超时。',
  cancelled: '请求已取消。',
  http_error: 'Magpie 返回了错误响应。',
  mcp_unavailable: 'Magpie MCP Hub 不可用；请检查地址、Key 与 MCP 开关。',
  mcp_tool_error: 'Magpie 工具执行失败。',
  search_unavailable: '网页搜索不可用；请检查 Magpie 的搜索配置。',
  search_parse: '未能识别搜索结果，Magpie 的搜索输出可能已变化。',
  models_unavailable: '未能读取 Magpie 的模型目录。',
  stopped: '插件已停止。',
  busy: '上一次刷新尚未完成，请稍后再试。',
  host_required: '当前宿主缺少临时工具接口，请升级 WhaleLife。',
} as const;

export type ErrorCode = keyof typeof messages;

/** 只携带稳定错误码和安全摘要；外部响应正文经脱敏后截断。 */
export class MagpieError extends Error {
  readonly code: ErrorCode;
  readonly detail?: string;

  constructor(code: ErrorCode, detail?: string) {
    super(messages[code]);
    this.name = 'MagpieError';
    this.code = code;
    this.detail = detail === undefined ? undefined : redact(detail);
  }
}

const BEARER_RE = /\b(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/giu;
const KEYLIKE_RE = /\b(sk-[A-Za-z0-9_-]{8,})/gu;

/** 去掉可能被上游回显的凭据，再截断到可展示长度。 */
export function redact(text: string): string {
  const cleaned = text.replace(BEARER_RE, '$1[redacted]').replace(KEYLIKE_RE, '[redacted]');
  return cleaned.length > 400 ? `${cleaned.slice(0, 400)}…` : cleaned;
}

export function safeError(error: unknown): { code: ErrorCode; message: string; detail?: string } {
  if (error instanceof MagpieError) {
    return {
      code: error.code,
      message: messages[error.code],
      ...(error.detail !== undefined && error.detail.trim() !== '' ? { detail: error.detail } : {}),
    };
  }
  if (error instanceof Error && error.name === 'TimeoutError') {
    return { code: 'timeout', message: messages.timeout };
  }
  if (error instanceof Error && error.name === 'AbortError') {
    return { code: 'cancelled', message: messages.cancelled };
  }
  return { code: 'network_error', message: messages.network_error };
}
