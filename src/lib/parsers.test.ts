import { describe, expect, it } from 'vitest'
import { parseClaudeCode } from './parsers/claude'
import { parseCodex } from './parsers/codex'
import { parseGrokBuild, parseGrokCli } from './parsers/grok'
import { parseAntigravity } from './parsers/antigravity'
import { parseWorkBuddy, parseCodeBuddy } from './parsers/workbuddy'
import { parseOpenCode } from './parsers/opencode'
import { parseOpenClaw } from './parsers/openclaw'
import { parseDsh } from './parsers/dsh'
import { parseKimi } from './parsers/kimi'
import { parseGemini } from './parsers/gemini'
import { parseCopilot } from './parsers/copilot'
import { searchSessions } from './search'
import { exportFileName, exportFileNames, indexMarkdown, sessionToMarkdown } from './export'
import type { AgentSession } from './types'

const TEST_SESSIONS: AgentSession[] = [
  {
    id: 'test:claude-code:auth-refactor',
    agent: 'claude-code',
    title: 'Refactor auth middleware to use httpOnly cookies',
    project: 'shop-api',
    cwd: '/tmp/shop-api',
    startedAt: '2026-12-08T09:12:00.000Z',
    updatedAt: '2026-12-08T10:41:00.000Z',
    messageCount: 4,
    userMessageCount: 2,
    filePath: '/tmp/.claude/projects/shop-api/session-1.jsonl',
    messages: [
      {
        id: 'm1',
        role: 'user',
        text: 'Move the JWT from localStorage to httpOnly cookies.',
        timestamp: '2026-12-08T09:12:00.000Z',
        codeBlocks: [],
      },
      {
        id: 'm2',
        role: 'assistant',
        text: 'Here is the plan for httpOnly cookies.',
        timestamp: '2026-12-08T09:14:00.000Z',
        codeBlocks: [],
      },
      {
        id: 'm3',
        role: 'tool',
        text: '',
        timestamp: '2026-12-08T09:14:30.000Z',
        toolName: 'Read',
        toolInput: '{"file_path":"src/auth/login.ts"}',
        codeBlocks: [],
      },
      {
        id: 'm4',
        role: 'assistant',
        text: 'Updated the login handler.',
        timestamp: '2026-12-08T09:31:00.000Z',
        codeBlocks: [],
      },
    ],
  },
]

describe('Claude Code parser', () => {
  it('parses user/assistant text, tool_use and tool_result, skips malformed lines', () => {
    const text = [
      JSON.stringify({
        type: 'user',
        message: { role: 'user', content: [{ type: 'text', text: 'Fix the login bug' }] },
        timestamp: '2026-12-01T10:00:00Z',
        cwd: '/tmp/shop',
      }),
      'this is not json',
      JSON.stringify({
        type: 'assistant',
        message: {
          role: 'assistant',
          content: [
            { type: 'text', text: 'Here is the fix:\n\n```ts\nconst x = 1\n```' },
            { type: 'tool_use', name: 'Read', input: { file_path: 'a.ts' } },
          ],
        },
        timestamp: '2026-12-01T10:01:00Z',
      }),
      JSON.stringify({
        type: 'assistant',
        message: { role: 'assistant', content: [{ type: 'tool_result', content: 'file contents', tool_use_id: '1' }] },
        timestamp: '2026-12-01T10:02:00Z',
      }),
      JSON.stringify({
        type: 'something-new-in-a-future-version',
        message: { role: 'user', content: 'should still work' },
      }),
    ].join('\n')
    const { session, skippedLines } = parseClaudeCode(text, '/tmp/test.jsonl')
    expect(skippedLines).toBe(1)
    expect(session).not.toBeNull()
    expect(session?.agent).toBe('claude-code')
    expect(session?.title).toBe('Fix the login bug')
    expect(session?.project).toBe('shop')
    expect(session?.messages.some((m) => m.toolName === 'Read')).toBe(true)
    expect(session?.messages.some((m) => m.codeBlocks.length === 1)).toBe(true)
  })

  it('returns null for a file with no recognisable messages', () => {
    const { session } = parseClaudeCode('{"type":"ping"}\n{"foo":1}\n', '/tmp/empty.jsonl')
    expect(session).toBeNull()
  })

  it('never crashes on empty / garbage input', () => {
    expect(parseClaudeCode('', '/tmp/x.jsonl').session).toBeNull()
    expect(parseClaudeCode('not json\n{bad', '/tmp/x.jsonl').session).toBeNull()
  })
})

