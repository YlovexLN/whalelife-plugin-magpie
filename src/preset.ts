/*! Copyright (c) 2026 WhaleLife contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { isConfigured } from './config.ts';
import type { MagpieConfig } from './types.ts';

/** 主干「模型服务预设」契约：只放连接默认值，不放凭据。 */
export interface PresetInput {
  id: string;
  label: string;
  types: readonly string[];
  protocol: string;
  baseUrl: string;
  mark?: string;
  note?: string;
}

export const PRESET_ID = 'gateway';
export const PRESET_LABEL = 'Magpie 网关';

/** 预设说明的上限来自主干契约（240 个 UTF-16 码元）。 */
const MAX_NOTE = 240;
const MAX_LABEL = 80;

function trimNote(text: string): string {
  if (text.length <= MAX_NOTE) return text;
  return `${text.slice(0, MAX_NOTE - 1)}…`;
}

/**
 * 由当前配置构造模型服务预设；地址无效时不注册。
 * 只读 config.baseUrl，绝不读取或回传 apiKey。
 */
export function buildPreset(config: MagpieConfig): PresetInput | undefined {
  if (!isConfigured(config)) return undefined;
  const baseUrl = config.baseUrl;
  if (baseUrl === '') return undefined;
  return {
    id: PRESET_ID,
    label: PRESET_LABEL.slice(0, MAX_LABEL),
    types: ['chat'],
    protocol: 'openai-compatible',
    baseUrl,
    mark: 'M',
    note: trimNote('由 Magpie 插件提供：地址取自插件设置里的 API 地址。请填写网关 Key，再获取模型列表并勾选添加。'),
  };
}

/** 旧宿主没有 modelPresets 时保持静默跳过。 */
export interface PresetHost {
  register(preset: PresetInput): () => void | Promise<void>;
}

export interface PresetRegistryHost {
  readonly modelPresets?: PresetHost;
}

/** 预设注册器：按配置变化先撤销再注册，dispose 时撤销。 */
export class PresetRegistry {
  readonly #host: PresetRegistryHost;
  #dispose: (() => void | Promise<void>) | undefined;
  #current: string | undefined;
  #closed = false;

  constructor(host: PresetRegistryHost) {
    this.#host = host;
  }

  get available(): boolean {
    return typeof this.#host.modelPresets?.register === 'function';
  }

  get registeredBaseUrl(): string | undefined {
    return this.#current;
  }

  /** 同步应用最新配置：地址没变就什么都不做。 */
  apply(config: MagpieConfig): void {
    if (this.#closed || !this.available) return;
    const next = buildPreset(config);
    if (next === undefined) {
      void this.clear();
      return;
    }
    if (this.#current === next.baseUrl && this.#dispose !== undefined) return;
    void this.clear();
    try {
      const dispose = this.#host.modelPresets?.register(next);
      this.#dispose = dispose;
      this.#current = next.baseUrl;
    } catch {
      // 注册失败（字段无效等）不应拖垮插件其余功能。
      this.#dispose = undefined;
      this.#current = undefined;
    }
  }

  async clear(): Promise<void> {
    const dispose = this.#dispose;
    this.#dispose = undefined;
    this.#current = undefined;
    if (dispose === undefined) return;
    try {
      await dispose();
    } catch {
      // 撤销失败不影响后续注册。
    }
  }

  async dispose(): Promise<void> {
    this.#closed = true;
    await this.clear();
  }
}
