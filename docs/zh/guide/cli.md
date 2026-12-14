---
title: 命令行
description: 使用与桌面应用相同的解析器扫描、搜索和导出助手会话。
---

# 命令行

CLI 与桌面应用共用解析、搜索和导出代码。它不需要 Tauri 或浏览器，并且对源日志
只读。

它扫描基于文件的 JSONL 日志。OpenCode、DeepSeek Harness 和 Copilot 使用
SQLite 或 Zstandard 存储历史，仅在桌面应用中支持。

在源码检出目录中运行：

```bash
pnpm cli scan
pnpm cli scan --home /path/to/home --json
pnpm cli search "health check"
pnpm cli export --out ./exports --include-tools
```

## 命令

### `scan`

遍历基于文件的数据来源根目录，解析每个 `.jsonl` 文件，打印摘要，然后为每个会话
输出一行。

```bash
pnpm cli scan
pnpm cli scan --json
```

`--json` 打印结构化对象，包含 `sessions`、`filesSeen`、`filesParsed`、
`skippedLines` 和 `errors`。这是适合脚本处理的稳定结构。

### `search <query>`

运行与应用相同的带排序搜索，为每个命中打印智能体、标题和摘要片段。

```bash
pnpm cli search "flaky test"
```

### `export`

为每个会话写一个 Markdown 文件，外加一个 `index.md`，输出到 `--out`（默认
`./exports`）。

```bash
pnpm cli export --out ./exports
pnpm cli export --out ./exports --include-tools
```

除非传入 `--include-tools`，否则不包含工具调用。思考块不会出现在导出中。

## 选项

| 参数 | 适用命令 | 含义 |
|---|---|---|
| `--home <dir>` | 所有命令 | 从备用主目录读取日志（适合合成样本） |
| `--json` | `scan` | 打印机器可读输出 |
| `--out <dir>` | `export` | 输出目录；不存在时自动创建 |
| `--include-tools` | `export` | 在 Markdown 中包含工具调用 |

## 保证

- 源日志永远不会被修改。
- 不发起网络请求；CLI 永远不会检查更新。
- 格式错误的行会被跳过，命令不会因此崩溃。
- 导出路径会经过校验；文件名不能逃逸输出目录。
