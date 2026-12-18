import { describe, expect, it } from 'vitest'
import { currentPlatform, resumeCommand } from './resume'

const base = { cwd: '/work/my app' }

describe('resume command', () => {
  it('builds commands for supported agents with safe quoting', () => {
    const claude = resumeCommand(
      { ...base, id: 'claude-code:/logs/abc.jsonl', agent: 'claude-code', filePath: '/logs/abc.jsonl' },
      'posix',
    )
    expect(claude?.tool).toBe('claude')
    expect(claude?.args).toEqual(['--resume', 'abc'])
    expect(claude?.command).toBe("cd '/work/my app' && 'claude' '--resume' 'abc'")

    const codex = resumeCommand(
      {
        ...base,
        id: 'codex:/logs/rollout-2026-12-01T10-00-00-019f6881-e1d4-7362-bdf8-73b3ab84a480.jsonl',
        agent: 'codex',
        filePath: '/logs/rollout-2026-12-01T10-00-00-019f6881-e1d4-7362-bdf8-73b3ab84a480.jsonl',
      },
      'win32',
    )
    expect(codex?.args).toEqual(['resume', '019f6881-e1d4-7362-bdf8-73b3ab84a480'])
    expect(codex?.command).toBe(
      "Set-Location -LiteralPath '/work/my app'; & 'codex' 'resume' '019f6881-e1d4-7362-bdf8-73b3ab84a480'",
    )
    const apostrophe = resumeCommand(
      {
        ...base,
        cwd: "C:\\Users\\O'Brien\\my app",
        id: 'claude-code:/logs/abc.jsonl',
        agent: 'claude-code',
        filePath: '/logs/abc.jsonl',
      },
      'win32',
    )
    expect(apostrophe?.command).toBe(
      "Set-Location -LiteralPath 'C:\\Users\\O''Brien\\my app'; & 'claude' '--resume' 'abc'",
    )
  })

  it('supports OpenCode, Kimi, Gemini, Copilot and Grok Build CLI', () => {
    expect(
      resumeCommand({ ...base, id: 'opencode:ses_123', agent: 'opencode', filePath: 'opencode://ses_123' })?.args,
    ).toEqual(['--session', 'ses_123'])
    expect(
      resumeCommand(
        {
          ...base,
          id: 'kimi:/home/u/.kimi-code/sessions/ws/sess-a/agents/main/wire.jsonl',
          agent: 'kimi',
          filePath: '/home/u/.kimi-code/sessions/ws/sess-a/agents/main/wire.jsonl',
        },
        'posix',
      )?.args,
    ).toEqual(['--session', 'sess-a'])
    expect(
      resumeCommand({
        ...base,
        id: 'gemini:/tmp/chats/session-1234.json',
        agent: 'gemini',
        filePath: '/tmp/session-1234.json',
      })?.args,
    ).toEqual(['--resume', '1234'])
    expect(
      resumeCommand({ ...base, id: 'copilot:abc-123', agent: 'copilot', filePath: 'copilot://abc-123' })?.args,
    ).toEqual(['--resume=abc-123'])
    expect(
      resumeCommand({ ...base, id: 'gemini:abc-uuid', agent: 'gemini', filePath: '/tmp/chats/session-1234.json' })
        ?.args,
    ).toEqual(['--resume', 'abc-uuid'])
    expect(
      resumeCommand({
        ...base,
        id: 'grok-cli:019f',
        agent: 'grok-build',
        filePath: '/x/.grok/sessions/a/019f/updates.jsonl',
      })?.args,
    ).toEqual(['--resume', '019f'])
  })

  it('does not invent resume commands for desktop Grok Build or unknown agents', () => {
    expect(
      resumeCommand({
        ...base,
        id: 'grok-desktop:/x/.cursor/projects/a/agent-transcripts/c.jsonl',
        agent: 'grok-build',
        filePath: '/x/.cursor/projects/a/agent-transcripts/c.jsonl',
      }),
    ).toBeNull()
    expect(resumeCommand({ ...base, id: 'x', agent: 'antigravity', filePath: '/x/y.jsonl' })).toBeNull()
    expect(
      resumeCommand({ ...base, cwd: '', id: 'claude-code:/x/a.jsonl', agent: 'claude-code', filePath: '/x/a.jsonl' }),
    ).toBeNull()
  })

  it('detects Windows', () => {
    expect(currentPlatform('Mozilla/5.0 (Windows NT 10.0)')).toBe('win32')
    expect(currentPlatform('Mozilla/5.0 (Macintosh)')).toBe('posix')
  })
})