describe('Codex parser', () => {
  it('parses session_meta + message + function_call', () => {
    const text = [
      JSON.stringify({ type: 'session_meta', payload: { cwd: '/tmp/shop-api' } }),
      JSON.stringify({
        type: 'response_item',
        payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Add retries' }] },
        timestamp: '2026-12-02T09:00:00Z',
      }),
      JSON.stringify({ type: 'response_item', payload: { type: 'function_call', name: 'Edit', arguments: '{"a":1}' } }),
    ].join('\n')
    const { session } = parseCodex(text, '/tmp/rollout-1.jsonl')
    expect(session?.agent).toBe('codex')
    expect(session?.title).toBe('Add retries')
    expect(session?.messages.some((m) => m.role === 'tool' && m.toolName === 'Edit')).toBe(true)
  })
})

describe('Grok Build parser', () => {
  it('parses the desktop (formerly Cursor) role/content transcript format', () => {
    const text = [
      JSON.stringify({
        role: 'user',
        content: 'Build the pricing page',
        timestamp: '2026-12-03T10:00:00Z',
        workspacePath: '/tmp/shop-web',
      }),
      JSON.stringify({ role: 'assistant', content: 'Done:\n\n```tsx\nconst x = 1\n```' }),
      JSON.stringify({ completely: 'unrelated' }),
    ].join('\n')
    const { session } = parseGrokBuild(text, '/tmp/.cursor/projects/shop/agent-transcripts/cursor.jsonl')
    expect(session?.agent).toBe('grok-build')
    expect(session?.id).toMatch(/^grok-desktop:/)
    expect(session?.project).toBe('shop-web')
    expect(session?.messageCount).toBe(2)
  })

  it('parses Grok Build CLI ACP updates, summary metadata and tools', () => {
    const summary = JSON.stringify({
      info: { id: '019f6881-e1d4-7362-bdf8-73b3ab84a480', cwd: '/tmp/launch-app' },
      generated_title: 'Fix the launch screen',
      created_at: 1796000000,
      updated_at: 1796000100,
    })
    const text = [
      JSON.stringify({
        method: 'session/update',
        timestamp: 1796000000,
        params: {
          sessionId: '019f6881-e1d4-7362-bdf8-73b3ab84a480',
          update: { sessionUpdate: 'user_message_chunk', content: { type: 'text', text: 'Fix the launch screen' } },
        },
      }),
      JSON.stringify({
        method: 'session/update',
        timestamp: 1796000005,
        params: {
          sessionId: '019f6881-e1d4-7362-bdf8-73b3ab84a480',
          update: { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'Check the layout' } },
        },
      }),
      JSON.stringify({
        method: 'session/update',
        params: {
          update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'I will inspect it.' } },
        },
      }),
      '{not json',
      JSON.stringify({
        method: 'session/update',
        params: {
          update: {
            sessionUpdate: 'tool_call',
            toolCallId: 'call-1',
            title: 'Read',
            rawInput: { path: 'src/App.tsx' },
          },
        },
      }),
      JSON.stringify({
        method: 'session/update',
        params: {
          update: {
            sessionUpdate: 'tool_call_update',
            toolCallId: 'call-1',
            content: { type: 'text', text: 'file contents' },
          },
        },
      }),
    ].join('\n')
    const { session, skippedLines } = parseGrokCli(
      text,
      '/tmp/.grok/sessions/%2Ftmp%2Flaunch-app/019f6881-e1d4-7362-bdf8-73b3ab84a480/updates.jsonl',
      { sidecarText: summary },
    )
    expect(skippedLines).toBe(1)
    expect(session?.agent).toBe('grok-build')
    expect(session?.id).toBe('grok-cli:019f6881-e1d4-7362-bdf8-73b3ab84a480')
    expect(session?.title).toBe('Fix the launch screen')
    expect(session?.project).toBe('launch-app')
    expect(session?.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'tool'])
    expect(session?.messages.some((m) => m.thinking === 'Check the layout')).toBe(true)
    expect(session?.messages.some((m) => m.toolName === 'Read' && m.text === 'file contents')).toBe(true)
  })

  it('returns null for empty or garbage Grok Build logs', () => {
    expect(parseGrokBuild('', '/tmp/.grok/sessions/x/y/updates.jsonl').session).toBeNull()
    expect(parseGrokBuild('not json\n{bad', '/tmp/.grok/sessions/x/y/updates.jsonl').session).toBeNull()
  })

  it('parses chat_history.jsonl as a fallback when updates.jsonl is absent', () => {
    const text = [
      JSON.stringify({ role: 'user', content: 'Fallback prompt', timestamp: '2026-12-01T10:00:00Z' }),
      JSON.stringify({ role: 'assistant', content: 'Fallback answer' }),
    ].join('\n')
    const { session } = parseGrokCli(text, '/tmp/.grok/sessions/%2Ftmp%2Fdemo/019f/chat_history.jsonl')
    expect(session?.title).toBe('Fallback prompt')
    expect(session?.messages.map((m) => m.role)).toEqual(['user', 'assistant'])
  })
})

