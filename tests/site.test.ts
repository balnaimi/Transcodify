import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const site = path.resolve('site')
const html = readFileSync(path.join(site, 'index.html'), 'utf8')

function readLocale(language: 'en' | 'ar'): Record<string, unknown> {
  return JSON.parse(readFileSync(path.join(site, 'locales', `${language}.json`), 'utf8'))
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

function lookup(source: Record<string, unknown>, key: string): unknown {
  return key.split('.').reduce<unknown>((current, part) => {
    if (current && typeof current === 'object' && part in current) {
      return (current as Record<string, unknown>)[part]
    }
    return undefined
  }, source)
}

describe('GitHub Pages site', () => {
  it('ships English as the default document language', () => {
    expect(html).toContain('<html lang="en" dir="ltr">')
    expect(html).toContain('id="language-toggle"')
    expect(html).toContain('<span id="language-label">Arabic</span>')
    expect(html).not.toMatch(/[\u0600-\u06FF]/)
  })

  it('has every visible translation in both locale resources', () => {
    const keys = [
      ...new Set(
        Array.from(html.matchAll(/data-i18n(?:-aria-label|-alt)?="([^"]+)"/g), (match) => match[1])
      )
    ]
    const english = readLocale('en')
    const arabic = readLocale('ar')
    const englishKeys = flatten(english)
    const arabicKeys = flatten(arabic)

    expect(englishKeys.sort()).toEqual(arabicKeys.sort())
    for (const key of keys) {
      expect(lookup(english, key), `missing English site string ${key}`).toBeTruthy()
      expect(lookup(arabic, key), `missing Arabic site string ${key}`).toBeTruthy()
    }
  })

  it('keeps the Arabic locale as a separate resource', () => {
    expect(existsSync(path.join(site, 'locales', 'ar.json'))).toBe(true)
    expect(readFileSync(path.join(site, 'locales', 'ar.json'), 'utf8')).toMatch(/[\u0600-\u06FF]/)
  })

  it('links to the public project, releases and documentation', () => {
    expect(html).toContain('https://github.com/balnaimi/Transcodify')
    expect(html).toContain('https://github.com/balnaimi/Transcodify/releases')
    expect(html).toContain('data-download')
    expect(html).toContain('assets/screenshots/app-convert.png')
    expect(html).toContain('assets/screenshots/app-hdr.png')
  })

  it('avoids inline scripts and remote script dependencies', () => {
    const main = readFileSync(path.join(site, 'main.js'), 'utf8')
    expect(html).toContain('<script src="main.js" defer></script>')
    expect(html).not.toMatch(/<script[^>]+src="https?:/)
    expect(main).not.toContain('innerHTML')
    expect(main).toContain('textContent')
  })
})
