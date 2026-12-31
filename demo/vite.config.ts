import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'

const local = (file: string) => fileURLToPath(new URL(file, import.meta.url))
const version = JSON.parse(readFileSync(local('../package.json'), 'utf8')).version

// Build separately: no desktop bridge, no native plugins, no website CSS.
export default defineConfig({
  root: local('./'),
  base: '/interactive/',
  publicDir: false,
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(version), localStorage: 'globalThis.previewPreferences' },
  resolve: {
    alias: [
      { find: /^@tauri-apps\/.+$/, replacement: local('bridge.ts') },
      { find: /^\.\.\/lib\/chatConnection$/, replacement: local('reply.ts') },
    ],
  },
  build: {
    target: 'es2023',
    outDir: local('../docs/public/interactive'),
    emptyOutDir: true,
    chunkSizeWarningLimit: 950,
  },
})
