import { existsSync } from 'fs'
import type { AcceleratorReport, AccelKind, CodecFamily, HardwareReport } from '../../shared/types'
import { runCapture } from './capabilities'
import { pickErrorMessage } from './parse'

// Hardware encoder detection. A codec listed in `ffmpeg -encoders` does not mean the
// machine can run it (no GPU, no driver, no device node), so every candidate is
// validated with a one-frame test encode. Failures fall back to CPU automatically.

interface Candidate {
  kind: AccelKind
  encoder: string
  family: CodecFamily
  /** Extra ffmpeg args needed before `-c:v` (device init, filters). */
  pre: string[]
  /** Only test when this returns true (device present / platform match). */
  guard?: () => boolean
}

const VAAPI_DEVICES = ['/dev/dri/renderD128', '/dev/dri/renderD129', '/dev/dri/renderD130']

function vaapiDevices(): string[] {
  if (process.platform !== 'linux') return []
  return VAAPI_DEVICES.filter((d) => existsSync(d))
}

function buildCandidates(devices: string[]): Candidate[] {
  const list: Candidate[] = []
  const vaapiFamilies: Array<[CodecFamily, string]> = [
    ['h264', 'h264_vaapi'],
    ['hevc', 'hevc_vaapi'],
    ['av1', 'av1_vaapi'],
    ['vp9', 'vp9_vaapi'],
    ['mpeg2', 'mpeg2_vaapi']
  ]
  const nvencFamilies: Array<[CodecFamily, string]> = [
    ['h264', 'h264_nvenc'],
    ['hevc', 'hevc_nvenc'],
    ['av1', 'av1_nvenc']
  ]
  const amfFamilies: Array<[CodecFamily, string]> = [
    ['h264', 'h264_amf'],
    ['hevc', 'hevc_amf'],
    ['av1', 'av1_amf']
  ]
  const qsvFamilies: Array<[CodecFamily, string]> = [
    ['h264', 'h264_qsv'],
    ['hevc', 'hevc_qsv'],
    ['av1', 'av1_qsv'],
    ['vp9', 'vp9_qsv']
  ]

  for (const device of devices) {
    for (const [family, encoder] of vaapiFamilies) {
      list.push({
        kind: 'vaapi',
        encoder,
        family,
        pre: ['-vaapi_device', device, '-vf', 'format=nv12,hwupload']
      })
    }
  }
  for (const [family, encoder] of nvencFamilies) {
    list.push({ kind: 'nvenc', encoder, family, pre: [] })
  }
  for (const [family, encoder] of amfFamilies) {
    list.push({ kind: 'amf', encoder, family, pre: [] })
  }
  for (const [family, encoder] of qsvFamilies) {
    list.push({
      kind: 'qsv',
      encoder,
      family,
      pre: [
        '-init_hw_device',
        'qsv=hw',
        '-filter_hw_device',
        'hw',
        '-vf',
        'format=nv12,hwupload=extra_hw_frames=64'
      ]
    })
  }
  if (process.platform === 'darwin') {
    list.push({ kind: 'videotoolbox', encoder: 'h264_videotoolbox', family: 'h264', pre: [] })
    list.push({ kind: 'videotoolbox', encoder: 'hevc_videotoolbox', family: 'hevc', pre: [] })
  }
  return list
}

function testArgs(candidate: Candidate): string[] {
  return [
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=320x240:rate=25',
    '-frames:v',
    '1',
    ...candidate.pre,
    '-c:v',
    candidate.encoder,
    '-f',
    'null',
    '-'
  ]
}

async function testCandidate(ffmpegPath: string, candidate: Candidate): Promise<AcceleratorReport> {
  const result = await runCapture(ffmpegPath, testArgs(candidate), 45000)
  const works = result.code === 0
  const detail = works ? 'ok' : pickErrorMessage(result.stderr, `exit code ${result.code}`)
  return {
    kind: candidate.kind,
    encoder: candidate.encoder,
    family: candidate.family,
    works,
    detail
  }
}

/** Run the detection pool with a small concurrency limit. */
async function runPool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let index = 0
  const workers = new Array(Math.min(limit, items.length)).fill(0).map(async () => {
    for (;;) {
      const current = index++
      if (current >= items.length) return
      results[current] = await fn(items[current])
    }
  })
  await Promise.all(workers)
  return results
}

/**
 * Validate every hardware encoder that could exist on this machine. Encoders the
 * build does not contain are skipped entirely.
 */
export async function detectHardware(
  ffmpegPath: string,
  videoEncoders: string[],
  hwaccels: string[]
): Promise<HardwareReport> {
  const devices = vaapiDevices()
  const candidates = buildCandidates(devices).filter((c) => videoEncoders.includes(c.encoder))
  const accelerators = await runPool(candidates, 4, (c) => testCandidate(ffmpegPath, c))

  return {
    vaapiDevice: devices[0] ?? null,
    hwaccels,
    accelerators,
    detectedAt: Date.now()
  }
}
