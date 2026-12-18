import { describe, expect, it } from 'vitest'
import { inspectOpenCodeConfig, updateOpenCodeConfig } from './openCodeConfig'

describe('OpenCode JSONC config editing', () => {
  it('updates v1 configs with comments, trailing commas and unrelated servers', () => {
    const original = `{
  // keep this comment
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "context7": {
      "type": "remote",
      "url": "https://mcp.context7.com/mcp",
    },
  },
}
`
    expect(inspectOpenCodeConfig(original)).toEqual({ variant: 'v1', connected: false, valid: true })
    const added = updateOpenCodeConfig(original, 'C:\\Users\\Admin\\aa.exe', 'connect')
    expect(added.variant).toBe('v1')
    expect(added.changed).toBe(true)
    expect(added.text).toContain('// keep this comment')
    expect(added.text).toContain('"context7"')
    expect(added.text).toContain('"agent-archive"')
    expect(added.text).toContain('C:\\\\Users\\\\Admin\\\\aa.exe')
    expect(added.text).not.toContain('"servers"')
    expect(inspectOpenCodeConfig(added.text)).toMatchObject({ variant: 'v1', connected: true, valid: true })

    const removed = updateOpenCodeConfig(added.text, 'C:\\Users\\Admin\\aa.exe', 'disconnect')
    expect(removed.changed).toBe(true)
    expect(removed.text).toContain('// keep this comment')
    expect(removed.text).toContain('"context7"')
    expect(removed.text).not.toContain('agent-archive')
    expect(inspectOpenCodeConfig(removed.text).connected).toBe(false)
    expect(updateOpenCodeConfig(removed.text, 'x', 'disconnect').changed).toBe(false)
  })

  it('updates v2 configs under mcp.servers', () => {
    const original = JSON.stringify({ mcp: { servers: { other: { type: 'local', command: ['x'] } } } }, null, 2)
    const added = updateOpenCodeConfig(original, '/usr/local/bin/aa', 'connect')
    expect(added.variant).toBe('v2')
    const parsed = JSON.parse(added.text)
    expect(parsed.mcp.servers['agent-archive']).toEqual({
      type: 'local',
      command: ['/usr/local/bin/aa', 'mcp'],
    })
    expect(parsed.mcp.servers.other).toBeDefined()
    expect(inspectOpenCodeConfig(added.text)).toMatchObject({ variant: 'v2', connected: true })
    const removed = updateOpenCodeConfig(added.text, '', 'disconnect')
    expect(JSON.parse(removed.text).mcp.servers['agent-archive']).toBeUndefined()
    expect(JSON.parse(removed.text).mcp.servers.other).toBeDefined()
  })

  it('creates a v2 entry for empty configs and rejects invalid JSONC', () => {
    const added = updateOpenCodeConfig('', '/bin/aa', 'connect')
    expect(added.variant).toBe('v2')
    expect(JSON.parse(added.text).mcp.servers['agent-archive'].command).toEqual(['/bin/aa', 'mcp'])
    expect(inspectOpenCodeConfig('{ not json').valid).toBe(false)
    expect(() => updateOpenCodeConfig('{ not json', '/bin/aa', 'connect')).toThrow(/invalid OpenCode JSONC/)
  })
})
