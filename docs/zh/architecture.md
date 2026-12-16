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
│    types.ts        Session / Message / summary contract                   │
│    parsers/        claude · codex · cursor · antigravity · generic …      │
│    cache.ts        parser version, reconcile, searchable text             │
│    backend.ts      typed wrappers around Tauri commands                   │
│    parsePool.ts    worker pool with synchronous fallback                  │
│    search.ts       in-memory ranked search (CLI)                          │
│    export.ts       Markdown export + unique batch names + index           │
│    markdown.ts     sanitized Markdown rendering + highlighting            │
│    updater.ts      update manifest check / install / relaunch             │
│    updateFlow.ts   pure update hint + dialog state machine                │
│    tray.ts / window.ts  tray locale + platform detection                  │
│  Components (src/components)                                              │
│    TitleBar.tsx    custom Windows title bar (frameless window)            │
└───────────────┬───────────────────────────────────────────────┬───────────┘
                │ Tauri invoke (desktop)                        │ Node APIs
                ▼                                               ▼
┌──────────────────────────── Rust backend ────────────┐  ┌───────────────┐
│ src-tauri/src/main.rs                                │  │ CLI (cli/)     │
│   list_log_files      walk allow-listed sources      │  │ discover.ts    │
│   read_log_file       read one source, 50 MB cap     │  │ scan/search/   │
│   load_cache_snapshot summaries + source state       │  │ export         │
│   cache_sessions      batched writes in a transaction│  └───────────────┘
│   prune_cache         drop vanished sources          │
│   search_messages     message-level FTS5 + snippets  │
│   write_export        write Markdown into chosen folder│
│   set_tray_locale     update tray menu labels         │
│   tray / single-instance / close-to-tray lifecycle    │
└───────────────────────────┬──────────────────────────┘
                            ▼
                 app_data_dir()/agent-archive.db
       source_state · session_cache · messages + messages_fts
