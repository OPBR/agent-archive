/**
 * Minimal i18n for the app UI. The brand name stays "Agent Archive" in both
 * languages; everything else is translated. Add a language by adding a
 * dictionary to DICTS and a label to LANG_LABELS.
 */

export type Lang = 'en' | 'zh'

const EN = {
  tagline: 'Local-first archive for AI coding-agent conversations. No cloud, no telemetry.',
  searchPlaceholder: 'Search prompts, replies, tool calls…  ( / )',
  searchAria: 'Search sessions',
  allAgents: 'All agents',
  filterAria: 'Filter by agent',
  notDetected: 'not detected on this machine',
  resultsFor: '{n} result{s} for “{q}”',
  noMatches: 'No matches. Try a code symbol, a filename, or a phrase from a prompt.',
  noSessions: 'No sessions yet.',
  project: 'project',
  unknownProject: 'Unknown project',
  includeTools: 'Include tool calls in export',
  themeLight: '☀ Light',
  themeDark: '◐ Dark',
  scan: 'Scan my machine',
  rescan: 'Rescan',
  exportAll: 'Export all (.md)',
  exportOne: 'Export this session',
  scanning: 'Scanning local logs (read-only)… {done}/{total}',
  scanningList: 'Looking for local agent logs (read-only)…',
  indexUpdating: 'The index is still updating — search results may be incomplete.',
  loadingSession: 'Loading conversation…',
  loadFailed: 'Could not load this conversation: {error}',
  exporting: 'Exporting… {done}/{total}',
  exportFailed: 'Export failed: {error}',
  exportChooseFolder: 'Choose an export folder',
  exportOneDone: 'Exported {file} to {dir}',
  exportAllDone: 'Exported {n} session{s} and index.md to {dir}',
  exportSkipped: 'Could not read {n} session{s}; they were skipped.',
  dismissNotice: 'Dismiss notification',
  dismissScanNotice: 'Dismiss scan status',
  collapseSidebar: 'Collapse sidebar',
  expandSidebar: 'Expand sidebar',
  webDemo:
    'Web demo: browsers cannot read ~/.claude / ~/.codex. Run the desktop app or the CLI (`pnpm cli scan`) to scan your real logs.',
  scanDone:
    'Found {n} session{s} in {files} file{s}. Skipped {bad} (malformed or unreadable). Nothing was uploaded or modified.',
  scanFailed: 'Scan failed: {error}',
  noRealFound:
    'No local agent logs found on this machine yet. Start a conversation in a supported agent, then click Rescan.',
  shortcuts: 'Shortcuts: / search · j/k navigate · e export · Esc clear',
  emptyTitle: 'Your agent history, in one place.',
  emptyBody:
    'Claude Code, Codex, Grok Build (formerly Cursor), WorkBuddy, OpenCode, Gemini CLI and other agents each keep their own logs, in their own formats, in their own folders. Agent Archive reads them locally, groups them by project, and makes them searchable — without uploading anything.',
  statsSessions: 'sessions',
  statsMessages: 'messages',
  statsCodeBlocks: 'code blocks',
  statsProjects: 'projects',
  roleYou: 'You',
  roleAssistant: 'Assistant',
  roleNote: 'Note',
  via: 'via {name}',
  thinking: 'Thinking',
  noText: '(no text — tool call only)',
  conversationOnly: 'Conversation only',
  conversationOnlyHint: 'Hide tool calls and tool results from this view',
  hideThinking: 'Hide thinking',
  hideThinkingHint: 'Hide AI thinking blocks from this view',
  hiddenToolRecords: '{n} tool record{s} hidden',
  hiddenThinkingRecords: '{n} thinking record{s} hidden',
  filteredEmptyTitle: 'Nothing to show with the current filters',
  filteredEmptyBody: 'The active viewer filters hide every message in this session. Turn them off to see them.',
  showAllMessages: 'Show all messages',
  imagesAria: 'Images in this message',
  imageN: 'Image {n}',
  imageEnlarge: 'Enlarge image',
  imageViewerTitle: 'Image preview',
  imageCloseAria: 'Close image preview',
  imageLoadFailed: 'Could not display image',
  imagePlaceholderRemote: 'Remote image, not loaded',
  imagePlaceholderLocal: 'Local image, not loaded',
  imagePlaceholderUnsupported: 'Unsupported image format',
  imagePlaceholderTooLarge: 'Image too large to display',
  imagePlaceholderLimit: 'Image limit reached',
  tool: 'Tool',
  source: 'Source',
  languageButton: '中文',
  languageAria: 'Switch language',
  checkUpdates: 'Check for updates',
  checkingUpdates: 'Checking for updates…',
  upToDate: 'You are running the latest version.',
  updateAvailable: 'Version {version} is available.',
  updatePublished: 'Published {date}',
  updateNotes: 'Release notes',
  updateLater: 'Later',
  updateInstall: 'Download and install',
  updateDownloading: 'Downloading… {percent}%',
  updateInstalling: 'Installing update…',
  updateRestarting: 'Update installed. Restarting…',
  updateFailed: 'Update failed: {error}',
  updateDesktopOnly: 'Updates are available in the desktop app.',
  updateDialogTitle: 'Agent Archive updates',
  currentVersion: 'Current version',
  latestVersion: 'Latest version',
  updateFound: 'New version v{version}',
  updateFromTo: 'v{current} → v{latest}',
  updateAction: 'Update',
  updateCloseAria: 'Close update dialog',
  about: 'About',
  aboutTitle: 'About Agent Archive',
  aboutVersion: 'Version v{version}',
  aboutStarText: 'If Agent Archive has helped you, please give it a Star on GitHub — it means a lot to us.',
  aboutStarAction: 'Star on GitHub',
  aboutStarDismiss: 'Dismiss Star prompt',
  aboutDocs: 'Docs',
  aboutFeedback: 'Feedback',
  aboutCloseAria: 'Close about dialog',
  windowMinimize: 'Minimize',
  windowMaximize: 'Maximize',
  windowRestore: 'Restore',
  windowClose: 'Close to tray',
  close: 'Close',
  retry: 'Retry',
  msgs: '{n} msgs',
  messages: '{n} messages',
  prompts: '{n} prompts',
  resumeTerminal: 'Resume in terminal',
  resumeCopy: 'Copy resume command',
  resumeOpened: 'Opened terminal in {cwd}',
  resumeCopied: 'Resume command copied',
  resumeFailedCopied: 'Could not open a terminal; the command was copied instead.',
  resumeFailed: 'Could not open a terminal or copy the command.',
  resumeUnavailable: 'This session has no terminal resume command.',
  connectAgents: 'Connect agents',
  mcpTitle: 'Connect agents over MCP',
  mcpIntro:
    'Agent Archive can serve your local archive to coding agents over a read-only stdio MCP server. Copy a snippet into your agent configuration; nothing is uploaded and no network listener is opened.',
  mcpCliPathLabel: 'MCP command',
  mcpCopyCommand: 'Copy command',
  mcpCopyConfig: 'Copy config',
  mcpCopied: 'Copied',
  mcpDetected: 'Detected',
  mcpManual: 'Manual setup',
  mcpClose: 'Close',
  mcpDesktopOnly: 'MCP setup is available in the desktop app.',
  mcpConnect: 'Connect',
  mcpDisconnect: 'Disconnect',
  mcpConnectedBadge: 'connected',
  mcpConfirmConnect: 'This will update {path}. A .bak backup is written first.',
  mcpConfirm: 'Confirm',
  mcpCancel: 'Cancel',
  mcpBusy: 'Working…',
  mcpConnected: 'Connected in {path}',
  mcpDisconnected: 'Disconnected from {path}',
  mcpConnectFailed: 'Could not connect: {error}',
  mcpDisconnectFailed: 'Could not disconnect: {error}',
  mcpRestartHint: 'Restart or reload the client to pick up the change.',
  mcpNoteOpenCodeV1: 'Detected OpenCode v1 config shape (mcp.<name>).',
  mcpNoteOpenCodeV2: 'Detected OpenCode v2 config shape (mcp.servers.<name>).',
  mcpNoteGeneric: 'Use the copied command with any stdio MCP client.',
  mcpNotDetectedHint: 'Client not detected on this machine; copy the snippet manually.',
} as const

