/*! Copyright (c) 2026 WhaleLife contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 * Additional terms under AGPLv3 Section 7: see LICENSE-ADDITIONAL.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MagpieError, messages, redact, safeError } from '../src/errors.ts';

test('redact 去掉 Bearer 与 sk- 凭据', () => {
  assert.equal(redact('Authorization: Bearer abcdefgh12345678'), 'Authorization: Bearer [redacted]');
  assert.equal(redact('key sk-abcdef123456 leaked'), 'key [redacted] leaked');
  assert.equal(redact('no secrets here'), 'no secrets here');
});

test('redact 截断超长文本', () => {
  const out = redact('a'.repeat(500));
  assert.equal(out.length, 401);
  assert.ok(out.endsWith('…'));
});

test('safeError 归一错误码', () => {
  assert.deepEqual(safeError(new MagpieError('timeout')), { code: 'timeout', message: messages.timeout });
  assert.equal(safeError(Object.assign(new Error('t'), { name: 'TimeoutError' })).code, 'timeout');
  assert.equal(safeError(Object.assign(new Error('a'), { name: 'AbortError' })).code, 'cancelled');
  assert.equal(safeError(new Error('boom')).code, 'network_error');
  assert.equal(safeError(new MagpieError('http_error', 'HTTP 404')).detail, 'HTTP 404');
});
