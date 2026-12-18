import { describe, expect, it } from 'vitest'
import { diffRgba } from '../src/shared/image-diff'

function image(pixels: number[][]): Uint8Array {
  return new Uint8Array(pixels.flat())
}

const size = { width: 2, height: 1 }

describe('diffRgba', () => {
  it('reports an identical pair as no difference', () => {
    const pixels = [
      [10, 20, 30, 255],
      [200, 100, 50, 255]
    ]
    const result = diffRgba(image(pixels), image(pixels), size)
    expect(result.ratio).toBe(0)
    expect(result.differing).toBe(0)
  })

  it('ignores differences below the threshold', () => {
    const a = image([
      [10, 20, 30, 255],
      [200, 100, 50, 255]
    ])
    const b = image([
      [14, 24, 34, 255],
      [200, 100, 50, 255]
    ])
    expect(diffRgba(a, b, size, 12).differing).toBe(0)
  })

  it('counts a real change', () => {
    const a = image([
      [0, 0, 0, 255],
      [0, 0, 0, 255]
    ])
    const b = image([
      [255, 255, 255, 255],
      [0, 0, 0, 255]
    ])
    const result = diffRgba(a, b, size, 12)
    expect(result.differing).toBe(1)
    expect(result.ratio).toBe(0.5)
  })

  it('treats a different size or truncated buffer as a total mismatch', () => {
    const small = new Uint8Array(4)
    const big = new Uint8Array(16)
    expect(diffRgba(small, big, size).ratio).toBe(1)
    expect(diffRgba(new Uint8Array(0), new Uint8Array(0), size).ratio).toBe(1)
  })

  it('ignores the alpha channel', () => {
    const a = image([
      [10, 20, 30, 255],
      [10, 20, 30, 255]
    ])
    const b = image([
      [10, 20, 30, 0],
      [10, 20, 30, 0]
    ])
    expect(diffRgba(a, b, size, 12).differing).toBe(0)
  })
})
