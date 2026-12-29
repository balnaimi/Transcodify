import { describe, it, expect } from 'vitest'
import { DEFAULT_SETTINGS, normalizeSettings } from '../src/main/store'
import type { Settings } from '../src/shared/types'

const FALLBACK: Settings = { ...DEFAULT_SETTINGS }

describe('normalizeSettings', () => {
  it('defaults to writing next to the source file', () => {
    const settings = normalizeSettings({}, FALLBACK)
    expect(settings.outputMode).toBe('source')
    expect(settings.outputDir).toBeNull()
  })

  it('defaults to the English interface', () => {
    expect(DEFAULT_SETTINGS.language).toBe('en')
    expect(normalizeSettings({}, FALLBACK).language).toBe('en')
  })

  it('defaults to the simple interface and can switch to advanced', () => {
    expect(DEFAULT_SETTINGS.interfaceMode).toBe('simple')
    expect(normalizeSettings({}, FALLBACK).interfaceMode).toBe('simple')
    expect(normalizeSettings({ interfaceMode: 'advanced' }, FALLBACK).interfaceMode).toBe(
      'advanced'
    )
    expect(normalizeSettings({ interfaceMode: 'nonsense' }, FALLBACK).interfaceMode).toBe('simple')
  })

  it('can switch the interface to Arabic', () => {
    expect(normalizeSettings({ language: 'ar' }, FALLBACK).language).toBe('ar')
  })

  it('notifies when the queue drains unless the user turned it off', () => {
    expect(DEFAULT_SETTINGS.notifyOnFinish).toBe(true)
    expect(normalizeSettings({}, FALLBACK).notifyOnFinish).toBe(true)
    expect(normalizeSettings({ notifyOnFinish: false }, FALLBACK).notifyOnFinish).toBe(false)
  })

  it('keeps the three output modes', () => {
    expect(normalizeSettings({ outputMode: 'source' }, FALLBACK).outputMode).toBe('source')
    expect(normalizeSettings({ outputMode: 'ask' }, FALLBACK).outputMode).toBe('ask')
    expect(
      normalizeSettings(
        { outputMode: 'fixed', outputDir: '/out/\u0645\u062d\u0648\u0644' },
        FALLBACK
      ).outputMode
    ).toBe('fixed')
  })

  it('treats a folder saved by an older version as the fixed mode', () => {
    const settings = normalizeSettings({ outputDir: '/out' }, FALLBACK)
    expect(settings.outputMode).toBe('fixed')
    expect(settings.outputDir).toBe('/out')
  })

  it('falls back to the source folder when the fixed mode has no folder', () => {
    expect(normalizeSettings({ outputMode: 'fixed', outputDir: null }, FALLBACK).outputMode).toBe(
      'source'
    )
    expect(normalizeSettings({ outputMode: 'fixed' }, FALLBACK).outputMode).toBe('source')
  })

  it('clears the folder when switching back to the source mode', () => {
    const settings = normalizeSettings({ outputMode: 'source', outputDir: null }, FALLBACK)
    expect(settings.outputDir).toBeNull()
  })

  it('ignores unknown modes and keeps the fallback', () => {
    const fallback: Settings = { ...DEFAULT_SETTINGS, outputMode: 'ask' }
    expect(normalizeSettings({ outputMode: 'nonsense' }, fallback).outputMode).toBe('ask')
  })

  it('still normalizes the rest of the settings', () => {
    const settings = normalizeSettings(
      {
        language: 'en',
        concurrency: 99,
        collision: 'skip',
        hardware: 'cpu',
        namingTemplate: '  {name} - {preset}  ',
        deleteSource: true
      },
      FALLBACK
    )
    expect(settings.language).toBe('en')
    expect(settings.concurrency).toBe(FALLBACK.concurrency)
    expect(settings.collision).toBe('skip')
    expect(settings.hardware).toBe('cpu')
    expect(settings.namingTemplate).toBe('{name} - {preset}')
    expect(settings.deleteSource).toBe(true)
  })

  it('rejects a blank folder and a blank naming template', () => {
    const settings = normalizeSettings(
      { outputMode: 'fixed', outputDir: '   ', namingTemplate: '   ' },
      FALLBACK
    )
    expect(settings.outputDir).toBeNull()
    expect(settings.outputMode).toBe('source')
    expect(settings.namingTemplate).toBe(FALLBACK.namingTemplate)
  })
})
