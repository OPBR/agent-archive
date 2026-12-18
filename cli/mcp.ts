import { McpServer } from '@modelcontextprotocol/server'
import { serveStdio } from '@modelcontextprotocol/server/stdio'
import * as z from 'zod/v4'
import { discoverSessions } from '../src/lib/discover'
import {
  getArchiveSession,
  listArchiveAgents,
  listArchiveProjects,
  listRecentSessions,
  searchArchive,
} from '../src/lib/mcpTools'
import type { AgentSession } from '../src/lib/types'
import { APP_VERSION } from '../src/lib/version'

const SERVER_NAME = 'agent-archive'
const SERVER_VERSION = APP_VERSION
const REFRESH_MS = 60_000

export interface ArchiveService {
  sessions(): Promise<AgentSession[]>
  refresh(): Promise<AgentSession[]>
}

export function createArchiveService(home?: string): ArchiveService {
  let cached: AgentSession[] | null = null
  let loadedAt = 0
  let pending: Promise<AgentSession[]> | null = null
  const load = (): Promise<AgentSession[]> => {
    if (!pending) {
      pending = discoverSessions(home)
        .then((result) => {
          cached = result.sessions
          loadedAt = Date.now()
          return result.sessions
        })
        .finally(() => {
          pending = null
        })
    }
    return pending
  }
  return {
    async sessions() {
      if (!cached) return load()
      if (Date.now() - loadedAt >= REFRESH_MS && !pending) {
        // Refresh in the background so a tool call does not block on a full
        // rescan of every log file after the TTL expires.
        void load().catch((error) => console.error('background refresh failed:', error))
      }
      return cached
    },
    async refresh() {
      cached = null
      return load()
    },
  }
}

function textResult(value: unknown, isError = false) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }],
    ...(isError ? { isError: true } : {}),
  }
}

export function createArchiveServer(service: ArchiveService): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION })

  server.registerTool(
    'search_sessions',
    {
      description:
        'Search local AI coding-agent sessions by text. Read-only. Searches prompts, replies, tool names/inputs and thinking.',
      inputSchema: z.object({
        query: z.string().min(1).describe('Words or code symbols to search for'),
        agent: z.string().optional().describe('Filter by agent id, e.g. claude-code, codex, grok-build'),
        project: z.string().optional().describe('Filter by project name or working directory substring'),
        since: z.string().optional().describe('Only sessions updated at or after this ISO date'),
        until: z.string().optional().describe('Only sessions updated before this ISO date'),
        role: z.enum(['user', 'assistant', 'tool', 'system']).optional(),
        limit: z.number().int().min(1).max(50).optional(),
      }),
    },
    async (params) => textResult(searchArchive(await service.sessions(), params)),
  )

  server.registerTool(
    'get_session',
    {
      description: 'Read one local session by id, with its messages truncated to a safe budget. Read-only.',
      inputSchema: z.object({
        session_id: z.string().min(1),
        include_tools: z.boolean().optional().describe('Include tool messages and tool inputs (default false)'),
        max_chars: z.number().int().min(500).max(200_000).optional(),
      }),
    },
    async (params) => {
      const result = getArchiveSession(await service.sessions(), params)
      return textResult(result, 'error' in result)
    },
  )

  server.registerTool(
    'list_recent_sessions',
    {
      description: 'List recently updated local AI coding-agent sessions. Read-only.',
      inputSchema: z.object({
        limit: z.number().int().min(1).max(100).optional(),
        project: z.string().optional(),
        agent: z.string().optional(),
      }),
    },
    async (params) => textResult(listRecentSessions(await service.sessions(), params)),
  )

  server.registerTool(
    'list_projects',
    {
      description: 'List projects that have local agent sessions, with session counts and last update time.',
      inputSchema: z.object({}),
    },
    async () => textResult(listArchiveProjects(await service.sessions())),
  )

  server.registerTool(
    'list_agents',
    {
      description: 'List supported agents and how many local sessions each has.',
      inputSchema: z.object({}),
    },
    async () => textResult(listArchiveAgents(await service.sessions())),
  )

  server.registerTool(
    'refresh_index',
    {
      description: 'Rescan local agent logs and rebuild the in-memory index used by this MCP server.',
      inputSchema: z.object({}),
    },
    async () => {
      const sessions = await service.refresh()
      return textResult({ sessions: sessions.length, agents: listArchiveAgents(sessions).agents })
    },
  )

  return server
}

export async function startMcpServer(home?: string): Promise<void> {
  const service = createArchiveService(home)
  const handle = serveStdio(() => createArchiveServer(service))
  console.error('Agent Archive MCP server running on stdio (read-only, local)')
  const shutdown = () => {
    void handle.close().finally(() => process.exit(0))
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
  await new Promise<void>(() => {})
}
