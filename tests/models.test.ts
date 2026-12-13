/*! Copyright (c) 2026 WhaleLife contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 * Additional terms under AGPLv3 Section 7: see LICENSE-ADDITIONAL.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseModelCatalog } from '../src/models.ts';

test('解析 OpenAI 风格 data 数组', () => {
  const models = parseModelCatalog({
    data: [
      { id: 'b-model', name: 'B', context_window: 128000, max_output_tokens: 8192, owned_by: 'magpie' },
      { id: 'a-model', context_length: 32000, limits: { max_output_tokens: 4096 } },
    ],
  });
  assert.deepEqual(models.map((model) => model.id), ['a-model', 'b-model']);
  const [first, second] = models;
  assert.equal(first!.name, 'a-model');
  assert.equal(first!.contextWindow, 32000);
  assert.equal(first!.maxOutputTokens, 4096);
  assert.equal(second!.name, 'B');
  assert.equal(second!.contextWindow, 128000);
  assert.equal(second!.maxOutputTokens, 8192);
  assert.equal(second!.ownedBy, 'magpie');
});

test('兼容 models 数组与裸数组，去重并按 id 排序', () => {
  assert.deepEqual(parseModelCatalog({ models: [{ id: 'z' }, { id: 'a' }, { id: 'z' }] }).map((model) => model.id), ['a', 'z']);
  assert.deepEqual(parseModelCatalog([{ id: 'x' }]).map((model) => model.id), ['x']);
  assert.deepEqual(parseModelCatalog(null), []);
  assert.deepEqual(parseModelCatalog({ data: 'nope' }), []);
  assert.deepEqual(parseModelCatalog({ data: [{}, null, 'x', { id: '  ' }] }), []);
});

test('上下文窗口兼容多字段与字符串数字', () => {
  const [first] = parseModelCatalog([{ id: 'm', max_context_length: '200000', top_provider: { context_length: 100000 } }]);
  assert.equal(first!.contextWindow, 200000);
  const [second] = parseModelCatalog([{ id: 'n', top_provider: { context_length: 64000 } }]);
  assert.equal(second!.contextWindow, 64000);
  const [third] = parseModelCatalog([{ id: 'p', context_window: 0 }]);
  assert.equal(third!.contextWindow, null);
});

test('能力标签来自 capabilities、布尔字段与输入模态', () => {
  const [model] = parseModelCatalog([{
    id: 'm',
    capabilities: { vision: true, tools: false },
    supports_tools: true,
    reasoning: true,
    input_modalities: ['text', 'image'],
  }]);
  assert.deepEqual(model!.capabilities, ['input:image', 'input:text', 'reasoning', 'tools', 'vision']);
});

test('最多返回 500 个模型', () => {
  const list = Array.from({ length: 600 }, (_, index) => ({ id: `m${String(index).padStart(4, '0')}` }));
  assert.equal(parseModelCatalog(list).length, 500);
});
