/*! Copyright (c) 2026 WhaleLife contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 * Additional terms under AGPLv3 Section 7: see LICENSE-ADDITIONAL.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publicToolName, TOOL_PREFIX } from '../src/tools.ts';

test('工具名前缀与非法字符替换', () => {
  assert.equal(TOOL_PREFIX, 'magpie_');
  assert.equal(publicToolName('weather__get'), 'magpie_weather__get');
  assert.equal(publicToolName('a b/c'), 'magpie_a-b-c');
  assert.equal(publicToolName('中文'), 'magpie_--');
});

test('超长工具名截断并带稳定哈希', () => {
  const long = 'x'.repeat(80);
  const name = publicToolName(long);
  assert.ok(name.length <= 64, `长度 ${name.length}`);
  assert.match(name, /^magpie_x+_[0-9a-f]{10}$/u);
  assert.equal(publicToolName(long), name);
  assert.notEqual(publicToolName('y'.repeat(80)), name);
});
