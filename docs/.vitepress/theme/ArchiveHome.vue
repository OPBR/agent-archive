<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted } from 'vue'
import { useData } from 'vitepress'
import { AGENTS, type AgentId, type AgentSession } from '../../../src/lib/types'
import { AGENT_ICONS } from '../../../src/lib/agentIcons'
import './archive.css'

const media = import.meta.glob('../../assets/{screenshot,search,workspace,insights,demo}*.{png,gif}', {
  eager: true,
  import: 'default',
  query: '?url',
}) as Record<string, string>
const preview = ref<'search' | 'workspace' | 'insights' | 'demo'>('search')
const zoom = ref<HTMLDialogElement>()
const frames = computed(() => ({
  search: t('Search', '全文搜索'),
  workspace: t('Split view', '分屏工作区'),
  insights: t('Insights', '数据洞察'),
  demo: t('Play demo', '操作动图'),
}))
const frameUrl = computed(
  () => media['../../assets/' + preview.value + t('', '.zh-CN') + (preview.value === 'demo' ? '.gif' : '.png')],
)

// Each route starts under its own logo and terminates behind the central mark.
const nodes = (Object.keys(AGENTS) as AgentId[]).map((id, i) => {
  const side = i < 6 ? -1 : 1
  const rank = i < 6 ? 5 - i : i - 6
  const x = 50 + side * (11 + rank * 7)
  const y = 17 + rank * 9
  const mobileX = (((i % 6) + 0.5) * 100) / 6
  const mobileY = i < 6 ? 12 : 88
  return {
    id,
    x,
    y,
    mobileX,
    mobileY,
    route: 'M' + x + ' ' + y + ' C' + x + ' 105 50 ' + (42 + rank * 9) + ' 50 60',
    mobileRoute: 'M' + mobileX + ' ' + mobileY + ' C' + mobileX + ' 50 50 ' + (i < 6 ? 22 : 78) + ' 50 50',
  }
})

const { localeIndex, isDark } = useData()
const t = (en: string, zh: string) => (localeIndex.value === 'zh' ? zh : en)
const base = computed(() => t('', '/zh'))
const hovered = ref<AgentId>()
const panel = ref<HTMLElement>()
const frame = ref<HTMLIFrameElement>()
const expanded = ref(false)
const ready = ref(false)
const memory = ref(false)
const failed = ref(false)
const url = ref('')
const generation = ref(0)
let pending: AgentId | undefined
let observer: IntersectionObserver | undefined
let timeout: number | undefined
function send(data: object) {
  frame.value?.contentWindow?.postMessage({ source: 'archive-site', ...data }, location.origin)
}
function start() {
  observer?.disconnect()
  ready.value = false
  failed.value = false
  generation.value++
  url.value = '/interactive/index.html?lang=' + t('en', 'zh') + '&theme=' + (isDark.value ? 'dark' : 'light')
  clearTimeout(timeout)
  timeout = window.setTimeout(() => {
    failed.value = !ready.value
  }, 15000)
}
function selectAgent(agent: AgentId) {
  if (ready.value) send({ agent })
  else {
    pending = agent
    if (!url.value || failed.value) start()
  }
  panel.value?.scrollIntoView({ block: 'nearest' })
}
function receive(e: MessageEvent) {
  if (e.origin !== location.origin || e.source !== frame.value?.contentWindow || e.data?.source !== 'archive-preview')
    return
  if (e.data.event === 'ready') {
    ready.value = true
    failed.value = false
    clearTimeout(timeout)
    if (pending) send({ agent: pending })
    pending = undefined
  }
  if (e.data.event === 'memory') memory.value = true
  if (e.data.event === 'exit') expanded.value = false
}
function escape(e: KeyboardEvent) {
  if (e.key === 'Escape' && !zoom.value?.open) expanded.value = false
}
onMounted(() => {
  window.addEventListener('message', receive)
  window.addEventListener('keydown', escape)
  if (!('IntersectionObserver' in window)) return start()
  observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) start()
    },
    { rootMargin: '420px' },
  )
  observer.observe(panel.value!)
})
onUnmounted(() => {
  observer?.disconnect()
  clearTimeout(timeout)
  window.removeEventListener('message', receive)
  window.removeEventListener('keydown', escape)
})
</script>

