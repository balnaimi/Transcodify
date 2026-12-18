import { promises as fs } from 'fs'
import path from 'path'
import type { EngineInfo, HardwareReport } from '../../shared/types'
import { getDataDir } from '../paths'
import { loadSettings } from '../store'
import { readCapabilities } from './capabilities'
import { detectHardware } from './hardware'
import { locateEngine } from './locate'

// Engine singleton: resolves the ffmpeg/ffprobe pair, caches the capability list and
// (re)detects hardware accelerators in the background so startup stays fast.

const CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

interface EngineCache {
  ffmpegPath: string
  version: string
  hardware: HardwareReport
}

let current: EngineInfo | null = null
let detecting: Promise<EngineInfo> | null = null

function cachePath(): string {
  return path.join(getDataDir(), 'engine.json')
}

function emptyHardware(hwaccels: string[]): HardwareReport {
  return { vaapiDevice: null, hwaccels, accelerators: [], detectedAt: 0 }
}

async function readCache(): Promise<EngineCache | null> {
  try {
    const raw = await fs.readFile(cachePath(), 'utf8')
    const parsed = JSON.parse(raw) as EngineCache
    if (typeof parsed?.ffmpegPath !== 'string' || !parsed.hardware) return null
    return parsed
  } catch {
    return null
  }
}

async function writeCache(entry: EngineCache): Promise<void> {
  try {
    await fs.mkdir(getDataDir(), { recursive: true })
    const tmp = cachePath() + '.tmp'
    await fs.writeFile(tmp, JSON.stringify(entry, null, 2), 'utf8')
    await fs.rename(tmp, cachePath())
  } catch {
    // A missing cache only costs one extra detection run.
  }
}

function missingEngine(): EngineInfo {
  return {
    available: false,
    source: 'missing',
    ffmpegPath: '',
    ffprobePath: '',
    version: '',
    videoEncoders: [],
    audioEncoders: [],
    muxers: [],
    hardware: emptyHardware([]),
    error: 'engine-missing'
  }
}

/** Resolve the engine and its capabilities (hardware report may come from cache). */
export async function getEngine(force = false): Promise<EngineInfo> {
  if (current && !force) return current

  const settings = await loadSettings()
  const located = locateEngine(settings.ffmpegPath)
  if (located.source === 'missing' || !located.ffmpegPath) {
    current = missingEngine()
    return current
  }

  try {
    const caps = await readCapabilities(located.ffmpegPath)
    const cache = await readCache()
    const cacheFresh =
      cache !== null &&
      cache.ffmpegPath === located.ffmpegPath &&
      cache.version === caps.version &&
      Date.now() - cache.hardware.detectedAt < CACHE_MAX_AGE_MS

    current = {
      available: caps.videoEncoders.length > 0 && located.ffprobePath !== '',
      source: located.source,
      ffmpegPath: located.ffmpegPath,
      ffprobePath: located.ffprobePath,
      version: caps.version,
      videoEncoders: caps.videoEncoders,
      audioEncoders: caps.audioEncoders,
      muxers: caps.muxers,
      hardware: cacheFresh && cache ? cache.hardware : emptyHardware(caps.hwaccels),
      error: null
    }
    return current
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    current = {
      ...missingEngine(),
      source: located.source,
      ffmpegPath: located.ffmpegPath,
      error: message
    }
    return current
  }
}

/** Engine with a validated hardware report (runs the encoder probes when needed). */
export async function getEngineWithHardware(force = false): Promise<EngineInfo> {
  const engine = await getEngine(force)
  if (!engine.available) return engine

  const fresh =
    engine.hardware.detectedAt > 0 && Date.now() - engine.hardware.detectedAt < CACHE_MAX_AGE_MS
  if (!force && fresh) return engine
  if (detecting) return detecting

  detecting = (async () => {
    const hardware = await detectHardware(
      engine.ffmpegPath,
      engine.videoEncoders,
      engine.hardware.hwaccels
    )
    const next: EngineInfo = { ...engine, hardware }
    current = next
    await writeCache({ ffmpegPath: engine.ffmpegPath, version: engine.version, hardware })
    return next
  })()

  try {
    return await detecting
  } finally {
    detecting = null
  }
}

export function peekEngine(): EngineInfo | null {
  return current
}
