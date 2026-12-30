import { promptParts, type ChatImage } from './chatImages'
import { APP_VERSION } from './version'
export type ChatAgent = 'claude-code' | 'codex'
type Obj = Record<string, unknown>
function obj(v: unknown): Obj {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {}
}
function str(v: unknown) {
  return typeof v === 'string' ? v : ''
}
function list(v: unknown): unknown[] {
  return Array.isArray(v) ? v : []
}
const pretty = (v: unknown) => (typeof v === 'string' ? v : (JSON.stringify(v, null, 2) ?? ''))
function toolInput(name: string, input: unknown) {
  const params = obj(input)
  if (name === 'Edit' && typeof params.old_string === 'string' && typeof params.new_string === 'string') {
    const old = params.old_string.split('\n').map((line) => '- ' + line)
    const next = params.new_string.split('\n').map((line) => '+ ' + line)
    return [str(params.file_path), ...old, ...next].join('\n')
  }
  if (typeof params.command === 'string' && Object.keys(params).length === 1) return params.command
  if (typeof params.file_path === 'string' && Object.keys(params).length === 1) return params.file_path
  return pretty(input)
}

function approvalDetail(input: unknown) {
  const { command, ...rest } = obj(input)
  if (typeof command !== 'string') return pretty(input)
  return Object.values(rest).some((v) => v !== undefined) ? command + '\n\n' + pretty(rest) : command
}
export interface ChatEntry {
  key: string
  role: 'assistant' | 'user' | 'tool'
  images?: ChatImage[]
  text: string
  tool?: string
  output?: string
  failed?: boolean
}
export interface Approval {
  key: string
  title: string
  detail: string
  respond: (allow: boolean) => void
}
export type ChatEvent =
  | { kind: 'entry'; entry: ChatEntry; append?: boolean }
  | { kind: 'approval'; request: Approval }
  | { kind: 'resolved'; key: string }
  | { kind: 'session'; id: string }
  | { kind: 'model'; name: string }
  | { kind: 'done' }
  | { kind: 'error'; message: string; reason?: string }
  | { kind: 'unsupported' }
  | { kind: 'disconnect' }

