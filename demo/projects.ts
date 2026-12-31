import { extractCodeBlocks, type AgentId, type AgentMessage, type AgentSession } from '../src/lib/types'
import { tr, read, write } from './state'

export const projects = [
  {
    name: 'orbit-shop',
    file: 'src/checkout.ts',
    topics: tr(
      'Duplicate checkout requests|Concurrent orders|Pending promises|Checkout retries|Double clicks',
      '重复提交结账请求|并发下单|请求复用|结账重试|双击处理',
    ),
    question: tr(
      'A double click on checkout creates two orders. How can we prevent it?',
      '快速双击结账按钮会生成两笔订单。怎么防止重复提交？',
    ),
    reason: tr(
      'Two clicks can enter the handler before the first request completes. Reuse its promise and clear it when the request settles.',
      '第一次请求结束前，第二次点击又进入了提交函数。可以复用正在进行的请求，并在结束后清空它。',
    ),
    before: 'export const submit = () => createOrder()',
    after:
      'let pending: Promise<Order> | undefined\n\nexport function submit() {\n  pending ??= createOrder().finally(() => {\n    pending = undefined\n  })\n  return pending\n}',
    test: 'await Promise.all([submit(), submit()])\nexpect(createOrder).toHaveBeenCalledTimes(1)',
  },
  {
    name: 'atlas-api',
    file: 'src/session.ts',
    topics: tr(
      'JWT refresh|Epoch units|Token expiry|Session validity|Expiration checks',
      'JWT 刷新|时间戳单位|令牌过期|会话有效期|过期判断',
    ),
    question: tr('Why does a fresh JWT expire immediately?', '刚签发的 JWT 为什么马上过期？'),
    reason: tr(
      'The expiry is in seconds but Date.now() uses milliseconds. Convert before comparing.',
      '过期时间以秒计，Date.now() 返回毫秒。比较前需要统一单位。',
    ),
    before: 'export const expired = (exp: number) => Date.now() >= exp',
    after: 'export const expired = (exp: number) => Date.now() >= exp * 1000',
    test: 'expect(expired(Date.now() / 1000 + 60)).toBe(false)',
  },
  {
    name: 'lumen-ui',
    file: 'src/theme.ts',
    topics: tr(
      'Dark theme|Color scheme|Theme preference|First paint|System theme',
      '深色主题|配色方案|主题偏好|首屏闪烁|系统主题',
    ),
    question: tr('How can we respect the system theme?', '怎样跟随系统主题？'),
    reason: tr('Read the preferred color scheme before the first render.', '首次渲染前读取系统的配色偏好。'),
    before: "export const theme = 'light'",
    after: "export const theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'",
    test: "expect(['dark', 'light']).toContain(theme)",
  },
  {
    name: 'relay-db',
    file: 'src/events.sql',
    topics: tr(
      'SQLite timeline|Index coverage|Database paging|Sort order|Query plans',
      'SQLite 时间线|索引覆盖|数据库分页|排序规则|查询计划',
    ),
    question: tr('How can we speed up the SQLite timeline?', '怎样加快 SQLite 时间线查询？'),
    reason: tr(
      'A composite index can filter by project and return events in chronological order.',
      '联合索引可以先按项目筛选，再按时间顺序读取事件。',
    ),
    before: 'CREATE INDEX timeline ON events(project);',
    after: 'CREATE INDEX timeline ON events(project, created_at DESC);',
    test: "expect(queryPlan).toContain('timeline')",
  },
  {
    name: 'nova-cli',
    file: 'src/args.ts',
    topics: tr(
      'CLI flags|Flag order|Argument parsing|JSON detection|JSON output',
      'CLI 参数|参数顺序|参数解析|JSON 检测|JSON 输出',
    ),
    question: tr('Why does the CLI ignore --json?', '为什么 CLI 忽略了 --json？'),
    reason: tr(
      'Inspect all flags after the script path, including flags after the command.',
      '检查脚本路径之后的全部参数，包含子命令之后的选项。',
    ),
    before: "export const json = process.argv[2] === '--json'",
    after: "export const json = process.argv.slice(2).includes('--json')",
    test: "expect(run(['list', '--json']).json).toBe(true)",
  },
  {
    name: 'studio-web',
    file: 'src/search.ts',
    topics: tr(
      'React search|Request cancellation|Stale results|Effect cleanup|Request races',
      'React 搜索|取消请求|过期结果|副作用清理|请求竞态',
    ),
    question: tr('How can React avoid displaying stale results?', 'React 如何避免显示过时的搜索结果？'),
    reason: tr('Cancel the previous task when the query changes.', '搜索词变化时取消上一个任务。'),
    before: 'useEffect(() => { lookup(query) }, [query])',
    after: 'useEffect(() => {\n  const task = lookup(query)\n  return () => task.cancel()\n}, [query])',
    test: 'expect(previous.cancel).toHaveBeenCalledOnce()',
  },
].map((p) => ({ ...p, cwd: '/demo/' + p.name, topics: p.topics.split('|') }))
export type Project = (typeof projects)[number]
export function projectFor(cwd: string) {
  return projects.find((p) => p.cwd === cwd) ?? projects[0]
}
const agents: AgentId[] = [
  'claude-code',
  'codex',
  'gemini',
  'opencode',
  'kimi',
  'copilot',
  'grok-build',
  'antigravity',
  'workbuddy',
  'openclaw',
  'dsh',
  'codebuddy',
]
const actions = tr('Fix|Test|Review|Optimize|Document', '修复|测试|审查|优化|记录').split('|')
const now = read('epoch', Date.now())
write('epoch', now)
const fence = (code: string, lang = 'ts') => '\x60\x60\x60' + lang + '\n' + code + '\n\x60\x60\x60'
function session(i: number): AgentSession {
  const project = projects[i % 6]
  const topic = project.topics[Math.floor(i / 6) % 5]
  const agent = agents[(i + Math.floor(i / 6) * 5) % agents.length]
  const title = actions[Math.floor(i / 30)] + tr(' ', '') + topic
  const key = 'example-' + (i + 1)
  const start = now - ((i * 2 + Math.floor(i / 3)) * 86400 + ((i * 17) % 23) * 3600 + 900) * 1000
  const messages: AgentMessage[] = []
  function add(role: AgentMessage['role'], text: string, toolName?: string, toolInput?: string) {
    const n = messages.length
    messages.push({
      id: key + '-' + n,
      role,
      text,
      toolName,
      toolInput,
      timestamp: new Date(start + n * 45000).toISOString(),
      codeBlocks: extractCodeBlocks(text),
    })
  }
  add('user', i < 6 ? project.question : title + ' · ' + project.file)
  if (i < 20) add('tool', project.before, 'Read', project.file)
  const action = Math.floor(i / 30)
  const context = [
    project.reason,
    tr('Cover this case in the regression suite.', '用回归测试覆盖这个场景。'),
    tr('Review the original implementation first.', '先检查原始实现。') +
      '\n\n' +
      fence(project.before) +
      '\n\n' +
      project.reason,
    project.reason,
    project.question + '\n\n' + project.reason,
  ][action]
  add(
    'assistant',
    context + '\n\n' + fence(action === 1 ? project.test : project.after, project.file.endsWith('.sql') ? 'sql' : 'ts'),
  )
  if (i < 20 || (action !== 1 && i % 3 === 0)) {
    add('user', tr('How would you test this change?', '如何验证这个改动？'))
    add(
      'assistant',
      tr('Add a regression test before changing the implementation.', '先增加一条回归测试，再修改实现。') +
        '\n\n' +
        fence(project.test),
    )
  }
  if (i < 20) {
    add('user', tr('Check the current behavior first.', '先确认目前的行为。'))
    add('tool', 'FAIL  tests/regression.test.ts\n1 failed · 11 passed', 'Bash', 'pnpm test')
    add(
      'assistant',
      tr('The regression is reproducible. I can apply the proposed change in ', '已复现问题。可以将上面的改动应用到 ') +
        project.file +
        tr(' and run the tests again.', '，再运行测试。'),
    )
  }
  return {
    id: agent + ':' + key,
    agent,
    project: project.name,
    cwd: project.cwd,
    filePath: agent === 'kimi' ? key + '/agents/main/wire.jsonl' : key + '.jsonl',
    title,
    messages,
    messageCount: messages.length,
    userMessageCount: messages.filter((m) => m.role === 'user').length,
    startedAt: messages[0].timestamp!,
    updatedAt: messages.at(-1)!.timestamp!,
  }
}
export const sessions = Array.from({ length: 150 }, (_, i) => session(i))
export const rows = sessions.map((s) => [
  s.filePath,
  s.updatedAt,
  JSON.stringify(s.messages.filter((m) => m.role === 'user').map((m) => Date.parse(m.timestamp!))),
])
export const byId = new Map(sessions.map((s) => [s.id, s]))
