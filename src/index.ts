/*! Copyright (c) 2026 WhaleLife contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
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
  const runtime = new MagpieRuntime(ctx, config, configValid);
  ctx.effect(() => () => runtime.dispose());
  runtime.start();
}