export type DictKey = keyof typeof EN

const ZH: Record<DictKey, string> = {
  tagline: '本地优先的 AI 编程智能体会话存档。无云端、无遥测。',
  searchPlaceholder: '搜索提问、回复、工具调用…（ / ）',
  searchAria: '搜索会话',
  allAgents: '全部',
  filterAria: '按智能体筛选',
  notDetected: '本机未检测到',
  resultsFor: '“{q}” 的 {n} 条结果',
  noMatches: '没有匹配结果。试试代码符号、文件名或提问中的短语。',
  noSessions: '暂无会话。',
  project: '项目',
  unknownProject: '未知项目',
  includeTools: '导出时包含工具调用',
  themeLight: '☀ 浅色',
  themeDark: '◐ 深色',
  scan: '扫描本机',
  rescan: '重新扫描',
  exportAll: '导出全部 (.md)',
  exportOne: '导出此会话',
  scanning: '正在扫描本地日志（只读）… {done}/{total}',
  scanningList: '正在查找本地智能体日志（只读）…',
  indexUpdating: '索引仍在更新，搜索结果可能不完整。',
  loadingSession: '正在加载会话…',
  loadFailed: '无法加载此会话：{error}',
  exporting: '正在导出… {done}/{total}',
  exportFailed: '导出失败：{error}',
  exportChooseFolder: '选择导出文件夹',
  exportOneDone: '已导出 {file} 到 {dir}',
  exportAllDone: '已导出 {n} 个会话和 index.md 到 {dir}',
  exportSkipped: '有 {n} 个会话无法读取，已跳过。',
  dismissNotice: '关闭通知',
  dismissScanNotice: '关闭扫描状态提示',
  collapseSidebar: '收起侧栏',
  expandSidebar: '展开侧栏',
  webDemo: '网页演示模式无法读取 ~/.claude / ~/.codex。请运行桌面应用或 CLI（`pnpm cli scan`）来扫描真实日志。',
  scanDone: '在 {files} 个文件中找到 {n} 个会话，跳过 {bad} 处无法解析的内容或文件。没有上传或修改任何文件。',
  scanFailed: '扫描失败：{error}',
  noRealFound: '本机暂未找到智能体日志。在受支持的智能体里开始对话后，点击「重新扫描」。',
  shortcuts: '快捷键：/ 搜索 · j/k 上下切换 · e 导出 · Esc 清除',
  emptyTitle: '你的智能体历史，尽在一处。',
  emptyBody:
    'Claude Code、Codex、Grok Build（原 Cursor）、WorkBuddy、OpenCode、Gemini CLI 等智能体各自保留日志，格式不同、目录不同。Agent Archive 在本地读取它们，按项目归类并支持全文搜索——全程不上传任何内容。',
  statsSessions: '会话',
  statsMessages: '条消息',
  statsCodeBlocks: '代码块',
  statsProjects: '个项目',
  roleYou: '你',
  roleAssistant: '助手',
  roleNote: '说明',
  via: '经 {name}',
  thinking: '思考过程',
  noText: '（无文本——仅工具调用）',
  conversationOnly: '只看对话',
  conversationOnlyHint: '在查看时隐藏工具调用和工具结果',
  hideThinking: '隐藏思考',
  hideThinkingHint: '在查看时隐藏 AI 思考过程',
  hiddenToolRecords: '已隐藏 {n} 条工具记录',
  hiddenThinkingRecords: '已隐藏 {n} 条思考记录',
  filteredEmptyTitle: '当前过滤条件下没有可显示的内容',
  filteredEmptyBody: '当前查看过滤隐藏了此会话的全部消息，关闭过滤后可查看。',
  showAllMessages: '显示全部消息',
  imagesAria: '消息内图片',
  imageN: '图片 {n}',
  imageEnlarge: '放大查看图片',
  imageViewerTitle: '图片预览',
  imageCloseAria: '关闭图片预览',
  imageLoadFailed: '无法显示图片',
  imagePlaceholderRemote: '远程图片，未加载',
  imagePlaceholderLocal: '本地图片，未加载',
  imagePlaceholderUnsupported: '不支持的图片格式',
  imagePlaceholderTooLarge: '图片过大，无法显示',
  imagePlaceholderLimit: '已达到图片数量或大小上限',
  tool: '工具',
  source: '来源',
  languageButton: 'EN',
  languageAria: '切换语言',
  checkUpdates: '检查更新',
  checkingUpdates: '正在检查更新…',
  upToDate: '已是最新版本。',
  updateAvailable: '发现新版本 {version}。',
  updatePublished: '发布于 {date}',
  updateNotes: '更新说明',
  updateLater: '稍后',
  updateInstall: '下载并安装',
  updateDownloading: '正在下载… {percent}%',
  updateInstalling: '正在安装更新…',
  updateRestarting: '更新已安装，正在重启…',
  updateFailed: '更新失败：{error}',
  updateDesktopOnly: '更新仅在桌面应用中可用。',
  updateDialogTitle: 'Agent Archive 更新',
  currentVersion: '当前版本',
  latestVersion: '最新版本',
  updateFound: '发现新版本 v{version}',
  updateFromTo: 'v{current} → v{latest}',
  updateAction: '更新',
  updateCloseAria: '关闭更新对话框',
  about: '关于',
  aboutTitle: '关于 Agent Archive',
  aboutVersion: '版本 v{version}',
  aboutStarText: '如果 Agent Archive 帮到了你，请在 GitHub 点个 Star，这对我们意义重大',
  aboutStarAction: '去点 Star',
  aboutStarDismiss: '关闭 Star 提示',
  aboutDocs: '文档',
  aboutFeedback: '反馈问题',
  aboutCloseAria: '关闭关于窗口',
  windowMinimize: '最小化',
  windowMaximize: '最大化',
  windowRestore: '还原',
  windowClose: '关闭到托盘',
  close: '关闭',
  retry: '重试',
  msgs: '{n} 条消息',
  messages: '{n} 条消息',
  prompts: '{n} 条提示',
  resumeTerminal: '在终端继续',
  resumeCopy: '复制 resume 命令',
  resumeOpened: '已在 {cwd} 打开终端',
  resumeCopied: '已复制 resume 命令',
  resumeFailedCopied: '无法打开终端，已改为复制命令。',
  resumeFailed: '无法打开终端，也无法复制命令。',
  resumeUnavailable: '此会话没有终端 resume 命令。',
  connectAgents: '连接 Agent',
  mcpTitle: '通过 MCP 连接 Agent',
  mcpIntro:
    'Agent Archive 可以通过只读的本地 stdio MCP 服务，把本地归档提供给编程智能体查询。把配置片段复制到智能体配置即可；不会上传任何内容，也不会开放网络端口。',
  mcpCliPathLabel: 'MCP 命令',
  mcpCopyCommand: '复制命令',
  mcpCopyConfig: '复制配置',
  mcpCopied: '已复制',
  mcpDetected: '已检测到',
  mcpManual: '手动配置',
  mcpClose: '关闭',
  mcpDesktopOnly: 'MCP 配置仅在桌面应用中可用。',
  mcpConnect: '一键连接',
  mcpDisconnect: '断开连接',
  mcpConnectedBadge: '已连接',
  mcpConfirmConnect: '将修改 {path}，并先写入 .bak 备份。',
  mcpConfirm: '确认写入',
  mcpCancel: '取消',
  mcpBusy: '处理中…',
  mcpConnected: '已连接：{path}',
  mcpDisconnected: '已断开：{path}',
  mcpConnectFailed: '连接失败：{error}',
  mcpDisconnectFailed: '断开失败：{error}',
  mcpRestartHint: '重启或重新加载客户端后生效。',
  mcpNoteOpenCodeV1: '检测到 OpenCode v1 配置结构（mcp.<name>）。',
  mcpNoteOpenCodeV2: '检测到 OpenCode v2 配置结构（mcp.servers.<name>）。',
  mcpNoteGeneric: '可将复制的命令用于任意 stdio MCP 客户端。',
  mcpNotDetectedHint: '本机未检测到该客户端，请手动复制配置片段。',
}

