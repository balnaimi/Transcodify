import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import ar from '../src/renderer/src/locales/ar.json'
import en from '../src/renderer/src/locales/en.json'

// A missing key silently falls back to English, which would leak English copy into
// the Arabic interface. Keep the two locale files structurally identical.

function sourceFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const full = path.join(directory, entry)
    if (statSync(full).isDirectory()) return sourceFiles(full)
    return /\.(?:ts|tsx)$/.test(entry) ? [full] : []
  })
}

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

  it('does not reference missing keys from renderer components', () => {
    const missing = new Set<string>()
    for (const file of sourceFiles(path.resolve('src/renderer/src'))) {
      const source = readFileSync(file, 'utf8')
      for (const match of source.matchAll(/\bt\(\s*['"]([^'"]+)['"]/g)) {
        if (!enKeys.includes(match[1])) missing.add(match[1])
      }
    }
    expect([...missing].sort()).toEqual([])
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
