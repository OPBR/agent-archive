import { applyEdits, modify, parse, printParseErrorCode, type ParseError } from 'jsonc-parser'

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function parseDocument(text: string): Record<string, unknown> {
  if (!text.trim()) return {}
  const errors: ParseError[] = []
  const parsed: unknown = parse(text, errors, { allowTrailingComma: true, allowEmptyContent: true })
  if (errors.length > 0) {
    const detail = errors
      .slice(0, 3)
      .map((error) => printParseErrorCode(error.error))
      .join(', ')
    throw new Error(`invalid JSON config (${detail})`)
  }
  if (parsed !== undefined && !isRecord(parsed)) {
    throw new Error('config must contain a JSON object')
  }
  return isRecord(parsed) ? parsed : {}
}

export function inspectMcpServersConfig(text: string | null | undefined): {
  connected: boolean
  valid: boolean
} {
  try {
    const root = parseDocument(text ?? '')
    const servers = root.mcpServers
    return {
      connected: isRecord(servers) && Object.prototype.hasOwnProperty.call(servers, 'agent-archive'),
      valid: true,
    }
  } catch {
    return { connected: false, valid: false }
  }
}

/**
 * Add or remove the agent-archive entry in a standard `mcpServers` config
 * (Claude Code, Grok Build desktop, Kimi Code, Gemini CLI, Copilot CLI) while
 * preserving comments, formatting and unrelated fields.
 */
export function updateMcpServersConfig(
  original: string | null | undefined,
  cliPath: string,
  action: 'connect' | 'disconnect',
): { text: string; changed: boolean } {
  const source = original ?? ''
  const base = source.trim() ? source : '{\n}\n'
  const root = parseDocument(base)
  const servers = isRecord(root.mcpServers) ? root.mcpServers : {}
  const connected = Object.prototype.hasOwnProperty.call(servers, 'agent-archive')
  if (action === 'disconnect' && !connected) return { text: source, changed: false }
  const value =
    action === 'disconnect'
      ? undefined
      : {
          command: cliPath,
          args: ['mcp'],
        }
  const edits = modify(base, ['mcpServers', 'agent-archive'], value, {
    formattingOptions: {
      insertSpaces: true,
      tabSize: 2,
      eol: '\n',
      insertFinalNewline: true,
    },
  })
  let next = applyEdits(base, edits)
  if (!next.endsWith('\n')) next += '\n'
  return { text: next, changed: next !== source }
}
