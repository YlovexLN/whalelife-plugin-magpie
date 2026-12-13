/*! Copyright (c) 2026 WhaleLife contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 * Additional terms under AGPLv3 Section 7: see LICENSE-ADDITIONAL.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MagpieError } from '../src/errors.ts';
import { hubUrl, isOnDemandPair, ON_DEMAND_OVER, searchUrl } from '../src/mcp.ts';

test('hubUrl 去掉版本段并按 agent 拼路径', () => {
  assert.equal(hubUrl('http://127.0.0.1:3425/v1', 'dsh'), 'http://127.0.0.1:3425/mcp/magpie/hub/dsh');
  assert.equal(hubUrl('http://127.0.0.1:3425/v1', 'all'), 'http://127.0.0.1:3425/mcp/magpie/hub');
  assert.equal(hubUrl('http://127.0.0.1:3425/v1', ''), 'http://127.0.0.1:3425/mcp/magpie/hub');
  assert.equal(hubUrl('https://gw.example.com/v2', 'team 1'), 'https://gw.example.com/mcp/magpie/hub/team%201');
});

test('hubUrl 拒绝无效地址', () => {
  assert.throws(() => hubUrl('ftp://x/v1', 'dsh'), (error: unknown) => error instanceof MagpieError && error.code === 'config_invalid');
  assert.throws(() => hubUrl('not a url', 'dsh'), (error: unknown) => error instanceof MagpieError && error.code === 'config_invalid');
});

test('searchUrl 指向原生搜索端点', () => {
  assert.equal(searchUrl('http://127.0.0.1:3425/v1/'), 'http://127.0.0.1:3425/mcp/magpie/web-search');
});

test('isOnDemandPair 只认同 find_tools/call_tool(/run_code)', () => {
  assert.equal(isOnDemandPair([]), false);
  assert.equal(isOnDemandPair([{ name: 'find_tools' }]), false);
  assert.equal(isOnDemandPair([{ name: 'find_tools' }, { name: 'call_tool' }]), true);
  assert.equal(isOnDemandPair([{ name: 'find_tools' }, { name: 'call_tool' }, { name: 'run_code' }]), true);
  assert.equal(isOnDemandPair([{ name: 'find_tools' }, { name: 'call_tool' }, { name: 'search' }]), false);
  assert.equal(ON_DEMAND_OVER, 10);
});
