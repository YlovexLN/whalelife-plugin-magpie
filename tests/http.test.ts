/*! Copyright (c) 2026 WhaleLife contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 * Additional terms under AGPLv3 Section 7: see LICENSE-ADDITIONAL.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { messages } from '../src/errors.ts';
import { createRequestSignal, deriveGatewayBase, httpError, joinApi, statusHint } from '../src/http.ts';

test('joinApi 拼接资源路径', () => {
  assert.equal(joinApi('http://h:1/v1/', 'models'), 'http://h:1/v1/models');
  assert.equal(joinApi('http://h:1/v1', '/messages'), 'http://h:1/v1/messages');
});

test('deriveGatewayBase 去掉版本段', () => {
  assert.equal(deriveGatewayBase('http://h:3425/v1'), 'http://h:3425');
  assert.equal(deriveGatewayBase('http://h:3425/v2/'), 'http://h:3425');
  assert.equal(deriveGatewayBase('http://h:3425'), 'http://h:3425');
  assert.equal(deriveGatewayBase('http://h:3425/api/v1'), 'http://h:3425/api');
  assert.equal(deriveGatewayBase('ftp://h/v1'), undefined);
  assert.equal(deriveGatewayBase('nope'), undefined);
});

test('statusHint 与 httpError 给出可操作提示', () => {
  assert.match(statusHint(401), /Key/u);
  assert.match(statusHint(404), /版本段/u);
  assert.equal(statusHint(500), '');
  const error = httpError(429, 'slow down');
  assert.equal(error.code, 'http_error');
  assert.equal(error.message, messages.http_error);
  assert.match(String(error.detail), /HTTP 429/u);
  assert.match(String(error.detail), /网关限流/u);
  assert.match(String(error.detail), /slow down/u);
});

test('createRequestSignal 区分超时与外部取消', async () => {
  const timed = createRequestSignal(5);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(timed.timedOut(), true);
  assert.equal(timed.signal.aborted, true);
  timed.cleanup();

  const controller = new AbortController();
  const external = createRequestSignal(1000, controller.signal);
  controller.abort();
  assert.equal(external.signal.aborted, true);
  assert.equal(external.timedOut(), false);
  external.cleanup();
});