```

## 数据流（桌面端）

1. 启动时，UI 并行调用 `list_log_files` 和 `load_cache_snapshot`。缓存的
   摘要立即渲染侧栏；完整文件列表用于判断哪些来源发生了变化。
2. 当来源的变更戳和 `PARSER_VERSION` 与 `source_state` 一致时视为新鲜。
   文件变更戳为 `mtime_ms:size`；OpenCode 使用 `time_updated`，Copilot 使用
   `updated_at`，因此写入任意会话不会让所有伪来源失效。
3. 只读取变脏的来源：`read_log_file`（白名单、只读、50 MB 上限）后交给
   worker 池在主线程之外解析，不可用时同步回退。
4. 结果分批写入 SQLite（`cache_sessions`）并合并到侧栏摘要；文件列表成功
   返回后，用 `prune_cache` 删除已消失的来源。
5. 选中会话时才按需加载完整消息（LRU 保留 8 个会话）；缓存保存摘要和可搜索
   文本，不持久化完整解析 JSON 或图片数据。显示加载使用 `media: 'embedded'`
   解析；扫描、CLI 和导出使用 `media: 'none'`，因此图片数据不会进入摘要、
   搜索行或磁盘缓存。
6. 搜索调用 `search_messages`，查询消息级 FTS5 并返回安全片段。CLI 仍使用
   内存搜索。
7. 导出由 TypeScript 生成，再由 `write_export` 写入用户选择的目录。批量导出会
   预先计算唯一文件名（大小写不敏感地加数字后缀），保证 `index.md` 链接与
   实际写出的文件一致，然后以受控并发写入 `index.md` 和会话文件；浏览器演示
   无法扫描本地文件，只显示空状态。
8. 桌面端启动时会静默请求一次更新清单 `latest.json`，手动检查或安装时也会再次
   请求；侧栏提示和弹窗由 `src/lib/updateFlow.ts` 中的纯状态 reducer 驱动。
9. 关闭主窗口时，如果托盘创建成功则隐藏到托盘；再次启动由单实例插件聚焦已有
   窗口。Windows 上窗口无边框（`tauri.windows.conf.json`）并渲染 `TitleBar`；
   macOS 和 Linux 保留原生窗口装饰。

CLI 完全绕过 Tauri：`discoverSessions()` 使用 Node API 遍历 `$HOME` 下基于
文件的来源目录，直接解析、搜索并写出 Markdown。需要 SQLite 或 Zstandard
解码的智能体仅在桌面应用中支持。

## 搜索语义

桌面索引使用 FTS5 和 `unicode61 remove_diacritics 2`。查询词会被加引号、
转义并做前缀匹配，再用 OR 连接；`bm25` 负责排序，并稍微偏向用户消息。
分词不做任意子串匹配：`auth` 能命中 `authentication`，但不保证命中 `oauth`
内部。索引前会在相邻 CJK 字符之间以及 camelCase/缩写边界插入 U+200B
（`我的会话` → 每字一个 token，`openCode` → `open` + `Code`），因此一两个
汉字和标识符前缀都能命中，无需 trigram 索引。片段会删除这些分隔符。可搜索
文本合并正文、思考、工具名和工具输入，去掉控制字符，正文上限 16,000 字符、
工具文本上限 4,000；标题以 `message_index = -1` 的合成行入索引。片段在 Rust
中生成：先转义 HTML，再把哨兵替换为 `<mark>`。

## 变更戳与版本号

- 文件来源：`f:<mtime_ms>:<size>`。
- OpenCode：来自 SQLite 元数据的 `v:<time_updated>`。
- Copilot：来自 `session-store.db` 的 `v:<updated_at>`。
- `witness`（源数据库的 `mtime:size`）仅用于诊断，不参与常规失效。
- Rust `DB_SCHEMA_VERSION`（存入 `PRAGMA user_version`）变化会丢弃并重建
  可丢弃缓存。
- TypeScript `PARSER_VERSION` 变化会把所有来源标记为过期并在后台重建，
  期间旧摘要仍然可见。

## 契约

- `src/lib/types.ts` 中的 `AgentSession` 和 `AgentMessage` 是解析器、UI、
  搜索、导出与 FTS 行结构之间的边界。`AgentMessage` 可以携带 `images`
  附件；`ParseOptions.media` 默认为 `'none'`，只有显示加载请求 `'embedded'`。
  两种模式产生完全相同的消息 ID、顺序和数量，图片数据不会进入摘要、可搜索
  文本和导出。
- 缓存快照 JSON 与前端 `SessionSummary` 结构一致：Rust 把 `session_id` 列
  序列化为 `id`（有 Rust 测试覆盖）。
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
  信任。Markdown 图片语法会渲染为惰性的替代文本占位，`img`/`image`/`picture`
  标签会被移除。
- **图片被动且受预算限制。** `src/lib/parsers/media.ts` 只接受内嵌的 base64
  PNG/JPEG/GIF/WebP 数据并校验文件头，单图 4 MiB、单消息 8 张、单次会话解析
  16 MiB。远程链接、本地路径、SVG、非法数据和超预算图片都会变为不保留 URL、
  路径或数据的占位。只有通过校验的内嵌 data URL 会进入 `<img>`，占位只是惰性
  文本。`src/lib/viewerFilter.ts` 中的查看过滤（**只看对话**
  `aa.hideToolCalls` 与 **隐藏思考** `aa.hideThinking`）只影响显示，可以组合
  使用，状态保存在 localStorage。
- **默认没有对外网络。** v0.1.0 没有 HTTP 客户端。从 v0.1.1 起，Tauri
  updater 插件只为更新清单发出 HTTPS 请求：v0.1.1/v0.1.2 仅手动检查时请求，
  v0.2.0 起每次启动静默请求一次，并在手动检查/安装时再次请求
  （ADR 0004）；它不是通用网络客户端，也不会定时轮询。v0.1.1 从 GitHub
  Releases 读取 `latest.json`。之后的构建优先尝试 `dl.opbr.xyz` 的
  Cloudflare 镜像，并保留 GitHub 作为后备；Tauri 仅在非 2XX 响应时回退，
  网络超时不会触发回退。所有请求都不包含会话数据或持久安装 ID；浏览器演示
  和 CLI 不发起网络请求。
- **签名更新。** 安装前使用 Tauri 公钥校验更新包。
- **CSP。** WebView 使用 `default-src 'self'`，并允许内联样式以支持主题
  变量。主题初始化是来自同源的外部脚本。
- **桌面生命周期。** 单实例插件最先注册。只有在托盘创建成功时，关闭主窗口
  才阻止关闭并隐藏窗口，否则仍正常退出。托盘菜单文字来自
  `tray_labels(locale)` 的固定字符串，未知语言回退英文。Windows 专用的无边框
  配置由测试与基础窗口几何参数绑定，防止漂移。

## 存储

SQLite 数据库位于 Tauri 应用数据目录，文件名为 `agent-archive.db`。使用
WAL、`synchronous=NORMAL`、`busy_timeout=5000` 和
`PRAGMA user_version = 1`（Rust `DB_SCHEMA_VERSION`）。表：

- `source_state` — 每个来源的变更戳、解析器版本、解析状态和跳过行数；解析出
  零个会话的来源也会记录。
- `session_cache` — 侧栏使用的轻量摘要（标题、项目、计数、时间、来源键和
  变更戳）。
- `messages` — 每条消息截断后的可搜索文本，外加一条标题行。
- `messages_fts` — 基于 `messages.text` 的外部内容 FTS5 表。
- AFTER INSERT/DELETE/UPDATE 触发器保持 FTS 索引一致。
- `idx_session_cache_updated`、`idx_session_cache_agent`、
  `idx_messages_source`、`idx_messages_session` 支撑常用查询。

缓存只包含用户自己的会话文本和派生元数据，是可丢弃的：删除文件是安全的，
下次扫描会重建。完整解析后的会话按需加载，从不持久化。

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
