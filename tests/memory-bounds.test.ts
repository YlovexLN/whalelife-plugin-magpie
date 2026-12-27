/*! Copyright (c) 2026 WhaleLife contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 * Additional terms under AGPLv3 Section 7: see LICENSE-ADDITIONAL.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { McpHubClient } from '../src/mcp.ts';
import { parseModelCatalog } from '../src/models.ts';

function mockHub(tools: unknown[]): () => void {
  const original = globalThis.fetch;
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { id?: number; method?: string };
    let result: Record<string, unknown> = {};
    if (body.method === 'initialize') {
      result = { protocolVersion: '2025-06-18', capabilities: {}, serverInfo: { name: 'mock', version: '1' }, instructions: 'hub instructions' };
    } else if (body.method === 'tools/list') {
      result = { tools };
    }
    return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id ?? 1, result }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof fetch;
  return () => { globalThis.fetch = original; };
}

test('模型目录对外部字符串与能力数量设上限', () => {
  const long = 'x'.repeat(2000);
  const capabilities: Record<string, boolean> = {};
  for (let i = 0; i < 100; i += 1) capabilities[`cap${i}`] = true;
  const modalities = Array.from({ length: 100 }, (_, i) => `mod${i}`);
  const [model] = parseModelCatalog([{
    id: long,
    name: long,
    owned_by: long,
    capabilities,
    input_modalities: modalities,
  }]);
  assert.ok(model);
  assert.equal(model.id.length, 512);
  assert.equal(model.name.length, 512);
  assert.equal(model.ownedBy?.length, 512);
  assert.ok(model.capabilities.length <= 32);
  assert.ok(model.capabilities.every((item) => item.length <= 64));
});

test('MCP 工具列表限制数量', async () => {
  const tools = Array.from({ length: 1200 }, (_, i) => ({ name: `srv__tool${i}`, description: 'd'.repeat(20), inputSchema: { type: 'object' } }));
  const restore = mockHub(tools);
  try {
    const client = new McpHubClient('http://127.0.0.1:3425/v1', '', 5000, 'dsh');
    assert.equal((await client.listTools()).length, 1000);
  } finally {
    restore();
  }
});

test('MCP 工具描述截断并可清理 instructions', async () => {
  const tools = [{ name: 'srv__tool', description: 'd'.repeat(9000), inputSchema: { type: 'object' } }];
  const restore = mockHub(tools);
  try {
    const client = new McpHubClient('http://127.0.0.1:3425/v1', '', 5000, 'dsh');
    const list = await client.listTools();
    assert.equal(list.length, 1);
    assert.equal(list[0]!.description!.length, 8000);
    assert.equal(client.instructions, 'hub instructions');
    client.clearInstructions();
    assert.equal(client.instructions, undefined);
  } finally {
    restore();
  }
});
