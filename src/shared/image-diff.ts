// Pixel comparison for the visual regression check. Kept free of Electron APIs so it
// can be unit tested with plain buffers.

export interface ImageSize {
  width: number
  height: number
}

export interface DiffResult {
  /** Share of the compared pixels that differ (0..1). */
  ratio: number
  differing: number
  total: number
}

/**
 * Compare two RGBA buffers of the same size. A channel difference below `threshold`
 * is ignored, which keeps anti-aliasing noise from failing the check.
 */
export function diffRgba(
  a: Uint8Array,
  b: Uint8Array,
  size: ImageSize,
  threshold = 12
): DiffResult {
  const total = size.width * size.height
  if (a.length !== b.length || a.length < total * 4) {
    return { ratio: 1, differing: total, total }
  }

  let differing = 0
  for (let pixel = 0; pixel < total; pixel++) {
    const offset = pixel * 4
    const delta =
      Math.abs(a[offset] - b[offset]) +
      Math.abs(a[offset + 1] - b[offset + 1]) +
      Math.abs(a[offset + 2] - b[offset + 2])
    if (delta > threshold) differing++
  }

  return { ratio: total === 0 ? 0 : differing / total, differing, total }
}
