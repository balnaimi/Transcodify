import { promises as fs } from 'fs'
import path from 'path'
import type {
  CollisionPolicy,
  HardwareMode,
  InterfaceMode,
  Language,
  OutputMode,
  Settings
} from '../shared/types'
import { getDataDir } from './paths'

export const DEFAULT_SETTINGS: Settings = {
  language: 'en',
  interfaceMode: 'simple',
  outputMode: 'source',
  outputDir: null,
  namingTemplate: '{name}',
  collision: 'rename',
  concurrency: 1,
  hardware: 'auto',
  ffmpegPath: null,
  deleteSource: false,
  restoreQueue: true,
  openOutputWhenDone: false,
  notifyOnFinish: true
}

function settingsPath(): string {
  return path.join(getDataDir(), 'settings.json')
}

function asLanguage(value: unknown): Language | null {
  return value === 'ar' || value === 'en' ? value : null
}

function asInterfaceMode(value: unknown): InterfaceMode | null {
  return value === 'simple' || value === 'advanced' ? value : null
}

function asCollision(value: unknown): CollisionPolicy | null {
  return value === 'rename' || value === 'overwrite' || value === 'skip' ? value : null
}

function asHardware(value: unknown): HardwareMode | null {
  return value === 'auto' || value === 'cpu' ? value : null
}

function asOutputMode(value: unknown): OutputMode | null {
  return value === 'source' || value === 'fixed' || value === 'ask' ? value : null
}

function asPositiveInt(value: unknown, min: number, max: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  const n = Math.round(value)
  if (n < min || n > max) return null
  return n
}

function asNullableString(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

/** Normalize an arbitrary settings payload into a complete Settings object. */
export function normalizeSettings(raw: unknown, fallback: Settings): Settings {
  const input = (raw ?? {}) as Record<string, unknown>
  const language = asLanguage(input.language)
  const interfaceMode = asInterfaceMode(input.interfaceMode)
  const collision = asCollision(input.collision)
  const hardware = asHardware(input.hardware)
  const concurrency = asPositiveInt(input.concurrency, 1, 8)
  const outputDir = 'outputDir' in input ? asNullableString(input.outputDir) : fallback.outputDir
  // Files written before the output mode existed only had a folder, so treat a
  // configured folder as the "fixed" mode.
  const outputMode =
    asOutputMode(input.outputMode) ??
    (input.outputMode === undefined && outputDir ? 'fixed' : fallback.outputMode)
  const namingTemplate =
    typeof input.namingTemplate === 'string' && input.namingTemplate.trim().length > 0
      ? input.namingTemplate.trim().slice(0, 80)
      : fallback.namingTemplate

  return {
    language: language ?? fallback.language,
    interfaceMode: interfaceMode ?? fallback.interfaceMode,
    outputMode: outputMode === 'fixed' && !outputDir ? 'source' : outputMode,
    outputDir,
    namingTemplate,
    collision: collision ?? fallback.collision,
    concurrency: concurrency ?? fallback.concurrency,
    hardware: hardware ?? fallback.hardware,
    ffmpegPath: 'ffmpegPath' in input ? asNullableString(input.ffmpegPath) : fallback.ffmpegPath,
    deleteSource:
      typeof input.deleteSource === 'boolean' ? input.deleteSource : fallback.deleteSource,
    openOutputWhenDone:
      typeof input.openOutputWhenDone === 'boolean'
        ? input.openOutputWhenDone
        : fallback.openOutputWhenDone,
    restoreQueue:
      typeof input.restoreQueue === 'boolean' ? input.restoreQueue : fallback.restoreQueue,
    notifyOnFinish:
      typeof input.notifyOnFinish === 'boolean' ? input.notifyOnFinish : fallback.notifyOnFinish
  }
}

export async function loadSettings(): Promise<Settings> {
  const fallback: Settings = { ...DEFAULT_SETTINGS }
  try {
    const raw = await fs.readFile(settingsPath(), 'utf8')
    return normalizeSettings(JSON.parse(raw), fallback)
  } catch {
    return fallback
  }
}

/** Merge a partial settings patch and persist the result. */
export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const current = await loadSettings()
  const next = normalizeSettings({ ...current, ...patch }, current)
  await fs.mkdir(getDataDir(), { recursive: true })
  const tmp = settingsPath() + '.tmp'
  await fs.writeFile(tmp, JSON.stringify(next, null, 2), 'utf8')
  await fs.rename(tmp, settingsPath())
  return next
}
