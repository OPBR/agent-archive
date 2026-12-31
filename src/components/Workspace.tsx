import { PreviewContext, usePreviewState } from '../lib/preview'
import {
  useContext,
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
import { terminalStart, terminalStop, type LocalTools } from '../lib/backend'
import type { TFunc } from '../lib/i18n'
import { REPOSITORY_URL } from '../lib/links'
import type { TerminalExitPayload, TerminalStatus } from '../lib/terminal'
import { AGENTS, type AgentId } from '../lib/types'
import { currentPlatform, type ResumeCommand } from '../lib/resume'
import { isDesktop } from '../lib/updater'
import {
  geometry,
  sessionKey,
  chatAgent,
  chatTools as agents,
  chatSessionArgs,
  chatResumeId,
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
import type { AgentMessage, AgentSession, SessionSummary } from '../lib/types'
import { AgentIcon } from './AgentIcon'
import { useTabDrag } from './useTabDrag'
import { APP_VERSION } from '../lib/version'
import { TitleBar } from './TitleBar'
const TerminalPanel = lazy(() => import('./TerminalPanel').then((m) => ({ default: m.TerminalPanel })))
import './workspace.css'

const shells: Record<string, string> =
  currentPlatform() === 'win32'
    ? { powershell: 'PowerShell', 'git-bash': 'Git Bash', cmd: 'CMD', wsl: 'WSL', pwsh: 'PowerShell 7' }
    : { bash: 'Bash', zsh: 'Zsh', fish: 'Fish', sh: 'sh', pwsh: 'PowerShell' }
type Place = 'single' | 'replace' | Axis
type CreateRequest = { kind: 'agent'; agent: keyof typeof agents; cli?: boolean } | { kind: 'terminal'; shell: string }
type CreateSurface = 'menu' | 'launcher' | 'empty'
export type ResumeTask = {
  agent: AgentId
  title: string
  spec: ResumeCommand
  history?: AgentMessage[]
  cli?: boolean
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
  page?: PageTab
  launcher?: boolean
}
export interface WorkspaceHandle {
  switchSession: (spec: ResumeCommand) => boolean
  compare: (session: AgentSession, spec: ResumeCommand | null) => void
  openPage: (page: PageTab) => void
  resume: (task: ResumeTask) => void
  closePage: (page: PageTab) => void
  focusWorkspace: () => void
}
type Props = {
  t: TFunc
  theme: 'dark' | 'light'
  framed: boolean
  collapsed: boolean
  onCollapse: () => void
  onLanguage: () => void
  onGuide: () => void
  onSearch: () => void
  onArchive: (path: string, id?: string) => void
  renderReference: (session: AgentSession) => ReactNode
  renderHistory: () => ReactNode
  renderInsights: () => ReactNode
  settings: ReactNode
  updateHint?: string
  folders: string[]
  sessions: SessionSummary[]
  localTools: LocalTools | null
  onChatFinish: () => void
  onTheme: () => void
  onActivePage?: (page: PageTab | null) => void
  handle: RefObject<WorkspaceHandle | null>
  exitRef: RefObject<((event: TerminalExitPayload) => void) | null>
}
const nameOf = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path
const PAGE_KEYS = { history: 'page:history', insights: 'page:insights' } as const
type PageTab = keyof typeof PAGE_KEYS
const positions = { single: 'wsOnly', x: 'wsRight', y: 'wsDown', replace: 'wsReplace' } as const
const LAST_AGENT_KEY = 'aa.lastAgent'
const LAST_SHELL_KEY = 'aa.lastShell'
function savedChoice(key: string) {
  try {
    return localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}
function saveChoice(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* ignore */
  }
}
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
  more: 'M5 12h.01M12 12h.01M19 12h.01',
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
  if (task.page === 'history') return <Icon name="history" />
  if (task.page === 'insights') return <Icon name="chart" />
  if (task.launcher) return <Icon name="add" />
  if (task.reference) return <Icon name="lock" />
  return task.agent ? <AgentIcon agent={task.agent} /> : <Icon name="shell" />
}
function pageTask(page: PageTab): Task {
  return {
    key: PAGE_KEYS[page],
    id: null,
    agent: null,
    title: '',
    cwd: '',
    tool: '',
    args: [],
    status: 'running',
    page,
  }
}

export default function Workspace({
  t,
  theme,
  framed,
  collapsed,
  onCollapse,
  onLanguage,
  onGuide,
  onSearch,
  onArchive,
  renderReference,
  renderHistory,
  renderInsights,
  settings,
  updateHint,
  folders,
  sessions,
  localTools,
  onChatFinish,
  onTheme,
  onActivePage,
  exitRef,
  handle,
}: Props) {
  const demo = useContext(PreviewContext)
  const interactive = !!demo || isDesktop()
  const [tasks, setTasks] = usePreviewState<Task[]>('tasks', [pageTask('history')])
  const [tree, setTree] = usePreviewState<Layout | null>('layout', PAGE_KEYS.history)
  const [focus, setFocus] = usePreviewState<string>('focus', PAGE_KEYS.history)
  const [zoom, setZoom] = useState(false)
  const tabStrip = useRef<HTMLDivElement>(null)
  const themeLabel = t(theme === 'dark' ? 'themeLight' : 'themeDark')
  const preferences = useRef<HTMLDialogElement>(null)
  const [agentCli, setAgentCli] = useState(false)
  const [menu, setMenu] = useState<'top' | 'side' | null>(null)
  const [choosing, setChoosing] = useState<{ request: CreateRequest | null; place: CreateSurface } | null>(null)
  const [chosenDir, setChosenDir] = useState('')
  const [projects, setProjects] = usePreviewState<string[]>('projects', [])
  const [project, setProject] = useState('')
  const [filter, setFilter] = useState('')
  const [error, setError] = useState('')
  const board = useRef<HTMLDivElement>(null)
  const next = useRef(demo?.read('next', 0) ?? 0)
  useEffect(() => {
    if (demo && tasks.length) demo.write('next', next.current)
  }, [tasks, demo])
  const early = useRef(new Map<string, TerminalExitPayload>())
  const starting = useRef(0)
  const opened = new Map<string, string>()
  for (const task of tasks) {
    if (task.sessionKey && (task.status === 'running' || task.status === 'starting'))
      opened.set(task.sessionKey, task.key)
  }
  const active = tasks.find((task) => task.key === focus)
  const activePage = active?.page ?? null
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
  const { panes, dividers } = geometry(
    zoom || (demo && boardSize.width > 0 && boardSize.width < 670 && ids.includes(focus)) ? focus : tree,
    boardSize,
  )
  const groups = useMemo(
    () => [...new Set([...projects, ...tasks.map((task) => task.cwd).filter(Boolean), ...folders.slice(0, 6)])],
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
  const hidden = tasks.filter((task) => !ids.includes(task.key) && !task.launcher)
  const installedAgents = useMemo(() => {
    if (!localTools) return []
    return (Object.keys(agents) as (keyof typeof agents)[]).filter((key) => localTools.agents.includes(key))
  }, [localTools])
  const installedShells = useMemo(() => {
    if (!localTools) return []
    return Object.entries(shells).filter(([key]) => localTools.shells.includes(key))
  }, [localTools])
  const titleOf = (task: Task) =>
    task.page ? t(task.page === 'history' ? 'wsHistory' : 'insTitle') : task.launcher ? t('wsNew') : task.title
  const recentDirs = useMemo(() => {
    const seen = new Set<string>()
    const out: string[] = []
    for (const path of [...projects, project, ...tasks.map((task) => task.cwd), ...folders]) {
      if (!path || seen.has(path)) continue
      seen.add(path)
      out.push(path)
      if (out.length >= 6) break
    }
    return out
  }, [projects, project, tasks, folders])
  const targetCwd = () => chosenDir || project || (active && !active.page ? active.cwd : '')
  const pickAgent = () => {
    const saved = savedChoice(LAST_AGENT_KEY)
    return installedAgents.find((key) => key === saved) ?? installedAgents[0]
  }
  const pickShell = () => {
    const saved = savedChoice(LAST_SHELL_KEY)
    return (installedShells.find(([key]) => key === saved) ?? installedShells[0])?.[0]
  }
  function closeMenu() {
    setMenu(null)
    setChoosing((current) => (current?.place === 'menu' ? null : current))
    setChosenDir('')
  }
  function toggleMenu(which: 'top' | 'side') {
    if (menu === which) {
      closeMenu()
      return
    }
    setChoosing(null)
    setChosenDir('')
    setAgentCli(false)
    setMenu(which)
  }
  useEffect(() => {
    if (!menu) return
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest('.ws-create, .ws-quick')) return
      setMenu(null)
      setChoosing((current) => (current?.place === 'menu' ? null : current))
      setChosenDir('')
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [menu])
  useEffect(() => {
    onActivePage?.(activePage)
  }, [activePage, onActivePage])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (document.querySelector('dialog[open], [aria-modal="true"]')) return
      if (e.altKey && e.code === 'KeyT' && !active?.page) {
        e.preventDefault()
        createDefaultTerminal()
      }
      if (e.key === 'Escape') {
        if (preview) {
          drag.cancel()
          return
        }
        if (choosing) {
          setChoosing(null)
          return
        }
        setMenu(null)
        setChosenDir('')
        setZoom(false)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  useEffect(() => {
    exitRef.current = (event) => {
      if (starting.current) early.current.set(event.id, event)
      setTasks((all) =>
        all.map((task) => (task.id === event.id ? { ...task, status: 'exited', code: event.code } : task)),
      )
    }
    return () => {
      exitRef.current = null
    }
  }, [exitRef, setTasks])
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
    setZoom(false)
    setFocus(key)
    setProject('')
    setFilter('')
    if (ids.includes(key)) {
      if (at === 'single') setTree(key)
      return
    }
    if (!tree || at === 'single') {
      setTree(key)
      return
    }
    const target = ids.includes(focus) ? focus : ids[0]
    if (!target) setTree(key)
    else setTree(at === 'replace' ? replace(tree, target, key) : split(tree, target, key, at))
  }
  function showInFocusedPane(key: string) {
    const launcher = tasks.find((task) => task.key === focus && task.launcher)
    const target = launcher?.key ?? (ids.includes(focus) ? focus : ids[0])
    if (!tree || !target) {
      setTree(key)
    } else {
      setTree(replace(tree, target, key))
    }
    if (launcher) setTasks((all) => all.filter((task) => task.key !== launcher.key))
    setFocus(key)
    setZoom(false)
    setProject('')
    setFilter('')
  }
  function addTask(task: Task) {
    setTasks((all) => [...all, task])
    showInFocusedPane(task.key)
  }
  function openPage(page: PageTab) {
    const key = PAGE_KEYS[page]
    if (tasks.some((task) => task.key === key)) {
      if (ids.includes(key)) {
        setFocus(key)
        setZoom(false)
        setProject('')
        setFilter('')
      } else showInFocusedPane(key)
      return
    }
    addTask(pageTask(page))
  }
  function focusWorkspace() {
    const dynamic = tasks.find((task) => !task.page && !task.launcher)
    if (!dynamic) {
      setTree(null)
      setFocus('')
      setZoom(false)
      setProject('')
      return
    }
    if (ids.includes(dynamic.key)) {
      setFocus(dynamic.key)
      setZoom(false)
    } else display(dynamic.key, 'replace')
    setProject('')
  }
  function createAgent(kind: keyof typeof agents, cwd: string, cli = false) {
    saveChoice(LAST_AGENT_KEY, kind)
    const chat = chatAgent(kind, cli)
    const task: Task = {
      key: String(++next.current),
      id: null,
      status: chat ? 'running' : 'starting',
      chat,
      phase: chat ? 'ready' : undefined,
      agent: kind,
      title: AGENTS[kind].label,
      cwd,
      args: [],
      tool: agents[kind],
    }
    setError('')
    addTask(task)
    if (!chat) void run(task)
  }
  function createTerminal(profile: string, cwd: string) {
    saveChoice(LAST_SHELL_KEY, profile)
    const task: Task = {
      key: String(++next.current),
      id: null,
      status: 'starting',
      agent: null,
      title: shells[profile] ?? profile,
      cwd,
      tool: 'shell',
      shell: profile,
      args: [],
    }
    setError('')
    addTask(task)
    void run(task)
  }
  function performCreate(request: CreateRequest, cwd: string) {
    setProjects((all) => [cwd, ...all.filter((item) => item !== cwd)])
    if (request.kind === 'agent') createAgent(request.agent, cwd, request.cli)
    else createTerminal(request.shell, cwd)
  }
  function finishCreate() {
    setChoosing(null)
    setChosenDir('')
    setMenu(null)
  }
  function requestCreate(request: CreateRequest, place: CreateSurface) {
    if (!interactive) {
      setError(t('wsUnavailable'))
      return
    }
    const cwd = targetCwd()
    if (cwd) {
      performCreate(request, cwd)
      finishCreate()
      return
    }
    if (place === 'menu' && !menu) setMenu('side')
    setChoosing({ request, place })
  }
  function chooseDirectory(path: string, pending: { request: CreateRequest | null } | null) {
    setProjects((all) => [path, ...all.filter((item) => item !== path)])
    if (pending?.request) {
      performCreate(pending.request, path)
      finishCreate()
      return
    }
    setChosenDir(path)
    setChoosing(null)
  }
  async function pickDirectory(pending: { request: CreateRequest | null } | null) {
    try {
      const path = await open({ directory: true, multiple: false })
      if (typeof path === 'string' && path) chooseDirectory(path, pending)
    } catch {
      setError(t('wsPickFailed'))
    }
  }
  function createDefaultAgent(place: CreateSurface = 'menu') {
    const kind = pickAgent()
    if (!kind) {
      setError(localTools ? t('wsNoAgents') : t('wsDetectTools'))
      return
    }
    requestCreate({ kind: 'agent', agent: kind }, place)
  }
  function createDefaultTerminal(place: CreateSurface = 'menu') {
    const profile = pickShell()
    if (!profile) {
      setError(localTools ? t('wsNoShells') : t('wsDetectTools'))
      return
    }
    requestCreate({ kind: 'terminal', shell: profile }, place)
  }
  function splitPane(task: Task, axis: Axis) {
    if (ids.length >= 4) {
      setError(t('wsLimit'))
      return
    }
    const key = String(++next.current)
    const launcher: Task = {
      key,
      id: null,
      agent: null,
      title: '',
      cwd: task.cwd,
      tool: '',
      args: [],
      status: 'running',
      launcher: true,
    }
    setTasks((all) => [...all, launcher])
    setTree((current) => (current && ids.includes(task.key) ? split(current, task.key, key, axis) : key))
    setFocus(key)
    setZoom(false)
    setProject('')
    setChoosing(null)
    setError('')
  }
  function openResume(target: ResumeTask, cliMode = false) {
    if (!interactive) {
      setError(t('wsUnavailable'))
      return
    }
    if (localTools && !localTools.agents.includes(target.agent)) {
      setError(t('wsCliMissing', { name: AGENTS[target.agent].label }))
      return
    }
    const running = opened.get(sessionKey(target.spec))
    if (running) {
      if (ids.includes(running)) {
        setFocus(running)
        setZoom(false)
      } else showInFocusedPane(running)
      return
    }
    const chat = chatAgent(target.agent, cliMode)
    const existing = tasks.find(
      (task) => task.reference?.spec && sessionKey(task.reference.spec) === sessionKey(target.spec),
    )
    const task: Task = {
      key: existing?.key ?? String(++next.current),
      id: null,
      status: chat ? 'running' : 'starting',
      chat,
      phase: chat ? 'ready' : undefined,
      history: chat ? target.history : undefined,
      agent: target.agent,
      title: target.title,
      cwd: target.spec.cwd,
      args: target.spec.args,
      tool: target.spec.tool,
      sessionKey: sessionKey(target.spec),
    }
    if (existing) {
      setTasks((all) => all.map((item) => (item.key === existing.key ? task : item)))
      if (ids.includes(existing.key)) {
        setFocus(existing.key)
        setZoom(false)
        setProject('')
      } else showInFocusedPane(task.key)
    } else addTask(task)
    if (!chat) void run(task)
  }
  useImperativeHandle(handle, () => ({
    switchSession(spec) {
      const key = opened.get(sessionKey(spec))
      if (!key) return false
      display(key, 'replace')
      return true
    },
    compare(session, spec) {
      const existing =
        (spec && opened.get(sessionKey(spec))) || tasks.find((task) => task.reference?.session.id === session.id)?.key
      if (existing && ids.includes(existing)) {
        setFocus(existing)
        setZoom(false)
        return
      }
      if (ids.length >= 4) {
        setError(t('wsLimit'))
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
      if (!tree) {
        setTree(key)
        setFocus(key)
      } else if (ids.includes(focus)) {
        setTree(split(tree, focus, key, 'x'))
        setFocus(key)
      } else {
        setTree(key)
        setFocus(key)
      }
      setZoom(false)
      setProject('')
    },
    openPage,
    resume(task) {
      openResume(task, !!task.cli)
    },
    closePage(page) {
      const key = PAGE_KEYS[page]
      if (tasks.some((task) => task.key === key)) removeTabRef.current(key)
    },
    focusWorkspace,
  }))
  function hide(key: string) {
    setTree((current) => removePane(current, key))
    setZoom(false)
    setFocus((current) => (current === key ? (leaves(removePane(tree, key))[0] ?? '') : current))
  }
  // A terminal stop may finish after the user has switched tabs or changed the split.
  const removeTabRef = useRef<(key: string) => void>(() => {})
  useLayoutEffect(() => {
    // oxlint-disable-next-line react/immutability -- latest remove handler is needed after async terminal stops
    removeTabRef.current = (key) => {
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
    if (task.page || task.launcher) {
      removeTabRef.current(task.key)
      return
    }
    if (task.status === 'starting' || task.closing) return
    const name = titleOf(task)
    const prompt = task.dirty
      ? 'wsDiscardDraft'
      : task.phase === 'busy' || task.phase === 'waiting'
        ? 'chatClose'
        : null
    if (prompt && !window.confirm(t(prompt, { name }))) return
    if (task.status === 'running' && task.id) {
      if (!window.confirm(t('wsStop', { name }))) return
      update(task.key, { closing: true })
      try {
        await terminalStop(task.id)
      } catch (err) {
        update(task.key, { closing: false })
        setError(String(err))
        return
      }
    }
    removeTabRef.current(task.key)
  }
  async function browse() {
    closeMenu()
    try {
      const path = await open({ directory: true, multiple: false })
      if (typeof path !== 'string') return
      setProjects((all) => [path, ...all])
      selectProject(path)
    } catch {
      setError(t('wsPickFailed'))
    }
  }
  function selectProject(path: string) {
    const keys = tasks
      .filter((task) => !task.page && !task.launcher && task.cwd === path)
      .slice(0, 4)
      .map((task) => task.key)
    setTree(preset(keys, 'y'))
    setFocus(keys[0] ?? '')
    setProject(path)
    setZoom(false)
  }
  const matches = (v: string) => v.toLowerCase().includes(filter.toLowerCase())
  const shown = groups.filter(
    (path) =>
      matches(path) ||
      tasks.some((task) => !task.page && !task.launcher && task.cwd === path && matches(titleOf(task))),
  )
  const statusText = (task: Task) => {
    if (task.page || task.launcher) return ''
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
      {!task.launcher &&
        (['x', 'y'] as const).map((axis) => (
          <button
            key={axis}
            title={t(ids.length >= 4 ? 'wsLimit' : positions[axis])}
            aria-label={t(positions[axis])}
            disabled={ids.length >= 4}
            onClick={() => splitPane(task, axis)}
          >
            <Icon name={axis} />
          </button>
        ))}
      {!task.launcher && ids.length > 1 && (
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
      {!task.launcher && (
        <button title={t('wsHide')} onClick={() => hide(task.key)}>
          <Icon name="hide" />
        </button>
      )}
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
    const selector = focus ? `.ws-tab[data-key="${focus.replace(/["\\]/g, '\\$&')}"]` : '.ws-tab.active'
    const tab = tabStrip.current?.querySelector<HTMLElement>(selector)
    if (demo && tab && tabStrip.current) {
      const strip = tabStrip.current
      if (tab.offsetLeft < strip.scrollLeft || tab.offsetLeft + tab.offsetWidth > strip.scrollLeft + strip.clientWidth)
        strip.scrollLeft = tab.offsetLeft
    } else tab?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' })
  }, [focus, demo])
  const runningCount = tasks.filter(
    (task) =>
      !task.reference &&
      !task.page &&
      !task.launcher &&
      (task.chat ? task.phase === 'busy' || task.phase === 'waiting' : task.status === 'running'),
  ).length
  const recent = filter ? sessions.filter((s) => matches(s.title) || matches(s.cwd)).slice(0, 4) : sessions.slice(0, 4)
  const renderDirectoryChooser = (pending: { request: CreateRequest | null; place: CreateSurface }) => (
    <div className="ws-dirs">
      <strong className="ws-menu-title">{t('wsChooseDir')}</strong>
      {recentDirs.length > 0 && <small className="ws-menu-label">{t('wsRecentDirs')}</small>}
      {recentDirs.map((path) => (
        <button key={path} type="button" role="menuitem" title={path} onClick={() => chooseDirectory(path, pending)}>
          <Icon name="folder" />
          <span>{nameOf(path)}</span>
        </button>
      ))}
      <button type="button" role="menuitem" disabled={!!demo} onClick={() => void pickDirectory(pending)}>
        <Icon name="folder" />
        {t('wsOtherDir')}…
      </button>
      {pending.place === 'menu' && (
        <button type="button" role="menuitem" className="ws-dir-back" onClick={() => setChoosing(null)}>
          <Icon name="back" />
          {t('wsBack')}
        </button>
      )}
    </div>
  )
  const menuCwd = targetCwd()
  const renderMenu = () => {
    if (choosing?.place === 'menu') {
      return (
        <div className="ws-menu" role="menu">
          {renderDirectoryChooser(choosing)}
        </div>
      )
    }
    return (
      <div className="ws-menu" role="menu">
        <button
          type="button"
          role="menuitem"
          className="ws-menu-location"
          title={menuCwd || t('wsNoDir')}
          onClick={() => setChoosing({ request: null, place: 'menu' })}
        >
          <Icon name="folder" />
          <span>
            <small>{t('wsCreateIn')}</small>
            <b>{menuCwd ? nameOf(menuCwd) : t('wsNoDir')}</b>
          </span>
          <em>{t('wsChangeDir')}</em>
        </button>
        <small className="ws-menu-label">{t('wsAgents')}</small>
        {installedAgents.length > 0 && (
          <div className="ws-mode">
            <button type="button" aria-pressed={!agentCli} onClick={() => setAgentCli(false)}>
              {t('chatMode')}
            </button>
            <button type="button" aria-pressed={agentCli} onClick={() => setAgentCli(true)}>
              {t('chatCLI')}
            </button>
          </div>
        )}
        {installedAgents.length ? (
          installedAgents.map((kind) => (
            <button
              key={kind}
              type="button"
              role="menuitem"
              onClick={() => requestCreate({ kind: 'agent', agent: kind, cli: agentCli }, 'menu')}
            >
              <AgentIcon agent={kind} size={15} />
              {AGENTS[kind].label}
            </button>
          ))
        ) : (
          <small className="ws-menu-note">{localTools ? t('wsNoAgents') : t('wsDetectTools')}</small>
        )}
        <small className="ws-menu-label">{t('wsShell')}</small>
        {installedShells.length ? (
          installedShells.map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="menuitem"
              onClick={() => requestCreate({ kind: 'terminal', shell: key }, 'menu')}
            >
              <Icon name="shell" />
              {label}
            </button>
          ))
        ) : (
          <small className="ws-menu-note">{localTools ? t('wsNoShells') : t('wsDetectTools')}</small>
        )}
        <hr />
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            closeMenu()
            openPage('history')
          }}
        >
          <Icon name="history" />
          {t('wsHistory')}
        </button>
        <button
          type="button"
          role="menuitem"
          disabled={!interactive}
          onClick={() => {
            closeMenu()
            openPage('insights')
          }}
        >
          <Icon name="chart" />
          {t('insTitle')}
        </button>
        <button type="button" role="menuitem" disabled={!isDesktop()} onClick={() => void browse()}>
          <Icon name="folder" />
          {t('wsProject')}…
        </button>
      </div>
    )
  }
  const launchActions = (place: CreateSurface) => (
    <>
      <button
        type="button"
        disabled={!interactive || !installedAgents.length}
        title={!localTools ? t('wsDetectTools') : !installedAgents.length ? t('wsNoAgents') : undefined}
        onClick={() => createDefaultAgent(place)}
      >
        <Icon name="agent" />
        {t('wsNewAgent')}
      </button>
      <button
        type="button"
        disabled={!interactive || !installedShells.length}
        title={!localTools ? t('wsDetectTools') : !installedShells.length ? t('wsNoShells') : undefined}
        onClick={() => createDefaultTerminal(place)}
      >
        <Icon name="shell" />
        {t('wsNewTerminal')}
      </button>
      <button type="button" onClick={() => openPage('history')}>
        <Icon name="history" />
        {t('wsHistory')}
      </button>
      <button type="button" disabled={!interactive} onClick={() => openPage('insights')}>
        <Icon name="chart" />
        {t('insTitle')}
      </button>
    </>
  )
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
        {tasks
          .filter((task) => !task.launcher)
          .map((task) => {
            const name = titleOf(task)
            const selected = focus === task.key
            return (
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
                className={selected ? 'ws-tab active' : 'ws-tab'}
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
                  title={task.cwd ? name + ' · ' + task.cwd : name}
                  aria-label={task.page ? t(task.page === 'history' ? 'wsArchiveTab' : 'wsStatsTab') : undefined}
                  aria-pressed={selected}
                  {...drag.bind(task.key, () => display(task.key, 'replace'))}
                >
                  <Mark task={task} />
                  <span>{name}</span>
                  {!task.page && (
                    <i
                      className={task.reference ? 'reference' : (task.phase ?? task.status)}
                      title={statusText(task)}
                    />
                  )}
                </button>
                <button
                  className="ws-tab-close"
                  title={task.page ? t('wsClosePage', { name }) : t('wsCloseTab', { name })}
                  aria-label={task.page ? t('wsClosePage', { name }) : t('wsCloseTab', { name })}
                  disabled={task.status === 'starting' || task.closing}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void close(task)}
                >
                  <Icon name="close" />
                </button>
              </div>
            )
          })}
      </div>
      <div className="ws-create">
        <button
          title={t('wsNew')}
          aria-label={t('wsNew')}
          aria-expanded={menu === 'top'}
          onClick={() => toggleMenu('top')}
        >
          <Icon name="add" />
        </button>
        {menu === 'top' && renderMenu()}
      </div>

      <div className="ws-drag" />
      {panes.size === 1 && active && <div className="ws-single-actions">{paneActions(active)}</div>}
    </div>
  )
  return (
    <div className={collapsed ? 'ws folded' : 'ws'}>
      {framed ? <TitleBar t={t}>{top}</TitleBar> : <div className="ws-frame">{top}</div>}
      <nav>
        <div className="ws-quick">
          <button
            className="ws-new-button"
            title={t('wsCreate')}
            aria-label={t('wsCreate')}
            aria-haspopup="menu"
            aria-expanded={menu === 'side'}
            onClick={() => toggleMenu('side')}
          >
            <Icon name="add" />
            <span>{t('wsNew')}</span>
          </button>
          <button title={t('searchAria')} aria-label={t('searchAria')} onClick={onSearch}>
            <Icon name="search" />
          </button>
          {menu === 'side' && renderMenu()}
        </div>
        {(['workspace', 'history', 'insights'] as const).map((page) => {
          const label = t(page === 'workspace' ? 'wsTitle' : page === 'history' ? 'wsHistory' : 'insTitle')
          const current = page === 'workspace' ? activePage === null : activePage === page
          return (
            <button
              key={page}
              aria-current={current ? 'page' : undefined}
              className={['ws-destination', page === 'workspace' ? 'ws-entry' : '', current ? 'chosen' : ''].join(' ')}
              title={page === 'workspace' && runningCount ? label + ' · ' + t('wsLive', { n: runningCount }) : label}
              aria-description={page === 'workspace' && runningCount ? t('wsLive', { n: runningCount }) : undefined}
              aria-label={label}
              disabled={page === 'insights' && !interactive}
              onClick={() => (page === 'workspace' ? focusWorkspace() : openPage(page))}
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
                  .filter(
                    (task) =>
                      !task.page && !task.launcher && task.cwd === path && (matches(path) || matches(titleOf(task))),
                  )
                  .map((task) => (
                    <button
                      className={focus === task.key ? 'chosen' : ''}
                      key={task.key}
                      title={titleOf(task)}
                      onClick={() => display(task.key, 'replace')}
                    >
                      <Mark task={task} />
                      <span>{titleOf(task)}</span>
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
      <main>
        {error && (
          <button role="alert" className="ws-error" onClick={() => setError('')}>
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
                <p>{t(interactive ? 'wsHint' : 'wsUnavailable')}</p>
                {choosing?.place === 'empty' ? renderDirectoryChooser(choosing) : <div>{launchActions('empty')}</div>}
                <a className="ws-star" href={REPOSITORY_URL} target="_blank" rel="noopener noreferrer">
                  <Icon name="star" />
                  {t('wsStar')}
                </a>
              </div>
            )}
            {tasks.map((task) => {
              const box = panes.get(task.key)
              const selected = focus === task.key
              const name = titleOf(task)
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
                    {panes.size > 1 && !task.launcher && (
                      <div className="ws-bar">
                        <Mark task={task} />
                        <b title={task.cwd ? name + ' · ' + task.cwd : name}>{name}</b>
                        {!task.page && (
                          <i
                            className={task.reference ? 'reference' : (task.phase ?? task.status)}
                            title={statusText(task)}
                          />
                        )}
                        {paneActions(task)}
                      </div>
                    )}
                    {task.launcher ? (
                      <div className="ws-launcher">
                        <div className="ws-row">
                          <strong>{t('wsNew')}</strong>
                          <button
                            type="button"
                            aria-label={t('terminalClose')}
                            title={t('terminalClose')}
                            onClick={() => void close(task)}
                          >
                            <Icon name="close" />
                          </button>
                        </div>
                        <p>{t('wsLauncherHint')}</p>
                        {choosing?.place === 'launcher' ? (
                          renderDirectoryChooser(choosing)
                        ) : (
                          <div className="ws-options">{launchActions('launcher')}</div>
                        )}
                        {hidden.length > 0 && (
                          <>
                            <small>{t('wsExistingTabs')}</small>
                            <div className="ws-launch-tabs">
                              {hidden.map((item) => (
                                <button
                                  type="button"
                                  key={item.key}
                                  onClick={() => {
                                    showInFocusedPane(item.key)
                                  }}
                                >
                                  <Mark task={item} />
                                  <span>{titleOf(item)}</span>
                                </button>
                              ))}
                            </div>
                          </>
                        )}
                      </div>
                    ) : task.page === 'history' ? (
                      renderHistory()
                    ) : task.page === 'insights' ? (
                      renderInsights()
                    ) : task.reference ? (
                      <>
                        <div className="ws-reference">{renderReference(task.reference.session)}</div>
                        <div className="ws-reference-footer">
                          <Icon name="lock" />
                          {t('wsReadOnly')}
                          {task.reference.spec && (
                            <button
                              className="btn primary"
                              disabled={!localTools?.agents.includes(task.reference.session.agent)}
                              title={
                                localTools?.agents.includes(task.reference.session.agent)
                                  ? undefined
                                  : t('wsCliMissing', { name: AGENTS[task.reference.session.agent].label })
                              }
                              onClick={() => {
                                const ref = task.reference
                                if (ref?.spec)
                                  openResume({
                                    agent: ref.session.agent,
                                    title: name,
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
                        paneKey={task.key}
                        agent={task.chat}
                        cwd={task.cwd}
                        resume={chatResumeId(task.chat, task.args)}
                        history={task.history}
                        t={t}
                        active={selected && !!box}
                        onSession={(id) =>
                          update(task.key, {
                            sessionKey: sessionKey({
                              tool: task.tool,
                              args: chatSessionArgs(task.chat!, id),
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
                        <TerminalPanel embedded session={task} active={selected && !!box} theme={theme} t={t} />
                      </Suspense>
                    )}
                    {!task.page && !task.launcher && (task.status === 'exited' || task.status === 'error') && (
                      <div className="ws-retry">
                        {task.status === 'exited' && t('wsExit', { code: task.code ?? 0 })}
                        <button onClick={() => void run(task)}>{t('terminalRestart')}</button>
                      </div>
                    )}
                  </div>
                  {dest?.kind === 'pane' && dest.key === task.key && task.key !== preview?.source && (
                    <div className={'ws-dock ' + dest.zone} data-zone={dest.zone}>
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
                      ? { left: box.left + box.width * ratio + '%', width: 10 }
                      : { top: box.top + box.height * ratio + '%', height: 10 }),
                  }}
                  onDoubleClick={() => {
                    if (tree) setTree(resize(tree, path, 0.5))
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
          <b>{titleOf(dragged)}</b>
        </div>
      )}
    </div>
  )
}
function replace(tree: Layout, focus: string, key: string): Layout {
  if (typeof tree === 'string') return tree === focus ? key : tree
  return { ...tree, first: replace(tree.first, focus, key), second: replace(tree.second, focus, key) }
}
