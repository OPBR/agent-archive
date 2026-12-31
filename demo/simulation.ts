import { read, write, tr } from './state'
import type { Project } from './projects'

const testFile = 'tests/regression.test.ts'
export function files(p: Project) {
  const baseline: Record<string, string> = {
    [p.file]: p.before,
    [testFile]: '// ' + p.name + '\n',
    'README.md': '# ' + p.name + '\n' + p.question,
  }
  const changes = read<Record<string, string>>('changes:' + p.cwd, {})
  return { baseline, changes, current: { ...baseline, ...changes } }
}
function diff(p: Project) {
  const { baseline, changes } = files(p)
  return Object.entries(changes)
    .map(([file, body]) =>
      [
        '--- a/' + file,
        '+++ b/' + file,
        ...baseline[file].split('\n').map((l) => '- ' + l),
        ...body.split('\n').map((l) => '+ ' + l),
      ].join('\n'),
    )
    .join('\n')
}
export function testResult(p: Project) {
  const { changes } = files(p)
  const n = changes[testFile] ? 13 : 12
  return changes[p.file]
    ? 'PASS  ' + testFile + '\n' + n + ' passed'
    : 'FAIL  ' + testFile + '\n1 failed · ' + (n - 1) + ' passed'
}
export function response(p: Project, text: string) {
  const testing = /测试|用例|验证|回归|test|verify|check\b/i.test(text)
  const fix = /修|解决|优化|改|实现|应用|重构|处理|fix|patch|implement|update|apply|optimi|refactor/i.test(text)
  const inspect =
    /分析|解释|为什么|怎么|原因|查看|代码|explain|read|why|review|show|how|checkout|结账|jwt|sqlite/i.test(text)
  const editTest = testing && /补|加|写|生成|add|write|create|cover/i.test(text)
  const file = editTest ? testFile : p.file
  const content = editTest ? p.test : p.after
  const edit = fix || editTest
  function commit() {
    const { changes } = files(p)
    write('changes:' + p.cwd, { ...changes, [file]: content })
    return diff(p)
  }
  const help = tr(
    'This is a local simulation. Try “explain the code”, “fix the issue” or “add a test”.',
    '这是本地模拟演示。试试「解释代码」「修复问题」或「补充测试」。',
  )
  return {
    file,
    edit,
    commit,
    testing: testing || edit,
    known: testing || edit || inspect,
    message: () => {
      if (!testing && !edit && !inspect) return help
      const summary = edit
        ? tr('Updated ', '已修改 ') + file + tr('.', '。')
        : testing
          ? tr('Simulated test results', '模拟测试结果')
          : p.reason
      const code = edit ? content : testing ? testResult(p) : files(p).current[file]
      const result = testing || edit ? '\n\n' + testResult(p) : ''
      return (
        summary +
        '\n\n\x60\x60\x60' +
        (testing && !edit ? 'text' : file.endsWith('.sql') ? 'sql' : 'ts') +
        '\n' +
        code +
        '\n\x60\x60\x60' +
        (edit ? result : '')
      )
    },
  }
}

export interface Shell {
  cwd: string
  dir: string
  line: string
  log: string
  tool: string
}
export function command(p: Project, s: Shell, input: string) {
  const line = input.trim().replace(/\s+/g, ' ')
  const [verb, arg] = line.split(' ')
  const { current, changes } = files(p)
  const clean = tr('Working tree clean', '工作区干净')
  const missing = tr('No such example path', '示例路径不存在')
  if (!line) return ''
  if (line === 'pwd') return p.cwd + (s.dir ? '/' + s.dir : '')
  if (line === 'git status' || line === 'git status --short')
    return (
      Object.keys(changes)
        .map((f) => ' M ' + f)
        .join('\n') || clean
    )
  if (line === 'git diff') return diff(p) || clean
  if (line === 'pnpm test' || line === 'npm test') return testResult(p)
  if (['cd', 'ls', 'cat'].includes(verb)) {
    const segments = arg?.startsWith('/') ? [] : s.dir.split('/').filter(Boolean)
    for (const piece of (arg ?? '').replace(p.cwd, '').split('/')) {
      if (piece === '..') segments.pop()
      else if (piece && piece !== '.') segments.push(piece)
    }
    const path = segments.join('/')
    if (verb === 'cat') return Object.hasOwn(current, path) ? current[path] : missing
    const prefix = path ? path + '/' : ''
    const names = Object.keys(current)
      .filter((f) => f.startsWith(prefix))
      .map((f) => f.slice(prefix.length).split('/')[0])
    if (!names.length) return missing
    if (verb === 'ls') return [...new Set(names)].join('  ')
    s.dir = arg ? path : ''
    return ''
  }
  if (s.tool !== 'shell' && line !== 'help') {
    const reply = response(p, line)
    if (reply.edit) reply.commit()
    return reply.message()
  }
  return tr('Simulated commands', '模拟命令') + ': ls, pwd, cd, cat, git status, git diff, pnpm test, clear'
}
