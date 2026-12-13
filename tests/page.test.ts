/*! Copyright (c) 2026 WhaleLife contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 * Additional terms under AGPLv3 Section 7: see LICENSE-ADDITIONAL.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settingsPage } from '../src/page.ts';

test('设置页是同源自包含页面', () => {
  assert.match(settingsPage, /^<!doctype html>/u);
  assert.match(settingsPage, /\/plugins\/magpie\/config/u);
  assert.match(settingsPage, /\/plugins\/magpie\/action/u);
  assert.doesNotMatch(settingsPage, /sk-[A-Za-z0-9]{8,}/u);
  assert.doesNotMatch(settingsPage, /<script src=/u);
});
