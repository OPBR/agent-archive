import type { ResumePlatform } from './resume'

export interface McpClientEntry {
  id: string
  name: string
  configPath: string
  snippet: string
  command?: string
  noteKey?: 'openCodeV1' | 'openCodeV2' | 'generic'
  connectable?: boolean
}

const SERVER_KEY = 'agent-archive'

function jsonSnippet(cliPath: string): string {
  return JSON.stringify(
    {
      mcpServers: {
        [SERVER_KEY]: {
          command: cliPath,
          args: ['mcp'],
        },
      },
    },
    null,
    2,
  )
}

function tomlSnippet(cliPath: string): string {
  return `[mcp_servers.${SERVER_KEY}]\ncommand = ${JSON.stringify(cliPath)}\nargs = ["mcp"]`
}

function copilotSnippet(cliPath: string): string {
  return JSON.stringify(
    {
      mcpServers: {
        [SERVER_KEY]: {
          type: 'local',
          command: cliPath,
          args: ['mcp'],
          env: {},
          tools: ['*'],
        },
      },
    },
    null,
    2,
  )
}

function openCodeSnippet(cliPath: string, variant: 'v1' | 'v2'): string {
  const entry = {
    type: 'local',
    command: [cliPath, 'mcp'],
  }
  return JSON.stringify(
    {
      $schema: 'https://opencode.ai/config.json',
      mcp: variant === 'v1' ? { [SERVER_KEY]: entry } : { servers: { [SERVER_KEY]: entry } },
    },
    null,
    2,
  )
}

function quoteArg(value: string, platform: ResumePlatform): string {
  if (platform === 'win32') return `"${value.replace(/"/g, '""')}"`
  return `"${value.replace(/(["\\$`])/g, '\\$1')}"`
}

/**
 * Configuration snippets for local MCP clients. The desktop app can also
 * apply these through explicit one-click connect/disconnect; copying remains
 * the fallback for configs that cannot be merged safely.
 */
export interface McpClientOptions {
  openCodeVariant?: 'v1' | 'v2'
  openCodeConfigPath?: string
}

export function mcpClients(
  cliPath: string,
  platform: ResumePlatform = 'posix',
  options: McpClientOptions = {},
): McpClientEntry[] {
  const command = `${quoteArg(cliPath, platform)} mcp`
  const openCodeVariant = options.openCodeVariant ?? 'v2'
  return [
    {
      id: 'claude',
      connectable: true,
      name: 'Claude Code',
      configPath: '~/.claude.json (or project .mcp.json)',
      snippet: jsonSnippet(cliPath),
      command: `claude mcp add --scope user ${SERVER_KEY} -- ${quoteArg(cliPath, platform)} mcp`,
    },
    {
      id: 'codex',
      connectable: true,
      name: 'Codex',
      configPath: '~/.codex/config.toml',
      snippet: tomlSnippet(cliPath),
      command: `codex mcp add ${SERVER_KEY} -- ${quoteArg(cliPath, platform)} mcp`,
    },
    {
      id: 'grok-desktop',
      connectable: true,
      name: 'Grok Build (desktop, formerly Cursor)',
      configPath: '~/.cursor/mcp.json',
      snippet: jsonSnippet(cliPath),
    },
    {
      id: 'grok',
      connectable: true,
      name: 'Grok Build CLI',
      configPath: '~/.grok/config.toml',
      snippet: tomlSnippet(cliPath),
      command: `grok mcp add ${SERVER_KEY} -- ${quoteArg(cliPath, platform)} mcp`,
    },
    {
      id: 'opencode',
      connectable: true,
      name: 'OpenCode',
      configPath: options.openCodeConfigPath ?? '~/.config/opencode/opencode.json',
      snippet: openCodeSnippet(cliPath, openCodeVariant),
      noteKey: openCodeVariant === 'v1' ? 'openCodeV1' : 'openCodeV2',
    },
    {
      id: 'kimi',
      connectable: true,
      name: 'Kimi Code',
      configPath: '~/.kimi-code/mcp.json',
      snippet: jsonSnippet(cliPath),
    },
    {
      id: 'gemini',
      connectable: true,
      name: 'Gemini CLI',
      configPath: '~/.gemini/settings.json',
      snippet: jsonSnippet(cliPath),
    },
    {
      id: 'copilot',
      connectable: true,
      name: 'GitHub Copilot CLI',
      configPath: '~/.copilot/mcp-config.json',
      snippet: copilotSnippet(cliPath),
      command: `copilot mcp add ${SERVER_KEY} -- ${quoteArg(cliPath, platform)} mcp`,
    },
    {
      id: 'generic',
      name: 'Other MCP clients',
      configPath: 'Generic stdio MCP configuration',
      snippet: jsonSnippet(cliPath),
      command,
      noteKey: 'generic',
    },
  ]
}

export const MCP_CLIENT_IDS = [
  'claude',
  'codex',
  'grok-desktop',
  'grok',
  'opencode',
  'kimi',
  'gemini',
  'copilot',
] as const
