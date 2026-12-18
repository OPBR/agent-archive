import type { AgentId } from './types'

export type ResumePlatform = 'win32' | 'posix'

export interface ResumeSource {
  id: string
  agent: AgentId
  cwd: string
  filePath: string
}

export interface ResumeCommand {
  tool: string
  args: string[]
  cwd: string
  /** Human/paste-ready command for the active platform. */
  command: string
}

interface ResumeSpec {
  tool: string
  args: (session: ResumeSource) => string[] | null
}

function fileStem(path: string): string {
  const name = path.split(/[\\/]/).pop() ?? ''
  return name.replace(/\.(jsonl?|zstd)$/i, '')
}

function pathParts(path: string): string[] {
  return path.split(/[\\/]/).filter(Boolean)
}

function shellQuote(value: string, platform: ResumePlatform): string {
  if (platform === 'win32') {
    // PowerShell single-quoted strings escape a quote by doubling it.
    return `'${value.replace(/'/g, "''")}'`
  }
  return `'${value.replace(/'/g, `'\\''`)}'`
}

function shellCommand(tool: string, args: string[], cwd: string, platform: ResumePlatform): string {
  const quoted = [tool, ...args].map((part) => shellQuote(part, platform))
  if (platform === 'win32') {
    // Windows PowerShell 5.1 does not support `&&`; use a statement separator
    // and the call operator so a command name is still resolved on PATH.
    return `Set-Location -LiteralPath ${shellQuote(cwd, platform)}; & ${quoted.join(' ')}`
  }
  return `cd ${shellQuote(cwd, 'posix')} && ${quoted.join(' ')}`
}

const SPECS: Partial<Record<AgentId, ResumeSpec>> = {
  'claude-code': {
    tool: 'claude',
    args: (session) => ['--resume', fileStem(session.filePath)],
  },
  codex: {
    tool: 'codex',
    args: (session) => {
      const stem = fileStem(session.filePath)
      const uuid = stem.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i)?.[1]
      return ['resume', uuid ?? stem]
    },
  },
  opencode: {
    tool: 'opencode',
    args: (session) => {
      const id = session.id.startsWith('opencode:') ? session.id.slice('opencode:'.length) : null
      return id ? ['--session', id] : null
    },
  },
  kimi: {
    tool: 'kimi',
    args: (session) => {
      const parts = pathParts(session.filePath)
      const sessionId = parts[parts.length - 4]
      return sessionId ? ['--session', sessionId] : null
    },
  },
  gemini: {
    tool: 'gemini',
    args: (session) => {
      const raw = session.id.startsWith('gemini:') ? session.id.slice('gemini:'.length) : ''
      const id = raw && !/[\\/]/.test(raw) ? raw : fileStem(session.filePath).replace(/^session-/, '')
      return id ? ['--resume', id] : null
    },
  },
  copilot: {
    tool: 'copilot',
    args: (session) => {
      const id = session.id.startsWith('copilot:') ? session.id.slice('copilot:'.length) : null
      return id ? [`--resume=${id}`] : null
    },
  },
  'grok-build': {
    tool: 'grok',
    args: (session) => {
      if (!session.id.startsWith('grok-cli:')) return null
      const id = session.id.slice('grok-cli:'.length)
      return id ? ['--resume', id] : null
    },
  },
}

/**
 * Build a resume command for an agent session. Returns null when the agent
 * has no safe terminal resume command (for example the Grok Build desktop
 * transcript format or the tools whose sessions are managed in-app).
 */
export function resumeCommand(session: ResumeSource, platform: ResumePlatform = 'posix'): ResumeCommand | null {
  if (!session.cwd) return null
  const spec = SPECS[session.agent]
  if (!spec) return null
  const args = spec.args(session)
  if (!args || args.some((arg) => !arg)) return null
  return {
    tool: spec.tool,
    args,
    cwd: session.cwd,
    command: shellCommand(spec.tool, args, session.cwd, platform),
  }
}

export function currentPlatform(
  userAgent: string = typeof navigator === 'undefined' ? '' : navigator.userAgent,
): ResumePlatform {
  return /windows/i.test(userAgent) ? 'win32' : 'posix'
}

export async function copyCommand(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* fall through to the selection fallback */
  }
  if (typeof document === 'undefined') return false
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(area)
    return ok
  } catch {
    return false
  }
}

export { shellCommand }
