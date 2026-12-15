/*! Copyright (c) 2026 WhaleLife contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 * Additional terms under AGPLv3 Section 7: see LICENSE-ADDITIONAL.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaults } from '../src/config.ts';
import { buildPreset, PRESET_ID, PRESET_LABEL, PresetRegistry, type PresetInput } from '../src/preset.ts';

function host() {
  const registered: PresetInput[] = [];
  let disposed = 0;
  return {
    registered,
    get disposed() { return disposed; },
    modelPresets: {
      register(preset: PresetInput) {
        registered.push(preset);
        return () => { disposed += 1; };
      },
    },
  };
}

test('buildPreset 只暴露连接默认值，不含密钥', () => {
  const preset = buildPreset({ ...defaults, apiKey: 'sk-secret-value' });
  assert.ok(preset);
  assert.equal(preset!.id, PRESET_ID);
  assert.equal(preset!.label, PRESET_LABEL);
  assert.deepEqual(preset!.types, ['chat']);
  assert.equal(preset!.protocol, 'openai-compatible');
  assert.equal(preset!.baseUrl, defaults.baseUrl);
  assert.equal(preset!.mark, 'M');
  assert.equal(JSON.stringify(preset).includes('sk-secret-value'), false);
});

test('buildPreset 的字段长度符合契约', () => {
  const preset = buildPreset({ ...defaults })!;
  assert.ok(preset.label.length <= 80);
  assert.ok((preset.note ?? '').length <= 240);
  assert.match(preset.id, /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/u);
  assert.ok(preset.baseUrl.length <= 2048);
});

test('地址无效时不产生预设', () => {
  assert.equal(buildPreset({ ...defaults, baseUrl: 'ftp://x/v1' }), undefined);
  assert.equal(buildPreset({ ...defaults, baseUrl: '' }), undefined);
});

test('旧宿主没有 modelPresets 时静默跳过', () => {
  const registry = new PresetRegistry({});
  assert.equal(registry.available, false);
  registry.apply({ ...defaults });
  assert.equal(registry.registeredBaseUrl, undefined);
});

test('注册后同一地址不重复注册', () => {
  const h = host();
  const registry = new PresetRegistry(h);
  registry.apply({ ...defaults });
  registry.apply({ ...defaults });
  assert.equal(h.registered.length, 1);
  assert.equal(registry.registeredBaseUrl, defaults.baseUrl);
});

test('地址变化时先撤销再注册', async () => {
  const h = host();
  const registry = new PresetRegistry(h);
  registry.apply({ ...defaults });
  registry.apply({ ...defaults, baseUrl: 'http://127.0.0.1:9999/v1' });
  assert.equal(h.registered.length, 2);
  assert.equal(h.registered[1]!.baseUrl, 'http://127.0.0.1:9999/v1');
  assert.equal(h.disposed, 1);
  await registry.dispose();
  assert.equal(h.disposed, 2);
});

test('dispose 后不再注册新预设', async () => {
  const h = host();
  const registry = new PresetRegistry(h);
  await registry.dispose();
  registry.apply({ ...defaults });
  assert.equal(h.registered.length, 0);
});

test('注册抛错不影响插件其余功能', () => {
  const registry = new PresetRegistry({
    modelPresets: {
      register() {
        throw new Error('invalid preset');
      },
    },
  });
  registry.apply({ ...defaults });
  assert.equal(registry.registeredBaseUrl, undefined);
});
