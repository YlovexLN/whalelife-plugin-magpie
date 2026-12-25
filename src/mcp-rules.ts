/*! Copyright (c) 2026 WhaleLife contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 * Additional terms under AGPLv3 Section 7: see LICENSE-ADDITIONAL.
 */
import type { RawMcpTool } from './types.ts';

/** 超过这个数量就改为按需暴露，避免把整份 schema 塞进每次请求。 */
export const ON_DEMAND_OVER = 10;

/** 判断 tools/list 返回的是不是 Magpie 自己的按需代理对。 */
export function isOnDemandPair(tools: readonly RawMcpTool[]): boolean {
  if (tools.length === 0) return false;
  const names = new Set(tools.map((tool) => tool.name));
  if (!names.has('find_tools') || !names.has('call_tool')) return false;
  return [...names].every((name) => name === 'find_tools' || name === 'call_tool' || name === 'run_code');
}