// One state machine per stdio connection. IDs from the CLI are scoped to that connection.
export class ChatProtocol {
  private sequence = 0
  private thread = ''
  private turn = ''
  private prompt = ''
  private images: ChatImage[] = []
  private pending = false
  private tools = new Map<string, string>()
  private changes = new Map<string, string>()
  private textKey = ''
  private hadText = false
  private approvals = new Set<string>()
  private request = 0
  private requests = new Map<number, string>()
  private fresh = true
  constructor(
    private agent: ChatAgent,
    private cwd: string,
    private resume: string | undefined,
    private write: (data: Obj) => void,
    private emit: (e: ChatEvent) => void,
  ) {}
  send(text: string, images: ChatImage[] = []) {
    if (!text && !images.length) return
    if (this.pending) throw new Error('busy')
    this.pending = true
    this.prompt = text
    this.images = images
    this.hadText = false
    this.textKey = ''
    this.turn = ''
    this.tools.clear()
    this.changes.clear()
    if (this.agent === 'claude-code') {
      if (this.fresh) this.write({ type: 'control_request', request_id: 'init', request: { subtype: 'initialize' } })
      else this.sendClaude()
    } else if (this.fresh) {
      this.rpc('initialize', { clientInfo: { name: 'agent_archive', title: 'Agent Archive', version: APP_VERSION } })
    } else this.startTurn()
    this.fresh = false
  }
  private sendClaude() {
    this.write({
      type: 'user',
      message: {
        role: 'user',
        content: this.images.length
          ? promptParts(this.prompt, this.images).map((part) =>
              typeof part === 'string'
                ? { type: 'text', text: part }
                : {
                    type: 'image',
                    source: { type: 'base64', media_type: part.mime, data: part.dataUrl.split(',')[1] },
                  },
            )
          : this.prompt,
      },
      parent_tool_use_id: null,
      session_id: this.thread || this.resume || '',
    })
    this.prompt = ''
    this.images = []
  }
  private rpc(method: string, params: Obj) {
    const id = ++this.request
    this.requests.set(id, method)
    this.write({ method, id, params })
  }
  private startTurn() {
    this.rpc('turn/start', {
      threadId: this.thread,
      input: promptParts(this.prompt, this.images).map((part) =>
        typeof part === 'string' ? { type: 'text', text: part } : { type: 'image', url: part.dataUrl },
      ),
    })
    this.prompt = ''
    this.images = []
  }
  private session(id: string) {
    if (!id || this.thread === id) return
    this.thread = id
    this.emit({ kind: 'session', id })
  }
  private finish(error?: string) {
    if (!this.pending) return
    this.pending = false
    this.approvals.clear()
    this.emit(error === undefined ? { kind: 'done' } : { kind: 'error', message: error })
  }
  private resolve(key: string) {
    if (this.approvals.delete(key)) this.emit({ kind: 'resolved', key })
  }
  private ask(key: string, title: string, detail: string, reply: (yes: boolean) => void) {
    if (this.approvals.has(key)) return
    this.approvals.add(key)
    this.emit({
      kind: 'approval',
      request: {
        key,
        title,
        detail,
        respond: (allow) => {
          if (!this.pending || !this.approvals.has(key)) return
          this.resolve(key)
          reply(allow)
        },
      },
    })
  }
  private text(text: string, append = false) {
    if (!text) return
    this.hadText = true
    this.textKey ||= String(++this.sequence)
    this.emit({ kind: 'entry', entry: { role: 'assistant', key: this.textKey, text }, append })
    if (!append) this.textKey = ''
  }
  private tool(id: string, tool: string, text: string, output?: string, failed = false) {
    this.textKey = ''
    const key = this.tools.get(id) ?? String(++this.sequence)
    this.tools.set(id, key)
    if (tool === 'fileChange') this.changes.set(id, text)
    this.emit({ kind: 'entry', entry: { key, role: 'tool', tool, text, output, failed } })
  }
  receive(line: string) {
    let msg: Obj
    try {
      msg = obj(JSON.parse(line))
    } catch {
      return
    }
    if (this.agent === 'claude-code') this.claude(msg)
    else this.codex(msg)
  }
  private claude(msg: Obj) {
    if (msg.type === 'control_response' && this.pending && (this.prompt || this.images.length)) {
      const response = obj(msg.response)
      if (response.request_id === 'init') {
        if (response.subtype === 'success') this.sendClaude()
        else this.finish(str(response.error))
      }
      return
    }
    if (msg.type === 'control_cancel_request') {
      this.resolve(str(msg.request_id))
      return
    }
    if (!this.pending || (msg.parent_tool_use_id && msg.type !== 'control_request')) return
    this.session(str(msg.session_id))
    const event = obj(msg.event)
    switch (msg.type) {
      case 'system':
        if (msg.subtype === 'init' && str(msg.model)) this.emit({ kind: 'model', name: str(msg.model) })
        break
      case 'stream_event':
        if (event.type === 'content_block_delta' && obj(event.delta).type === 'text_delta')
          this.text(str(obj(event.delta).text), true)
        break
      case 'assistant': {
        const blocks = list(obj(msg.message).content).map(obj)
        this.text(
          blocks
            .filter((b) => b.type === 'text')
            .map((b) => str(b.text))
            .join('\n'),
        )
        for (const b of blocks)
          if (b.type === 'tool_use') this.tool(str(b.id), str(b.name), toolInput(str(b.name), b.input))
        break
      }
      case 'user':
        for (const b of list(obj(msg.message).content).map(obj)) {
          if (b.type === 'tool_result')
            this.tool(
              str(b.tool_use_id),
              '',
              '',
              Array.isArray(b.content)
                ? b.content.map((part: unknown) => str(obj(part).text)).join('\n')
                : pretty(b.content),
              !!b.is_error,
            )
        }
        break
      case 'control_request': {
        const req = obj(msg.request),
          key = str(msg.request_id)
        const reply = (response: Obj) =>
          this.write({ type: 'control_response', response: { subtype: 'success', request_id: key, response } })
        if (
          req.subtype === 'can_use_tool' &&
          typeof req.input === 'object' &&
          req.input !== null &&
          req.tool_name !== 'AskUserQuestion'
        ) {
          this.ask(key, str(req.tool_name), approvalDetail(req.input), (yes) =>
            reply(
              yes ? { behavior: 'allow', updatedInput: req.input } : { behavior: 'deny', message: 'User declined' },
            ),
          )
        } else {
          this.emit({ kind: 'unsupported' })
          this.write({
            type: 'control_response',
            response: { subtype: 'error', request_id: key, error: 'Unsupported request' },
          })
        }
        break
      }
      case 'result':
        if (msg.is_error || msg.subtype !== 'success') this.finish(str(msg.result) || list(msg.errors).join('\n'))
        else {
          if (!this.hadText) this.text(str(msg.result))
          this.finish()
        }
        break
    }
  }
  private codex(msg: Obj) {
    const method = str(msg.method),
      p = obj(msg.params),
      key = String(msg.id)
    if (!method) {
      const request = this.requests.get(Number(msg.id))
      if (!request) return
      this.requests.delete(Number(msg.id))
      const result = obj(msg.result)
      if (msg.error) {
        this.finish(str(obj(msg.error).message))
        return
      }
      if (request === 'initialize') {
        this.write({ method: 'initialized', params: {} })
        const options = { cwd: this.cwd }
        if (this.resume) this.rpc('thread/resume', { ...options, threadId: this.resume })
        else this.rpc('thread/start', options)
      } else if (request.startsWith('thread/')) {
        const id = str(obj(result.thread).id)
        if (!id) {
          this.finish('')
          return
        }
        this.session(id)
        this.startTurn()
      } else if (request === 'turn/start') this.turn = str(obj(result.turn).id)
      return
    }
    if (p.threadId && p.threadId !== this.thread) return
    if (this.turn && p.turnId && p.turnId !== this.turn) return
    if (msg.id !== undefined) {
      const respond = (result: Obj) => this.write({ id: msg.id, result })
      if (
        this.pending &&
        (method === 'item/commandExecution/requestApproval' || method === 'item/fileChange/requestApproval')
      ) {
        const detail = approvalDetail({
          command: p.command,
          changes: this.changes.get(str(p.itemId)),
          cwd: p.cwd,
          reason: p.reason,
          grantRoot: p.grantRoot,
          network: p.networkApprovalContext,
          permissions: p.additionalPermissions,
        })
        this.ask(key, method.includes('commandExecution') ? 'commandExecution' : 'fileChange', detail, (yes) =>
          respond({ decision: yes ? 'accept' : 'decline' }),
        )
      } else {
        if (method === 'item/permissions/requestApproval') respond({ permissions: {}, scope: 'turn' })
        else this.write({ id: msg.id, error: { code: -32601, message: 'Unsupported request' } })
        this.emit({ kind: 'unsupported' })
      }
      return
    }
    if (!this.pending) return
    const item = obj(p.item),
      turn = obj(p.turn)
    switch (method) {
      case 'serverRequest/resolved':
        this.resolve(String(p.requestId))
        break
      case 'turn/started':
        this.turn = str(turn.id)
        break
      case 'item/agentMessage/delta':
        this.text(str(p.delta), true)
        break
      case 'item/started':
      case 'item/completed': {
        const done = method === 'item/completed'
        if (item.type === 'agentMessage') {
          if (done) this.text(str(item.text))
          break
        }
        const failed = item.status === 'failed' || item.status === 'declined'
        const id = str(item.id)
        if (item.type === 'commandExecution')
          this.tool(id, 'commandExecution', str(item.command), str(item.aggregatedOutput), failed)
        if (item.type === 'fileChange')
          this.tool(
            id,
            'fileChange',
            list(item.changes)
              .map((c) => str(obj(c).path) + '\n' + str(obj(c).diff))
              .join('\n'),
            undefined,
            failed,
          )
        if (item.type === 'mcpToolCall')
          this.tool(id, str(item.tool), pretty(item.arguments), pretty(item.result ?? item.error), failed)
        break
      }
      case 'turn/completed':
        if (this.turn && turn.id && this.turn !== turn.id) return
        if (turn.status === 'failed' || turn.error) this.finish(str(obj(turn.error).message))
        else this.finish()
        break
      case 'error':
        if (!p.willRetry) this.finish(str(obj(p.error).message))
        break
    }
  }
}
