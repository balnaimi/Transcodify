// Bitrate maths for the "target size" mode. Pure so the numbers can be unit tested.

export interface TargetBitrateInput {
  /** Wanted output size in megabytes. */
  targetMb: number
  durationSec: number
  /** Audio bitrate that will be used, in kbit/s. */
  audioKbps: number
  /** Share of the budget reserved for container overhead (default 2%). */
  overheadRatio?: number
  /**
   * Multiplier applied on top of the computed bitrate. Measured behaviour: two-pass
   * ABR with peak caps lands around 85% of the requested average, so a modest boost
   * gets close to the limit without ever exceeding it.
   */
  compensation?: number
}

const MIN_VIDEO_KBPS = 50
const MAX_VIDEO_KBPS = 200000

/** Video bitrate (kbit/s) that lands the file near the requested size. */
export function targetVideoBitrateKbps(input: TargetBitrateInput): number {
  const { targetMb, durationSec, audioKbps } = input
  const overhead = input.overheadRatio ?? 0.02
  if (!(targetMb > 0) || !(durationSec > 0)) return MIN_VIDEO_KBPS

  const totalKbit = targetMb * 8192
  const usableKbit = totalKbit * (1 - overhead)
  const audioKbit = Math.max(0, audioKbps) * durationSec
  const videoKbit = Math.max(0, usableKbit - audioKbit)
  const perSecond = Math.floor((videoKbit / durationSec) * (input.compensation ?? 1))
  return Math.min(MAX_VIDEO_KBPS, Math.max(MIN_VIDEO_KBPS, perSecond))
}

/** Compensation factor used for the size target (see TargetBitrateInput). */
export const SIZE_COMPENSATION = 1.1

/** Peak bitrate and buffer size for ABR encodes. */
export function abrLimits(videoKbps: number): { maxrate: number; bufsize: number } {
  const maxrate = Math.round(videoKbps * 1.45)
  return { maxrate, bufsize: maxrate * 2 }
}

/** Human readable size for a bitrate and duration (used in notes and hints). */
export function estimateSizeBytes(
  videoKbps: number,
  audioKbps: number,
  durationSec: number
): number {
  return Math.round(((videoKbps + audioKbps) * 1000 * durationSec) / 8)
}
