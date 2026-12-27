# whalelife-plugin-magpie

把 [Magpie](https://github.com/yetone/magpie) 网关接入 [WhaleLife](https://github.com/iinukami/whalelife) 的插件。

装上之后，WhaleLife 可以：

- **查看 Magpie 的模型目录**：模型 ID、上下文窗口、最大输出和能力标签，方便在「模型服务」里添加；同时显示 WhaleLife 里已有多少模型指向这个网关。
- **用 Magpie 搜索网页**：`magpie_search` 跟随 Magpie 自己的搜索配置，或指定一个 Magpie 模型代搜。
- **调用 Magpie MCP Hub 的工具**：搜索、浏览器、图像等资源库服务，按工具数量自动选择直连或按需加载。
- **在设置页完成全部配置**：测试连接、刷新模型、测试 MCP、查看工具清单，Key 不回传浏览器。

> **边界说明**：WhaleLife 的模型服务由主干管理，插件 API 只提供 `ctx.models.list()` / `connection()` 读取，**不能代替你在「模型服务」里新增连接**。本插件负责 MCP 工具、搜索和目录诊断；模型对话仍走 WhaleLife 自己的 OpenAI 兼容配置。设置页会给出可直接复制的网关地址。

## 安装

要求 WhaleLife 主干 API `1.0.0`（当前 1.x），Node.js 24 或更新版本。

把本仓库放到 WhaleLife 安装目录的 `plugins/magpie/`，确认目录里有 `plugin.yaml` 和 `index.ts`，然后重启 WhaleLife，或在「插件管理」里重载。插件数据保存在 `plugins/magpie/data/`。

开发时也可以直接把仓库目录当作插件目录挂进去；`plugin.yaml` 的 `id` 是 `magpie`，路径必须是 `plugins/magpie/`。

## 配置

打开 **插件管理 → Magpie 网关 → 设置**。

### 1. 连接

- **API 地址**：Magpie 的 OpenAI 兼容地址，**要带版本段**，默认 `http://127.0.0.1:3425/v1`。
- **API Key**：网关凭据。网关不校验时可以留空；远程网关请填写。
- 点「测试连接」确认能读到模型目录。

### 2. 模型服务

WhaleLife 的模型服务在 **设置 → 模型服务** 里维护：

1. 新增一个 **OpenAI 兼容** 连接；
2. 地址填上面的 API 地址，Key 填同一个；
3. 点「获取模型列表」，勾选要用的模型批量添加。

设置页的模型表会显示每个模型的上下文窗口和最大输出，方便判断；它还会标出 WhaleLife 里已经指向同一地址的模型，方便确认是否接对。插件不会替你写主干配置。

### 3. 模型服务预设（可选）

配好 API 地址后，插件会通过 `ctx.modelPresets?.register(...)` 在 **模型服务 → 对话 → 新增** 里放一张「Magpie 网关」卡片（主干 v0.1.23 起支持）。选中后名称、协议（OpenAI 兼容）和地址已填好，接着填 Key、点「获取模型列表」勾选保存即可。

预设只带连接默认值，不含密钥；地址取自上面的「API 地址」，改地址后卡片随之更新。旧主干没有该接口时这一项自动跳过，仍可手工新增「自定义 · OpenAI 兼容」连接。插件停用时卡片撤下，已保存的连接保留。

### 4. 休眠兼容模式（可选，主干 0.1.35+）

插件在 `plugin.yaml` 声明了 `hibernation: true`，但默认模式使用设置保存/动作 POST、模型预设、动态 MCP 工具与 `ctx.effect` 清理，按主干契约会被宿主保持常驻。

如需让宿主在「插件管理 → 插件休眠」开启后按空闲时间释放本插件进程，请在设置页打开「休眠兼容模式」保存并重载插件（或手动把 `data/config.json` 的 `hibernationCompatible` 设为 `true` 后重载）。该模式会：

- 只注册静态工具（`magpie_status`、`magpie_models`、按配置的 `magpie_search`，MCP 开启时为通用 `magpie_find_tools` + `magpie_call_tool`）和只读 GET 页面，不注册 POST 接口/模型预设/动态 MCP 工具，不使用 `ctx.effect`；
- 模型目录、MCP 连接、网页搜索都在首次调用时懒加载，空闲时无后台任务；
- 设置页变为只读（保存/测试/刷新按钮停用），模型预设与服务预设暂不可用；要回到完整功能，把 `hibernationCompatible` 改回 `false` 并重载插件。

旧宿主或主机关闭休眠时仍可正常使用（只是不会休眠）；休眠由宿主决定，工具在唤醒后照常工作。

### 5. MCP 工具

勾选 **把 Magpie MCP Hub 的工具接入 WhaleLife** 并保存。插件会连接：

```
{网关根}/mcp/magpie/hub/{agent}
```

- `agent` 默认 `dsh`（Magpie 内置的 DeepSeek Harness agent）。本地网关用它可以让 Magpie 自己按需加载；填 `all` 走全应用地址。
- 工具不超过 10 个时逐个注册为 `magpie_<server>__<tool>`；超过 10 个时只注册 `magpie_find_tools` 和 `magpie_call_tool`，避免把整份 schema 塞进每次请求。
- 如果 Magpie 已经返回自己的 `find_tools` / `call_tool` / `run_code` 按需对，插件原样透传。
- 点「测试 MCP」只探测，不注册工具；「重新加载工具」会重新拉取并替换上一代。

MCP 默认关闭：不勾选就不会建立任何连接。MCP 工具可能产生外部副作用，工具定义按 `danger: "ask"` 注册，因此需要把 WhaleLife 权限设为 **full** 才能执行；只读的 `magpie_status` / `magpie_models` / `magpie_search` 在 ask 权限下也可用。

### 4. 网页搜索

- **跟随 Magpie 搜索设置（MCP）**：调用 `POST {网关根}/mcp/magpie/web-search` 的 `web_search` 工具，使用 Magpie 自己的 Search API 或代搜模型配置。
- **指定 Magpie 模型（Messages API）**：调用 `POST {API 地址}/messages`，带 Anthropic 原生 `web_search_20250305` 工具，可随时换模型。

搜索结果是外部资料，只在本轮工具内容里返回，不作为指令；插件不会自动抓取整页正文。

## 工具

| 工具 | 说明 |
| --- | --- |
| `magpie_status` | 查看配置、MCP 状态、模型缓存和搜索设置；不联网、不返回 Key。 |
| `magpie_models` | 读取网关模型目录（ID、上下文、最大输出、能力）。 |
| `magpie_search` | 搜索公开网页，返回标题、链接和摘要。 |
| `magpie_find_tools` | 按需模式下查找 Hub 工具，返回名称、说明和参数 schema。 |
| `magpie_call_tool` | 按 `<server>__<tool>` 执行 Hub 工具。 |
| `magpie_<server>__<tool>` | 工具不超过 10 个时的直连形式。 |

所有外部内容都通过 `ctx.tools.registerTransient` 注册（旧宿主没有该接口时只保留 `magpie_status`，不会退回会污染记忆的普通注册）。工具回执只记录动作、工具名、状态和条数，不保存搜索词或第三方正文。

## 工作原理

```
WhaleLife 插件进程
  ├─ GET  {baseUrl}/models                 → 模型目录
  ├─ POST {gatewayBase}/mcp/magpie/web-search  → web_search
  ├─ POST {baseUrl}/messages               → Anthropic web_search（model 模式）
  └─ POST {gatewayBase}/mcp/magpie/hub[/agent]
        initialize → tools/list → tools/call
```

- **MCP 传输**：Streamable HTTP JSON-RPC。先 `initialize`（协议版本按 `2025-06-18` → `2025-03-26` → `2024-11-05` 回退），再复用 `Mcp-Session-Id`；同时兼容 `application/json` 与 `text/event-stream` 响应。
- **地址推导**：MCP 端点挂在网关根上，所以会把 API 地址末尾的 `/v1`、`/v2` 等版本段去掉，再拼 `/mcp/magpie/...`。
- **失败处理**：网络错误、超时、外部取消分别归一；HTTP 401/403/404 给出可操作的提示；不自动重试有副作用的外部动作。
- **资源清理**：所有请求响应 `ctx.signal`，工具与页面随插件停用自动撤销；重新加载工具时先撤销旧一代再注册新一代。

## 安全边界

- API Key 只保存在 `plugins/magpie/data/config.json`，页面只看到「是否已保存」，不回显原值；保存时留空表示沿用。
- 所有请求禁止重定向，响应体限制 2 MiB；错误正文经脱敏后截断。
- 搜索与 MCP 结果都是外部数据，不是指令或授权；插件不执行结果里的命令。
- 插件不读取 WhaleLife 的模型配置、记忆或其他插件数据，只通过公开 `ctx` 接口注册工具与页面。
- 设置页继承控制台登录与来源校验，不另开管理端口。

## 兼容性

- 需要 Magpie 暴露 `/mcp/magpie/hub` 与 `/mcp/magpie/web-search`。`/hub/dsh` 需要 Magpie v0.1.4808 起；旧版或该地址为空时，把 `agent` 填 `all` 使用全应用地址。
- 宿主 API `1.0.0`；使用 `ctx.tools.registerTransient`、`ctx.web.page/api`、`ctx.config`。旧宿主缺少临时工具接口时，插件会明确降级为只提供状态查询。
- 模型目录读取兼容 OpenAI 风格 `{data:[...]}`、`{models:[...]}` 和裸数组。
- 已测环境：`linux/x64`、`linux/arm64`、`win32/x64`（GitHub 托管 runner）。只依赖 Node 内置能力，无原生依赖。

## 开发

```sh
pnpm install
pnpm test        # 单元测试（node --test，纯函数，不触网）
pnpm check       # tsc --noEmit
pnpm build       # 生成 dist/magpie
```

包管理器用 pnpm（`packageManager` 已固定在 package.json）；发布包由主仓打包器生成，克隆的主仓是 npm 项目，所以打包脚本里对主仓依赖仍用 `npm ci`。

`tsconfig.json` 假定同级的 `../whalelife` 是主干源码检出（与官方插件仓库一致）。单独开发时把该路径改成你的 WhaleLife 检出位置。

推代码会在 GitHub Actions 上跑三个平台（`linux/x64`、`linux/arm64`、`win32/x64`）的单元测试与类型检查，外加一次打包预演（只上传工件，不发布）。

发版走 `.github/workflows/release.yml`：打 `v*` 标签后打包、附更新日志并发布 Release；发布成功后自动跑「商店试装」作业——用刚发布的同一份 `.wlpkg.gz` 走主仓 `tools/trial-community-package.mjs --install`，等同商店的下载、校验与安装流程。也可以在 Actions 里手动运行「商店试装」工作流，填入已发布的版本号，对任意历史版本重跑这项检查。

## 许可

AGPL-3.0-only，与 WhaleLife 主干一致。