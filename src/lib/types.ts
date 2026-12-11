export type AgentId = 'claude-code' | 'codex' | 'cursor' | 'antigravity'

export const AGENTS: Record<AgentId, { label: string; short: string; color: string; sources: string[] }> = {
  'claude-code': {
    label: 'Claude Code',
    short: 'Claude',
    color: '#d97757',
    sources: ['~/.claude/projects/**/*.jsonl'],
  },
  codex: {
    label: 'Codex',
    short: 'Codex',
    color: '#7dd3fc',
    sources: ['~/.codex/sessions/**/rollout-*.jsonl'],
  },
  cursor: {
    label: 'Cursor',
    short: 'Cursor',
    color: '#a78bfa',
    sources: ['~/.cursor/projects/*/agent-transcripts/**/*.jsonl'],
  },
  antigravity: {
    label: 'Antigravity',
    short: 'Antigravity',
    color: '#34d399',
    sources: ['~/.gemini/**/*.jsonl (shared with Gemini CLI)'],
  },
}

export type MessageRole = 'user' | 'assistant' | 'tool' | 'system'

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
  /<(environment_context|user_instructions|INSTRUCTIONS|SYSTEM_INSTRUCTIONS|local-commands|system-reminder)>[\s\S]*?<\/\1>/gi

/** Strip CLI-injected envelopes and prompt noise from a message body. */
export function cleanPromptText(text: string): string {
  let t = text.replace(ENVELOPE_TAGS, ' ')
  t = t.replace(/^Caveat: The messages below were generated[\s\S]*?(?=\n\n|$)/i, ' ')
  return t.replace(/\s+/g, ' ').trim()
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
