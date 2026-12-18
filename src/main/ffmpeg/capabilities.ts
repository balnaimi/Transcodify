import { execFile } from 'child_process'
import { parseEncoders, parseHwaccels, parseMuxers, parseVersion } from './parse'

export interface CommandResult {
  code: number
  stdout: string
  stderr: string
}

/** Run a command and capture its output without throwing on non-zero exits. */
export function runCapture(bin: string, args: string[], timeoutMs = 30000): Promise<CommandResult> {
  return new Promise((resolve) => {
    execFile(
      bin,
      args,
      { timeout: timeoutMs, maxBuffer: 32 * 1024 * 1024 },
      (error, stdout, stderr) => {
        const code =
          error && typeof (error as { code?: unknown }).code === 'number'
            ? ((error as { code?: number }).code ?? 1)
            : error
              ? 1
              : 0
        resolve({ code, stdout: stdout ?? '', stderr: stderr ?? '' })
      }
    )
  })
}

export interface Capabilities {
  version: string
  videoEncoders: string[]
  audioEncoders: string[]
  muxers: string[]
  hwaccels: string[]
}

/** Read what the given ffmpeg binary can actually do. */
export async function readCapabilities(ffmpegPath: string): Promise<Capabilities> {
  const [version, encoders, formats, hwaccels] = await Promise.all([
    runCapture(ffmpegPath, ['-hide_banner', '-version']),
    runCapture(ffmpegPath, ['-hide_banner', '-encoders']),
    runCapture(ffmpegPath, ['-hide_banner', '-formats']),
    runCapture(ffmpegPath, ['-hide_banner', '-hwaccels'])
  ])

  const lists = parseEncoders(encoders.stdout)
  return {
    version: parseVersion(version.stdout),
    videoEncoders: lists.video,
    audioEncoders: lists.audio,
    muxers: parseMuxers(formats.stdout),
    hwaccels: parseHwaccels(hwaccels.stdout)
  }
}
