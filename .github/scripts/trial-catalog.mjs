#!/usr/bin/env node
/*! Copyright (c) 2026 WhaleLife contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 * Additional terms under AGPLv3 Section 7: see LICENSE-ADDITIONAL.
 */
// 生成商店试装用的草稿目录：只含本插件一条记录，平台与架构按当前 runner 推断。
// 附件信息直接读刚发布的 Release，避免手抄字节数与摘要。
//   GH_TOKEN=... GITHUB_REPOSITORY=owner/repo \
//     node trial-catalog.mjs --version 0.0.1 --host-version 0.1.20 --out trial-catalog.json
import { readFileSync, writeFileSync } from "node:fs";

function flag(name) {
  const at = process.argv.indexOf(name);
  const value = at >= 0 ? process.argv[at + 1] : undefined;
  if (typeof value !== "string" || value === "" || value.startsWith("--")) throw Error(`缺少参数 ${name}`);
  return value;
}

const version = flag("--version");
const hostVersion = flag("--host-version");
const out = flag("--out");
const repository = process.env.GITHUB_REPOSITORY ?? "";
const token = process.env.GH_TOKEN ?? "";
if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u.test(repository)) throw Error("GITHUB_REPOSITORY 缺失或格式不对");
const [owner, repo] = repository.split("/");
if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u.test(hostVersion)) throw Error("--host-version 不合法");

// --release-json 指向一份 gh api 保存的 Release 响应，便于离线自检；不带时走 GitHub API。
const releaseFile = process.argv.includes("--release-json")
  ? process.argv[process.argv.indexOf("--release-json") + 1]
  : undefined;
let release;
if (releaseFile !== undefined) {
  release = JSON.parse(readFileSync(releaseFile, "utf8"));
} else {
  const response = await fetch(`https://api.github.com/repos/${repository}/releases/tags/v${version}`, {
    headers: {
      accept: "application/vnd.github+json",
      "user-agent": "whalelife-plugin-magpie-trial-catalog",
      ...(token === "" ? {} : { authorization: `Bearer ${token}` }),
    },
  });
  if (!response.ok) throw Error(`读取 Release v${version} 失败：HTTP ${response.status}`);
  release = await response.json();
}
const assets = (release.assets ?? []).filter((asset) => /\.wlpkg\.gz$/u.test(asset.name));
if (assets.length !== 1) throw Error(`Release v${version} 的 .wlpkg.gz 附件必须正好一个，实际 ${assets.length}`);
const asset = assets[0];
const digest = typeof asset.digest === "string" && asset.digest.startsWith("sha256:") ? asset.digest.slice(7) : "";
if (!/^[0-9a-f]{64}$/u.test(digest)) throw Error("附件缺少可用的 sha256 digest");
const assetUrl = `https://github.com/${repository}/releases/download/v${version}/${asset.name}`;

const entry = {
  id: "magpie",
  name: "Magpie 网关",
  version,
  author: owner,
  description: "接入 Magpie 网关：模型目录与连通诊断、网页搜索，并把 Magpie MCP Hub 的工具接入 WhaleLife。",
  repository: `https://github.com/${repository}`,
  installation: `https://github.com/${repository}/blob/v${version}/README.md`,
  feedback: `https://github.com/${repository}/issues`,
  dependencies: [],
  collected: new Date().toISOString().slice(0, 10),
  stars: 0,
  verifiedReleases: [
    {
      version,
      hostRange: hostVersion,
      platform: process.platform,
      arch: process.arch,
      assetUrl,
      sizeBytes: asset.size,
      sha256: digest,
      dependencies: {},
    },
  ],
};

writeFileSync(out, `${JSON.stringify({ official: [], community: [entry] }, null, 2)}\n`);
console.log(`草稿目录 ${out}：${entry.id} ${version}，${process.platform}/${process.arch}，宿主 ${hostVersion}，${asset.size} 字节`);
