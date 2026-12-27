/*! Copyright (c) 2026 WhaleLife contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 * Additional terms under AGPLv3 Section 7: see LICENSE-ADDITIONAL.
 */
import type { Context, PluginHandler } from 'whalelife';
import { isConfigured, publicConfig, updateConfig } from './config.ts';
import { MagpieError, safeError } from './errors.ts';
import { readJsonBody } from './http.ts';
import { McpHubClient } from './mcp.ts';
import { fetchModels } from './models.ts';
import { PresetRegistry } from './preset.ts';
import { MagpieTools } from './tools.ts';
import type {
  MagpieConfig,
  McpState,
  ModelSummary,
  ProbeOutcome,
  PublicState,
  RawMcpTool,
  RuntimeStatus,
  SearchResult,
} from './types.ts';

// 重实现只在真正用到时加载并缓存 Promise；冷启动不解析模板、MCP、搜索或 crypto。
let searchModule: Promise<typeof import('./search.ts')> | undefined;
const loadSearch = () => (searchModule ??= import('./search.ts'));
let pageHtml: Promise<string> | undefined;
const loadPageHtml = () => (pageHtml ??= import('./page.ts').then((m) => m.settingsPage));
let cryptoApi: typeof import('node:crypto') | undefined;
const getCrypto = () => (cryptoApi ??= process.getBuiltinModule('node:crypto') as typeof import('node:crypto'));

function record(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new MagpieError('invalid_input');
  return value as Record<string, unknown>;
}

function sendJson(res: import('node:http').ServerResponse, value: unknown): void {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(value));
}

function detailOf(error: unknown): string {
  const safe = safeError(error);
  return `${safe.message}${safe.detail === undefined ? '' : `（${safe.detail}）`}`;
}

/** 一个插件实例的全部状态：配置、模型缓存、MCP 连接与工具注册。 */
export class MagpieRuntime {
  readonly #ctx: Context;
  #config: MagpieConfig;
  #configValid: boolean;
  #revision: string | undefined;
  #models: ModelSummary[] = [];
  #modelsAt: string | undefined;
  #modelsError: string | undefined;
  #linkedAt = 0;
  #linked: { count: number; names: string[] } = { count: 0, names: [] };
  #mcp: McpState = { status: 'off', mode: null, hubToolCount: 0, registeredCount: 0, tools: [] };
  #client: McpHubClient | undefined;
  #mcpConnecting: Promise<void> | undefined;
  readonly #hibernationMode: boolean;
  readonly #tools: MagpieTools;
  readonly #presets: PresetRegistry;
  #saving: Promise<void> = Promise.resolve();
  #refreshingMcp = false;
  #userSaved = false;
  #disposed = false;

