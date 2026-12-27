import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  assertDeletableReleaseObject,
  buildPrunePlan,
  compareSemverTagsDesc,
  formatBytes,
  isPrunableTag,
  parseListObjectsXml,
  parseReleaseObjectKey,
} from './lib/prune-mirror.mjs'

const PREFIX = 'agent-archive'

function releaseKey(tag, name = 'asset.exe') {
  return `${PREFIX}/releases/${tag}/${name}`
}

describe('prune-mirror helpers', () => {
  it('parses paginated ListObjectsV2 XML with escaped keys and tokens', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">
  <Name>bucket</Name>
  <Prefix>agent-archive/releases/</Prefix>
  <IsTruncated>true</IsTruncated>
  <NextContinuationToken>tok&amp;1</NextContinuationToken>
  <Contents>
    <Key>agent-archive/releases/v0.2.3/a&amp;b.exe</Key>
    <LastModified>2026-12-16T00:00:00.000Z</LastModified>
    <Size>123</Size>
  </Contents>
  <Contents>
    <Key>agent-archive/releases/v0.2.4/c&#46;exe</Key>
    <Size>456</Size>
  </Contents>
</ListBucketResult>`
    expect(parseListObjectsXml(xml)).toEqual({
      objects: [
        { key: 'agent-archive/releases/v0.2.3/a&b.exe', size: 123 },
        { key: 'agent-archive/releases/v0.2.4/c.exe', size: 456 },
      ],
      nextToken: 'tok&1',
    })

    const lastPage = `<ListBucketResult><IsTruncated>false</IsTruncated><Contents><Key>k</Key><Size>1</Size></Contents></ListBucketResult>`
    expect(parseListObjectsXml(lastPage)).toEqual({ objects: [{ key: 'k', size: 1 }], nextToken: null })
    expect(parseListObjectsXml('<ListBucketResult><IsTruncated>false</IsTruncated></ListBucketResult>')).toEqual({
      objects: [],
      nextToken: null,
    })
  })

  it('rejects malformed ListObjectsV2 entries', () => {
    expect(() =>
      parseListObjectsXml('<ListBucketResult><Contents><Size>1</Size></Contents></ListBucketResult>'),
    ).toThrow(/no Key/)
    expect(() =>
      parseListObjectsXml('<ListBucketResult><Contents><Key>k</Key><Size>nope</Size></Contents></ListBucketResult>'),
    ).toThrow(/invalid Size/)
    expect(() => parseListObjectsXml('<ListBucketResult><IsTruncated>true</IsTruncated></ListBucketResult>')).toThrow(
      /continuation token/,
    )
  })

  it('recognizes release object keys and rejects non-release keys', () => {
    expect(parseReleaseObjectKey('agent-archive/releases/v0.2.3/setup.exe', PREFIX)).toEqual({
      tag: 'v0.2.3',
      name: 'setup.exe',
    })
    expect(parseReleaseObjectKey('apps/agent-archive/releases/v0.2.3/setup.exe', '/apps/agent-archive/')).toEqual({
      tag: 'v0.2.3',
      name: 'setup.exe',
    })
    expect(parseReleaseObjectKey('agent-archive/latest/setup.exe', PREFIX)).toBeNull()
    expect(parseReleaseObjectKey('agent-archive/latest.json', PREFIX)).toBeNull()
    expect(parseReleaseObjectKey('other/releases/v0.2.3/setup.exe', PREFIX)).toBeNull()
    expect(parseReleaseObjectKey('agent-archive/releases/v0.2.3/', PREFIX)).toBeNull()
    expect(parseReleaseObjectKey('agent-archive/releases/v0.2.3', PREFIX)).toBeNull()
  })

  it('sorts semver tags and formats byte counts', () => {
    expect(isPrunableTag('v0.2.3')).toBe(true)
    expect(isPrunableTag('v0.2.3-alpha.1')).toBe(false)
    expect(isPrunableTag('nightly')).toBe(false)
    expect(['v0.2.0', 'v0.10.0', 'v0.2.10', 'v0.2.3'].toSorted(compareSemverTagsDesc)).toEqual([
      'v0.10.0',
      'v0.2.10',
      'v0.2.3',
      'v0.2.0',
    ])
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(1536)).toBe('1.5 KiB')
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MiB')
    expect(formatBytes(2 * 1024 ** 3)).toBe('2.00 GiB')
  })

  it('keeps the newest tags and the live manifest tag, and ignores non-release objects', () => {
    const objects = [
      { key: releaseKey('v0.1.1'), size: 100 },
      { key: releaseKey('v0.2.0'), size: 200 },
      { key: releaseKey('v0.2.3'), size: 300 },
      { key: releaseKey('v0.2.4', 'a.exe'), size: 400 },
      { key: releaseKey('v0.2.4', 'b.exe'), size: 50 },
      { key: releaseKey('nightly'), size: 999 },
      { key: 'agent-archive/latest/setup.exe', size: 400 },
      { key: 'agent-archive/latest.json', size: 10 },
      { key: 'other/releases/v0.1.1/asset.exe', size: 1000 },
    ]
    const plan = buildPrunePlan({ objects, prefix: PREFIX, keep: 2, currentTag: 'v0.2.4' })
    expect(plan.keptTags).toEqual(['v0.2.4', 'v0.2.3'])
    expect(plan.deleteTags).toEqual(['v0.2.0', 'v0.1.1'])
    expect(plan.protectedOtherTags).toEqual(['nightly'])
    expect(plan.objects).toEqual([
      { key: releaseKey('v0.1.1'), size: 100, tag: 'v0.1.1' },
      { key: releaseKey('v0.2.0'), size: 200, tag: 'v0.2.0' },
    ])
    expect(plan.totalBytes).toBe(300)
  })

  it('always protects the current manifest tag even when outside the newest N', () => {
    const objects = [
      { key: releaseKey('v0.2.1'), size: 1 },
      { key: releaseKey('v0.2.2'), size: 2 },
      { key: releaseKey('v0.2.3'), size: 3 },
      { key: releaseKey('v0.2.4'), size: 4 },
    ]
    const plan = buildPrunePlan({ objects, prefix: PREFIX, keep: 1, currentTag: 'v0.2.2' })
    expect(plan.keptTags).toEqual(['v0.2.4', 'v0.2.2'])
    expect(plan.deleteTags).toEqual(['v0.2.3', 'v0.2.1'])

    const zeroKeep = buildPrunePlan({ objects, prefix: PREFIX, keep: 0, currentTag: 'v0.2.1' })
    expect(zeroKeep.keptTags).toEqual(['v0.2.1'])
    expect(zeroKeep.deleteTags).toEqual(['v0.2.4', 'v0.2.3', 'v0.2.2'])

    expect(() => buildPrunePlan({ objects, prefix: PREFIX, keep: -1, currentTag: 'v0.2.4' })).toThrow(/non-negative/)
    expect(() => buildPrunePlan({ objects, prefix: PREFIX, keep: 1.5, currentTag: 'v0.2.4' })).toThrow(/non-negative/)
  })

  it('wires automatic pruning with keep=4 after mirror publication', () => {
    const mirror = fs.readFileSync(new URL('../../.github/workflows/mirror-release.yml', import.meta.url), 'utf8')
    expect(mirror).toContain('node tools/mirror/prune-mirror.mjs --keep 4 --execute')
    expect(mirror).toContain("github.event_name == 'release'")
    const manual = fs.readFileSync(new URL('../../.github/workflows/prune-mirror.yml', import.meta.url), 'utf8')
    expect(manual).toContain("default: '4'")
  })

  it('refuses unsafe deletion targets', () => {
    const plan = buildPrunePlan({
      objects: [
        { key: releaseKey('v0.2.0'), size: 1 },
        { key: releaseKey('v0.2.3'), size: 1 },
        { key: releaseKey('v0.2.4'), size: 1 },
      ],
      prefix: PREFIX,
      keep: 2,
      currentTag: 'v0.2.4',
    })
    expect(assertDeletableReleaseObject(releaseKey('v0.2.0'), plan)).toEqual({ tag: 'v0.2.0', name: 'asset.exe' })
    expect(() => assertDeletableReleaseObject(releaseKey('v0.2.4'), plan)).toThrow(/current release tag/)
    expect(() => assertDeletableReleaseObject(releaseKey('v0.2.3'), plan)).toThrow(/outside prune plan/)
    expect(() => assertDeletableReleaseObject('agent-archive/latest/asset.exe', plan)).toThrow(/non-release key/)
    const fake = { ...plan, deleteTags: ['nightly'], currentTag: 'v0.2.4' }
    expect(() => assertDeletableReleaseObject(releaseKey('nightly'), fake)).toThrow(/current release tag|non-semver/)
  })
})
