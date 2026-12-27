/*! Copyright (c) 2026 WhaleLife contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 * Additional terms under AGPLv3 Section 7: see LICENSE-ADDITIONAL.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settingsPage } from '../src/page.ts';

test('设置页接入宿主新 UI 基座并满足响应式前提', () => {
  assert.match(settingsPage, /<meta name="viewport" content="width=device-width, initial-scale=1">/u);
  assert.match(settingsPage, /<link rel="stylesheet" href="\/ui\/plugin-base\.css">/u);
  assert.match(settingsPage, /<main class="wl-page wl-page-wide/u);
  const classes = [
    'wl-page', 'wl-page-wide', 'wl-header', 'wl-title', 'wl-desc', 'wl-card', 'wl-card-title',
    'wl-grid', 'wl-field', 'wl-label', 'wl-input', 'wl-select', 'wl-check', 'wl-hint',
    'wl-actions', 'wl-btn', 'wl-btn-primary', 'wl-badge', 'wl-alert', 'wl-alert-success',
    'wl-table-wrap', 'wl-table', 'wl-empty',
  ];
  for (const name of classes) assert.match(settingsPage, new RegExp(`class="[^"]*\\b${name}\\b`, 'u'), `缺少 ${name} 类`);
  for (const css of ['.wl-badge-success', '.wl-badge-warning', '.wl-badge-danger', '.wl-alert-error']) {
    assert.ok(settingsPage.includes(css), `缺少 ${css} 样式`);
  }
  assert.match(settingsPage, /overflow-wrap:anywhere/u);
  assert.match(settingsPage, /grid-template-columns:repeat\(auto-fit,minmax\(min\(100%,220px\),1fr\)\)/u);
  assert.match(settingsPage, /@media \(pointer:coarse\)\{:where\(\.wl-btn\),:where\(\.wl-input\),:where\(\.wl-select\)\{min-height:44px\}\}/u);
  assert.doesNotMatch(settingsPage, /(?<![-\w])width\s*:\s*(?:[4-9]\d\d|\d{4,})px/u);
  assert.doesNotMatch(settingsPage, /position\s*:\s*fixed/u);
});

test('设置页保留全部原有控件 id 与接口路径', () => {
  assert.match(settingsPage, /\/plugins\/magpie\/config/u);
  assert.match(settingsPage, /\/plugins\/magpie\/action/u);
  const ids = [
    'status', 'settings', 'baseUrl', 'apiKey', 'clearApiKey', 'keyState', 'connectionHint',
    'testConnection', 'refreshModels', 'modelBase', 'copyBase', 'modelRows', 'modelMeta',
    'mcpEnabled', 'mcpAgent', 'toolTimeout', 'testMcp', 'refreshMcp', 'mcpState', 'mcpTools',
    'searchEnabled', 'searchMode', 'searchModel', 'searchResults', 'searchMaxUses',
    'requestTimeout', 'save', 'reload', 'message', 'errorMessage',
  ];
  for (const id of ids) assert.match(settingsPage, new RegExp(`id="${id}"`), `缺少控件 ${id}`);
  assert.doesNotMatch(settingsPage, /<script\s+src=/u);
  assert.doesNotMatch(settingsPage, /<script[^>]+https?:\/\//u);
  assert.doesNotMatch(settingsPage, /window\.parent\.(?:document|localStorage)/u);
  assert.doesNotMatch(settingsPage, /innerHTML/u);
});

test('设置页内联主题同步并兼容旧宿主', () => {
  assert.match(settingsPage, /prefers-color-scheme: dark/u);
  assert.match(settingsPage, /:root\.dark,:root\[data-theme-mode="dark"\]/u);
  assert.match(settingsPage, /localStorage\.getItem\('wl-theme'\)/u);
  assert.match(settingsPage, /whalelife:theme-change/u);
  assert.match(settingsPage, /whalelife:theme-request/u);
  assert.match(settingsPage, /window\.addEventListener\('message'/u);
  assert.match(settingsPage, /window\.addEventListener\('storage'/u);
  assert.match(settingsPage, /window\.matchMedia\?\.?window\.matchMedia\('\(prefers-color-scheme: dark\)'\)/u);
  assert.match(settingsPage, /:where\(body\)\{[^}]*var\(--wl-bg,var\(--mg-bg\)\)/u);
  assert.match(settingsPage, /--mg-bg:#f5f6fa/u);
});

test('设置页提供无障碍状态与错误提示', () => {
  assert.match(settingsPage, /id="status" role="status" aria-live="polite"/u);
  assert.match(settingsPage, /id="message"[^>]*role="status" aria-live="polite"/u);
  assert.match(settingsPage, /id="errorMessage"[^>]*role="alert"/u);
  assert.match(settingsPage, /setMessage\([^)]*'bad'\)/u);
});