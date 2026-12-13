/*! Copyright (c) 2026 WhaleLife contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 * Additional terms under AGPLv3 Section 7: see LICENSE-ADDITIONAL.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaults, isConfigured, normalizeBaseUrl, parseConfig, publicConfig, updateConfig } from '../src/config.ts';
import { MagpieError } from '../src/errors.ts';

function codeOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    assert.ok(error instanceof MagpieError, '应抛出 MagpieError');
    return error.code;
  }
  throw new Error('预期抛出错误');
}

test('normalizeBaseUrl 保留版本段并去掉末尾斜杠', () => {
  assert.equal(normalizeBaseUrl('http://127.0.0.1:3425/v1'), 'http://127.0.0.1:3425/v1');
  assert.equal(normalizeBaseUrl('http://127.0.0.1:3425/v1/'), 'http://127.0.0.1:3425/v1');
  assert.equal(normalizeBaseUrl('https://gw.example.com/v2///'), 'https://gw.example.com/v2');
  assert.equal(normalizeBaseUrl('  https://gw.example.com  '), 'https://gw.example.com');
});

test('normalizeBaseUrl 拒绝非 http(s)、查询串、凭据与空值', () => {
  for (const value of ['ftp://x/v1', '', '   ', 'http://user:pass@h/v1', 'http://h/v1?x=1', 'http://h/v1#f', 'not a url']) {
    assert.equal(codeOf(() => normalizeBaseUrl(value)), 'config_invalid', value);
  }
});

test('parseConfig 缺省值与范围校验', () => {
  assert.deepEqual(parseConfig(undefined), defaults);
  assert.deepEqual(parseConfig({}), defaults);
  assert.equal(parseConfig({ baseUrl: 'http://h:1/v1' }).baseUrl, 'http://h:1/v1');
  assert.equal(codeOf(() => parseConfig({ searchResults: 0 })), 'config_invalid');
  assert.equal(codeOf(() => parseConfig({ searchResults: 21 })), 'config_invalid');
  assert.equal(codeOf(() => parseConfig({ searchResults: 1.5 })), 'config_invalid');
  assert.equal(codeOf(() => parseConfig({ searchMaxUses: 0 })), 'config_invalid');
  assert.equal(codeOf(() => parseConfig({ requestTimeoutMs: 999 })), 'config_invalid');
  assert.equal(codeOf(() => parseConfig({ toolTimeoutMs: 600001 })), 'config_invalid');
  assert.equal(codeOf(() => parseConfig({ mcpEnabled: 'yes' })), 'config_invalid');
  assert.equal(codeOf(() => parseConfig({ searchMode: 'other' })), 'config_invalid');
  assert.equal(codeOf(() => parseConfig([])), 'config_invalid');
});

test('parseConfig 规范化 agent 段', () => {
  assert.equal(parseConfig({ mcpAgent: '' }).mcpAgent, 'dsh');
  assert.equal(parseConfig({ mcpAgent: 'all' }).mcpAgent, 'all');
  assert.equal(parseConfig({ mcpAgent: 'dsh' }).mcpAgent, 'dsh');
  assert.equal(parseConfig({ mcpAgent: 'team-1.x' }).mcpAgent, 'team-1.x');
  assert.equal(codeOf(() => parseConfig({ mcpAgent: '-bad' })), 'config_invalid');
  assert.equal(codeOf(() => parseConfig({ mcpAgent: 'a b' })), 'config_invalid');
});

test('updateConfig 留空保留 Key，clearApiKey 才清除', () => {
  const current = { ...defaults, apiKey: 'sk-live' };
  assert.equal(updateConfig({ apiKey: '' }, current).apiKey, 'sk-live');
  assert.equal(updateConfig({}, current).apiKey, 'sk-live');
  assert.equal(updateConfig({ apiKey: 'sk-new' }, current).apiKey, 'sk-new');
  assert.equal(updateConfig({ clearApiKey: true }, current).apiKey, '');
  assert.equal(codeOf(() => updateConfig({ clearApiKey: true, apiKey: 'sk-x' }, current)), 'config_invalid');
  assert.equal(codeOf(() => updateConfig({ clearApiKey: 'yes' }, current)), 'config_invalid');
});

test('publicConfig 不回传 Key', () => {
  const shown = publicConfig({ ...defaults, apiKey: 'sk-secret' });
  assert.equal(shown.hasApiKey, true);
  assert.equal('apiKey' in shown, false);
  assert.equal(publicConfig(defaults).hasApiKey, false);
});

test('isConfigured 识别无效地址', () => {
  assert.equal(isConfigured({ ...defaults }), true);
  assert.equal(isConfigured({ ...defaults, baseUrl: 'ftp://x/v1' }), false);
  assert.equal(isConfigured({ ...defaults, baseUrl: '' }), false);
});
