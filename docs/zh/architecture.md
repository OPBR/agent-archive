---
title: 架构
description: Agent Archive 的组件、数据流与本地优先安全模型。
---

# 架构

Agent Archive 是一个 Tauri 2 应用：前端使用 React，后端是一层轻量 Rust。
桌面应用和独立 CLI 共用同一套 TypeScript 解析器、搜索与导出代码。

## 组件

```text
┌──────────────────────────── Browser / WebView ────────────────────────────┐
│  React 19 UI (src/App.tsx)                                                │
│    timeline · search · conversation · export · theme · i18n               │
│                                                                           │
│  TypeScript core (src/lib)                                                │
│    types.ts        Session / Message contract, shared helpers             │
│    parsers/        claude · codex · cursor · antigravity · generic        │
│    search.ts       in-memory ranked full-text search                      │
│    export.ts       Markdown export + index                                │
│    markdown.ts     sanitized Markdown rendering + highlighting            │
└───────────────┬───────────────────────────────────────────────┬───────────┘
                │ Tauri invoke (desktop)                        │ Node APIs
                ▼                                               ▼
┌──────────────────────────── Rust backend ────────────┐  ┌───────────────┐
│ src-tauri/src/main.rs                                │  │ CLI (cli/)     │
│   list_log_files   walk allow-listed source trees    │  │ discover.ts    │
│   read_log_file    read one .jsonl, 50 MB cap        │  │ scan/search/   │
│   index_sessions   upsert into SQLite                │  │ export         │
│   search_index     FTS5 query with safe quoting      │  └───────────────┘
│   write_export     write Markdown into chosen folder │
└───────────────────────────┬──────────────────────────┘
                            ▼
                 app_data_dir()/agent-archive.db
                 sessions + sessions_fts (FTS5 unicode61)
```

## 数据流（桌面端）

1. 启动时，UI 调用 `list_log_files` 枚举已知智能体目录下的 JSONL 记录、
   Gemini 聊天文件、DeepSeek Harness 代际文件和只读 SQLite 会话。
2. 对每个文件，UI 调用 `read_log_file`（白名单、只读、50 MB 上限），并用
   对应的 TypeScript 解析器解析。
3. 解析出的会话会立即渲染，并通过 `index_sessions` upsert 到本地 SQLite
   FTS5 缓存。
4. `search_index` 为大型归档提供快速路径；UI 也可以回退到 CLI 使用的内存
   搜索。
5. 导出由 TypeScript 生成，再由 `write_export` 写入用户选择的目录。

CLI 完全绕过 Tauri：`discoverSessions()` 使用 Node API 遍历 `$HOME` 下基于
文件的来源目录，直接解析、搜索并写出 Markdown。需要 SQLite 或 Zstandard
解码的智能体仅在桌面应用中支持。

## 契约

- `src/lib/types.ts` 中的 `AgentSession` 和 `AgentMessage` 是解析器、UI、
  搜索、导出与 FTS 行结构之间的边界。
- `ParseResult` 包含 `session | null`、警告和被跳过的行数。任何解析器都不
  允许在输入格式错误时抛出异常。
- 时间戳在可解析时是 ISO-8601 字符串；无法解析的值会按原样保留，而不是凭空
  编造。

## 安全模型

- **文件访问白名单。** `read_log_file` 会先词法解析 `.` 和 `..`，拒绝白名单
  智能体目录之外的路径。允许的格式包括 JSONL 记录、Gemini
  `session-*.json[l]` 聊天文件、DeepSeek Harness `.jsonl[.zstd]` 代际文件，
  以及只读的 OpenCode/Copilot SQLite 数据库。
- **导出路径无穿越。** `write_export` 拒绝包含 `/`、`\` 或 `..` 的文件名。
- **Markdown 经过清理。** 渲染前运行 DOMPurify；日志中的原始 HTML 不被
  信任。
- **默认没有对外网络。** v0.1.0 没有 HTTP 客户端。从 v0.1.1 起，只有当用户
  主动检查更新时，Tauri updater 插件才发出一次明确的 HTTPS 请求；它不是
  通用网络客户端。v0.1.1 从 GitHub Releases 读取 `latest.json`。之后的构建
  优先尝试 `dl.opbr.xyz` 的 Cloudflare 镜像，并保留 GitHub 作为后备；Tauri
  仅在非 2XX 响应时回退，网络超时不会触发回退。两种请求都不包含会话数据。
- **签名更新。** 安装前使用 Tauri 公钥校验更新包。
- **CSP。** WebView 使用 `default-src 'self'`，并允许内联样式以支持主题
  变量。主题初始化是来自同源的外部脚本。

## 存储

SQLite 数据库位于 Tauri 应用数据目录，文件名为 `agent-archive.db`。表：

- `sessions(id, agent, title, project, cwd, started_at, updated_at,
  file_path, text)`
- `sessions_fts` — 基于 `id`、`title`、`text` 的 FTS5，使用 `unicode61`
- `idx_sessions_updated` — 用于最近查询的索引

缓存只包含用户自己的会话文本。删除该文件是安全的；下次扫描会重建。

## 扩展点

- **新智能体：** 添加一个 `AgentId`、`AGENTS` 中的条目、
  `src/lib/parsers/` 中的解析器、`discover.ts` 中的 `SourceDef`，以及
  `main.rs` 中的源根目录（`source_roots` 与过滤规则）。
- **新命令：** 添加 `#[tauri::command]`，在 `generate_handler!` 中注册，并在
  前端通过带类型的包装器暴露。
- **搜索改动：** 保持 FTS 查询构造参数化，并给用户输入加引号，使输入无法
  改变查询语法。

## 架构决策

重要决策以 ADR 形式记录在 `docs/DECISIONS/` 下。从 `0000-template.md` 开始。
值得写 ADR 的决策包括：更改解析器位置、增加任何网络能力、更改许可证，或
引入付费功能。
