/*! Copyright (c) 2026 WhaleLife contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 * Additional terms under AGPLv3 Section 7: see LICENSE-ADDITIONAL.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Context, ToolDefinition } from 'whalelife';
import { defaults } from '../src/config.ts';
import { apply } from '../src/index.ts';
import { MagpieTools } from '../src/tools.ts';
import { settingsPage } from '../src/page.ts';

type Handler = (req: any, res: any, context: { signal: AbortSignal }) => Promise<void> | void;

function makeHost(configPayload: unknown = { ...defaults, baseUrl: 'http://127.0.0.1:3425/v1', mcpEnabled: false, searchEnabled: true }, holdConfig = false) {
  const pages = new Map<string, Handler>();
  const apis = new Map<string, Handler>();
  const tools = new Map<string, ToolDefinition<any, any>>();
  const effects: Array<() => unknown> = [];
  let releaseConfig: (() => void) | undefined;
  let configReadStarted = false;
  const configGate = new Promise<void>((resolve) => { releaseConfig = resolve; });
  const ctx = {
    signal: new AbortController().signal,
    logger: { info() {}, warn() {}, error() {}, debug() {} },
    config: {
      async read() {
        configReadStarted = true;
        if (holdConfig) await configGate;
        return configPayload;
      },
      async save() {},
    },
    web: {
      page(path: string, handler: Handler) { pages.set(path, handler); return () => pages.delete(path); },
      api(path: string, handler: Handler) { apis.set(path, handler); return () => apis.delete(path); },
    },
    tools: {
      register(def: ToolDefinition<any, any>) { tools.set(def.name, def); return () => tools.delete(def.name); },
      registerTransient(def: ToolDefinition<any, any>) { tools.set(def.name, def); return () => tools.delete(def.name); },
    },
    models: { list: () => [], connection: () => { throw new Error('none'); } },
    effect(fn: () => () => unknown) { const dispose = fn(); effects.push(dispose); return dispose; },
  };
  return {
    ctx: ctx as unknown as Context,
    pages, apis, tools, effects,
    get configReadStarted() { return configReadStarted; },
    releaseConfig: () => releaseConfig?.(),
  };
}

function fakeRes() {
  const headers: Record<string, string> = {};
  const chunks: string[] = [];
  return {
    statusCode: 200,
    headersSent: false,
    writableEnded: false,
    setHeader(k: string, v: string) { headers[k.toLowerCase()] = v; },
    end(body?: string) { if (body !== undefined) chunks.push(String(body)); this.headersSent = true; this.writableEnded = true; },
    text: () => chunks.join(''),
    headers,
  };
}

test('apply 读取配置后同步注册路由与工具，配置读回后状态正确', async () => {
  const host = makeHost({ ...defaults, baseUrl: 'http://127.0.0.1:9999/v1', searchEnabled: false }, true);
  let finished = false;
  const pending = apply(host.ctx).then(() => { finished = true; });
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(finished, false);
  assert.equal(host.configReadStarted, true);
  // 配置读回前不注册入口，保证休眠唤醒时静态入口顺序和签名一致。
  assert.equal(host.pages.has('/plugins/magpie/settings'), false);
  host.releaseConfig();
  await pending;
  assert.equal(finished, true);
  assert.equal(host.pages.has('/plugins/magpie/settings'), true);
  assert.equal(host.pages.has('/plugins/magpie/config'), true);
  assert.equal(host.apis.has('/plugins/magpie/action'), true);
  assert.equal(host.tools.has('magpie_status'), true);
  assert.equal(host.tools.has('magpie_models'), true);
  assert.equal(host.tools.has('magpie_search'), false);
  const res = fakeRes();
  await host.pages.get('/plugins/magpie/config')!({ method: 'GET' }, res, { signal: host.ctx.signal });
  const body = JSON.parse(res.text());
  assert.equal(body.config.baseUrl, 'http://127.0.0.1:9999/v1');
  assert.equal(body.config.searchEnabled, false);
  for (const dispose of host.effects) await dispose();
});

test('设置页懒加载返回的 HTML 与 settingsPage 完全一致', async () => {
  const host = makeHost();
  await apply(host.ctx);
  const res = fakeRes();
  await host.pages.get('/plugins/magpie/settings')!({ method: 'GET' }, res, { signal: host.ctx.signal });
  assert.equal(res.statusCode, 200);
  assert.equal(res.text(), settingsPage);
  for (const dispose of host.effects) await dispose();
});

test('工具回调遇到 null 或 getter 抛错也不向宿主抛异常', async () => {
  const host = makeHost();
  await apply(host.ctx);
  const session = { signal: new AbortController().signal } as any;
  const evil = new Proxy({}, { get() { throw new Error('bad getter'); } });
  for (const name of ['magpie_status', 'magpie_search']) {
    const def = host.tools.get(name)!;
    const out: any = await def.run(null as never, session);
    assert.equal(typeof out, 'object');
  }
  const search = host.tools.get('magpie_search')!;
  const searchOut: any = await search.run(evil as never, session);
  assert.equal(searchOut.content.status, 'error');
  for (const dispose of host.effects) await dispose();
});

test('MCP Hub 工具（find_tools / call_tool / 直连）异常参数不逃逸且正常结果一致', async () => {
  const toolDefs = new Map<string, ToolDefinition<any, any>>();
  const fakeToolsApi = {
    register(def: ToolDefinition<any, any>) { toolDefs.set(def.name, def); return () => toolDefs.delete(def.name); },
    registerTransient(def: ToolDefinition<any, any>) { toolDefs.set(def.name, def); return () => toolDefs.delete(def.name); },
  };

  const hubTools = [
    { name: 'find_tools', description: 'f', inputSchema: { type: 'object' } },
    { name: 'call_tool', description: 'c', inputSchema: { type: 'object' } },
  ];
  // 用 MagpieTools 覆盖 on-demand 与 direct 两种模式分支。
  const hostStub = {
    status: () => ({ configured: false }),
    listModels: async () => { throw new Error('boom'); },
    search: async () => ({ content: '', sources: [], truncated: false }),
    hubTools: () => hubTools as any,
    callHub: async (name: string) => ({ text: 'echo:' + name, isError: false }),
  };
  const mt = new MagpieTools(fakeToolsApi as any, hostStub as any);
  const onDemandTools = Array.from({ length: 12 }, (_, i) => ({ name: `srv${i}__t`, description: `tool ${i}`, inputSchema: { type: 'object' } }));
  assert.equal(mt.applyHub(onDemandTools as any), 'on-demand');
  const session = { signal: new AbortController().signal } as any;
  const find = toolDefs.get('magpie_find_tools')!;
  const evil = new Proxy({}, { get() { throw new Error('bad getter'); } });
  const badFind: any = await find.run(evil as never, session);
  assert.equal(badFind.content.status, 'error');
  const goodFind: any = await find.run({ query: 'srv1' } as never, session);
  assert.equal(goodFind.content.status, 'ok');
  assert.ok(goodFind.content.tools.length > 0);

  const call = toolDefs.get('magpie_call_tool')!;
  const nullCall: any = await call.run(null as never, session);
  assert.equal(nullCall.content.status, 'error');
  const goodCall: any = await call.run({ name: 'srv1__t', arguments: {} } as never, session);
  assert.equal(goodCall.content.status, 'ok');
  assert.equal(goodCall.content.text, 'echo:srv1__t');

  mt.applyHub([{ name: 'alpha__beta', description: 'direct', inputSchema: { type: 'object' } }] as any);
  const direct = [...toolDefs.values()].find((d) => d.name.includes('alpha'))!;
  const directOut: any = await direct.run(null as never, session);
  assert.equal(directOut.content.status, 'ok');
  mt.dispose();
});