#!/usr/bin/env node
/*! Copyright (c) 2026 WhaleLife contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
// 冷启动与常驻内存基准：每个采样在全新 Node 子进程中运行，取多次中位数。
// 只在 GitHub Actions 上运行；不连外网（fetch 模拟 8ms RTT，config.read 模拟 1ms，WebSocket 用假类）。
//
// 用法：
//   node bench-startup.mjs --dir <仓库目录> --samples 25 --out result.json
//   node bench-startup.mjs --compare base.json cand.json --markdown report.md --enforce
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
function flag(name, fallback) {
  const at = args.indexOf(name);
  return at >= 0 && args[at + 1] !== undefined ? args[at + 1] : fallback;
}

const CHILD_SOURCE = String.raw`
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const repoDir = process.argv[1];
const historyDir = process.env.BENCH_HISTORY_DIR ?? '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const round = (n) => Math.round(n * 100) / 100;

let configReads = 0;
let fetches = 0;
let historyReads = 0;
let lateRegistrations = 0;
let applyReturned = false;
let unhandled = 0;
process.on('unhandledRejection', () => { unhandled += 1; });

const origReadFile = fs.promises.readFile.bind(fs.promises);
fs.promises.readFile = (...a) => {
  const p = String(a[0]);
  if (historyDir && p.startsWith(historyDir)) historyReads += 1;
  return origReadFile(...a);
};
const origReadFileSync = fs.readFileSync.bind(fs);
fs.readFileSync = (...a) => {
  const p = String(a[0]);
  if (historyDir && p.startsWith(historyDir)) historyReads += 1;
  return origReadFileSync(...a);
};

class FakeWebSocket {
  constructor() { this.readyState = 0; }
  addEventListener() {}
  removeEventListener() {}
  send() {}
  close() {}
}
globalThis.WebSocket = FakeWebSocket;
globalThis.fetch = async (url, init = {}) => {
  fetches += 1;
  await sleep(8);
  const href = String(url);
  const method = (init.method ?? 'GET').toUpperCase();
  if (method === 'GET' && href.includes('/models')) {
    return new Response(JSON.stringify({ data: Array.from({ length: 500 }, (_, i) => ({ id: 'mock/m' + String(i).padStart(3, '0'), name: 'Mock Model ' + i, context_window: 128000, max_output_tokens: 8192, capabilities: { tools: true, vision: i % 2 === 0 }, owned_by: 'magpie' })) }), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  let body = {};
  try { body = JSON.parse(String(init.body ?? '{}')); } catch {}
  let result = { content: [{ type: 'text', text: '[]' }] };
  if (body.method === 'initialize') result = { protocolVersion: body.params?.protocolVersion ?? '2025-06-18', capabilities: {}, serverInfo: { name: 'mock', version: '1' }, instructions: 'mock hub instructions '.repeat(80) };
  else if (body.method === 'tools/list') result = { tools: Array.from({ length: 120 }, (_, i) => ({ name: 'mock' + (i % 12) + '__tool_' + i, description: 'Mock MCP tool description ' + 'd'.repeat(12000), inputSchema: { type: 'object', properties: { q: { type: 'string' }, limit: { type: 'integer' }, mode: { type: 'string' }, extra: { type: 'object', properties: { a: { type: 'string' }, b: { type: 'number' } } } } } })) };
  return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id ?? 1, result }), { status: 200, headers: { 'content-type': 'application/json' } });
};

global.gc();
const beforeImport = process.memoryUsage();
const t0 = performance.now();
const mod = await import(pathToFileURL(path.join(repoDir, 'index.ts')).href);
const importMs = performance.now() - t0;
const afterImport = process.memoryUsage();
global.gc();
const baseApply = process.memoryUsage();

const cleanups = [];
const tools = [];
const pages = [];
const track = (arr, def) => { if (applyReturned) lateRegistrations += 1; arr.push(def); return () => {}; };
const ctx = {
  apiVersion: '1.0.0',
  signal: new AbortController().signal,
  config: {
    read: async () => { configReads += 1; await sleep(1); return { baseUrl: 'http://127.0.0.1:3425/v1', mcpEnabled: true, searchEnabled: true }; },
    save: async () => {},
  },
  logger: { log() {}, info() {}, warn() {}, error() {} },
  tools: {
    register: (d) => track(tools, d),
    registerTransient: (d) => track(tools, d),
  },
  web: {
    page: (p, h) => track(pages, { p, h }),
    api: (p, h) => track(pages, { p, h }),
  },
  models: { list: () => [], connection: () => ({}) },
  effect: (fn) => { const d = fn(); if (d) cleanups.push(d); return d; },
};

const t1 = performance.now();
await mod.apply(ctx);
applyReturned = true;
const applyMs = performance.now() - t1;
await sleep(300);
let modelsLoaded = 0;
let hubToolsLoaded = 0;
const statusTool = tools.find((tool) => tool && typeof tool === 'object' && tool.name === 'magpie_status');
if (statusTool && typeof statusTool.run === 'function') {
  const status = await statusTool.run({}, { signal: new AbortController().signal });
  modelsLoaded = Number(status?.models?.count ?? 0);
  hubToolsLoaded = Number(status?.mcp?.hubToolCount ?? 0);
}
global.gc();
const settled = process.memoryUsage();

for (const d of cleanups.splice(0).reverse()) { try { await d(); } catch {} }
await sleep(10);

console.log(JSON.stringify({
  importMs: round(importMs),
  importHeapKiB: round((afterImport.heapUsed - beforeImport.heapUsed) / 1024),
  importRssKiB: round((afterImport.rss - beforeImport.rss) / 1024),
  applyMs: round(applyMs),
  steadyHeapKiB: round((settled.heapUsed - beforeImport.heapUsed) / 1024),
  steadyRssKiB: round((settled.rss - beforeImport.rss) / 1024),
  postApplyHeapKiB: round((settled.heapUsed - baseApply.heapUsed) / 1024),
  modelsLoaded,
  hubToolsLoaded,
  configReads,
  fetches300ms: fetches,
  historyReads,
  lateRegistrations,
  unhandled,
  toolsRegistered: tools.length,
  pagesRegistered: pages.length,
}));
`;

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function measure(dir, samples) {
  // 100 条预置历史记录放在该仓库的 .artifacts 下（不进入 git），退出前清理。
  const histDir = path.join(dir, '.artifacts', 'bench-history-' + process.pid);
  fs.mkdirSync(histDir, { recursive: true });
  for (let i = 0; i < 100; i += 1) {
    fs.writeFileSync(path.join(histDir, `history-${String(i).padStart(3, '0')}.json`), JSON.stringify({ id: i, items: Array.from({ length: 50 }, (_, k) => k) }));
  }
  const raws = [];
  try {
    for (let i = 0; i < samples; i += 1) {
      const r = spawnSync(process.execPath, ['--expose-gc', '--input-type=module', '-e', CHILD_SOURCE, dir], {
        encoding: 'utf8',
        env: { ...process.env, BENCH_HISTORY_DIR: histDir },
        timeout: 30_000,
      });
      if (r.status !== 0) throw new Error(`采样进程失败(status=${r.status}): ${r.stderr}`);
      const line = r.stdout.trim().split('\n').filter(Boolean).at(-1);
      raws.push(JSON.parse(line));
    }
  } finally {
    fs.rmSync(histDir, { recursive: true, force: true });
  }
  const keys = Object.keys(raws[0]);
  const medianMap = {};
  const minMap = {};
  const maxMap = {};
  for (const k of keys) {
    const vals = raws.map((r) => Number(r[k]) ?? 0);
    medianMap[k] = Math.round(median(vals) * 100) / 100;
    minMap[k] = Math.min(...vals);
    maxMap[k] = Math.max(...vals);
  }
  return { dir, samples, median: medianMap, min: minMap, max: maxMap };
}

const METRICS = [
  ['importMs', '模块 import 耗时 (ms)', 'time'],
  ['importHeapKiB', '模块 import heapUsed 增量 (KiB)', 'mem'],
  ['importRssKiB', '模块 import RSS 增量 (KiB)', 'mem'],
  ['applyMs', 'apply() 返回耗时 (ms)', 'time'],
  ['steadyHeapKiB', '稳定后总 heapUsed 增量(相对import前) (KiB)', 'mem'],
  ['steadyRssKiB', '稳定后总 RSS 增量(相对import前) (KiB)', 'mem'],
  ['postApplyHeapKiB', '其中 apply 后新增 heapUsed (KiB)', 'mem'],
  ['modelsLoaded', '加载的模型数量', 'count'],
  ['hubToolsLoaded', '加载的 MCP 工具数量', 'count'],
  ['configReads', '300ms 内 config.read 次数', 'count'],
  ['fetches300ms', '300ms 内 HTTP fetch 次数', 'count'],
  ['historyReads', '100 条历史记录读取次数', 'count'],
  ['lateRegistrations', '异步阶段迟到注册次数', 'count'],
  ['unhandled', 'unhandledRejection 次数', 'count'],
];

if (args.includes('--compare')) {
  const cmpAt = args.indexOf('--compare');
  const base = JSON.parse(fs.readFileSync(args[cmpAt + 1], 'utf8'));
  const cand = JSON.parse(fs.readFileSync(args[cmpAt + 2], 'utf8'));
  const lines = [
    '### 冷启动与内存基准（中位数对比，同 runner）',
    '',
    `基线: \`${base.dir}\`（${base.samples} 次采样） · 候选: \`${cand.dir}\`（${cand.samples} 次采样）`,
    '',
    '| 指标 | 基线中位数 | 候选中位数 | 变化 | 基线范围(min~max) |',
    '| --- | ---: | ---: | ---: | ---: |',
  ];
  for (const [key, label, kind] of METRICS) {
    const b = base.median[key];
    const c = cand.median[key];
    let change;
    if (kind === 'count') change = `${b} → ${c}`;
    else if (Math.abs(b) < 0.01) change = `${(c - b).toFixed(1)} ${key.includes('KiB') ? 'KiB' : ''}`;
    else change = `${(((c - b) / b) * 100).toFixed(1)}%`;
    lines.push(`| ${label} | ${b} | ${c} | ${change} | ${base.min[key]} ~ ${base.max[key]} |`);
  }
  lines.push('', `采样有效：基线迟到注册 ${base.median.lateRegistrations} / unhandledRejection ${base.median.unhandled}；候选迟到注册 ${cand.median.lateRegistrations} / unhandledRejection ${cand.median.unhandled}（默认模式满载 MCP 工具的 on-demand 两件套在 apply 后注册，休眠兼容模式不产生迟到注册）。`);
  const text = lines.join('\n');
  console.log(text);
  const mdOut = flag('--markdown', undefined);
  if (mdOut) fs.writeFileSync(mdOut, text + '\n');
  if (args.includes('--enforce')) {
    const bad = [];
    // 满载 MCP 工具时默认模式会在 apply 后动态注册 find_tools/call_tool 两件套；与基线一致即可，休眠模式由单测保证 0 迟到注册。
    if (cand.median.lateRegistrations !== base.median.lateRegistrations) bad.push(`异步阶段注册数与基线不一致 ${base.median.lateRegistrations} → ${cand.median.lateRegistrations}`);
    if (cand.median.unhandled !== 0) bad.push('候选出现 unhandledRejection');
    if (cand.median.toolsRegistered !== base.median.toolsRegistered) bad.push(`工具注册数变化 ${base.median.toolsRegistered} → ${cand.median.toolsRegistered}`);
    if (cand.median.pagesRegistered !== base.median.pagesRegistered) bad.push(`路由注册数变化 ${base.median.pagesRegistered} → ${cand.median.pagesRegistered}`);
    if (cand.median.configReads > base.median.configReads) bad.push('config.read 次数增加');
    if (cand.median.modelsLoaded !== 500) bad.push(`候选未加载 500 个模型（${cand.median.modelsLoaded}）`);
    if (cand.median.hubToolsLoaded !== 120) bad.push(`候选未加载 120 个 MCP 工具（${cand.median.hubToolsLoaded}）`);
    if (cand.median.modelsLoaded !== base.median.modelsLoaded || cand.median.hubToolsLoaded !== base.median.hubToolsLoaded) bad.push('加载数量与基线不一致');
    if (bad.length) {
      console.error('基准硬性校验未通过:\n- ' + bad.join('\n- '));
      process.exitCode = 1;
    }
  }
} else {
  const dir = path.resolve(flag('--dir', process.cwd()));
  const samples = Number(flag('--samples', '25'));
  const res = measure(dir, samples);
  const out = flag('--out', undefined);
  if (out) fs.writeFileSync(out, JSON.stringify(res, null, 2) + '\n');
  console.log(JSON.stringify(res.median));
}