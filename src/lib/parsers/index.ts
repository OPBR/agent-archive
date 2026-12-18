import type { AgentId, ParseOptions, ParseResult } from '../types'
import { parseClaudeCode } from './claude'
import { parseCodex } from './codex'
import { parseGrokBuild } from './grok'
import { parseAntigravity } from './antigravity'
import { parseWorkBuddy, parseCodeBuddy } from './workbuddy'
import { parseOpenCode } from './opencode'
import { parseOpenClaw } from './openclaw'
import { parseDsh } from './dsh'
import { parseKimi } from './kimi'
import { parseGemini } from './gemini'
import { parseCopilot } from './copilot'

export type Parser = (text: string, filePath: string, options?: ParseOptions) => ParseResult

/**
 * TypeScript parsers are the single source of truth for every log format.
 * Rust only reads files and owns the SQLite cache; it never interprets
 * agent-specific JSON. Keeping this registry in one module also makes it
 * available to the parser worker and to tests.
 */
export const PARSERS: Record<AgentId, Parser> = {
  'claude-code': parseClaudeCode,
  codex: parseCodex,
  'grok-build': parseGrokBuild,
  antigravity: parseAntigravity,
  workbuddy: parseWorkBuddy,
  opencode: parseOpenCode,
  openclaw: parseOpenClaw,
  dsh: parseDsh,
  codebuddy: parseCodeBuddy,
  kimi: parseKimi,
  gemini: parseGemini,
  copilot: parseCopilot,
}

export function parseWithAgent(agent: AgentId, text: string, filePath: string, options?: ParseOptions): ParseResult {
  const parse = PARSERS[agent]
  if (!parse) return { session: null, warnings: [], skippedLines: 0 }
  return parse(text, filePath, options)
}
