/*! Copyright (c) 2026 WhaleLife contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 * Additional terms under AGPLv3 Section 7: see LICENSE-ADDITIONAL.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Context, ToolDefinition } from 'whalelife';
import { defaults, parseConfig, publicConfig, updateConfig } from '../src/config.ts';
import { MagpieError } from '../src/errors.ts';
import { apply } from '../src/index.ts';
import { settingsPage } from '../src/page.ts';
import { MagpieTools } from '../src/tools.ts';

type Handler = (req: any, res: any, context: { signal: AbortSignal }) => Promise<void> | void;

function makeHost(overrides: Record<string, unknown> = {}) {
  const controller = new AbortController();
  const pages = new Map<string, Handler>();
  const apis = new Map<string, Handler>();
  const tools = new Map<string, ToolDefinition<any, any>>();
  let effectCalls = 0;
  let presetRegisters = 0;
  let toolRegisters = 0;
  let modelsAccessed = 0;
  const configPayload = { ...defaults, baseUrl: 'http://127.0.0.1:3425/v1', mcpEnabled: true, searchEnabled: true, hibernationCompatible: true, ...overrides };
  const ctx = {
    signal: controller.signal,
    logger: { info() {}, warn() {}, error() {}, debug() {} },
    config: { async read() { return configPayload; }, async save() { throw new Error('sleep mode must not save during init'); } },
    web: {
      page(path: string, handler: Handler) { pages.set(path, handler); return () => pages.delete(path); },
      api(path: string, handler: Handler) { apis.set(path, handler); return () => apis.delete(path); },
    },
    tools: {
      register(def: ToolDefinition<any, any>) { toolRegisters += 1; tools.set(def.name, def); return () => tools.delete(def.name); },
      registerTransient(def: ToolDefinition<any, any>) { toolRegisters += 1; tools.set(def.name, def); return () => tools.delete(def.name); },
    },
    models: { get list() { modelsAccessed += 1; throw new Error('sleep mode must not touch ctx.models'); }, connection() { throw new Error('sleep mode must not touch ctx.models'); } },
    modelPresets: { register() { presetRegisters += 1; return () => {}; } },
    effect(fn: () => () => unknown) { effectCalls += 1; const dispose = fn(); return dispose; },
  };
  return {
    controller, ctx: ctx as unknown as Context, pages, apis, tools,
    get effectCalls() { return effectCalls; },
    get presetRegisters() { return presetRegisters; },
    get toolRegisters() { return toolRegisters; },
    get modelsAccessed() { return modelsAccessed; },
  };
}

test('plugin.yaml 声明 hibernation: true', () => {
  const manifest = readFileSync(new URL('../plugin.yaml', import.meta.url), 'utf8');
  assert.match(manifest, /^hibernation: true$/mu);
});

test('hibernationCompatible 默认关闭，读写与校验正确', () => {
  assert.equal(defaults.hibernationCompatible, false);
  assert.equal(parseConfig(undefined).hibernationCompatible, false);
  assert.equal(parseConfig({ hibernationCompatible: true }).hibernationCompatible, true);
  assert.equal(publicConfig({ ...defaults, hibernationCompatible: true }).hibernationCompatible, true);
  assert.equal(updateConfig({ hibernationCompatible: true }, { ...defaults }).hibernationCompatible, true);
  assert.throws(() => parseConfig({ hibernationCompatible: 'yes' }), (error: unknown) => error instanceof MagpieError && error.code === 'config_invalid');
});

test('休眠兼容模式只注册静态 GET 页面与静态工具，并由 signal 清理', async () => {
  const host = makeHost();
  await apply(host.ctx);
  assert.deepEqual([...host.pages.keys()].sort(), ['/plugins/magpie/config', '/plugins/magpie/settings']);
  assert.equal(host.apis.size, 0);
  assert.equal(host.effectCalls, 0);
  assert.equal(host.presetRegisters, 0);
  assert.deepEqual([...host.tools.keys()].sort(), ['magpie_call_tool', 'magpie_find_tools', 'magpie_models', 'magpie_search', 'magpie_status']);
  assert.equal(host.toolRegisters, 5);
  assert.equal(host.modelsAccessed, 0);
  // 状态读取不得访问 ctx.models
  const statusOut: any = await host.tools.get('magpie_status')!.run({}, { signal: host.controller.signal } as any);
  assert.equal(statusOut.configured, true);
  assert.equal(host.modelsAccessed, 0);
  host.controller.abort();
  assert.equal(host.tools.size, 0);
});

test('休眠兼容模式 mcpEnabled=false 时不注册通用 MCP 工具', async () => {
  const host = makeHost({ mcpEnabled: false });
  await apply(host.ctx);
  assert.deepEqual([...host.tools.keys()].sort(), ['magpie_models', 'magpie_search', 'magpie_status']);
  host.controller.abort();
});

test('休眠兼容模式 MCP 工具首次调用时才懒连接，且不动态注册工具', async () => {
  const defs = new Map<string, ToolDefinition<any, any>>();
  let registers = 0;
  const toolsApi = {
    register(def: ToolDefinition<any, any>) { registers += 1; defs.set(def.name, def); return () => defs.delete(def.name); },
    registerTransient(def: ToolDefinition<any, any>) { registers += 1; defs.set(def.name, def); return () => defs.delete(def.name); },
  };
  const hubTools = Array.from({ length: 12 }, (_, i) => ({ name: `srv${i}__t`, description: `tool ${i}`, inputSchema: { type: 'object' } }));
  let ensures = 0;
  const calls: string[] = [];
  const hostStub = {
    status: () => ({ configured: true }),
    listModels: async () => [],
    search: async () => ({ content: '', sources: [], truncated: false }),
    hubTools: () => hubTools,
    ensureHub: async () => { ensures += 1; },
    callHub: async (name: string) => { calls.push(name); return { text: 'ok:' + name, isError: false }; },
  };
  const mt = new MagpieTools(toolsApi as any, hostStub as any, true);
  mt.syncStatic({ ...defaults, mcpEnabled: true, searchEnabled: true });
  assert.equal(registers, 5);
  assert.equal(mt.applyHub(hubTools as any), 'on-demand');
  assert.equal(registers, 5);
  const session = { signal: new AbortController().signal } as any;
  const find: any = await defs.get('magpie_find_tools')!.run({ query: 'srv1' } as never, session);
  assert.equal(find.content.status, 'ok');
  assert.equal(ensures, 1);
  assert.equal(registers, 5);
  const call: any = await defs.get('magpie_call_tool')!.run({ name: 'srv1__t', arguments: {} } as never, session);
  assert.equal(call.content.status, 'ok');
  assert.equal(ensures, 2);
  assert.deepEqual(calls, ['srv1__t']);
  mt.clearHub();
  assert.equal(defs.has('magpie_find_tools'), true);
  assert.equal(defs.has('magpie_call_tool'), true);
  mt.dispose();
  assert.equal(defs.size, 0);
});

test('休眠兼容模式设置页有只读提示与开关', () => {
  assert.match(settingsPage, /id="sleepNotice"/u);
  assert.match(settingsPage, /id="hibernationCompatible"/u);
  assert.match(settingsPage, /function applyReadOnly\(\)/u);
  assert.match(settingsPage, /休眠兼容模式（保存后重载插件生效）/u);
});

test('休眠兼容模式首次调用 magpie_models 才拉取模型目录', async () => {
  const host = makeHost({ mcpEnabled: false, hibernationCompatible: true });
  let fetches = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    fetches += 1;
    return new Response(JSON.stringify({ data: [{ id: 'mock/m', context_window: 128000 }] }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof fetch;
  try {
    await apply(host.ctx);
    assert.equal(fetches, 0);
    const out: any = await host.tools.get('magpie_models')!.run({}, { signal: host.controller.signal } as any);
    assert.equal(out.content.status, 'ok');
    assert.equal(fetches, 1);
    assert.equal(out.content.models[0].id, 'mock/m');
    host.controller.abort();
  } finally {
    globalThis.fetch = originalFetch;
  }
});