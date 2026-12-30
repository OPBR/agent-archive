import {
  lazy,
  Suspense,
  type ReactNode,
  useImperativeHandle,
  useLayoutEffect,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react'
import { open } from '@tauri-apps/plugin-dialog'
import { terminalStart, terminalStop } from '../lib/backend'
import type { TFunc } from '../lib/i18n'
import { REPOSITORY_URL } from '../lib/links'
import type { TerminalExitPayload, TerminalStatus } from '../lib/terminal'
import { AGENTS, type AgentId } from '../lib/types'
import { currentPlatform, type ResumeCommand } from '../lib/resume'
import { isDesktop } from '../lib/updater'
import {
  type Navigation,
  type navigate,
  geometry,
  sessionKey,
  chatAgent,
  dock,
  moveTab,
  leaves,
  preset,
  removePane,
  resize,
  split,
  span,
  type Axis,
  type Layout,
  type Rect,
} from '../lib/workspace'
import ChatPane, { type ChatState } from './ChatPane'
import type { ChatAgent } from '../lib/chatProtocol'
import { SessionPicker } from './SessionPicker'
import type { AgentMessage, AgentSession, SessionSummary } from '../lib/types'
import { AgentIcon } from './AgentIcon'
import { useTabDrag } from './useTabDrag'
import { APP_VERSION } from '../lib/version'
import { TitleBar } from './TitleBar'
const TerminalPanel = lazy(() => import('./TerminalPanel').then((m) => ({ default: m.TerminalPanel })))
import './workspace.css'

const agents = {
  'claude-code': 'claude',
  codex: 'codex',
  gemini: 'gemini',
  opencode: 'opencode',
  kimi: 'kimi',
  copilot: 'copilot',
  'grok-build': 'grok',
} as const
const shells: Record<string, string> =
  currentPlatform() === 'win32'
    ? { powershell: 'PowerShell', 'git-bash': 'Git Bash', cmd: 'CMD', wsl: 'WSL', pwsh: 'PowerShell 7' }
    : { bash: 'Bash', zsh: 'Zsh', fish: 'Fish', sh: 'sh', pwsh: 'PowerShell' }
type Place = 'single' | 'replace' | Axis
type Tab = 'agent' | 'shell' | 'history'
export type ResumeTask = {
  agent: AgentId
  title: string
  spec: ResumeCommand
  history?: AgentMessage[]
}
type Task = {
  key: string
  id: string | null
  agent: AgentId | null
  title: string
  cwd: string
  tool: string
  shell?: string
  args: string[]
  status: TerminalStatus
  code?: number
  error?: string
  chat?: ChatAgent
  phase?: ChatState
  dirty?: boolean
  closing?: boolean
  history?: AgentMessage[]
  reference?: { session: AgentSession; spec: ResumeCommand | null }
  sessionKey?: string
}
export interface WorkspaceHandle {
  switchSession: (spec: ResumeCommand) => boolean
  compare: (session: AgentSession, spec: ResumeCommand | null) => void
}
type Props = {
  t: TFunc
  theme: 'dark' | 'light'
  framed: boolean
  navigation: Navigation
  go: (action: Parameters<typeof navigate>[1]) => void
  collapsed: boolean
  onCollapse: () => void
  onLanguage: () => void
  onGuide: () => void
  onSearch: () => void
  onArchive: (path: string, id?: string) => void
  renderReference: (session: AgentSession) => ReactNode
  settings: ReactNode
  updateHint?: string
  folders: string[]
  sessions: SessionSummary[]
  loadSession: (summary: SessionSummary) => Promise<AgentSession | null>
  resume: ResumeTask | null
  onChatFinish: () => void
  onTheme: () => void
  onDismissResume: () => void
  handle: RefObject<WorkspaceHandle | null>
  exit: RefObject<((event: TerminalExitPayload) => void) | null>
}
const nameOf = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path
const positions = { single: 'wsOnly', x: 'wsRight', y: 'wsDown', replace: 'wsReplace' } as const
const tabs = { agent: 'wsAgent', shell: 'wsShell', history: 'wsContinue' } as const
const boxStyle = (r: Rect) => ({ left: r.left + '%', top: r.top + '%', width: r.width + '%', height: r.height + '%' })
const paths = {
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  settings: 'M4 6h5m4 0h7M4 12h10m4 0h2M4 18h2m4 0h10M9 4v4m7 2v4m-8 2v4',
  guide: 'M3 4q4-2 9 1 5-3 9-1v15q-4-2-9 1-5-3-9-1zM12 5v15',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3',
  sidebar: 'M3 4h18v16H3zM9 4v16',
  shell: 'M4 6l6 6-6 6M12 18h8',
  star: 'M12 2.5l2.94 5.96 6.58.96-4.76 4.64 1.12 6.55L12 17.52 6.12 20.61l1.12-6.55L2.48 9.42l6.58-.96Z',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  moon: 'M21 13a9 9 0 0 1-10-10 9 9 0 1 0 10 10Z',
  x: 'M3 4h18v16H3zM12 4v16',
  y: 'M3 4h18v16H3zM3 12h18',
  grid: 'M3 4h18v16H3zM3 12h18M12 4v16',
  single: 'M3 4h18v16H3z',
  zoom: 'M4 10V4h6M14 4h6v6M20 14v6h-6M10 20H4v-6',
  hide: 'M5 12h14',
  close: 'M5 5l14 14M19 5L5 19',
  folder: 'M2 6h8l2 2h10v12H2z',
  history: 'M3 4v6h6M3 10a9 9 0 1 1 2 8M12 7v5l3 2',
  chart: 'M5 20V9M12 20V4M19 20v-7',
  agent: 'M12 2Q12 12 22 12Q12 12 12 22Q12 12 2 12Q12 12 12 2Z',
  add: 'M12 4v16M4 12h16',
  back: 'M10 5l-7 7 7 7M3 12h18',
}
function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={paths[name]} />
    </svg>
  )
}
function Mark({ task }: { task: Task }) {
  if (task.reference) return <Icon name="lock" />
  return task.agent ? <AgentIcon agent={task.agent} /> : <Icon name="shell" />
}

