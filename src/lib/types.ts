export type AgentId =
  | 'claude-code'
  | 'codex'
  | 'grok-build'
  | 'antigravity'
  | 'workbuddy'
  | 'opencode'
  | 'openclaw'
  | 'dsh'
  | 'codebuddy'
  | 'kimi'
  | 'gemini'
  | 'copilot'

export const AGENTS: Record<
  AgentId,
  {
    label: string
    short: string
    color: string
    /** Optional override when the brand color is unreadable on chips. */
    iconColor?: string
    glyph: string
    sources: string[]
  }
> = {
  'claude-code': {
    label: 'Claude Code',
    short: 'Claude',
    color: '#d97757',
    glyph: '✳',
    sources: ['~/.claude/projects/**/*.jsonl'],
  },
  codex: {
    label: 'Codex',
    short: 'Codex',
    color: '#7dd3fc',
    iconColor: '#0ea5e9',
    glyph: '◎',
    sources: ['~/.codex/sessions/**/rollout-*.jsonl'],
  },
  'grok-build': {
    label: 'Grok Build',
    short: 'Grok',
    color: '#a78bfa',
    iconColor: '#7c3aed',
    glyph: '⌖',
    sources: [
      '~/.cursor/projects/*/agent-transcripts/**/*.jsonl (desktop, formerly Cursor)',
      '~/.grok/sessions/*/*/updates.jsonl (CLI)',
    ],
  },
  antigravity: {
    label: 'Antigravity',
    short: 'Antigravity',
    color: '#34d399',
    iconColor: '#059669',
    glyph: '✦',
    sources: ['~/.gemini/**/*.jsonl (best effort)'],
  },
  workbuddy: {
    label: 'WorkBuddy',
    short: 'WorkBuddy',
    color: '#f5c542',
    iconColor: 'var(--text)',
    glyph: 'W',
    sources: ['~/.workbuddy/projects/**/*.jsonl'],
  },
  opencode: {
    label: 'OpenCode',
    short: 'OpenCode',
    color: '#f472b6',
    iconColor: 'var(--text)',
    glyph: '◇',
    sources: ['~/.local/share/opencode/opencode.db (read-only SQLite)'],
  },
  openclaw: {
    label: 'OpenClaw',
    short: 'OpenClaw',
    color: '#e879f9',
    iconColor: '#c026d3',
    glyph: '✺',
    sources: ['~/.openclaw/agents/*/sessions/*.jsonl', '~/.openclaw-*/agents/*/sessions/*.jsonl'],
  },
  dsh: {
    label: 'DeepSeek Harness',
    short: 'DSH',
    color: '#4d6bfe',
    glyph: 'D',
    sources: ['~/.dsh/sessions/**/session.v*.jsonl[.zstd]'],
  },
  codebuddy: {
    label: 'CodeBuddy',
    short: 'CodeBuddy',
    color: '#22d3ee',
    iconColor: '#0891b2',
    glyph: 'C',
    sources: ['~/.codebuddy/projects/**/*.jsonl'],
  },
  kimi: {
    label: 'Kimi Code',
    short: 'Kimi',
    color: '#10b981',
    glyph: 'K',
    sources: ['~/.kimi-code/sessions/*/*/agents/main/wire.jsonl'],
  },
  gemini: {
    label: 'Gemini CLI',
    short: 'Gemini',
    color: '#4285f4',
    glyph: 'G',
    sources: ['~/.gemini/tmp/*/chats/session-*.json[l]'],
  },
  copilot: {
    label: 'GitHub Copilot CLI',
    short: 'Copilot',
    color: '#a855f7',
    glyph: '⬡',
    sources: ['~/.copilot/session-store.db (read-only SQLite)'],
  },
}

export type MessageRole = 'user' | 'assistant' | 'tool' | 'system'

export type ImageMime = 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp'

export type ImagePlaceholderStatus = 'remote' | 'local' | 'unsupported' | 'too-large' | 'limit'

export type MessageImage =
  | {
      id: string
      status: 'embedded'
      mime: ImageMime
      /** Canonical `data:<mime>;base64,...` URL. Validated and size-bounded. */
      dataUrl: string
      /** Decoded byte length, used for display metadata and session budgets. */
      byteLength: number
      alt?: string
    }
  | {
      id: string
      /** Unrenderable image references never keep a URL or local path. */
      status: ImagePlaceholderStatus
      alt?: string
    }

export type ParseMediaMode = 'none' | 'embedded'

export interface ParseOptions {
  /** `none` for scans/CLI/export; `embedded` only for visible conversations. */
  media?: ParseMediaMode
  /** Optional sibling metadata file (for example Grok Build summary.json). */
  sidecarText?: string
}

export interface CodeBlock {
  lang: string
  code: string
}

export interface AgentMessage {
  id: string
  role: MessageRole
  /** Plain-text body, without tool-call payloads. May contain Markdown. */
  text: string
  timestamp?: string
  /** Tool name for role === 'tool', or the tool an assistant message invoked. */
  toolName?: string
  /** Raw tool input, kept for display / search, truncated by the parser. */
  toolInput?: string
  /** Thinking / reasoning text, if the log carries it separately. */
  thinking?: string
  /** Image attachments extracted only when the parser runs in embedded mode. */
  images?: MessageImage[]
  codeBlocks: CodeBlock[]
}

