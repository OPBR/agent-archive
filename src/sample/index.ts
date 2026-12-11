import type { AgentSession } from '../lib/types'

/**
 * Synthetic sample sessions. These are hand-written demo data — no real
 * user logs, no secrets. The app loads them by default so it is demoable
 * without real logs. Real discovery is opt-in (click “Scan my machine”)
 * and is clearly labelled in the UI.
 */
export const SAMPLE_SESSIONS: AgentSession[] = [
  {
    id: 'sample:claude-code:auth-refactor',
    agent: 'claude-code',
    title: 'Refactor auth middleware to use httpOnly cookies',
    project: 'shop-api',
    cwd: '/Users/lou/projects/shop-api',
    startedAt: '2026-12-08T09:12:00.000Z',
    updatedAt: '2026-12-08T10:41:00.000Z',
    messageCount: 6,
    userMessageCount: 3,
    filePath: '~/.claude/projects/shop-api/session-sample-1.jsonl (sample data)',
    messages: [
      {
        id: 's1-m1',
        role: 'user',
        text: 'Our auth middleware currently stores the JWT in localStorage. Move it to httpOnly cookies, and make sure the refresh flow still works for the mobile webview.',
        timestamp: '2026-12-08T09:12:00.000Z',
        codeBlocks: [],
      },
      {
        id: 's1-m2',
        role: 'assistant',
        text: 'Good call — localStorage is readable by any script on the page, so an XSS bug becomes a full account takeover. Here is the plan:\n\n1. Set the access token as an `httpOnly; Secure; SameSite=Lax` cookie on login\n2. Add a `/auth/refresh` endpoint that rotates the refresh token\n3. Update the webview to send credentials with `fetch(..., { credentials: "include" })`\n\nLet me start with the login handler.',
        timestamp: '2026-12-08T09:14:00.000Z',
        thinking:
          'User wants httpOnly cookies. Need to check existing login handler and mobile webview constraints before editing.',
        codeBlocks: [],
      },
      {
        id: 's1-m3',
        role: 'tool',
        text: '',
        timestamp: '2026-12-08T09:14:30.000Z',
        toolName: 'Read',
        toolInput: '{"file_path": "/Users/lou/projects/shop-api/src/auth/login.ts"}',
        codeBlocks: [],
      },
      {
        id: 's1-m4',
        role: 'assistant',
        text: 'Updated `login.ts` to set the cookie instead of returning the token in the body:\n\n```ts\nres.cookie("access_token", token, {\n  httpOnly: true,\n  secure: process.env.NODE_ENV === "production",\n  sameSite: "lax",\n  maxAge: 15 * 60 * 1000, // 15 minutes\n});\n```\n\nThe refresh endpoint now rotates the token on every use, so a stolen refresh token is only useful once — and the old one is invalidated server-side.',
        timestamp: '2026-12-08T09:31:00.000Z',
        codeBlocks: [
          {
            lang: 'ts',
            code: 'res.cookie("access_token", token, {\n  httpOnly: true,\n  secure: process.env.NODE_ENV === "production",\n  sameSite: "lax",\n  maxAge: 15 * 60 * 1000, // 15 minutes\n});',
          },
        ],
      },
      {
        id: 's1-m5',
        role: 'user',
        text: 'What about logout? The cookie needs to be cleared on both the API and the webview.',
        timestamp: '2026-12-08T10:02:00.000Z',
        codeBlocks: [],
      },
      {
        id: 's1-m6',
        role: 'assistant',
        text: 'Added `POST /auth/logout` that clears the cookie with `maxAge: 0` and revokes the refresh token in the database. The webview calls it on sign-out and then reloads — no token left on the device.',
        timestamp: '2026-12-08T10:41:00.000Z',
        codeBlocks: [],
      },
    ],
  },
  {
    id: 'sample:codex:rate-limit-bug',
    agent: 'codex',
    title: 'Fix 429s from the payment API under load',
    project: 'shop-api',
    cwd: '/Users/lou/projects/shop-api',
    startedAt: '2026-12-09T14:02:00.000Z',
    updatedAt: '2026-12-09T15:20:00.000Z',
    messageCount: 5,
    userMessageCount: 2,
    filePath: '~/.codex/sessions/2026/12/09/rollout-sample-1.jsonl (sample data)',
    messages: [
      {
        id: 's2-m1',
        role: 'user',
        text: 'We are getting 429s from the payment API when traffic spikes. Add retries with exponential backoff, but never retry a charge twice.',
        timestamp: '2026-12-09T14:02:00.000Z',
        codeBlocks: [],
      },
      {
        id: 's2-m2',
        role: 'assistant',
        text: 'The key constraint is idempotency: every charge request already sends an `Idempotency-Key` header, so a retry with the same key cannot double-charge. I will retry only on 429 and 5xx, with jitter, and cap at 3 attempts.',
        timestamp: '2026-12-09T14:05:00.000Z',
        codeBlocks: [],
      },
      {
        id: 's2-m3',
        role: 'tool',
        text: '',
        timestamp: '2026-12-09T14:06:00.000Z',
        toolName: 'Edit',
        toolInput: '{"file_path": "src/payments/client.ts", "old": "fetch(url)", "new": "fetchWithRetry(url)"}',
        codeBlocks: [],
      },
      {
        id: 's2-m4',
        role: 'assistant',
        text: 'Done. The retry helper:\n\n```ts\nasync function fetchWithRetry(url: string, init: RequestInit, key: string) {\n  for (let attempt = 0; attempt < 3; attempt++) {\n    const res = await fetch(url, { ...init, headers: { "Idempotency-Key": key } });\n    if (res.status !== 429 && res.status < 500) return res;\n    await sleep(200 * 2 ** attempt + Math.random() * 100);\n  }\n  throw new Error("payment API unavailable after retries");\n}\n```\n\nVerified with a test that simulates two 429s then a success — the charge is created exactly once.',
        timestamp: '2026-12-09T15:11:00.000Z',
        codeBlocks: [
          {
            lang: 'ts',
            code: 'async function fetchWithRetry(url: string, init: RequestInit, key: string) {\n  for (let attempt = 0; attempt < 3; attempt++) {\n    const res = await fetch(url, { ...init, headers: { "Idempotency-Key": key } });\n    if (res.status !== 429 && res.status < 500) return res;\n    await sleep(200 * 2 ** attempt + Math.random() * 100);\n  }\n  throw new Error("payment API unavailable after retries");\n}',
          },
        ],
      },
      {
        id: 's2-m5',
        role: 'user',
        text: 'Ship it, and add a note to the runbook about the 429 alert threshold.',
        timestamp: '2026-12-09T15:20:00.000Z',
        codeBlocks: [],
      },
    ],
  },
  {
    id: 'sample:cursor:landing-page',
    agent: 'cursor',
    title: 'Build the pricing page for the new checkout flow',
    project: 'shop-web',
    cwd: '/Users/lou/projects/shop-web',
    startedAt: '2026-12-07T11:20:00.000Z',
    updatedAt: '2026-12-07T12:05:00.000Z',
    messageCount: 4,
    userMessageCount: 2,
    filePath: '~/.cursor/projects/shop-web/agent-transcripts/sample-1.jsonl (sample data)',
    messages: [
      {
        id: 's3-m1',
        role: 'user',
        text: 'Build a pricing page with three tiers. Monthly and yearly toggle, yearly is 20% off. Keep it in the existing design system.',
        timestamp: '2026-12-07T11:20:00.000Z',
        codeBlocks: [],
      },
      {
        id: 's3-m2',
        role: 'assistant',
        text: 'Created `app/pricing/page.tsx` with the three tiers and a toggle. Prices are computed from a single source so monthly and yearly can never drift apart:\n\n```tsx\nconst PLANS = [\n  { name: "Starter", monthly: 9 },\n  { name: "Pro", monthly: 29 },\n  { name: "Team", monthly: 79 },\n];\nconst price = yearly ? Math.round(p.monthly * 12 * 0.8) : p.monthly;\n```',
        timestamp: '2026-12-07T11:47:00.000Z',
        codeBlocks: [
          {
            lang: 'tsx',
            code: 'const PLANS = [\n  { name: "Starter", monthly: 9 },\n  { name: "Pro", monthly: 29 },\n  { name: "Team", monthly: 79 },\n];\nconst price = yearly ? Math.round(p.monthly * 12 * 0.8) : p.monthly;',
          },
        ],
      },
      {
        id: 's3-m3',
        role: 'user',
        text: 'Make the Pro tier stand out visually, and add a FAQ about refunds below.',
        timestamp: '2026-12-07T11:55:00.000Z',
        codeBlocks: [],
      },
      {
        id: 's3-m4',
        role: 'assistant',
        text: 'Pro now has the accent border and “Most popular” badge, and I added a 4-question FAQ including the 30-day refund policy.',
        timestamp: '2026-12-07T12:05:00.000Z',
        codeBlocks: [],
      },
    ],
  },
  {
    id: 'sample:antigravity:api-docs',
    agent: 'antigravity',
    title: 'Generate API docs from the OpenAPI spec',
    project: 'shop-api',
    cwd: '/Users/lou/projects/shop-api',
    startedAt: '2026-12-06T16:40:00.000Z',
    updatedAt: '2026-12-06T17:10:00.000Z',
    messageCount: 4,
    userMessageCount: 2,
    filePath: '~/.gemini/sessions/sample-1.jsonl (sample data)',
    messages: [
      {
        id: 's4-m1',
        role: 'user',
        text: 'Generate API documentation from openapi.yaml. Include auth, rate limits, and one curl example per endpoint.',
        timestamp: '2026-12-06T16:40:00.000Z',
        codeBlocks: [],
      },
      {
        id: 's4-m2',
        role: 'assistant',
        text: 'Generated `docs/api.md` with all 14 endpoints. Each one lists the auth header, the 429 behaviour, and a copy-paste curl example:\n\n```bash\ncurl -X POST https://api.example.com/v1/charges \\\n  -H "Authorization: Bearer $TOKEN" \\\n  -H "Idempotency-Key: $KEY" \\\n  -d \'{"amount": 2900, "currency": "usd"}\'\n```',
        timestamp: '2026-12-06T17:02:00.000Z',
        codeBlocks: [
          {
            lang: 'bash',
            code: 'curl -X POST https://api.example.com/v1/charges \\\n  -H "Authorization: Bearer $TOKEN" \\\n  -H "Idempotency-Key: $KEY" \\\n  -d \'{"amount": 2900, "currency": "usd"}\'',
          },
        ],
      },
      {
        id: 's4-m3',
        role: 'user',
        text: 'Also add a changelog section at the top when the spec version bumps.',
        timestamp: '2026-12-06T17:05:00.000Z',
        codeBlocks: [],
      },
      {
        id: 's4-m4',
        role: 'assistant',
        text: 'Added a changelog block that reads the `info.version` field from the spec, so it stays in sync automatically.',
        timestamp: '2026-12-06T17:10:00.000Z',
        codeBlocks: [],
      },
    ],
  },
]
