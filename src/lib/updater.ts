import { check, type Update } from '@tauri-apps/plugin-updater'
import { relaunch } from '@tauri-apps/plugin-process'
import { localizedNotesFromManifest, type UpdateNotes } from './updateNotes'

export type UpdateSummary = {
  version: string
  date?: string
  body?: string
  notes?: UpdateNotes
}

export type UpdateProgress = {
  downloaded: number
  total: number
  finished?: boolean
}

export type InstallOutcome =
  | { kind: 'installing' }
  | { kind: 'changed'; summary: UpdateSummary }
  | { kind: 'up-to-date' }

export function isDesktop(): boolean {
  return Boolean((window as unknown as Record<string, unknown>).__TAURI_INTERNALS__)
}

function summarize(update: Update): UpdateSummary {
  const notes = localizedNotesFromManifest(update.rawJson)
  return {
    version: update.version,
    date: update.date,
    body: update.body,
    ...(notes ? { notes } : {}),
  }
}

async function closeQuietly(update: Update): Promise<void> {
  try {
    await update.close()
  } catch {
    /* the handle may already be gone after install */
  }
}

/**
 * Check the configured mirror and GitHub fallback endpoints. Returns null in
 * the browser demo and when the current version is already the latest. The
 * native update handle is closed before returning; callers only keep plain
 * data so a dismissed dialog cannot leak a backend resource.
 */
export async function checkForUpdate(): Promise<UpdateSummary | null> {
  if (!isDesktop()) return null
  const update = await check({ timeout: 30_000 })
  if (!update) return null
  try {
    return summarize(update)
  } finally {
    await closeQuietly(update)
  }
}

/**
 * Re-check right before downloading so a stale prompt never installs a
 * different version. Returns `changed` when a newer manifest appeared and
 * `up-to-date` when there is nothing left to install.
 */
export async function installUpdate(
  expectedVersion: string,
  onProgress: (progress: UpdateProgress) => void,
): Promise<InstallOutcome> {
  if (!isDesktop()) return { kind: 'up-to-date' }
  const update = await check({ timeout: 30_000 })
  if (!update) return { kind: 'up-to-date' }
  const summary = summarize(update)
  if (summary.version !== expectedVersion) {
    await closeQuietly(update)
    return { kind: 'changed', summary }
  }

  let downloaded = 0
  let total = 0
  try {
    await update.downloadAndInstall((event) => {
      switch (event.event) {
        case 'Started':
          total = event.data.contentLength ?? 0
          downloaded = 0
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
  } finally {
    await closeQuietly(update)
  }

  await relaunch()
  return { kind: 'installing' }
}
