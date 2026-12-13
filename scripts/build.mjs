/*! Copyright (c) 2026 WhaleLife contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('../', import.meta.url)));
const dist = join(root, 'dist');
const out = join(dist, 'magpie');
mkdirSync(dist, { recursive: true });
if (lstatSync(dist).isSymbolicLink() || resolve(realpathSync(dist)) !== dist) throw Error('Unsafe build root');
if (existsSync(out)) {
  if (dirname(resolve(out)) !== dist || lstatSync(out).isSymbolicLink() || resolve(realpathSync(out)) !== out || existsSync(join(out, 'data'))) {
    throw Error('Refusing to replace unsafe output or user data');
  }
  rmSync(out, { recursive: true });
}
mkdirSync(out);
for (const file of ['src', 'index.ts', 'plugin.yaml', 'package.json', 'README.md', 'LICENSE']) {
  if (existsSync(join(root, file))) cpSync(join(root, file), join(out, file), { recursive: true });
}
const files = {};
function visit(directory) {
  for (const item of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, item.name);
    if (item.isSymbolicLink()) throw Error('Build contains a symbolic link');
    if (item.isDirectory()) visit(path);
    else files[relative(out, path).replaceAll('\\', '/')] = createHash('sha256').update(readFileSync(path)).digest('hex');
  }
}
visit(out);
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
writeFileSync(join(out, 'BUILD.json'), `${JSON.stringify({ version: pkg.version, node: process.version, platform: process.platform, arch: process.arch, files }, null, 2)}\n`);
console.log(`Built ${Object.keys(files).length} files in dist/magpie`);
