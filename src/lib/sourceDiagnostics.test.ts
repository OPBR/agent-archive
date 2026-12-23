import { describe, expect, it } from 'vitest'
import type { SourceFile } from './types'
import { buildSourceDiagnostics, type SourceAttempt } from './sourceDiagnostics'

describe('buildSourceDiagnostics', () => {
  it('separates indexed sources from empty, oversized and unreadable files', () => {
    const oversizedBytes = 60 * 1024 * 1024
    const files: SourceFile[] = [
      { agent: 'claude-code', path: '/logs/indexed.jsonl', stamp: 'f:1', sizeBytes: 1000, metaBytes: 50 },
      { agent: 'codex', path: '/logs/empty.jsonl', stamp: 'f:2', sizeBytes: 200 },
      { agent: 'codex', path: '/logs/huge.jsonl', stamp: 'f:3', sizeBytes: oversizedBytes },
      { agent: 'claude-code', path: '/logs/broken.jsonl', stamp: 'f:4', sizeBytes: 300 },
      { agent: 'claude-code', path: '/logs/parse.jsonl', stamp: 'f:5', sizeBytes: 400 },
      { agent: 'claude-code', path: '/logs/snapshot.jsonl', stamp: 'snapshot:1', snapshot: true },
      {
        agent: 'opencode',
        path: 'opencode://one',
        stamp: 'v:1',
        databasePath: '/data/opencode.db',
        databaseBytes: 5000,
      },
      {
        agent: 'opencode',
        path: 'opencode://two',
        stamp: 'v:2',
        databasePath: '/data/opencode.db',
        databaseBytes: 5000,
      },
    ]
    const indexed = new Set(['/logs/indexed.jsonl', 'opencode://one', 'opencode://two'])
    const attempts = new Map<string, SourceAttempt>([
      ['/logs/empty.jsonl', { stage: 'parse', ok: true, hasSession: false, skippedLines: 0 }],
      [
        '/logs/huge.jsonl',
        {
          stage: 'read',
          ok: false,
          hasSession: false,
          skippedLines: 0,
          error: 'file over 50 MB, skipped: /logs/huge.jsonl',
        },
      ],
      [
        '/logs/broken.jsonl',
        { stage: 'read', ok: false, hasSession: false, skippedLines: 0, error: 'permission denied' },
      ],
      ['/logs/parse.jsonl', { stage: 'parse', ok: false, hasSession: false, skippedLines: 0, error: 'worker failed' }],
    ])

    const diagnostics = buildSourceDiagnostics(files, indexed, attempts)

    expect(diagnostics.indexedFiles.map((entry) => [entry.path, entry.sizeBytes])).toEqual([
      ['/logs/indexed.jsonl', 1050],
    ])
    expect(diagnostics.databases).toEqual([
      { agent: 'opencode', path: '/data/opencode.db', sizeBytes: 5000, sessionCount: 2 },
    ])
    expect(diagnostics.issues.map((issue) => [issue.path, issue.reason])).toEqual([
      ['/logs/broken.jsonl', 'unreadable'],
      ['/logs/parse.jsonl', 'parse-failed'],
      ['/logs/empty.jsonl', 'empty'],
      ['/logs/huge.jsonl', 'oversize'],
    ])
    expect(diagnostics.indexedFileBytes).toBe(1050)
    expect(diagnostics.issueBytes).toBe(200 + oversizedBytes + 300 + 400)
  })

  it('classifies cached files without an attempt as empty when no session exists', () => {
    const files: SourceFile[] = [
      { agent: 'claude-code', path: '/logs/cached.jsonl', stamp: 'f:1', sizeBytes: 10 },
      { agent: 'claude-code', path: '/logs/kept.jsonl', stamp: 'f:2', sizeBytes: 20 },
    ]
    const diagnostics = buildSourceDiagnostics(files, new Set(['/logs/kept.jsonl']), new Map())
    expect(diagnostics.issues).toEqual([
      { agent: 'claude-code', path: '/logs/cached.jsonl', reason: 'empty', sizeBytes: 10, detail: undefined },
    ])
    expect(diagnostics.indexedFiles).toHaveLength(1)
    expect(diagnostics.indexedFiles[0]?.path).toBe('/logs/kept.jsonl')
    expect(diagnostics.indexedFileBytes).toBe(20)
    expect(diagnostics.issueBytes).toBe(10)
  })

  it('reports a previously cached file as not included when the current read fails', () => {
    const file: SourceFile = { agent: 'claude-code', path: '/logs/now-broken.jsonl', stamp: 'f:2', sizeBytes: 500 }
    const attempt: SourceAttempt = {
      stage: 'read',
      ok: false,
      hasSession: false,
      skippedLines: 0,
      error: 'permission denied',
    }
    const diagnostics = buildSourceDiagnostics([file], new Set([file.path]), new Map([[file.path, attempt]]))
    expect(diagnostics.indexedFiles).toEqual([])
    expect(diagnostics.indexedFileBytes).toBe(0)
    expect(diagnostics.issues).toEqual([
      {
        agent: 'claude-code',
        path: '/logs/now-broken.jsonl',
        reason: 'unreadable',
        sizeBytes: 500,
        detail: 'permission denied',
      },
    ])
    expect(diagnostics.issueBytes).toBe(500)
  })
})
