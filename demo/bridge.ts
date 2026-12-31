// Vite resolves desktop imports here only for the isolated website build.
// Never delegate unknown requests to the host.
import { searchSessions } from '../src/lib/search'
import { byId, projectFor, rows, sessions } from './projects'
import { command, files, type Shell } from './simulation'
import { read, write, tr } from './state'

const output = new Set<(event: { payload: { id: string; data: Uint8Array } }) => void>()
export async function listen(name: string, handler: Parameters<typeof output.add>[0]) {
  if (name === 'terminal-output') output.add(handler)
  return () => output.delete(handler)
}
const encoder = new TextEncoder()
function prompt(s: Shell) {
  return s.cwd + (s.dir ? '/' + s.dir : '') + ' $ '
}
function shellFor(id: string) {
  const s = read<Shell | null>('shell:' + id, null)
  if (!s) throw new Error('Unknown demo terminal')
  return s
}
function input(id: string, data: string) {
  const s = shellFor(id)
  let chunk = ''
  for (const char of data
    .replace(/\r\n/g, '\r')
    .replaceAll('\x1b[', '␛')
    .replace(/␛[0-9;]*[A-Za-z~]/g, '')) {
    if (char === '\r' || char === '\n') {
      const result = command(projectFor(s.cwd), s, s.line)
      chunk +=
        s.line.trim() === 'clear' ? '\x1b[2J\x1b[H' : '\r\n' + (result ? result.replaceAll('\n', '\r\n') + '\r\n' : '')
      s.line = ''
      chunk += prompt(s)
    } else if (char === '\x03') {
      s.line = ''
      chunk += '^C\r\n' + prompt(s)
    } else if ((char === '\x7f' || char === '\b') && s.line) {
      const chars = Array.from(s.line)
      chunk += chars.pop()!.codePointAt(0)! > 255 ? '\b \b\b \b' : '\b \b'
      s.line = chars.join('')
    } else if (char >= ' ' && char !== '\x7f' && s.line.length < 1024) {
      s.line += char
      chunk += char
    }
  }
  s.log = (s.log + chunk).slice(-32000)
  write('shell:' + id, s)
  for (const fn of output) fn({ payload: { id, data: encoder.encode(chunk) } })
}
export async function invoke(
  name: string,
  args: { query: string; limit: number; cwd: string; id: string; data: string; request: Shell },
) {
  switch (name) {
    case 'search_messages':
      return searchSessions(sessions, args.query, args.limit).map((hit) => {
        const s = byId.get(hit.sessionId)!
        return { ...hit, agent: s.agent, title: s.title }
      })
    case 'rewind_times':
      return rows
    case 'list_project_files':
      return Object.keys(files(projectFor(args.cwd)).current)
    case 'terminal_start': {
      const id = crypto.randomUUID()
      const s = { cwd: args.request.cwd, tool: args.request.tool, dir: '', line: '', log: '' }
      s.log = tr('Local simulation · type help', '本地模拟 · 输入 help 查看命令') + '\r\n' + prompt(s)
      write('shell:' + id, s)
      return { id }
    }
    case 'terminal_attach':
      return encoder.encode(shellFor(args.id).log)
    case 'terminal_write':
      return input(args.id, args.data)
    case 'terminal_resize':
    case 'terminal_stop':
      return
    case 'save_rewind':
      return false
    default:
      throw new Error('Desktop only: ' + name)
  }
}
export const open = async () => null
export const check = async () => null
export const relaunch = async () => {}
export const openUrl = async () => {}
export function getCurrentWindow() {
  throw new Error('No native window')
}
