import { check, type Update } from '@tauri-apps/plugin-updater'
import { relaunch } from '@tauri-apps/plugin-process'

export type UpdateInfo = {
  version: string
  date?: string
  body?: string
  update: Update
}

export type UpdateProgress = {
  downloaded: number
  total: number
  finished?: boolean
}

export function isDesktop(): boolean {
  return Boolean((window as unknown as Record<string, unknown>).__TAURI_INTERNALS__)
}

/**
 * Check the configured mirror and GitHub fallback endpoints. Returns null in
 * the browser demo and when the current version is already the latest.
 */
export async function checkForUpdate(): Promise<UpdateInfo | null> {
  if (!isDesktop()) return null
  const update = await check({ timeout: 30_000 })
  if (!update) return null
  return {
    version: update.version,
    date: update.date,
    body: update.body,
    update,
  }
}

/**
 * Download, verify and install the update, then relaunch on platforms where
 * the process is still alive. On Windows the installer exits the app itself.
 */
export async function installUpdate(info: UpdateInfo, onProgress: (progress: UpdateProgress) => void): Promise<void> {
  let downloaded = 0
  let total = 0

  await info.update.downloadAndInstall((event) => {
    switch (event.event) {
      case 'Started':
        total = event.data.contentLength ?? 0
        onProgress({ downloaded: 0, total })
        break
      case 'Progress':
        downloaded += event.data.chunkLength
        onProgress({ downloaded, total })
        break
      case 'Finished':
        onProgress({ downloaded: total, total, finished: true })
        break
    }
  })

  await relaunch()
}

/** Release the backend resource when the user dismisses an available update. */
export async function closeUpdate(info: UpdateInfo): Promise<void> {
  await info.update.close()
}