const DICTS: Record<Lang, Record<DictKey, string>> = { en: EN, zh: ZH }

export const LANG_LABELS: Record<Lang, string> = { en: 'EN', zh: '中文' }

const STORAGE_KEY = 'aa.lang'

export function detectLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'en' || saved === 'zh') return saved
  } catch {
    /* private mode etc. */
  }
  const nav = (typeof navigator !== 'undefined' ? navigator.language : 'en') || 'en'
  return nav.toLowerCase().startsWith('zh') ? 'zh' : 'en'
}

export function persistLang(lang: Lang): void {
  try {
    localStorage.setItem(STORAGE_KEY, lang)
  } catch {
    /* ignore */
  }
}

export type TFunc = (key: DictKey, vars?: Record<string, string | number>) => string

/**
 * Build a translator. `{n}`-style placeholders are substituted; `{s}` is a
 * plural suffix driven by `vars.n` (empty for 1, "s" otherwise), which lets
 * English read naturally while Chinese ignores it.
 */
export function createT(lang: Lang): TFunc {
  const dict = DICTS[lang]
  return (key, vars) => {
    let out: string = dict[key] ?? key
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        out = out.split(`{${k}}`).join(String(v))
      }
      out = out.split('{s}').join(Number(vars.n) === 1 ? '' : 's')
    }
    return out
  }
}

export function localeFor(lang: Lang): string {
  return lang === 'zh' ? 'zh-CN' : 'en-US'
}