  constructor(ctx: Context, config: MagpieConfig, configValid: boolean, hibernationMode = false) {
    this.#ctx = ctx;
    this.#config = config;
    this.#configValid = configValid;
    this.#hibernationMode = hibernationMode;
    this.#tools = new MagpieTools(ctx.tools, {
      status: () => this.status(),
      listModels: (signal) => this.listModels(signal),
      search: (query, limit, signal) => this.search(query, limit, signal),
      hubTools: () => this.#mcp.tools,
      ensureHub: (signal) => this.ensureHub(signal),
      callHub: (name, args, signal) => this.callHub(name, args, signal),
    }, hibernationMode);
    this.#presets = new PresetRegistry(ctx);
  }

  /** 注册全部入口；默认模式再启动后台预热，休眠兼容模式保持静态入口等待宿主休眠。 */
  start(): void {
    this.#registerPages();
    this.#tools.syncStatic(this.#config);
    if (!this.#hibernationMode) {
      this.#presets.apply(this.#config);
      if (this.#configured()) {
        void this.refreshModels().catch(() => undefined);
        if (this.#config.mcpEnabled) void this.refreshMcp().catch(() => undefined);
      }
    }
  }

  status(): RuntimeStatus {
    return {
      configured: this.#configured(),
      configValid: this.#configValid,
      baseUrl: this.#config.baseUrl,
      mcp: {
        enabled: this.#config.mcpEnabled,
        status: this.#mcp.status,
        mode: this.#mcp.mode,
        hubToolCount: this.#mcp.hubToolCount,
        registeredCount: this.#mcp.registeredCount,
        ...(this.#mcp.hubOff === true ? { hubOff: true } : {}),
        ...(this.#mcp.error !== undefined ? { error: this.#mcp.error } : {}),
      },
      search: {
        enabled: this.#config.searchEnabled,
        mode: this.#config.searchMode,
        model: this.#config.searchModel,
      },
      models: {
        count: this.#models.length,
        ...(this.#modelsAt !== undefined ? { fetchedAt: this.#modelsAt } : {}),
        ...(this.#modelsError !== undefined ? { error: this.#modelsError } : {}),
        linked: this.#linkedModels(),
      },
    };
  }

  state(): PublicState {
    return {
      config: publicConfig(this.#config),
      revision: this.#ensureRevision(),
      status: this.status(),
      models: this.#models,
      mcp: {
        ...this.#mcp,
        tools: this.#mcp.tools.map(({ name, description }) => ({
          name,
          ...(description !== undefined ? { description } : {}),
        })),
      },
    };
  }

  async listModels(signal?: AbortSignal, override?: { baseUrl: string; apiKey: string }): Promise<ModelSummary[]> {
    if (this.#disposed) throw new MagpieError('stopped');
    if (override === undefined && !this.#configured()) throw new MagpieError('not_configured');
    const baseUrl = override?.baseUrl ?? this.#config.baseUrl;
    const apiKey = override?.apiKey ?? this.#config.apiKey;
    try {
      const models = await fetchModels(baseUrl, apiKey, {
        timeoutMs: this.#config.requestTimeoutMs,
        signal,
      });
      if (baseUrl === this.#config.baseUrl) {
        this.#models = models;
        this.#modelsAt = new Date().toISOString();
        this.#modelsError = undefined;
      }
      return models;
    } catch (error) {
      if (baseUrl === this.#config.baseUrl) this.#modelsError = safeError(error).message;
      throw error;
    }
  }

  async refreshModels(override?: { baseUrl: string; apiKey: string }, signal?: AbortSignal): Promise<ModelSummary[]> {
    return this.listModels(signal, override);
  }

  async search(query: string, limit: number, signal?: AbortSignal): Promise<SearchResult> {
    this.#assertConfigured();
    const { searchViaMcp, searchViaModel } = await loadSearch();
    if (this.#config.searchMode === 'model') {
      return searchViaModel({
        baseUrl: this.#config.baseUrl,
        apiKey: this.#config.apiKey,
        model: this.#config.searchModel,
        query,
        limit,
        maxUses: this.#config.searchMaxUses,
        timeoutMs: this.#config.toolTimeoutMs,
        signal,
      });
    }
    return searchViaMcp({
      baseUrl: this.#config.baseUrl,
      apiKey: this.#config.apiKey,
      query,
      limit,
      timeoutMs: this.#config.toolTimeoutMs,
      signal,
    });
  }

  hubTools(): RawMcpTool[] {
    return this.#mcp.tools;
  }

  /** 休眠兼容模式下首次调用 MCP 工具时才连接 Hub；默认模式保持原有已连接语义。 */
  async ensureHub(signal?: AbortSignal): Promise<void> {
    if (!this.#hibernationMode) return;
    if (this.#disposed) throw new MagpieError('stopped');
    if (!this.#config.mcpEnabled) throw new MagpieError('mcp_unavailable', 'MCP 未开启');
    if (this.#client !== undefined) return;
    if (this.#mcpConnecting !== undefined) {
      await this.#mcpConnecting;
      return;
    }
    const connecting = this.refreshMcp(signal);
    this.#mcpConnecting = connecting;
    try {
      await connecting;
    } finally {
      if (this.#mcpConnecting === connecting) this.#mcpConnecting = undefined;
    }
  }

  async callHub(name: string, args: unknown, signal?: AbortSignal): Promise<{ text: string; isError: boolean }> {
    if (!this.#config.mcpEnabled) throw new MagpieError('mcp_unavailable', 'MCP 未开启');
    if (this.#client === undefined) throw new MagpieError('mcp_unavailable', 'MCP 尚未连接');
    return this.#client.callTool(name, args, signal);
  }

  async refreshMcp(signal?: AbortSignal): Promise<void> {
    if (this.#refreshingMcp) throw new MagpieError('busy');
    this.#refreshingMcp = true;
    try {
      if (!this.#config.mcpEnabled) {
        this.#client = undefined;
        this.#tools.clearHub();
        this.#mcp = { status: 'off', mode: null, hubToolCount: 0, registeredCount: 0, tools: [] };
        return;
      }
      this.#assertConfigured();
      this.#mcp = { ...this.#mcp, status: 'connecting', error: undefined, tools: [] };
      let client = new McpHubClient(
        this.#config.baseUrl,
        this.#config.apiKey,
        this.#config.requestTimeoutMs,
        this.#config.mcpAgent,
      );
      let tools = await client.listTools(signal);
      // 旧版 Magpie 不认识 agent 段时可能返回空列表；退回全应用地址再试一次。
      if (tools.length === 0 && this.#config.mcpAgent !== 'all' && this.#config.mcpAgent !== '') {
        const fallback = new McpHubClient(
          this.#config.baseUrl,
          this.#config.apiKey,
          this.#config.requestTimeoutMs,
          'all',
        );
        const fallbackTools = await fallback.listTools(signal);
        if (fallbackTools.length > 0) {
          client = fallback;
          tools = fallbackTools;
        }
      }
      this.#client = client;
      const applied = this.#tools.applyHub(tools);
      const mode = tools.length === 0 ? null : applied;
      const instructions = client.instructions;
      const hubOff = instructions !== undefined && /hub is off|MCP hub is off/iu.test(instructions);
      client.clearInstructions();
      this.#mcp = {
        status: 'ready',
        mode,
        hubToolCount: tools.length,
        registeredCount: this.#tools.registeredCount,
        tools,
        refreshedAt: new Date().toISOString(),
        ...(hubOff ? { hubOff: true } : {}),
      };
    } catch (error) {
      this.#client = undefined;
      this.#tools.clearHub();
      const message = safeError(error).message;
      this.#mcp = {
        status: 'error',
        mode: null,
        hubToolCount: 0,
        registeredCount: 0,
        tools: [],
        error: message,
      };
      this.#ctx.logger.warn('Magpie MCP 刷新失败', { code: safeError(error).code });
      throw error;
    } finally {
      this.#refreshingMcp = false;
    }
  }

  async testConnection(input: { baseUrl: string; apiKey: string }): Promise<{ ok: boolean; models: number; error?: string }> {
    try {
      const models = await fetchModels(input.baseUrl, input.apiKey, {
        timeoutMs: this.#config.requestTimeoutMs,
      });
      return { ok: true, models: models.length };
    } catch (error) {
      return { ok: false, models: 0, error: detailOf(error) };
    }
  }

  async probe(input: { baseUrl: string; apiKey: string; agent: string }): Promise<ProbeOutcome> {
    const client = new McpHubClient(input.baseUrl, input.apiKey, this.#config.requestTimeoutMs, input.agent);
    const first = await client.probe();
    if (first.ok && first.toolCount === 0 && input.agent !== 'all' && input.agent !== '') {
      const fallback = new McpHubClient(input.baseUrl, input.apiKey, this.#config.requestTimeoutMs, 'all');
      const second = await fallback.probe();
      if (second.ok && second.toolCount > 0) return second;
    }
    return first;
  }

  async save(body: Record<string, unknown>, signal: AbortSignal): Promise<PublicState> {
    const change = this.#saving.then(async () => {
      if (signal.aborted || this.#ctx.signal.aborted) throw new MagpieError('cancelled');
      if (body.revision !== this.#ensureRevision()) throw new MagpieError('config_conflict');
      const next = updateConfig(body.config, this.#config);
      await this.#ctx.config.save('config.json', next);
      const endpointChanged = next.baseUrl !== this.#config.baseUrl
        || next.apiKey !== this.#config.apiKey
        || next.requestTimeoutMs !== this.#config.requestTimeoutMs;
      const mcpChanged = endpointChanged
        || next.mcpEnabled !== this.#config.mcpEnabled
        || next.mcpAgent !== this.#config.mcpAgent;
      this.#userSaved = true;
      this.#config = next;
      this.#configValid = true;
      this.#revision = getCrypto().randomUUID();
      this.#linkedAt = 0;
      this.#tools.syncStatic(next);
      this.#presets.apply(next);
      if (endpointChanged) {
        this.#models = [];
        this.#modelsAt = undefined;
        this.#modelsError = undefined;
      }
      if (mcpChanged) {
        this.#client = undefined;
        this.#mcp = { status: 'off', mode: null, hubToolCount: 0, registeredCount: 0, tools: [] };
      }
    });
    this.#saving = change.catch(() => undefined);
    await change;
    if (this.#config.mcpEnabled && (this.#mcp.status === 'off' || this.#mcp.status === 'error')) {
      await this.refreshMcp(signal).catch(() => undefined);
    } else if (this.#models.length === 0) {
      void this.refreshModels().catch(() => undefined);
    }
    return this.state();
  }

  dispose(): void {
    this.#disposed = true;
    this.#client = undefined;
    this.#tools.dispose();
    void this.#presets.dispose();
  }

  #linkedModels(): { count: number; names: string[] } {
    // 休眠兼容模式不能访问 ctx.models（宿主会据此将插件钉为常驻）。
    if (this.#hibernationMode) return { count: 0, names: [] };
    if (Date.now() - this.#linkedAt < 30_000) return this.#linked;
    try {
      const base = this.#config.baseUrl.replace(/\/+$/u, '');
      const names: string[] = [];
      for (const choice of this.#ctx.models.list()) {
        try {
          const connection = this.#ctx.models.connection(choice.id);
          if (connection.base_url.replace(/\/+$/u, '') === base) names.push(choice.name || choice.model);
        } catch {
          // 单条配置无效不影响整体状态。
        }
      }
      const result = { count: names.length, names: names.slice(0, 20) };
      this.#linkedAt = Date.now();
      this.#linked = result;
      return result;
    } catch {
      this.#linkedAt = Date.now();
      this.#linked = { count: 0, names: [] };
      return this.#linked;
    }
  }

  #ensureRevision(): string {
    this.#revision ??= getCrypto().randomUUID();
    return this.#revision;
  }

  #configured(): boolean {
    return this.#configValid && isConfigured(this.#config);
  }

  #assertConfigured(): void {
    if (this.#disposed) throw new MagpieError('stopped');
    if (!this.#configured()) throw new MagpieError('not_configured');
  }

  #registerPages(): void {
    const ctx = this.#ctx;
    ctx.web.page(
      '/plugins/magpie/settings',
      this.#wrap(async (req, res) => {
        if (req.method !== 'GET') {
          res.statusCode = 405;
          res.end();
          return;
        }
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader(
          'Content-Security-Policy',
          "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'self'",
        );
        res.end(await loadPageHtml());
      }),
      { title: 'Magpie 网关', settings: true, navigation: true },
    );

    const configHandler = this.#wrap(async (req, res, { signal }) => {
      if (req.method === 'GET') {
        sendJson(res, this.state());
        return;
      }
      if (req.method !== 'POST') {
        res.statusCode = 405;
        res.end();
        return;
      }
      if (!req.headers['content-type']?.toLowerCase().startsWith('application/json')) {
        throw new MagpieError('invalid_input');
      }
      const body = record(await readJsonBody(req));
      sendJson(res, await this.save(body, signal));
    });
    ctx.web.page('/plugins/magpie/config', configHandler);
    if (!this.#hibernationMode) ctx.web.api('/plugins/magpie/config', configHandler);

    const actionHandler = this.#wrap(async (req, res, { signal }) => {
      if (req.method !== 'POST') {
        res.statusCode = 405;
        res.end();
        return;
      }
      if (!req.headers['content-type']?.toLowerCase().startsWith('application/json')) {
        throw new MagpieError('invalid_input');
      }
      const body = record(await readJsonBody(req));
      const action = typeof body.action === 'string' ? body.action : '';
      const baseUrl = typeof body.baseUrl === 'string' && body.baseUrl.trim() !== '' ? body.baseUrl.trim() : this.#config.baseUrl;
      const apiKey = typeof body.apiKey === 'string' && body.apiKey !== '' ? body.apiKey : this.#config.apiKey;
      const agent = typeof body.mcpAgent === 'string' && body.mcpAgent.trim() !== '' ? body.mcpAgent.trim() : this.#config.mcpAgent;
      if (action === 'test') {
        const outcome = await this.testConnection({ baseUrl, apiKey });
        sendJson(res, {
          ok: true,
          state: this.state(),
          outcome,
          ...(outcome.ok ? { message: `连接成功，读取到 ${outcome.models} 个模型。` } : {}),
        });
        return;
      }
      if (action === 'models') {
        const models = await this.refreshModels({ baseUrl, apiKey }, signal);
        sendJson(res, { ok: true, state: this.state(), message: `模型目录已刷新，共 ${models.length} 个。` });
        return;
      }
      if (action === 'probe') {
        const outcome = await this.probe({ baseUrl, apiKey, agent });
        sendJson(res, {
          ok: true,
          state: this.state(),
          outcome,
          ...(outcome.ok ? { message: `MCP Hub 可访问，列出 ${outcome.toolCount} 个工具。` } : {}),
        });
        return;
      }
      if (action === 'mcp') {
        await this.refreshMcp(signal);
        sendJson(res, {
          ok: true,
          state: this.state(),
          message: this.#config.mcpEnabled ? `MCP 已重新加载，共 ${this.#mcp.hubToolCount} 个工具。` : 'MCP 当前未开启。',
        });
        return;
      }
      throw new MagpieError('invalid_input');
    });
    if (!this.#hibernationMode) ctx.web.api('/plugins/magpie/action', actionHandler);
  }

  #wrap(handler: PluginHandler): PluginHandler {
    return async (req, res, context) => {
      res.setHeader('Cache-Control', 'no-store');
      try {
        await handler(req, res, context);
      } catch (error) {
        if (!res.headersSent) {
          const safe = safeError(error);
          res.statusCode = safe.code === 'config_conflict' ? 409 : 400;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ ok: false, error: safe }));
        } else if (!res.writableEnded) {
          res.end();
        }
      }
    };
  }
}