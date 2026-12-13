/*! Copyright (c) 2026 WhaleLife contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { MagpieError } from './errors.ts';
import { joinApi, requestJson } from './http.ts';
import type { ModelSummary } from './types.ts';

const MAX_MODELS = 500;

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function positiveNumber(...values: unknown[]): number | null {
  for (const value of values) {
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) return Math.round(value);
    if (typeof value === 'string' && /^\d+$/u.test(value.trim())) {
      const parsed = Number(value.trim());
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }
  return null;
}

function capabilitiesOf(entry: Record<string, unknown>): string[] {
  const found = new Set<string>();
  const declared = record(entry.capabilities);
  if (declared !== undefined) {
    for (const [key, value] of Object.entries(declared)) {
      if (value === true) found.add(key);
    }
  }
  for (const key of ['supports_vision', 'supports_tools', 'supports_reasoning', 'reasoning'] as const) {
    if (entry[key] === true) found.add(key === 'supports_vision' ? 'vision' : key === 'supports_tools' ? 'tools' : 'reasoning');
  }
  const architecture = record(entry.architecture);
  const modalities = [
    ...(Array.isArray(entry.input_modalities) ? entry.input_modalities : []),
    ...(architecture !== undefined && Array.isArray(architecture.input_modalities) ? architecture.input_modalities : []),
  ];
  for (const item of modalities) {
    if (typeof item === 'string' && item !== '') found.add(`input:${item}`);
  }
  return [...found].sort();
}

export function parseModelCatalog(payload: unknown): ModelSummary[] {
  const root = record(payload);
  const list = Array.isArray(payload)
    ? payload
    : root !== undefined && Array.isArray(root.data)
      ? root.data
      : root !== undefined && Array.isArray(root.models)
        ? root.models
        : [];
  const models: ModelSummary[] = [];
  const seen = new Set<string>();
  for (const raw of list) {
    const entry = record(raw);
    if (entry === undefined) continue;
    const id = typeof entry.id === 'string' ? entry.id.trim() : '';
    if (id === '' || seen.has(id)) continue;
    seen.add(id);
    const limits = record(entry.limits);
    const topProvider = record(entry.top_provider);
    const name = typeof entry.name === 'string' && entry.name.trim() !== ''
      ? entry.name.trim()
      : typeof entry.display_name === 'string' && entry.display_name.trim() !== ''
        ? entry.display_name.trim()
        : id;
    models.push({
      id,
      name,
      contextWindow: positiveNumber(
        entry.context_window,
        entry.context_length,
        entry.max_context_length,
        entry.max_input_tokens,
        limits?.context_window,
        topProvider?.context_length,
      ),
      maxOutputTokens: positiveNumber(entry.max_output_tokens, entry.max_completion_tokens, limits?.max_output_tokens),
      capabilities: capabilitiesOf(entry),
      ...(typeof entry.owned_by === 'string' && entry.owned_by !== '' ? { ownedBy: entry.owned_by } : {}),
    });
    if (models.length >= MAX_MODELS) break;
  }
  models.sort((a, b) => a.id.localeCompare(b.id));
  return models;
}

export async function fetchModels(
  baseUrl: string,
  apiKey: string,
  options: { timeoutMs: number; signal?: AbortSignal },
): Promise<ModelSummary[]> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (apiKey !== '') headers.authorization = `Bearer ${apiKey}`;
  const payload = await requestJson(joinApi(baseUrl, 'models'), { method: 'GET', headers }, options);
  const models = parseModelCatalog(payload);
  if (models.length === 0) throw new MagpieError('models_unavailable', '网关返回的模型目录为空');
  return models;
}
