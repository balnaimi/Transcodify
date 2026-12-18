export function getErrorMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err)
  const idx = msg.lastIndexOf('Error: ')
  return idx >= 0 ? msg.slice(idx + 'Error: '.length) : msg
}

export function formatDate(iso: string | null | undefined, lang: 'ar' | 'en'): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  const locale = lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB'
  return d.toLocaleDateString(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  })
}

/** Human readable byte size with latin digits (works in both UI languages). */
export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes <= 0) return '—'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  const digits = value >= 100 || unit === 0 ? 0 : 1
  return `${value.toFixed(digits)} ${units[unit]}`
}

/** Seconds as H:MM:SS (or M:SS below an hour). */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return '—'
  }
  const total = Math.floor(seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n: number): string => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
}

export function formatSpeed(speed: number | null | undefined): string {
  if (speed === null || speed === undefined || !Number.isFinite(speed) || speed <= 0) return '—'
  return `${speed.toFixed(2)}x`
}

/** Render a frame rate without trailing zeros. */
export function formatFps(fps: number | null | undefined): string {
  if (fps === null || fps === undefined || !Number.isFinite(fps) || fps <= 0) return '—'
  return `${Number(fps.toFixed(2))} fps`
}

/** Folder part of a path, without pulling in Node's path module. */
export function directoryOf(filePath: string): string {
  const parts = filePath.split(/[\\/]/)
  parts.pop()
  return parts.join('/')
}

/** i18n key suffix for a resolution preset ("source" or "h1080"). */
export function resolutionKey(preset: string): string {
  return preset === 'source' ? 'source' : `h${preset}`
}

/**
 * Full, copyable report for a job: everything needed to reproduce a failure
 * outside the app.
 */
export function formatJobReport(job: {
  inputPath: string
  outputPath: string
  options: {
    targetId: string
    quality: string
    resolution: string
    hardware: string
    remux: boolean
  }
  status: string
  error: string | null
  command: string
  log: string
}): string {
  const lines = [
    `file:     ${job.inputPath}`,
    `output:   ${job.outputPath}`,
    `target:   ${job.options.targetId}`,
    `options:  quality=${job.options.quality} resolution=${job.options.resolution} hardware=${job.options.hardware} remux=${job.options.remux}`,
    `status:   ${job.status}`
  ]
  if (job.error) lines.push(`error:    ${job.error}`)
  lines.push('', 'command:', job.command || '(none)', '', 'log:', job.log || '(empty)')
  return lines.join('\n')
}

/** Codes produced by the main process that have a translated message. */
export const ERROR_CODES: readonly string[] = [
  'engine-missing',
  'target-unavailable',
  'audio-missing',
  'video-missing',
  'verify-failed',
  'input-missing',
  'probe-failed',
  'skipped',
  'no-files',
  'interrupted',
  'no-asset',
  'busy',
  'canceled',
  'download-failed',
  'checksum-mismatch'
]

/**
 * Raw ffmpeg/ffprobe messages that users hit most often, mapped to a clear message.
 * The full text stays available in the job details window.
 */
const ERROR_PATTERNS: Array<{ pattern: RegExp; key: string }> = [
  {
    pattern: /invalid data found|could not find codec parameters|moov atom not found/i,
    key: 'unreadable'
  },
  { pattern: /permission denied|access is denied/i, key: 'permission' },
  { pattern: /no space left|disk full|quota exceeded/i, key: 'no-space' },
  { pattern: /no such file or directory/i, key: 'input-missing' },
  { pattern: /unknown encoder|could not find encoder/i, key: 'encoder-missing' },
  { pattern: /invalid argument.*(width|height)|not divisible by 2/i, key: 'odd-dimensions' },
  { pattern: /conversion failed|error while (opening|filtering)/i, key: 'encode-failed' }
]

/** Translate a known error code; unknown errors are matched against common cases. */
export function errorText(translate: (key: string) => string, code: string): string {
  const value = (code || '').trim()
  if (ERROR_CODES.includes(value)) return translate(`errors.${value}`)
  const match = ERROR_PATTERNS.find((entry) => entry.pattern.test(value))
  if (match) return translate(`errors.${match.key}`)
  return value || translate('errors.generic')
}
