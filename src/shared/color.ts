import type { HdrMode, MediaStreamInfo, OutputTarget } from './types'

/** Encoders whose targets can carry 10-bit HDR/color in this application. */
const HIGH_BIT_DEPTH_ENCODERS = new Set(['libx265', 'libsvtav1', 'libvpx-vp9'])

const HDR_TRANSFERS = new Set(['smpte2084', 'arib-std-b67'])

/** Bit depth derived from an FFmpeg pixel format name when ffprobe omits it. */
export function pixelFormatBitDepth(pixelFormat: string): number | null {
  const format = pixelFormat.toLowerCase()
  if (!format) return null
  if (format.endsWith('16le') || format.endsWith('16be') || format.includes('p016')) return 16
  if (format.endsWith('12le') || format.endsWith('12be') || format.includes('p012')) return 12
  if (format.endsWith('10le') || format.endsWith('10be') || format.includes('p010')) return 10
  return 8
}

/** Bit depth of a video stream, with a conservative 8-bit fallback. */
export function videoBitDepth(
  stream: Pick<MediaStreamInfo, 'bitDepth' | 'pixelFormat'> | null | undefined
): number {
  if (stream?.bitDepth && Number.isFinite(stream.bitDepth) && stream.bitDepth > 0) {
    return stream.bitDepth
  }
  return pixelFormatBitDepth(stream?.pixelFormat ?? '') ?? 8
}

/** True for PQ/HDR10 or HLG transfer characteristics. */
export function isHdrVideo(
  stream: Pick<MediaStreamInfo, 'colorTransfer'> | null | undefined
): boolean {
  return HDR_TRANSFERS.has((stream?.colorTransfer ?? '').toLowerCase())
}

/** True when the target's software video encoder can carry 10-bit color. */
export function supportsHighBitDepth(target: OutputTarget | null | undefined): boolean {
  return (
    target?.group === 'video' &&
    target.videoEncoder !== null &&
    HIGH_BIT_DEPTH_ENCODERS.has(target.videoEncoder)
  )
}

export interface VideoColorPlan {
  sourceBitDepth: number
  sourceHdr: boolean
  targetTenBit: boolean
  /** 10-bit is used only for sources that are HDR or already high-bit-depth. */
  outputBitDepth: 8 | 10
  /** HDR is kept; otherwise an HDR source is tone-mapped to SDR. */
  preserveHdr: boolean
  toneMap: boolean
}

/**
 * Decide the effective color path for a target. Automatic mode keeps HDR/10-bit
 * only for 10-bit-capable encoders; it never upconverts an 8-bit SDR source.
 */
export function resolveVideoColor(
  video: Pick<MediaStreamInfo, 'bitDepth' | 'pixelFormat' | 'colorTransfer'> | null | undefined,
  target: OutputTarget | null | undefined,
  mode: HdrMode
): VideoColorPlan {
  const sourceBitDepth = videoBitDepth(video)
  const sourceHdr = isHdrVideo(video)
  const targetTenBit = supportsHighBitDepth(target)
  const keepTenBit = mode !== 'sdr' && targetTenBit && (sourceHdr || sourceBitDepth > 8)
  const outputBitDepth: 8 | 10 = keepTenBit ? 10 : 8
  const preserveHdr = keepTenBit && sourceHdr
  return {
    sourceBitDepth,
    sourceHdr,
    targetTenBit,
    outputBitDepth,
    preserveHdr,
    toneMap: sourceHdr && !preserveHdr
  }
}
