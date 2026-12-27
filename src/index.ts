/*! Copyright (c) 2026 WhaleLife contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 * Additional terms under AGPLv3 Section 7: see LICENSE-ADDITIONAL.
 */
import type { Context } from 'whalelife';
import { defaults, parseConfig } from './config.ts';
import { MagpieRuntime } from './runtime.ts';

export async function apply(ctx: Context): Promise<void> {
  let config = { ...defaults };
  let configValid = true;
  try {
    config = parseConfig(await ctx.config.read('config.json'));
  } catch {
    configValid = false;
  }
  if (ctx.signal.aborted) return;
  const runtime = new MagpieRuntime(ctx, config, configValid, config.hibernationCompatible);
  if (config.hibernationCompatible) {
    // 休眠兼容模式不能使用 ctx.effect（宿主会因此将插件钉为常驻）；改由公开的 signal 负责释放。
    ctx.signal.addEventListener('abort', () => runtime.dispose(), { once: true });
  } else {
    ctx.effect(() => () => runtime.dispose());
  }
  runtime.start();
}
