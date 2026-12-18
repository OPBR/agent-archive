import { applyEdits, modify, parse, printParseErrorCode, type ParseError } from 'jsonc-parser'

export type OpenCodeVariant = 'v1' | 'v2'

export interface OpenCodeInspection {
  variant: OpenCodeVariant
  connected: boolean
  valid: boolean
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function parseConfig(text: string): { value: Record<string, unknown>; variant: OpenCodeVariant; connected: boolean } {
  if (!text.trim()) {
    return { value: {}, variant: 'v2', connected: false }
  }
  const errors: ParseError[] = []
  const parsed: unknown = parse(text, errors, { allowTrailingComma: true, allowEmptyContent: true })
  if (errors.length > 0) {
    const detail = errors
      .slice(0, 3)
      .map((e) => printParseErrorCode(e.error))
      .join(', ')
    throw new Error(`invalid OpenCode JSONC config (${detail})`)
  }
  if (parsed !== undefined && !isRecord(parsed)) {
    throw new Error('OpenCode config must be a JSON object')
  }
  const root = isRecord(parsed) ? parsed : {}
  const mcp = isRecord(root.mcp) ? root.mcp : null
  const servers = mcp && isRecord(mcp.servers) ? mcp.servers : null
  const variant: OpenCodeVariant = servers ? 'v2' : mcp ? 'v1' : 'v2'
  const connected = servers
    ? Object.prototype.hasOwnProperty.call(servers, 'agent-archive')
    : mcp
      ? Object.prototype.hasOwnProperty.call(mcp, 'agent-archive')
      : false
  return { value: root, variant, connected }
}

export function inspectOpenCodeConfig(text: string | null | undefined): OpenCodeInspection {
  try {
    const parsed = parseConfig(text ?? '')
    return { variant: parsed.variant, connected: parsed.connected, valid: true }
  } catch {
    return { variant: 'v2', connected: false, valid: false }
  }
}

export interface OpenCodeUpdate {
  text: string
  variant: OpenCodeVariant
  changed: boolean
}

/**
 * Add or remove the agent-archive entry in an OpenCode config while preserving
 * comments, formatting and unrelated fields. Supports both the v1 shape
 * (`mcp.<name>`) and the v2 shape (`mcp.servers.<name>`).
 */
export function updateOpenCodeConfig(
  original: string | null | undefined,
  cliPath: string,
  action: 'connect' | 'disconnect',
): OpenCodeUpdate {
  const source = original ?? ''
  const base = source.trim() ? source : '{\n}\n'
  const parsed = parseConfig(base)
  if (action === 'disconnect' && !parsed.connected) {
    return { text: source, variant: parsed.variant, changed: false }
  }
  const path = parsed.variant === 'v2' ? ['mcp', 'servers', 'agent-archive'] : ['mcp', 'agent-archive']
  const value =
    action === 'disconnect'
      ? undefined
      : {
          type: 'local',
          command: [cliPath, 'mcp'],
        }
  const edits = modify(base, path, value, {
    formattingOptions: {
      insertSpaces: true,
      tabSize: 2,
      eol: '\n',
      insertFinalNewline: true,
    },
  })
  let next = applyEdits(base, edits)
  if (!next.endsWith('\n')) next += '\n'
  return { text: next, variant: parsed.variant, changed: next !== source }
}