describe('Antigravity parser', () => {
  it('parses Gemini-style parts', () => {
    const text = [
      JSON.stringify({ role: 'user', parts: [{ text: 'Generate API docs' }], timestamp: '2026-12-04T10:00:00Z' }),
      JSON.stringify({ role: 'model', parts: [{ text: 'Here are the docs.' }] }),
      JSON.stringify({ role: 'model', parts: [{ functionCall: { name: 'read_file', args: { path: 'a.yaml' } } }] }),
    ].join('\n')
    const { session } = parseAntigravity(text, '/tmp/gemini.jsonl')
    expect(session?.agent).toBe('antigravity')
    expect(session?.messages.some((m) => m.role === 'tool' && m.toolName === 'read_file')).toBe(true)
  })
})

describe('search', () => {
  it('finds prompts, replies and tool inputs, and ranks user prompts up', () => {
    const hits = searchSessions(TEST_SESSIONS, 'httpOnly cookies')
    expect(hits.length).toBeGreaterThan(0)
    expect(hits[0]?.sessionId).toContain('claude-code')
    expect(searchSessions(TEST_SESSIONS, 'zzzz-no-such-term')).toEqual([])
  })
})

describe('export', () => {
  it('produces clean Markdown with an index, and excludes tool calls by default', () => {
    const s = TEST_SESSIONS[0]!
    const md = sessionToMarkdown(s, { includeToolCalls: false, includeThinking: false })
    expect(md).toContain('# Refactor auth middleware')
    expect(md).toContain('httpOnly')
    expect(md).not.toContain('Tool: Read')
    const withTools = sessionToMarkdown(s, { includeToolCalls: true, includeThinking: false })
    expect(withTools).toContain('Tool: Read')
    expect(exportFileName(s)).toMatch(/\.md$/)
    expect(indexMarkdown(TEST_SESSIONS)).toContain('Agent Archive — Index')
  })

  it('gives colliding sessions unique filenames and matching index links', () => {
    const base = {
      ...TEST_SESSIONS[0]!,
      updatedAt: '2026-12-01T10:00:00Z',
      agent: 'claude-code' as const,
      title: 'Same Title',
    }
    const sessions = [
      { ...base, id: 'a' },
      { ...base, id: 'b' },
      { ...base, id: 'c', title: 'same title' },
    ]
    const names = exportFileNames(sessions)
    expect(new Set(names.map((n) => n.toLowerCase())).size).toBe(3)
    expect(names[0]).toBe('2026-12-01-claude-code-Same-Title.md')
    expect(names[1]).toBe('2026-12-01-claude-code-Same-Title-2.md')
    expect(names[2]).toBe('2026-12-01-claude-code-same-title-3.md')

    const index = indexMarkdown(sessions, names)
    for (const name of names) expect(index).toContain(`](${name})`)
    // Defaulting the filenames inside indexMarkdown yields the same links.
    expect(indexMarkdown(sessions)).toBe(index)
  })

  it('keeps exported filenames and Markdown links valid for punctuation-heavy titles', () => {
    const entry = {
      ...TEST_SESSIONS[0]!,
      id: 'p',
      title: 'Fix bug (urgent #1 100%) [now]',
      updatedAt: '2026-12-02T00:00:00Z',
    }
    const name = exportFileName(entry)
    expect(name).toBe('2026-12-02-claude-code-Fix-bug-urgent-1-100-now.md')
    const index = indexMarkdown([entry])
    const match = index.match(/^- \[(.+)\]\(([^)]+)\) — /m)
    expect(match?.[1]).toBe('Fix bug (urgent #1 100%) \\[now\\]')
    expect(match?.[2]).toBe(name)
  })
})

