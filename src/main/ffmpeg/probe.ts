import { promises as fs } from 'fs'
import type { MediaInfo } from '../../shared/types'
import { runCapture } from './capabilities'
import { pickErrorMessage, toMediaInfo } from './parse'

const PROBE_ARGS = ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams']

/** Inspect a media file with ffprobe and normalize the result. */
export async function probeFile(ffprobePath: string, filePath: string): Promise<MediaInfo> {
  const stat = await fs.stat(filePath)
  const result = await runCapture(ffprobePath, [...PROBE_ARGS, filePath], 60000)
  if (result.code !== 0) {
    throw new Error(pickErrorMessage(result.stderr, 'probe-failed'))
  }
  return toMediaInfo(result.stdout, filePath, stat.size)
}

/** Read only the duration of a file (used to verify an encode result). */
export async function probeDuration(ffprobePath: string, filePath: string): Promise<number> {
  const result = await runCapture(
    ffprobePath,
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', filePath],
    30000
  )
  if (result.code !== 0) return 0
  const value = Number(result.stdout.trim())
  return Number.isFinite(value) ? value : 0
}
