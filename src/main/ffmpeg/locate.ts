import { app } from 'electron'
import { execFileSync } from 'child_process'
import { existsSync } from 'fs'
import path from 'path'
import type { EngineSource } from '../../shared/types'

export interface LocatedEngine {
  source: EngineSource
  ffmpegPath: string
  ffprobePath: string
}

function findInPath(name: string): string | null {
  const finder = process.platform === 'win32' ? 'where' : 'which'
  try {
    const out = execFileSync(finder, [name], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    })
    const first = out
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)[0]
    return first && existsSync(first) ? first : null
  } catch {
    return null
  }
}

function bundledDirs(): string[] {
  const dirs: string[] = []
  if (app.isPackaged) dirs.push(path.join(process.resourcesPath, 'ffmpeg'))
  dirs.push(path.join(app.getAppPath(), 'build', 'ffmpeg'))
  dirs.push(path.join(process.cwd(), 'build', 'ffmpeg'))
  return dirs
}

function siblingProbe(ffmpegPath: string): string | null {
  const dir = path.dirname(ffmpegPath)
  const names = process.platform === 'win32' ? ['ffprobe.exe', 'ffprobe'] : ['ffprobe']
  for (const name of names) {
    const candidate = path.join(dir, name)
    if (existsSync(candidate)) return candidate
  }
  return null
}

/**
 * Resolve the engine binaries: custom path, then the bundled build, then the
 * system PATH. Returns `source: 'missing'` when nothing usable was found.
 */
export function locateEngine(customPath: string | null): LocatedEngine {
  if (customPath && customPath.trim() && existsSync(customPath)) {
    return {
      source: 'custom',
      ffmpegPath: customPath,
      ffprobePath: siblingProbe(customPath) ?? findInPath('ffprobe') ?? ''
    }
  }

  for (const dir of bundledDirs()) {
    const ffmpeg = path.join(dir, 'bin', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg')
    if (!existsSync(ffmpeg)) continue
    const ffprobe = path.join(dir, 'bin', process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe')
    return {
      source: 'bundled',
      ffmpegPath: ffmpeg,
      ffprobePath: existsSync(ffprobe) ? ffprobe : (findInPath('ffprobe') ?? '')
    }
  }

  const systemFfmpeg = findInPath('ffmpeg')
  if (systemFfmpeg) {
    return {
      source: 'system',
      ffmpegPath: systemFfmpeg,
      ffprobePath: findInPath('ffprobe') ?? ''
    }
  }

  return { source: 'missing', ffmpegPath: '', ffprobePath: '' }
}
