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
  sampleBadge: 'sample',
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
  webDemo:
    'Web demo: browsers cannot read ~/.claude / ~/.codex. Run the desktop app or the CLI (`pnpm cli scan`) to scan your real logs.',
  scanDone:
    'Found {n} session{s} in {files} file{s}. Skipped {bad} (malformed or unreadable). Nothing was uploaded or modified.',
  scanFailed: 'Scan failed: {error}',
  noRealFound: 'No local agent logs found on this machine yet. Showing demo sessions so you can explore the app.',
  sampleNoticeStrong: 'Sample data.',
  sampleNotice: 'You are browsing 4 hand-written demo sessions from several coding agents.',
  sampleHint: 'Click Rescan after using any supported agent on this machine.',
  shortcuts: 'Shortcuts: / search · j/k navigate · e export · Esc clear',
  emptyTitle: 'Your agent history, in one place.',
  emptyBody:
    'Claude Code, Codex, Cursor, WorkBuddy, OpenCode, Gemini CLI and other agents each keep their own logs, in their own formats, in their own folders. Agent Archive reads them locally, groups them by project, and makes them searchable — without uploading anything.',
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
  tool: 'Tool',
  source: 'Source',
  loadSample: 'Load sample data',
  backToReal: 'Back to real data',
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
  windowMinimize: 'Minimize',
  windowMaximize: 'Maximize',
  windowRestore: 'Restore',
  windowClose: 'Close to tray',
  close: 'Close',
  retry: 'Retry',
  msgs: '{n} msgs',
  messages: '{n} messages',
  prompts: '{n} prompts',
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
  sampleBadge: '示例',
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
  webDemo: '网页演示模式无法读取 ~/.claude / ~/.codex。请运行桌面应用或 CLI（`pnpm cli scan`）来扫描真实日志。',
  scanDone: '在 {files} 个文件中找到 {n} 个会话，跳过 {bad} 处无法解析的内容或文件。没有上传或修改任何文件。',
  scanFailed: '扫描失败：{error}',
  noRealFound: '本机暂未找到智能体日志。当前展示示例会话，供你先体验应用。',
  sampleNoticeStrong: '示例数据。',
  sampleNotice: '当前展示 4 个手写示例会话，来自多个编程智能体。',
  sampleHint: '在本机使用过任一受支持的智能体后，点击「重新扫描」即可载入真实数据。',
  shortcuts: '快捷键：/ 搜索 · j/k 上下切换 · e 导出 · Esc 清除',
  emptyTitle: '你的智能体历史，尽在一处。',
  emptyBody:
    'Claude Code、Codex、Cursor、WorkBuddy、OpenCode、Gemini CLI 等智能体各自保留日志，格式不同、目录不同。Agent Archive 在本地读取它们，按项目归类并支持全文搜索——全程不上传任何内容。',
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
  tool: '工具',
  source: '来源',
  loadSample: '载入示例数据',
  backToReal: '返回真实数据',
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
  windowMinimize: '最小化',
  windowMaximize: '最大化',
  windowRestore: '还原',
  windowClose: '关闭到托盘',
  close: '关闭',
  retry: '重试',
  msgs: '{n} 条消息',
  messages: '{n} 条消息',
  prompts: '{n} 条提问',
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