<template>
  <div class="archive" :lang="t('en', 'zh')">
    <header class="intro">
      <div class="eyebrow"><i /> Agent Archive &nbsp; / &nbsp; {{ t('Local first', '本地优先') }}</div>
      <h1>
        {{ t('Find the conversation.', '找回上次的对话，') }}<br /><span>{{ t('Keep coding.', '接着写代码。') }}</span>
      </h1>
      <p>
        {{
          t(
            'Search 12 coding agents on your machine. Pick up where you left off in Claude Code or Codex.',
            '在本机搜索 12 种编程助手的历史会话，用 Claude Code 或 Codex 继续工作。',
          )
        }}
      </p>
      <div class="actions">
        <a :href="base + '/download'">{{ t('Download', '立即下载') }} ↓</a>
        <a :href="base + '/guide/getting-started'">{{ t('Quick start', '快速开始') }} ↗</a>
      </div>
    </header>
    <section class="stage" :aria-label="t('Interactive preview', '交互演示')">
      <div class="flow">
        <svg class="traces" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <g
            v-for="(node, i) in nodes"
            :key="node.id"
            :class="{ lit: hovered === node.id }"
            :style="{ '--delay': (i % 6) * 0.24 + 's' }"
          >
            <template v-for="mode in ['wide', 'compact']" :key="mode">
              <path
                :class="mode"
                :id="mode + node.id"
                :d="mode === 'wide' ? node.route : node.mobileRoute"
                vector-effect="non-scaling-stroke"
                pathLength="1"
              />
              <use :class="mode" :href="'#' + mode + node.id" />
            </template>
          </g>
        </svg>
        <button
          v-for="node in nodes"
          :key="node.id"
          @click="selectAgent(node.id)"
          class="node"
          :style="{
            '--x': node.x + '%',
            '--y': node.y + '%',
            '--mx': node.mobileX + '%',
            '--my': node.mobileY + '%',
            '--tone': AGENTS[node.id].color,
          }"
          :aria-label="AGENTS[node.id].label"
          @mouseenter="hovered = node.id"
          @mouseleave="hovered = undefined"
          @focus="hovered = node.id"
          @blur="hovered = undefined"
        >
          <svg viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" aria-hidden="true">
            <path v-for="d in AGENT_ICONS[node.id].paths" :key="d" :d="d" />
          </svg>
          <span>{{ AGENTS[node.id].label }}</span>
        </button>
        <div class="hub"><img src="/icon.svg" alt="Agent Archive" /></div>
      </div>
      <div ref="panel" class="product-demo" :class="{ expanded }">
        <div class="demo-toolbar">
          <strong>{{ t('Interactive demo', '交互演示') }}</strong>
          <span>{{
            memory
              ? t('Storage unavailable · Refresh resets progress', '存储不可用，刷新将重置')
              : t('Sample data · Simulated replies and terminal', '示例数据 · 模拟回复和终端')
          }}</span>
          <button :disabled="!ready" @click="send({ reset: true })">↻ {{ t('Reset', '重置') }}</button>
          <button :aria-pressed="expanded" @click="expanded = !expanded">
            {{ expanded ? t('Exit full screen', '退出全屏') : t('Full screen', '全屏') }} ⤢
          </button>
        </div>
        <iframe
          v-if="url && !failed"
          v-show="ready"
          ref="frame"
          :key="generation"
          :src="url"
          :title="t('Agent Archive interactive demo', 'Agent Archive 交互演示')"
          referrerpolicy="no-referrer"
        ></iframe>
        <div v-if="!ready" class="demo-fallback">
          <img :src="media['../../assets/screenshot' + t('', '.zh-CN') + '.png']" alt="" />
          <button v-if="failed" @click="start">{{ t('Retry demo', '重新加载演示') }}</button>
        </div>
      </div>
      <div class="views" role="group" :aria-label="t('Original screenshots', '原始截图')">
        <span>{{ t('Original media', '查看原图') }}</span>
        <button
          v-for="(label, key) in frames"
          :key="key"
          @click="
            preview = key;
            zoom?.showModal()
          "
        >
          {{ label }} ↗
        </button>
      </div>
      <dialog ref="zoom" :aria-label="frames[preview]" @click.self="zoom?.close()">
        <button @click="zoom?.close()" :aria-label="t('Close', '关闭')">×</button>
        <div class="zoom-view"><img loading="lazy" :src="frameUrl" :alt="frames[preview]" /></div>
      </dialog>
    </section>
    <section class="support">
      <a :href="base + '/guide/agents'">{{ t('Explore all 12 agents', '查看全部 12 种智能体') }} ↗</a>
    </section>
    <section class="stories">
      <article
        v-for="([title, copy, path], i) in [
          [
            t('Jump to the source', '回到原消息'),
            t(
              'Search prompts, replies and tool calls. Open a match with its surrounding conversation.',
              '从提问、回复和工具调用中找到关键词，跳回消息查看上下文。',
            ),
            'features',
          ],
          [
            t('Resume a session', '继续上次的工作'),
            t(
              'Reopen a Claude Code or Codex session alongside a terminal to run your tests.',
              '重新打开 Claude Code 或 Codex 会话，在旁边的终端里跑测试。',
            ),
            'getting-started',
          ],
          [
            t('Keep logs local', '让记录留在本机'),
            t(
              'Read-only indexing in local SQLite. No telemetry, no session uploads.',
              '只读扫描源日志，在本机建立 SQLite 索引。无遥测，不上传会话。',
            ),
            'privacy',
          ],
        ]"
        :key="path"
      >
        <small>0{{ i + 1 }} /</small>
        <h2><a :href="base + '/guide/' + path">{{ title }} ↗</a></h2>
        <p>{{ copy }}</p>
      </article>
    </section>
    <div class="install">
      <h2>Windows · macOS · Linux</h2>
      <div class="actions">
        <a :href="base + '/download'">{{ t('Download', '下载') }} ↓</a
        ><a :href="base + '/guide/skill'">{{ t('Install with an agent', '通过助手安装') }} ↗</a>
      </div>
    </div>
  </div>
</template>