export interface AgentSession {
  id: string
  agent: AgentId
  /** Human title: first user prompt, truncated. */
  title: string
  /** Working directory / project, when the log records it. */
  project: string
  cwd: string
  startedAt: string
  updatedAt: string
  messageCount: number
  userMessageCount: number
  /** Absolute path of the source log file. Never written to. */
  filePath: string
  messages: AgentMessage[]
}

/**
 * Everything needed to render a session in the list without loading its
 * messages. The cache stores these so startup never waits for a full parse.
 */
export type SessionSummary = Omit<AgentSession, 'messages'> & {
  codeBlockCount: number
  /** Cache identity: source file path (or opencode://… / copilot://…). */
  sourceKey?: string
  /** Change stamp when this summary was indexed. */
  sourceStamp?: string
  /** Parser version that produced this summary. */
  parserVersion?: number
}

/** One allow-listed source file reported by the Rust backend. */
export interface SourceFile {
  agent: AgentId
  path: string
  /** `f:<mtime_ms>:<size>` or `v:<updated_at>` for SQLite-backed agents. */
  stamp: string
  /** DB mtime:size, for diagnostics only; not used for invalidation. */
  witness?: string
  /** Optional allow-listed metadata file read alongside a source log. */
  metaPath?: string
  /** On-disk size of a file-backed source, in bytes. */
  sizeBytes?: number
  /** On-disk size of an optional sidecar file, in bytes. */
  metaBytes?: number
  /** Physical database path for SQLite-backed virtual sources. */
  databasePath?: string
  /** On-disk size of the physical SQLite database, in bytes. */
  databaseBytes?: number
  /** True when this source only exists in the local snapshot store. */
  snapshot?: boolean
}

export interface ParseWarning {
  filePath: string
  line: number
  reason: string
}

export interface ParseResult {
  session: AgentSession | null
  warnings: ParseWarning[]
  /** Lines skipped because they were malformed / unrecognised. */
  skippedLines: number
}

export function extractCodeBlocks(text: string): CodeBlock[] {
  const blocks: CodeBlock[] = []
  const re = /```([^\n`]*)\n([\s\S]*?)```/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) {
    blocks.push({ lang: (m[1] ?? '').trim() || 'text', code: m[2] ?? '' })
  }
  return blocks
}

export function titleFrom(text: string, fallback: string): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return fallback
  return clean.length > 80 ? `${clean.slice(0, 77)}…` : clean
}

/** Last path segment of a cwd, tolerant of both `\` and `/` separators. */
export function projectFromCwd(cwd: string): string {
  if (!cwd) return ''
  const parts = cwd.split(/[\\/]+/).filter(Boolean)
  return parts[parts.length - 1] ?? ''
}

// Wrappers the CLIs inject around prompts. They carry no user intent and
// make terrible titles, so they are stripped before title derivation.
const ENVELOPE_TAGS =
  /<(environment_context|user_instructions|skills_instructions|INSTRUCTIONS|SYSTEM_INSTRUCTIONS|local-commands|system-reminder)\b[^>]*>[\s\S]*?<\/\1>/gi

function withoutEnvelopes(text: string): string {
  let t = text.replace(ENVELOPE_TAGS, ' ')
  // WorkBuddy wraps the real prompt in <user_query>…</user_query>; keep the
  // content but drop the tags so they do not leak into titles.
  t = t.replace(/<\/?user_query>/gi, ' ')
  t = t.replace(/^Caveat: The messages below were generated[\s\S]*?(?=\n\n|$)/i, ' ')
  return t
}

/** Strip CLI-injected envelopes but keep line breaks / Markdown formatting. */
export function stripEnvelopes(text: string): string {
  return withoutEnvelopes(text).trim()
}

/** Strip CLI-injected envelopes and prompt noise from a message body. */
export function cleanPromptText(text: string): string {
  return withoutEnvelopes(text).replace(/\s+/g, ' ').trim()
}

// Control/system replies that should never become a session title.
const NON_TITLES = new Set([
  '[Request interrupted by user]',
  '[Request interrupted by user for tool use]',
  'Continue from where you left off.',
  'continue',
  '/clear',
  '/compact',
])

/**
 * Best-effort human title for a session: the first substantive user prompt,
 * falling back to the first assistant reply, then a generic label. Real logs
 * frequently open with tool results, subagent sidechains or injected wrappers,
 * so "first user message" alone is not enough.
 */
export function deriveTitle(messages: AgentMessage[], fallback: string): string {
  for (const m of messages) {
    if (m.role !== 'user' || !m.text.trim()) continue
    const clean = cleanPromptText(m.text)
    if (clean.length >= 8 && !NON_TITLES.has(clean)) return titleFrom(clean, fallback)
  }
  for (const m of messages) {
    if (m.role !== 'assistant' || !m.text.trim()) continue
    const clean = cleanPromptText(m.text)
    if (clean.length >= 8) return titleFrom(clean, fallback)
  }
  return fallback
}

export function safeTimestamp(value: unknown): string | undefined {
  if (typeof value === 'string' && value) {
    const d = new Date(value)
    if (!Number.isNaN(d.getTime())) return d.toISOString()
    return value
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const ms = value > 1e12 ? value : value * 1000
    const d = new Date(ms)
    if (!Number.isNaN(d.getTime())) return d.toISOString()
  }
  return undefined
}
