import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import path from 'path'
import { app, BrowserWindow, nativeImage } from 'electron'
import type { AddJobsItem } from '../../shared/types'
import { diffRgba } from '../../shared/image-diff'
import { addJobs, listJobs, startQueue } from '../ffmpeg/jobs'
import { resolveTargets } from '../ffmpeg/catalog'
import { getEngine } from '../ffmpeg/engine'
import { probeFile } from '../ffmpeg/probe'
import { adaptOptions, jobKind } from '../../shared/media'

// Visual regression harness. It renders a few fixed screens, stores them next to the
// committed references and reports how much each one moved. Run it with
// `npm run test:visual` (and `npm run test:visual:update` to refresh references).

interface VisualState {
  name: string
  prepare: () => Promise<void>
}

interface StateResult {
  name: string
  status: 'pass' | 'fail' | 'new' | 'error'
  ratio: number
  message?: string
}

const TOLERANCE = 0.011

async function click(win: BrowserWindow, expression: string): Promise<void> {
  await win.webContents.executeJavaScript(expression, true)
  await new Promise((resolve) => setTimeout(resolve, 900))
}

async function waitForDom(
  win: BrowserWindow,
  expression: string,
  timeoutMs = 30000
): Promise<void> {
  const startedAt = Date.now()
  while (!(await win.webContents.executeJavaScript(expression, true))) {
    if (Date.now() - startedAt > timeoutMs) throw new Error('visual: timed out waiting for DOM')
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
}

async function capture(
  win: BrowserWindow,
  directory: string,
  name: string
): Promise<{ file: string; width: number; height: number }> {
  const image = await win.webContents.capturePage()
  const size = image.getSize()
  mkdirSync(directory, { recursive: true })
  const file = path.join(directory, `${name}.png`)
  writeFileSync(file, image.toPNG())
  return { file, width: size.width, height: size.height }
}

/** Returns the share of differing pixels, or null when the sizes do not match. */
function compare(reference: string, current: string): number | null {
  const expected = nativeImage.createFromPath(reference)
  const actual = nativeImage.createFromPath(current)
  const size = actual.getSize()
  const referenceSize = expected.getSize()
  if (
    referenceSize.width !== size.width ||
    referenceSize.height !== size.height ||
    size.width === 0
  ) {
    return null
  }
  // `getBitmap` is typed as void in this Electron version; `toBitmap` is the typed name.
  const result = diffRgba(expected.toBitmap(), actual.toBitmap(), size, 12)
  return result.ratio
}

export async function runVisualCheck(win: BrowserWindow): Promise<void> {
  const shotsDir = process.env['TRANSCODIFY_VISUAL_SHOTS'] ?? ''
  const refDir = process.env['TRANSCODIFY_VISUAL_REF'] ?? ''
  const fixtures = process.env['TRANSCODIFY_VISUAL_FIXTURES'] ?? ''
  const update = process.env['TRANSCODIFY_VISUAL_UPDATE'] === '1'
  const resultFile = process.env['TRANSCODIFY_VISUAL_RESULT'] ?? ''

  const results: StateResult[] = []
  const engine = await getEngine()
  const targets = resolveTargets(engine)

  const optionFor = async (
    file: string,
    patch: Record<string, unknown> = {}
  ): Promise<ReturnType<typeof adaptOptions>> => {
    const media = await probeFile(engine.ffprobePath, file)
    return adaptOptions(
      {
        targetId: 'mp4-h264',
        quality: 'balanced',
        resolution: 'source',
        hardware: 'cpu',
        remux: false,
        sizeTargetMb: null,
        aspect: 'source',
        presetId: null,
        audioTracks: 'first',
        subtitleTracks: 'all',
        trimStartSec: null,
        trimEndSec: null,
        normalizeAudio: false,
        rotate: 0,
        hdrMode: 'auto',
        ...patch
      } as never,
      jobKind(media),
      targets
    )
  }

  const queueFiles = ['visual-a.mp4', 'visual-b.mp4', 'visual-c.mp3'].map((name) =>
    path.join(fixtures, name)
  )
  const hdrFile = path.join(fixtures, 'visual-hdr.mp4')

  const waitFor = async (predicate: () => boolean, timeoutMs = 30000): Promise<void> => {
    const startedAt = Date.now()
    while (!predicate()) {
      if (Date.now() - startedAt > timeoutMs) throw new Error('visual: timed out waiting')
      await new Promise((resolve) => setTimeout(resolve, 150))
    }
  }

  const states: VisualState[] = [
    {
      name: 'convert-empty',
      prepare: async () => {
        await new Promise((resolve) => setTimeout(resolve, 300))
      }
    },
    {
      name: 'convert-queue',
      prepare: async () => {
        const items: AddJobsItem[] = []
        for (const file of queueFiles.slice(0, 2)) {
          items.push({ path: file, options: await optionFor(file) })
        }
        await addJobs({ items })
        await new Promise((resolve) => setTimeout(resolve, 900))
      }
    },
    {
      name: 'convert-estimate',
      prepare: async () => {
        await click(
          win,
          `document.querySelector('.job-card [data-action="estimate"]').click(); true`
        )
        await waitForDom(win, `document.querySelector('.job-estimate') !== null`)
      }
    },
    {
      name: 'settings',
      prepare: async () => {
        await click(win, `document.querySelector('[data-nav="settings"]').click(); true`)
        // Scroll to the bottom so the appearance and about cards are part of the check.
        await click(
          win,
          `(() => { const el = document.querySelector('.app-main'); if (el) el.scrollTop = el.scrollHeight; return true })()`
        )
      }
    },
    {
      name: 'details-modal',
      prepare: async () => {
        await click(win, `document.querySelector('[data-nav="convert"]').click(); true`)
        startQueue()
        await waitFor(() => listJobs().some((job) => job.command.length > 0))
        await click(
          win,
          `document.querySelector('.job-card [data-action="details"]').click(); true`
        )
      }
    },
    {
      name: 'player-audio',
      prepare: async () => {
        await click(win, `document.querySelector('.modal-backdrop')?.click(); true`)
        await waitFor(() =>
          listJobs().every(
            (job) => job.status !== 'queued' && job.status !== 'running' && job.status !== 'paused'
          )
        )
        // Convert one audio file so the player shows its audio layout.
        await addJobs({
          items: [
            { path: queueFiles[2], options: await optionFor(queueFiles[2], { targetId: 'mp3' }) }
          ]
        })
        const job = listJobs()[listJobs().length - 1]
        startQueue()
        await waitFor(() => {
          const current = listJobs().find((item) => item.id === job.id)
          return !current || current.status === 'done' || current.status === 'failed'
        })
        await click(
          win,
          `Array.from(document.querySelectorAll('.job-card')).find((card) => card.textContent.includes('visual-c')).querySelector('[data-action="preview"]').click(); true`
        )
      }
    },
    {
      name: 'convert-hdr',
      prepare: async () => {
        await click(win, `document.querySelector('.modal-backdrop')?.click(); true`)
        await addJobs({
          items: [{ path: hdrFile, options: await optionFor(hdrFile, { targetId: 'mp4-h265' }) }]
        })
        await waitForDom(win, `document.getElementById('color-mode-select') !== null`)
        await click(
          win,
          `document.getElementById('color-mode-select').scrollIntoView({ block: 'center' }); true`
        )
      }
    },
    {
      name: 'guide',
      prepare: async () => {
        await click(win, `document.querySelector('[data-nav="guide"]').click(); true`)
        await waitForDom(win, `document.getElementById('guide-formats') !== null`)
      }
    },
    {
      name: 'guide-ar',
      prepare: async () => {
        await click(win, `document.querySelector('.language-button').click(); true`)
        await waitForDom(
          win,
          `document.documentElement.lang === 'ar' && document.getElementById('guide-formats') !== null`
        )
      }
    },
    {
      name: 'simple-convert',
      prepare: async () => {
        await click(win, `document.querySelector('.language-button').click(); true`)
        await waitForDom(win, `document.documentElement.lang === 'en'`)
        await click(win, `document.querySelector('[data-mode="simple"]').click(); true`)
        await waitForDom(
          win,
          `document.querySelector('[data-mode="simple"]')?.getAttribute('aria-pressed') === 'true'`
        )
        await click(win, `document.querySelector('[data-nav="convert"]').click(); true`)
        await waitForDom(win, `document.querySelector('.options-panel.is-simple') !== null`)
      }
    },
    {
      name: 'simple-settings',
      prepare: async () => {
        await click(win, `document.querySelector('[data-nav="settings"]').click(); true`)
        await waitForDom(win, `document.querySelector('.settings-page') !== null`)
      }
    }
  ]

  try {
    for (const state of states) {
      try {
        await state.prepare()
        await new Promise((resolve) => setTimeout(resolve, 700))
        const shot = await capture(win, shotsDir, state.name)
        const reference = path.join(refDir, `${state.name}.png`)
        if (update || !existsSync(reference)) {
          mkdirSync(refDir, { recursive: true })
          writeFileSync(reference, readFileSync(shot.file))
          results.push({ name: state.name, status: update ? 'pass' : 'new', ratio: 0 })
          continue
        }
        const ratio = compare(reference, shot.file)
        results.push(
          ratio === null
            ? { name: state.name, status: 'fail', ratio: 1, message: 'window size changed' }
            : { name: state.name, status: ratio > TOLERANCE ? 'fail' : 'pass', ratio }
        )
      } catch (error) {
        results.push({
          name: state.name,
          status: 'error',
          ratio: 0,
          message: error instanceof Error ? error.message.slice(0, 120) : 'unknown'
        })
      }
    }
  } finally {
    if (resultFile) writeFileSync(resultFile, JSON.stringify(results, null, 2), 'utf8')
    app.quit()
  }
}
