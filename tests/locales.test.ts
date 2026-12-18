import { describe, expect, it } from 'vitest'
import ar from '../src/renderer/src/locales/ar.json'
import en from '../src/renderer/src/locales/en.json'

// A missing key silently falls back to English, which would leak English copy into
// the Arabic interface. Keep the two locale files structurally identical.

function flatten(value: unknown, prefix = ''): string[] {
  if (typeof value === 'string') return [prefix]
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
      flatten(child, prefix ? `${prefix}.${key}` : key)
    )
  }
  return []
}

describe('locales', () => {
  const arKeys = flatten(ar).sort()
  const enKeys = flatten(en).sort()

  it('define exactly the same keys in Arabic and English', () => {
    expect(arKeys.filter((key) => !enKeys.includes(key))).toEqual([])
    expect(enKeys.filter((key) => !arKeys.includes(key))).toEqual([])
  })

  it('has no empty strings', () => {
    const empty = [...flatten(ar), ...flatten(en)].filter((key) => {
      const read = (source: unknown): unknown =>
        key
          .split('.')
          .reduce<unknown>((acc, part) => (acc as Record<string, unknown>)?.[part], source)
      return !String(read(ar) ?? '').trim() || !String(read(en) ?? '').trim()
    })
    expect(empty).toEqual([])
  })

  it('keeps placeholders in sync between languages', () => {
    const read = (source: unknown, key: string): string =>
      String(
        key
          .split('.')
          .reduce<unknown>((acc, part) => (acc as Record<string, unknown>)?.[part], source)
      )
    const mismatched = flatten(ar).filter((key) => {
      const placeholders = (text: string): string[] =>
        (text.match(/\{\{\s*\w+\s*\}\}/g) ?? []).sort()
      return placeholders(read(ar, key)).join(',') !== placeholders(read(en, key)).join(',')
    })
    expect(mismatched).toEqual([])
  })
})