export default function Workspace({
  t,
  theme,
  framed,
  navigation,
  go,
  collapsed,
  onCollapse,
  onLanguage,
  onGuide,
  onSearch,
  onArchive,
  renderReference,
  settings,
  updateHint,
  folders,
  sessions,
  loadSession,
  resume,
  onChatFinish,
  onTheme,
  onDismissResume,
  exit,
  handle,
}: Props) {
  const [tasks, setTasks] = useState<Task[]>([])
  const [tree, setTree] = useState<Layout | null>(null)
  const [focus, setFocus] = useState('')
  const [zoom, setZoom] = useState(false)
  const tabStrip = useRef<HTMLDivElement>(null)
  const visible = navigation.page === 'workspace'
  const themeLabel = t(theme === 'dark' ? 'themeLight' : 'themeDark')
  const preferences = useRef<HTMLDialogElement>(null)
  const [menu, setMenu] = useState(false)
  const [tab, setTab] = useState<Tab | null>(null)
  const [placement, setPlace] = useState<Place | null>(null)
  const [cli, setCli] = useState(false)
  const [agent, setAgent] = useState<keyof typeof agents>('claude-code')
  const [profile, setProfile] = useState(Object.keys(shells)[0])
  const [custom, setCustom] = useState('')
  const [directory, setDirectory] = useState('')
  const [projects, setProjects] = useState<string[]>([])
  const [project, setProject] = useState('')
  const [title, setTitle] = useState('')
  const [filter, setFilter] = useState('')
  const [error, setError] = useState('')
  const [solo, setSolo] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const board = useRef<HTMLDivElement>(null)
  const next = useRef(0)
  const early = useRef(new Map<string, TerminalExitPayload>())
  const starting = useRef(0)
  const opened = new Map<string, string>()
  for (const task of tasks) {
    if (task.sessionKey && (task.status === 'running' || task.status === 'starting'))
      opened.set(task.sessionKey, task.key)
  }
  const active = tasks.find((task) => task.key === focus)
  const cwd = project || active?.cwd || folders[0] || ''
  const ids = leaves(tree)
  const [boardSize, setBounds] = useState({ width: 0, height: 0 })
  useEffect(() => {
    if (!board.current || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width) setBounds({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(board.current)
    return () => observer.disconnect()
  }, [])
  const { panes, dividers } = geometry(zoom ? focus : tree, boardSize)
  const groups = useMemo(
    () => [...new Set([...projects, ...tasks.map((task) => task.cwd), ...folders.slice(0, 6)])],
    [projects, tasks, folders],
  )
  const drag = useTabDrag((source, to) => {
    if (to.kind === 'tab') {
      setTasks((all) => moveTab(all, source, to.key, to.after))
      return
    }
    if (to.kind === 'empty') {
      display(source, 'single')
      return
    }
    if (to.key === source || !ids.includes(to.key)) return
    const nextTree = dock(tree, source, to.key, to.zone)
    if (nextTree === tree) return
    setTree(nextTree)
    setFocus(source)
    setProject('')
    setZoom(false)
  })
  const preview = drag.preview
  const dest = preview?.to
  const dragged = tasks.find((task) => task.key === preview?.source)
  const full = ids.length >= 4 && !ids.includes(preview?.source ?? '')
  const hidden = tasks.filter((task) => !ids.includes(task.key))
  const place: Place = placement ?? (tree ? (ids.length < 4 ? 'x' : 'replace') : 'single')
  const mode = resume ? 'agent' : tab
  const selectedAgent = resume?.agent ?? agent
  const supportsChat = mode === 'agent' && chatAgent(selectedAgent, false)
  const previewChat = supportsChat && !cli ? supportsChat : undefined
  const choose = (kind: Tab, at: Place = tree ? 'replace' : 'single', independent = false, dir = cwd) => {
    setMenu(false)
    setTab(kind)
    setTitle('')
    setDirectory(dir)
    setPlace(at)
    setSolo(independent)
    setError('')
  }
  const dismiss = () => {
    setTab(null)
    setCli(false)
    setPlace(null)
    setSolo(false)
    onDismissResume()
    setError('')
  }
  useEffect(() => {
    if (!menu) return
    const outside = (event: PointerEvent) => {
      if (!(event.target as Element).closest('.ws-create')) setMenu(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [menu])
  useEffect(() => {
    const el = dialog.current
    if (mode && !el?.open) el?.showModal()
    if (!mode && el?.open) el.close()
  }, [mode])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (document.querySelector('dialog[open], [aria-modal="true"]')) return
      if (e.altKey && e.code === 'KeyT' && !mode) {
        e.preventDefault()
        choose('shell')
      }
      if (e.key === 'Escape' && !mode) {
        if (preview) {
          drag.cancel()
          return
        }
        setMenu(false)
        if (visible) setZoom(false)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  useEffect(() => {
    exit.current = (event) => {
      if (starting.current) early.current.set(event.id, event)
      setTasks((all) =>
        all.map((task) => (task.id === event.id ? { ...task, status: 'exited', code: event.code } : task)),
      )
    }
    return () => {
      exit.current = null
    }
  }, [exit])
  const update = (key: string, change: Partial<Task>) =>
    setTasks((all) => all.map((task) => (task.key === key ? { ...task, ...change } : task)))
  async function run(task: Task) {
    starting.current++
    update(task.key, { status: 'starting', id: null, error: undefined, code: undefined })
    try {
      const { id } = await terminalStart({
        tool: task.tool,
        shell: task.shell,
        cwd: task.cwd,
        args: task.args,
        rows: 24,
        cols: 80,
      })
      const ended = early.current.get(id)
      update(task.key, { id, status: ended ? 'exited' : 'running', code: ended?.code })
    } catch (err) {
      update(task.key, { status: 'error', error: String(err) })
    } finally {
      if (!--starting.current) early.current.clear()
    }
  }
  function display(key: string, at: Place) {
    go('workspace')
    // Native dialogs restore focus to the opener, which can be in another pane.
    // Let that happen before selecting the requested tab.
    if (dialog.current?.open) dialog.current.close()
    setZoom(false)
    setFocus(key)
    setProject('')
    setFilter('')
    if (ids.includes(key)) {
      if (at === 'single') setTree(key)
      return
    }
    if (!tree || at === 'single') setTree(key)
    else if (at === 'replace') setTree(replace(tree, focus, key))
    else setTree(split(tree, focus, key, at))
  }
  function switchTo(key: string) {
    display(key, 'replace')
    dismiss()
  }
  useImperativeHandle(handle, () => ({
    switchSession(spec) {
      const key = opened.get(sessionKey(spec))
      if (!key) return false
      switchTo(key)
      return true
    },
    compare(session, spec) {
      const existing =
        (spec && opened.get(sessionKey(spec))) || tasks.find((task) => task.reference?.session.id === session.id)?.key
      if (existing && ids.includes(existing)) return display(existing, 'replace')
      if (ids.length >= 4) {
        window.alert(t('wsLimit'))
        return
      }
      const key = existing || String(++next.current)
      if (!existing) {
        setTasks((all) => [
          ...all,
          {
            key,
            id: null,
            agent: session.agent,
            title: session.title,
            cwd: session.cwd,
            tool: spec?.tool ?? '',
            args: [],
            status: 'running',
            reference: { session, spec },
          },
        ])
      }
      display(key, tree ? 'x' : 'single')
    },
  }))
  function launch(target = resume) {
    if (!isDesktop()) return
    const running = target && opened.get(sessionKey(target.spec))
    if (running) return switchTo(running)
    const ai = !!target || mode === 'agent'
    const chat = target ? chatAgent(target.agent, cli) : ai ? chatAgent(agent, cli) : undefined
    const reference =
      target &&
      tasks.find((task) => task.reference?.spec && sessionKey(task.reference.spec) === sessionKey(target.spec))
    const task: Task = {
      key: reference?.key ?? String(++next.current),
      id: null,
      status: chat ? 'running' : 'starting',
      chat,
      phase: chat ? 'ready' : undefined,
      history: chat ? target?.history : undefined,
      agent: target?.agent ?? (ai ? agent : null),
      title: target?.title || title.trim() || (ai ? AGENTS[agent].label : shells[profile] || nameOf(custom)),
      cwd: target?.spec.cwd ?? directory.trim(),
      args: target?.spec.args ?? [],
      tool: target?.spec.tool ?? (ai ? agents[agent] : 'shell'),
      shell: ai ? undefined : profile === 'custom' ? custom.trim() : profile,
      sessionKey: target ? sessionKey(target.spec) : undefined,
    }
    setTasks((all) => (reference ? all.map((x) => (x.key === reference.key ? task : x)) : [...all, task]))
    display(task.key, reference && ids.includes(reference.key) ? 'replace' : place)
    dismiss()
    if (!chat) void run(task)
  }
  function hide(key: string) {
    setTree((current) => removePane(current, key))
    setZoom(false)
    setFocus((current) => (current === key ? (leaves(removePane(tree, key))[0] ?? '') : current))
  }
  // A terminal stop may finish after the user has switched tabs or changed the split.
  const removeTab = useRef<(key: string) => void>(() => {})
  useLayoutEffect(() => {
    removeTab.current = (key) => {
      if (ids.includes(key)) {
        const rest = removePane(tree, key)
        const inView = leaves(rest)
        const index = tasks.findIndex((task) => task.key === key)
        const neighbor =
          tasks.slice(index + 1).find((task) => !task.closing) ??
          tasks.slice(0, index).findLast((task) => !task.closing)
        setTree((current) => removePane(current, key) ?? neighbor?.key ?? null)
        if (focus === key) setFocus(inView[Math.min(ids.indexOf(key), inView.length - 1)] ?? neighbor?.key ?? '')
        if (focus === key || inView.length < 2) setZoom(false)
      }
      setTasks((all) => all.filter((task) => task.key !== key))
    }
  })
  async function close(task: Task) {
    if (task.status === 'starting' || task.closing) return
    const prompt = task.dirty
      ? 'wsDiscardDraft'
      : task.phase === 'busy' || task.phase === 'waiting'
        ? 'chatClose'
        : null
    if (prompt && !window.confirm(t(prompt, { name: task.title }))) return
    if (task.status === 'running' && task.id) {
      if (!window.confirm(t('wsStop', { name: task.title }))) return
      update(task.key, { closing: true })
      try {
        await terminalStop(task.id)
      } catch (err) {
        update(task.key, { closing: false })
        setError(String(err))
        return
      }
    }
    removeTab.current(task.key)
  }
  async function browse(kind: 'project' | 'directory' | 'file') {
    setMenu(false)
    try {
      const path = await open({ directory: kind !== 'file', multiple: false })
      if (typeof path !== 'string') return
      if (kind === 'file') setCustom(path)
      else if (kind === 'directory') setDirectory(path)
      else {
        setProjects((all) => [path, ...all])
        selectProject(path)
      }
    } catch {
      setError(t('wsPickFailed'))
    }
  }
  function selectProject(path: string) {
    go('workspace')
    const keys = tasks
      .filter((x) => x.cwd === path)
      .slice(0, 4)
      .map((x) => x.key)
    setTree(preset(keys, 'y'))
    setFocus(keys[0] ?? '')
    setProject(path)
    setZoom(false)
  }
  function layout(n: number) {
    const keys = [...ids, ...hidden.map((x) => x.key)].slice(0, n)
    if (n === 1 && focus) keys[0] = focus
    setTree(preset(keys, n === 4 ? 'y' : 'x'))
    setFocus(keys.includes(focus) ? focus : (keys[0] ?? ''))
    setZoom(false)
    setProject('')
    if (!keys.length) choose('agent', 'single')
    else if (keys.length === 1 && n > 1) choose('shell', 'x', false, tasks.find((x) => x.key === keys[0])?.cwd)
  }
  const actions = (['agent', 'shell', 'history'] as const).map((k) => (
    <button key={k} onClick={() => choose(k)}>
      <Icon name={k} />
      {t(tabs[k])}
    </button>
  ))
  const matches = (v: string) => v.toLowerCase().includes(filter.toLowerCase())
  const shown = groups.filter((path) => matches(path) || tasks.some((x) => x.cwd === path && matches(x.title)))
  const splitAt = (task: Task, axis: Axis) => {
    setFocus(task.key)
    choose(task.agent ? 'shell' : 'agent', axis, false, task.cwd)
  }
  const statusText = (task: Task) => {
    if (task.reference) return t('wsReadOnly')
    if (task.phase === 'busy') return t('chatBusy')
    if (task.phase === 'waiting') return t('chatWaiting')
    if (task.phase === 'failed') return t('chatError')
    if (task.chat) return t('chatMode')
    return t(
      (
        {
          starting: 'terminalStatusStarting',
          running: 'terminalStatusRunning',
          exited: 'terminalStatusExited',
          error: 'terminalStatusError',
        } as const
      )[task.status],
    )
  }
  const paneActions = (task: Task) => (
    <>
      {(['x', 'y'] as const).map((axis) => (
        <button
          key={axis}
          title={t(ids.length >= 4 ? 'wsLimit' : positions[axis])}
          aria-label={t(positions[axis])}
          disabled={ids.length >= 4}
          onClick={() => splitAt(task, axis)}
        >
          <Icon name={axis} />
        </button>
      ))}
      {ids.length > 1 && (
        <button
          title={t(zoom ? 'terminalRestore' : 'terminalMaximize')}
          onClick={() => {
            setFocus(task.key)
            setZoom(!zoom)
          }}
        >
          <Icon name={zoom ? 'grid' : 'zoom'} />
        </button>
      )}
      <button title={t('wsHide')} onClick={() => hide(task.key)}>
        <Icon name="hide" />
      </button>
      <button
        title={t('terminalClose')}
        disabled={task.status === 'starting' || task.closing}
        onClick={() => void close(task)}
      >
        <Icon name="close" />
      </button>
    </>
  )
  useEffect(() => {
    tabStrip.current
      ?.querySelector('.ws-tab.active,.ws-page-tab.active')
      ?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' })
  }, [focus, navigation.page, collapsed, tasks.length, panes.size])
  const runningCount = tasks.filter(
    (task) =>
      !task.reference && (task.chat ? task.phase === 'busy' || task.phase === 'waiting' : task.status === 'running'),
  ).length
  const recent = filter ? sessions.filter((s) => matches(s.title) || matches(s.cwd)).slice(0, 4) : sessions.slice(0, 4)
  const toggleLabel = t(collapsed ? 'expandSidebar' : 'collapseSidebar')
  const top = (
    <div className="ws-top">
      <div className="ws-project">
        <div className="titlebar-brand">
          <img className="titlebar-logo" src="/logo.png" alt="" width={23} height={23} draggable={false} />
          <span>Agent Archive</span>
        </div>
        <button title={toggleLabel} aria-label={toggleLabel} aria-expanded={!collapsed} onClick={onCollapse}>
          <Icon name="sidebar" />
        </button>
      </div>
      <div
        className="ws-tabs"
        ref={tabStrip}
        onWheel={(e) => {
          e.currentTarget.scrollLeft += e.deltaY
        }}
      >
        {tasks.map((task) => (
          <div
            key={task.key}
            data-key={task.key}
            data-insert={
              dest?.kind === 'tab' && dest.key === task.key && task.key !== preview?.source
                ? dest.after
                  ? 'after'
                  : 'before'
                : undefined
            }
            className={visible && focus === task.key ? 'ws-tab active' : 'ws-tab'}
            onMouseDown={(e) => {
              if (e.button === 1) e.preventDefault()
            }}
            onAuxClick={(e) => {
              if (e.button === 1) {
                e.preventDefault()
                void close(task)
              }
            }}
          >
            <button
              className="ws-tab-select"
              title={task.title + ' · ' + task.cwd}
              aria-pressed={visible && focus === task.key}
              {...drag.bind(task.key, () => display(task.key, 'replace'))}
            >
              <Mark task={task} />
              <span>{task.title}</span>
              <i className={task.reference ? 'reference' : (task.phase ?? task.status)} title={statusText(task)} />
            </button>
            <button
              className="ws-tab-close"
              title={t('wsCloseTab', { name: task.title })}
              aria-label={t('wsCloseTab', { name: task.title })}
              disabled={task.status === 'starting' || task.closing}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void close(task)}
            >
              <Icon name="close" />
            </button>
          </div>
        ))}
        {(['history', 'insights'] as const).map((page) => {
          if (!navigation[page]) return null
          const name = t(page === 'history' ? 'wsHistory' : 'insTitle')
          const selected = navigation.page === page
          return (
            <div key={page} className={selected ? 'ws-page-tab active' : 'ws-page-tab'}>
              <button
                aria-label={t(page === 'history' ? 'wsArchiveTab' : 'wsStatsTab')}
                aria-pressed={selected}
                onClick={() => go(page)}
              >
                <Icon name={page === 'history' ? 'history' : 'chart'} />
                <span>{name}</span>
              </button>
              <button
                className="ws-tab-close"
                aria-label={t('wsClosePage', { name })}
                title={t('wsClosePage', { name })}
                onClick={() => go(page === 'history' ? 'closeHistory' : 'closeInsights')}
              >
                <Icon name="close" />
              </button>
            </div>
          )
        })}
      </div>
      <div className="ws-create">
        <button title={t('wsNew')} aria-label={t('wsNew')} aria-expanded={menu} onClick={() => setMenu(!menu)}>
          <Icon name="add" />
        </button>
        {menu && (
          <div className="ws-menu">
            {actions}
            <button disabled={!isDesktop()} onClick={() => void browse('project')}>
              <Icon name="folder" />
              {t('wsProject')}
            </button>
            <button onClick={() => choose('agent', 'single', true)}>
              <Icon name="single" />
              {t('wsIndependent')}
            </button>
          </div>
        )}
      </div>

      <div className="ws-drag" />
      {visible && panes.size === 1 && active && <div className="ws-single-actions">{paneActions(active)}</div>}
      <div hidden={!visible} className="ws-tools" title={t('wsCount', { n: panes.size })}>
        {(['single', 'x', 'grid'] as const).map((k, i) => (
          <button
            title={t((['wsOnly', 'wsPair', 'wsGrid'] as const)[i])}
            aria-label={t((['wsOnly', 'wsPair', 'wsGrid'] as const)[i])}
            key={k}
            className={panes.size === [1, 2, 4][i] ? 'chosen' : ''}
            onClick={() => layout([1, 2, 4][i])}
          >
            <Icon name={k} />
          </button>
        ))}
      </div>
    </div>
  )
  return (
    <div className={collapsed ? 'ws folded' : 'ws'}>
      {framed ? <TitleBar t={t}>{top}</TitleBar> : <div className="ws-frame">{top}</div>}
      <nav>
        <div className="ws-quick">
          <button
            className="btn primary"
            title={t('wsCreate')}
            aria-label={t('wsCreate')}
            onClick={() => choose('agent')}
          >
            <Icon name="add" />
            <span>{t('wsCreate')}</span>
          </button>
          <button title={t('searchAria')} aria-label={t('searchAria')} onClick={onSearch}>
            <Icon name="search" />
          </button>
        </div>
        {(['workspace', 'history', 'insights'] as const).map((page) => {
          const label = t(page === 'workspace' ? 'wsTitle' : page === 'history' ? 'wsHistory' : 'insTitle')
          return (
            <button
              key={page}
              aria-current={navigation.page === page ? 'page' : undefined}
              className={[
                'ws-destination',
                page === 'workspace' ? 'ws-entry' : '',
                navigation.page === page ? 'chosen' : '',
              ].join(' ')}
              title={page === 'workspace' && runningCount ? label + ' · ' + t('wsLive', { n: runningCount }) : label}
              aria-description={page === 'workspace' && runningCount ? t('wsLive', { n: runningCount }) : undefined}
              aria-label={label}
              disabled={page === 'insights' && !isDesktop()}
              onClick={() => go(page)}
            >
              <Icon name={page === 'workspace' ? 'grid' : page === 'history' ? 'history' : 'chart'} />
              <span>{label}</span>
              {page === 'workspace' && runningCount > 0 && (
                <span className="ws-running" aria-hidden="true">
                  {runningCount}
                </span>
              )}
            </button>
          )
        })}
        <div className="ws-library">
          <input
            type="search"
            placeholder={t('wsFind')}
            aria-label={t('wsFind')}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <small>{t('wsTasks')}</small>
          <div className="ws-list">
            {!shown.length && filter && <small>{t('wsNoMatch')}</small>}
            {shown.map((path) => (
              <div key={path}>
                <div className="ws-project-row">
                  <button className="ws-folder" title={path} onClick={() => selectProject(path)}>
                    <Icon name="folder" />
                    <b>{nameOf(path)}</b>
                  </button>
                  <button
                    title={t('wsGoProject', { name: path })}
                    aria-label={t('wsGoProject', { name: path })}
                    onClick={() => onArchive(path)}
                  >
                    <Icon name="history" />
                  </button>
                </div>
                {tasks
                  .filter((x) => x.cwd === path && (matches(path) || matches(x.title)))
                  .map((task) => (
                    <button
                      className={visible && focus === task.key ? 'chosen' : ''}
                      key={task.key}
                      title={task.title}
                      onClick={() => display(task.key, 'replace')}
                    >
                      <Mark task={task} />
                      <span>{task.title}</span>
                      <i
                        className={task.reference ? 'reference' : (task.phase ?? task.status)}
                        title={statusText(task)}
                      />
                    </button>
                  ))}
              </div>
            ))}
            {!!recent.length && (
              <>
                <small>{t('wsRecent')}</small>
                {recent.map((s) => (
                  <button key={s.id} className="ws-recent" title={s.title} onClick={() => onArchive('', s.id)}>
                    <AgentIcon agent={s.agent} size={15} />
                    <span>{s.title}</span>
                  </button>
                ))}
              </>
            )}
          </div>
        </div>
        <footer>
          <div className="ws-footer-tools">
            <button
              className="ws-settings-trigger"
              aria-label={t('wsSettings')}
              aria-haspopup="dialog"
              aria-description={updateHint}
              title={updateHint ? t('wsSettings') + ' · ' + updateHint : t('wsSettings')}
              onClick={() => preferences.current?.showModal()}
            >
              <Icon name="settings" />
              <span>{t('wsSettings')}</span>
            </button>
            <button aria-label={t('guideTitle')} title={t('guideTitle')} onClick={onGuide}>
              <Icon name="guide" />
            </button>
            <button aria-label={t('languageAria')} title={t('languageAria')} onClick={onLanguage}>
              {t('languageButton')}
            </button>
            <button onClick={onTheme} title={themeLabel} aria-label={themeLabel}>
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
              {!collapsed && <span>{themeLabel}</span>}
            </button>
          </div>
        </footer>
      </nav>
      <dialog className="ws-settings" ref={preferences} aria-label={t('wsSettings')}>
        <div className="ws-row">
          <strong>{t('wsSettings')}</strong>
          <small>v{APP_VERSION}</small>
          <button aria-label={t('close')} onClick={() => preferences.current?.close()}>
            ×
          </button>
        </div>
        <div
          onClick={(e) => {
            if ((e.target as Element).closest('button')) preferences.current?.close()
          }}
        >
          {settings}
        </div>
      </dialog>
      <main hidden={!visible}>
        {error && !mode && (
          <button role="alert" onClick={() => setError('')}>
            {error} ×
          </button>
        )}
        <div className="ws-scroll">
          <div
            className="ws-board"
            ref={board}
            style={{ minWidth: span(zoom ? focus : tree, 'x') * 310, minHeight: span(zoom ? focus : tree, 'y') * 184 }}
          >
            {!tree && (
              <div className="ws-empty">
                <img src="/logo.png" width={64} height={64} alt="" draggable={false} />
                <h2>{t('wsEmpty')}</h2>
                <p>{t(isDesktop() ? 'wsHint' : 'wsUnavailable')}</p>
                <div>{actions}</div>
                <a className="ws-star" href={REPOSITORY_URL} target="_blank" rel="noopener noreferrer">
                  <Icon name="star" />
                  {t('wsStar')}
                </a>
              </div>
            )}
            {tasks.map((task) => {
              const box = panes.get(task.key)
              const selected = focus === task.key
              return (
                <section
                  key={task.key}
                  data-key={task.key}
                  hidden={!box}
                  style={box && boxStyle(box)}
                  className={selected ? 'ws-pane current' : 'ws-pane'}
                  onPointerDown={() => {
                    setFocus(task.key)
                    setProject('')
                  }}
                  onFocus={() => setFocus(task.key)}
                >
                  <div>
                    {panes.size > 1 && (
                      <div className="ws-bar">
                        <Mark task={task} />
                        <b title={task.title + ' · ' + task.cwd}>{task.title}</b>
                        <i
                          className={task.reference ? 'reference' : (task.phase ?? task.status)}
                          title={statusText(task)}
                        />
                        {paneActions(task)}
                      </div>
                    )}
                    {task.reference ? (
                      <>
                        <div className="ws-reference">{renderReference(task.reference.session)}</div>
                        <div className="ws-reference-footer">
                          <Icon name="lock" />
                          {t('wsReadOnly')}
                          {task.reference.spec && (
                            <button
                              className="btn primary"
                              onClick={() => {
                                const ref = task.reference
                                if (ref?.spec)
                                  launch({
                                    agent: ref.session.agent,
                                    title: task.title,
                                    spec: ref.spec,
                                    history: ref.session.messages,
                                  })
                              }}
                            >
                              {t('wsContinueHere')}
                            </button>
                          )}
                        </div>
                      </>
                    ) : task.chat ? (
                      <ChatPane
                        agent={task.chat}
                        cwd={task.cwd}
                        resume={task.args[1]}
                        history={task.history}
                        t={t}
                        active={visible && selected && !!box && !mode}
                        onSession={(id) =>
                          update(task.key, {
                            sessionKey: sessionKey({
                              tool: task.tool,
                              args: [task.chat === 'codex' ? 'resume' : '--resume', id],
                            }),
                          })
                        }
                        onState={(phase) => update(task.key, { phase })}
                        onDraft={(dirty) => update(task.key, { dirty })}
                        onFinish={onChatFinish}
                      />
                    ) : task.status === 'error' ? (
                      <div className="ws-failure" role="alert">
                        {t('wsFailed', { name: task.shell || task.tool })}
                        <p>{task.error}</p>
                      </div>
                    ) : (
                      <Suspense fallback={<small>{t('terminalLoading')}</small>}>
                        <TerminalPanel
                          embedded
                          session={task}
                          active={visible && selected && !!box && !mode}
                          theme={theme}
                          t={t}
                        />
                      </Suspense>
                    )}
                    {(task.status === 'exited' || task.status === 'error') && (
                      <div className="ws-retry">
                        {task.status === 'exited' && t('wsExit', { code: task.code ?? 0 })}
                        <button onClick={() => void run(task)}>{t('terminalRestart')}</button>
                      </div>
                    )}
                  </div>
                  {dest?.kind === 'pane' && dest.key === task.key && task.key !== preview?.source && (
                    <div className={'ws-dock ' + dest.zone}>
                      <span>
                        {full && dest.zone !== 'center'
                          ? t('wsLimit')
                          : dest.zone === 'center'
                            ? t(ids.includes(preview?.source ?? '') ? 'wsSwap' : 'wsReplace')
                            : t(
                                ({ left: 'wsLeft', right: 'wsRight', top: 'wsUp', bottom: 'wsDown' } as const)[
                                  dest.zone
                                ],
                              )}
                      </span>
                    </div>
                  )}
                </section>
              )
            })}
            {dividers.map(({ path, box, axis, ratio }) => {
              const x = axis === 'x'
              return (
                <div
                  key={path}
                  role="separator"
                  aria-label={t('terminalResize')}
                  aria-orientation={x ? 'vertical' : 'horizontal'}
                  className={'ws-divider ' + axis}
                  style={{
                    ...boxStyle(box),
                    ...(x
                      ? { left: box.left + box.width * ratio + '%', width: 8 }
                      : { top: box.top + box.height * ratio + '%', height: 8 }),
                  }}
                  onPointerDown={(e) => {
                    e.preventDefault()
                    e.currentTarget.setPointerCapture(e.pointerId)
                  }}
                  onPointerMove={(e) => {
                    if (!e.currentTarget.hasPointerCapture(e.pointerId) || !board.current || !tree) return
                    const bounds = board.current.getBoundingClientRect()
                    const value = x
                      ? (((e.clientX - bounds.left) / bounds.width) * 100 - box.left) / box.width
                      : (((e.clientY - bounds.top) / bounds.height) * 100 - box.top) / box.height
                    setTree(resize(tree, path, value))
                  }}
                />
              )
            })}
          </div>
        </div>
      </main>
      {preview && dragged && (
        <div aria-hidden className="ws-ghost" style={{ left: preview.x, top: preview.y }}>
          <Mark task={dragged} />
          <b>{dragged.title}</b>
        </div>
      )}
      <dialog ref={dialog} onCancel={dismiss} aria-label={t(resume ? 'wsResume' : 'wsAdd')}>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (mode !== 'history') launch()
          }}
        >
          <div className="ws-row">
            <strong>{t(resume ? 'wsResume' : solo ? 'wsIndependent' : 'wsAdd')}</strong>
            <button type="button" aria-label={t('close')} onClick={dismiss}>
              ×
            </button>
          </div>
          {!resume && (
            <div className="ws-options">
              {(Object.keys(tabs) as Tab[]).map((k) => (
                <button type="button" key={k} className={mode === k ? 'chosen' : ''} onClick={() => setTab(k)}>
                  {t(tabs[k])}
                </button>
              ))}
            </div>
          )}
          {solo && !resume && <small>{t('wsSolo')}</small>}
          {tree && !solo && (
            <>
              <small>{t('wsPlace')}</small>
              <div className="ws-options">
                {(Object.keys(positions) as Place[]).map((k) => (
                  <button
                    type="button"
                    key={k}
                    className={place === k ? 'chosen' : ''}
                    disabled={ids.length >= 4 && (k === 'x' || k === 'y')}
                    onClick={() => setPlace(k)}
                  >
                    {t(positions[k])}
                  </button>
                ))}
              </div>
            </>
          )}
          {mode === 'history' ? (
            <SessionPicker
              t={t}
              directory={directory.trim() || cwd}
              sessions={sessions}
              loadSession={loadSession}
              opened={opened}
              onSwitch={switchTo}
              onResume={launch}
              cli={cli}
              setCli={setCli}
            />
          ) : (
            <>
              {resume ? (
                <p>
                  <AgentIcon agent={resume.agent} /> {resume.title}
                  <br />
                  {resume.spec.cwd}
                </p>
              ) : (
                <>
                  <div className="ws-options">
                    {mode === 'agent'
                      ? (Object.keys(agents) as (keyof typeof agents)[]).map((k) => (
                          <button
                            key={k}
                            type="button"
                            className={agent === k ? 'chosen' : ''}
                            onClick={() => setAgent(k)}
                          >
                            <AgentIcon agent={k} />
                            {AGENTS[k].label}
                          </button>
                        ))
                      : Object.entries({ ...shells, custom: t('wsCustom') }).map(([k, label]) => (
                          <button
                            key={k}
                            type="button"
                            className={profile === k ? 'chosen' : ''}
                            onClick={() => setProfile(k)}
                          >
                            <Icon name="shell" />
                            {label}
                          </button>
                        ))}
                  </div>
                  {mode === 'shell' && profile === 'custom' && (
                    <>
                      <small>{t('wsProfiles')}</small>
                      <div className="ws-row">
                        <input
                          required
                          aria-label={t('wsPath')}
                          placeholder={t('wsPath')}
                          value={custom}
                          onChange={(e) => setCustom(e.target.value)}
                        />
                        <button type="button" disabled={!isDesktop()} onClick={() => void browse('file')}>
                          {t('wsBrowse')}
                        </button>
                      </div>
                    </>
                  )}
                  <label>
                    {t('wsName')}
                    <input value={title} onChange={(e) => setTitle(e.target.value)} />
                  </label>
                  <label>
                    {t('wsDirectory')}
                    <div className="ws-row">
                      <input
                        required
                        list="ws-folders"
                        value={directory}
                        onChange={(e) => setDirectory(e.target.value)}
                      />
                      <button type="button" disabled={!isDesktop()} onClick={() => void browse('directory')}>
                        {t('wsBrowse')}
                      </button>
                    </div>
                  </label>
                  <datalist id="ws-folders">
                    {[...new Set([...groups, ...folders])].map((dir) => (
                      <option key={dir} value={dir} />
                    ))}
                  </datalist>
                </>
              )}
              {supportsChat && (
                <div className="ws-mode">
                  <button type="button" aria-pressed={!cli} onClick={() => setCli(false)}>
                    {t('chatMode')}
                  </button>
                  <button type="button" aria-pressed={cli} onClick={() => setCli(true)}>
                    {t('chatCLI')}
                  </button>
                </div>
              )}
              <small>
                {!isDesktop()
                  ? t('wsUnavailable')
                  : previewChat
                    ? t('chatNotice', { name: AGENTS[previewChat].label })
                    : t('wsSafety')}
              </small>
              {error && <p role="alert">{error}</p>}
              <button
                className="btn primary"
                type="submit"
                disabled={
                  !isDesktop() ||
                  (!resume && (!directory.trim() || (mode === 'shell' && profile === 'custom' && !custom.trim())))
                }
              >
                {resume
                  ? t('wsResume')
                  : t('wsLaunch', { name: mode === 'agent' ? AGENTS[agent].label : shells[profile] || t('wsCustom') })}
              </button>
            </>
          )}
        </form>
      </dialog>
    </div>
  )
}
function replace(tree: Layout, focus: string, key: string): Layout {
  if (typeof tree === 'string') return tree === focus ? key : tree
  return { ...tree, first: replace(tree.first, focus, key), second: replace(tree.second, focus, key) }
}
