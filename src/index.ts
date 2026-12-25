/*! Copyright (c) 2026 WhaleLife contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 * Additional terms under AGPLv3 Section 7: see LICENSE-ADDITIONAL.
 */
import type { Context } from 'whalelife';
import { defaults, parseConfig } from './config.ts';
import { MagpieRuntime } from './runtime.ts';

export async function apply(ctx: Context): Promise<void> {
  const runtime = new MagpieRuntime(ctx, { ...defaults }, true);
  ctx.effect(() => () => runtime.dispose());
  runtime.registerSync();

  let config = { ...defaults };
  let configValid = true;
  try {
    config = parseConfig(await ctx.config.read('config.json'));
  } catch {
    configValid = false;
  }
  if (ctx.signal.aborted) return;
  runtime.applyLoadedConfig(config, configValid);
}