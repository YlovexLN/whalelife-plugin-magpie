/*! Copyright (c) 2026 WhaleLife contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 * Additional terms under AGPLv3 Section 7: see LICENSE-ADDITIONAL.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSearchText } from '../src/search.ts';

test('解析编号条目并保留摘要', () => {
  const raw = ['先说结论。', '1. 第一条 — https://a.example/1', '摘要 A', '2. 第二条 — https://b.example/2', '摘要 B'].join('\n');
  const result = parseSearchText(raw);
  assert.equal(result.content, '先说结论。');
  assert.deepEqual(result.sources, [
    { url: 'https://a.example/1', title: '第一条', snippet: '摘要 A' },
    { url: 'https://b.example/2', title: '第二条', snippet: '摘要 B' },
  ]);
  assert.equal(result.truncated, false);
});

test('解析 Sources 段落中的三种链接写法', () => {
  const raw = ['正文。', 'Sources:', '- [甲](https://a.example/x)', '- 乙 — https://b.example/y', '- https://c.example/z'].join('\n');
  const result = parseSearchText(raw);
  assert.equal(result.content, '正文。');
  assert.deepEqual(result.sources, [
    { url: 'https://a.example/x', title: '甲' },
    { url: 'https://b.example/y', title: '乙' },
    { url: 'https://c.example/z' },
  ]);
});

test('普通回答里回退提取链接并去重', () => {
  const raw = '看这里 [文档](https://a.example/doc) 与 https://b.example/x 两处。';
  const result = parseSearchText(raw);
  assert.equal(result.content, raw);
  assert.deepEqual(result.sources.map((source) => source.url), ['https://a.example/doc', 'https://b.example/x']);
});

test('空输入与超长内容', () => {
  assert.deepEqual(parseSearchText('   '), { sources: [], truncated: false });
  const result = parseSearchText('x'.repeat(13000));
  assert.equal(result.truncated, true);
  assert.equal(result.content?.length, 12000);
});

test('去掉链接末尾标点', () => {
  const result = parseSearchText('1. 标题 — https://a.example/path.');
  assert.deepEqual(result.sources, [{ url: 'https://a.example/path', title: '标题' }]);
});