describe('WorkBuddy / CodeBuddy parser', () => {
  const lines = [
    JSON.stringify({
      type: 'message',
      role: 'user',
      content: [{ type: 'input_text', text: '<user_query>Add an endpoint</user_query>' }],
      timestamp: '2026-12-01T10:00:00Z',
      cwd: '/tmp/shop',
    }),
    JSON.stringify({ type: 'reasoning', rawContent: [{ type: 'reasoning_text', text: 'Inspect the router' }] }),
    JSON.stringify({ type: 'function_call', name: 'Read', arguments: '{"path":"src/router.ts"}' }),
    JSON.stringify({ type: 'function_call_result', name: 'Read', output: { type: 'text', text: 'router body' } }),
    JSON.stringify({ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Endpoint added.' }] }),
    JSON.stringify({ type: 'ai-title', aiTitle: 'Add an endpoint' }),
  ].join('\n')

  it('parses WorkBuddy messages, reasoning, tools and AI title', () => {
    const { session } = parseWorkBuddy(lines, '/tmp/wb/session.jsonl')
    expect(session?.agent).toBe('workbuddy')
    expect(session?.title).toBe('Add an endpoint')
    expect(session?.messages.some((m) => m.role === 'user' && m.text === 'Add an endpoint')).toBe(true)
    expect(session?.messages.some((m) => m.toolName === 'Read' && m.text === 'router body')).toBe(true)
    expect(session?.messages.some((m) => m.thinking === 'Inspect the router')).toBe(true)
  })

  it('parses CodeBuddy with its own agent id', () => {
    expect(parseCodeBuddy(lines, '/tmp/cb/session.jsonl').session?.agent).toBe('codebuddy')
  })
})

describe('OpenCode parser', () => {
  it('parses text, reasoning and tool parts from the Rust payload', () => {
    const payload = JSON.stringify({
      session: {
        id: 'ses_1',
        title: 'Fix search',
        directory: '/tmp/shop',
        time_created: 1767225845000,
        time_updated: 1767225900000,
      },
      messages: [
        { id: 'm1', data: { role: 'user' }, parts: [{ type: 'text', text: 'Fix the search box' }] },
        {
          id: 'm2',
          data: { role: 'assistant' },
          parts: [
            { type: 'reasoning', text: 'Look at the filter' },
            { type: 'tool', tool: 'grep', state: { input: { pattern: 'search' }, output: 'filter.ts' } },
            { type: 'text', text: 'Fixed.' },
          ],
        },
      ],
    })
    const { session } = parseOpenCode(payload, 'opencode://ses_1')
    expect(session?.agent).toBe('opencode')
    expect(session?.title).toBe('Fix search')
    expect(session?.project).toBe('shop')
    expect(session?.messages.some((m) => m.toolName === 'grep' && m.text === 'filter.ts')).toBe(true)
    expect(session?.messages.some((m) => m.thinking === 'Look at the filter')).toBe(true)
  })
})

describe('OpenClaw parser', () => {
  it('parses session cwd and nested messages', () => {
    const text = [
      JSON.stringify({ type: 'session', timestamp: '2026-12-01T10:00:00Z', cwd: '/tmp/shop' }),
      JSON.stringify({
        type: 'message',
        timestamp: '2026-12-01T10:00:01Z',
        message: { role: 'user', content: [{ type: 'text', text: 'Hello there' }] },
      }),
      JSON.stringify({ type: 'model_change', timestamp: '2026-12-01T10:00:02Z' }),
      JSON.stringify({
        type: 'message',
        timestamp: '2026-12-01T10:00:03Z',
        message: { role: 'assistant', content: 'Hi, ready to work.' },
      }),
    ].join('\n')
    const { session } = parseOpenClaw(text, '/tmp/oc/sessions/s1.jsonl')
    expect(session?.project).toBe('shop')
    expect(session?.messages).toHaveLength(2)
    expect(session?.title).toBe('Hello there')
  })
})

describe('DeepSeek Harness parser', () => {
  const text = [
    JSON.stringify({
      type: 'session',
      timestamp: '2026-12-01T10:00:00Z',
      data: { id: 's1', cwd: '/tmp/shop', delegationDepth: 0 },
    }),
    JSON.stringify({
      type: 'user/message',
      timestamp: '2026-12-01T10:00:01Z',
      data: { content: [{ type: 'text', text: 'Run the tests' }] },
    }),
    JSON.stringify({
      type: 'assistant/message',
      timestamp: '2026-12-01T10:00:02Z',
      data: {
        message: {
          role: 'assistant',
          content: [
            { type: 'reasoning', text: 'Use Bash' },
            { type: 'tool-call', toolCallId: 't1', toolName: 'Bash', input: { command: 'pnpm test' } },
          ],
        },
      },
    }),
    JSON.stringify({
      type: 'tool/result',
      timestamp: '2026-12-01T10:00:03Z',
      data: { message: { toolCallId: 't1', content: [{ type: 'text', text: 'all green' }] } },
    }),
    JSON.stringify({
      type: 'assistant/message',
      timestamp: '2026-12-01T10:00:04Z',
      data: { message: { role: 'assistant', content: [{ type: 'text', text: 'Tests pass.' }] } },
    }),
    JSON.stringify({ type: 'session/title', data: { title: 'Run the tests' } }),
  ].join('\n')

  it('parses messages, reasoning, tool calls and the explicit title', () => {
    const { session } = parseDsh(text, '/tmp/.dsh/sessions/--tmp-shop--/s1/session.v3.jsonl.zstd')
    expect(session?.agent).toBe('dsh')
    expect(session?.title).toBe('Run the tests')
    expect(session?.messages.some((m) => m.toolName === 'Bash' && m.toolInput?.includes('pnpm test'))).toBe(true)
    expect(session?.messages.some((m) => m.text === 'all green')).toBe(true)
    expect(session?.messages.some((m) => m.thinking === 'Use Bash')).toBe(true)
  })

  it('skips subagent sessions and ignorable events', () => {
    const sub = [
      JSON.stringify({ type: 'session', data: { id: 's2', delegationDepth: 1 } }),
      JSON.stringify({ type: 'user/message', data: { content: 'hidden' } }),
      JSON.stringify({ type: 'user/message', ignorable: true, data: { content: 'hidden too' } }),
    ].join('\n')
    expect(parseDsh(sub, '/tmp/sub.jsonl').session).toBeNull()
  })
})

describe('Kimi Code parser', () => {
  it('parses prompts, loop events, tool results and a trailing assistant message', () => {
    const text = [
      JSON.stringify({ type: 'config.update', cwd: '/tmp/shop', time: 1767225845000 }),
      JSON.stringify({ type: 'turn.prompt', input: [{ type: 'text', text: 'Fix the parser' }], time: 1767225846000 }),
      JSON.stringify({
        type: 'context.append_loop_event',
        time: 1767225847000,
        event: { type: 'content.part', part: { type: 'thinking', text: 'Look first' } },
      }),
      JSON.stringify({
        type: 'context.append_loop_event',
        time: 1767225848000,
        event: { type: 'tool.call', name: 'Read', args: { path: 'a.ts' } },
      }),
      JSON.stringify({
        type: 'context.append_loop_event',
        time: 1767225849000,
        event: { type: 'tool.result', name: 'Read', result: { output: 'file body' } },
      }),
      JSON.stringify({
        type: 'context.append_loop_event',
        time: 1767225850000,
        event: { type: 'content.part', part: { type: 'text', text: 'Done.' } },
      }),
    ].join('\n')
    const { session } = parseKimi(text, '/tmp/.kimi-code/sessions/w/s/agents/main/wire.jsonl')
    expect(session?.project).toBe('shop')
    expect(session?.title).toBe('Fix the parser')
    expect(session?.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'tool', 'tool', 'assistant'])
    expect(session?.messages.at(-1)?.text).toBe('Done.')
  })
})

describe('Gemini CLI parser', () => {
  it('parses a single-document chat and skips info entries', () => {
    const doc = JSON.stringify({
      sessionId: 's1',
      cwd: '/tmp/gemini-proj',
      startTime: '2026-12-01T10:00:00Z',
      lastUpdated: '2026-12-01T10:05:00Z',
      messages: [
        { id: 'a', type: 'info', content: 'auth banner' },
        { id: 'b', timestamp: '2026-12-01T10:00:01Z', type: 'user', content: 'Hello Gemini' },
        { id: 'c', timestamp: '2026-12-01T10:00:02Z', type: 'gemini', content: 'Hello, how can I help?' },
      ],
    })
    const { session } = parseGemini(doc, '/tmp/.gemini/tmp/demo/chats/session-1.json')
    expect(session?.agent).toBe('gemini')
    expect(session?.id).toBe('gemini:s1')
    expect(session?.cwd).toBe('/tmp/gemini-proj')
    expect(session?.project).toBe('demo')
    expect(session?.messages.map((m) => m.role)).toEqual(['user', 'assistant'])
    expect(session?.title).toBe('Hello Gemini')
  })

  it('returns null when a chat only contains info entries', () => {
    const doc = JSON.stringify({ messages: [{ type: 'info', content: 'auth' }] })
    expect(parseGemini(doc, '/tmp/.gemini/tmp/demo/chats/session-2.json').session).toBeNull()
  })

  it('keeps tool calls from model messages without text content', () => {
    const doc = JSON.stringify({
      messages: [
        { type: 'user', content: 'List the files' },
        {
          type: 'gemini',
          content: '',
          toolCalls: [{ name: 'list_directory', args: { path: '.' } }],
        },
      ],
    })
    const { session } = parseGemini(doc, '/tmp/.gemini/tmp/demo/chats/session-3.json')
    expect(session?.messages.some((m) => m.role === 'tool' && m.toolName === 'list_directory')).toBe(true)
    expect(session?.title).toBe('List the files')
  })
})

describe('GitHub Copilot CLI parser', () => {
  it('turns each stored turn into a user and assistant message', () => {
    const payload = JSON.stringify({
      session: {
        id: 's1',
        cwd: '/tmp/shop',
        branch: 'main',
        summary: 'Add a health check',
        created_at: '2026-12-01T10:00:00Z',
        updated_at: '2026-12-01T10:05:00Z',
      },
      turns: [
        {
          user_message: 'Add a health check',
          assistant_response: 'Added /health.',
          timestamp: '2026-12-01T10:01:00Z',
          turn_index: 0,
        },
      ],
    })
    const { session } = parseCopilot(payload, 'copilot://s1')
    expect(session?.agent).toBe('copilot')
    expect(session?.id).toBe('copilot:s1')
    expect(session?.title).toBe('Add a health check')
    expect(session?.project).toBe('shop')
    expect(session?.messages.map((m) => m.role)).toEqual(['user', 'assistant'])
  })

  it('never crashes on a malformed payload', () => {
    expect(parseCopilot('not json', 'copilot://x').session).toBeNull()
  })
})
