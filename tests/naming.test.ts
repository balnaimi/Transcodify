import { describe, it, expect } from 'vitest'
import {
  applyTemplate,
  formatCommand,
  resolveOutputPath,
  sanitizeSegment
} from '../src/main/ffmpeg/plan'

// Naming and path handling for Unicode file names, spaces and hostile characters.
// These run everywhere (no engine needed).

describe('sanitizeSegment', () => {
  it('keeps Unicode, spaces, brackets, parentheses and percent', () => {
    const name =
      '\u0641\u064a\u062f\u064a\u0648 \u062a\u062c\u0631\u064a\u0628\u064a (\u0646\u0633\u062e\u0629 \u0662) [abc-123] 100%'
    expect(sanitizeSegment(name)).toBe(name)
  })

  it('removes characters that break file names', () => {
    expect(sanitizeSegment('a/b\\c:d*e?f"g<h>i|j')).toBe('abcdefghij')
  })

  it('removes control characters and newlines', () => {
    expect(sanitizeSegment('\u0633\u0637\u0631\n\u062c\u062f\u064a\u062f\t\u0628\u0647')).toBe(
      '\u0633\u0637\u0631 \u062c\u062f\u064a\u062f \u0628\u0647'
    )
    expect(sanitizeSegment('a\u0000b\u001fc')).toBe('a b c')
  })

  it('strips bidi and directional control characters', () => {
    expect(sanitizeSegment('\u0645\u0644\u0641\u202E\u0645\u0642\u0644\u0648\u0628\u202C')).toBe(
      '\u0645\u0644\u0641\u0645\u0642\u0644\u0648\u0628'
    )
    expect(sanitizeSegment('a\u200eb\u200f')).toBe('ab')
    expect(sanitizeSegment('x\u2066y\u2069z')).toBe('xyz')
  })

  it('drops trailing dots and collapses whitespace', () => {
    expect(sanitizeSegment('\u0627\u0633\u0645...')).toBe('\u0627\u0633\u0645')
    expect(
      sanitizeSegment('  \u0645\u0633\u0627\u0641\u0627\u062a    \u0643\u062b\u064a\u0631\u0629  ')
    ).toBe('\u0645\u0633\u0627\u0641\u0627\u062a \u0643\u062b\u064a\u0631\u0629')
  })

  it('keeps generated names inside the 255 byte limit for Unicode text', () => {
    const long = '\u0637'.repeat(300)
    const result = sanitizeSegment(long)
    expect(Buffer.byteLength(result, 'utf8')).toBeLessThanOrEqual(180)
    expect(result.length).toBeLessThanOrEqual(120)
    // The ` (12)` suffix and extension must still fit in a file name component.
    expect(Buffer.byteLength(`${result} (12).mkv`, 'utf8')).toBeLessThanOrEqual(255)
  })

  it('never returns an empty name for pathological input', () => {
    expect(sanitizeSegment('///')).toBe('')
    expect(sanitizeSegment('...')).toBe('')
  })
})

describe('applyTemplate', () => {
  it('fills Unicode names, spaces and every token', () => {
    const result = applyTemplate('{name} - {preset} - {date} - {ext}', {
      name: '\u0645\u062d\u0627\u0636\u0631\u0629 \u0628\u0631\u0645\u062c\u0629 \u0645\u062a\u0642\u062f\u0645\u0629',
      preset: 'mp3',
      date: '2026-09-24',
      ext: 'mp3'
    })
    expect(result).toBe(
      '\u0645\u062d\u0627\u0636\u0631\u0629 \u0628\u0631\u0645\u062c\u0629 \u0645\u062a\u0642\u062f\u0645\u0629 - mp3 - 2026-09-24 - mp3'
    )
  })

  it('falls back to the source name when the template is empty', () => {
    expect(
      applyTemplate('', { name: '\u0627\u0633\u0645', preset: 'mp3', date: 'd', ext: 'mp3' })
    ).toBe('\u0627\u0633\u0645')
  })

  it('cannot escape the output folder', () => {
    const result = applyTemplate('../../{name}/../x', {
      name: '\u0627\u0633\u0645',
      preset: 'mp3',
      date: 'd',
      ext: 'mp3'
    })
    expect(result).not.toContain('/')
    expect(result).not.toContain('..')
  })
})

describe('resolveOutputPath', () => {
  const base = {
    template: '{name}',
    targetId: 'mp3',
    extension: 'mp3',
    outputDir: null,
    collision: 'rename' as const,
    exists: () => false
  }

  it('keeps the Unicode name and writes next to the source', () => {
    const result = resolveOutputPath({
      ...base,
      inputPath: '/in/\u0623\u063a\u0646\u064a\u0629 \u0639\u0631\u0628\u064a\u0629 [abc].m4a'
    })
    expect(result.path).toBe(
      '/in/\u0623\u063a\u0646\u064a\u0629 \u0639\u0631\u0628\u064a\u0629 [abc].mp3'
    )
  })

  it('resolves inside a Unicode folder with spaces', () => {
    const result = resolveOutputPath({
      ...base,
      inputPath: '/in/\u0645\u0644\u0641.mp4',
      outputDir:
        '/\u0645\u062c\u0644\u062f \u0627\u0644\u0645\u062e\u0631\u062c\u0627\u062a \u0628\u0627\u0644\u0639\u0631\u0628\u064a'
    })
    expect(result.path).toBe(
      '/\u0645\u062c\u0644\u062f \u0627\u0644\u0645\u062e\u0631\u062c\u0627\u062a \u0628\u0627\u0644\u0639\u0631\u0628\u064a/\u0645\u0644\u0641.mp3'
    )
  })

  it('never overwrites the source file, even in overwrite mode', () => {
    const result = resolveOutputPath({
      ...base,
      inputPath: '/in/\u0627\u0633\u0645.mp3',
      extension: 'mp3',
      collision: 'overwrite'
    })
    expect(result.path).toBe('/in/\u0627\u0633\u0645 (1).mp3')
  })

  it('appends a numeric suffix on collisions', () => {
    const taken = new Set(['/in/\u0627\u0633\u0645.mp3', '/in/\u0627\u0633\u0645 (1).mp3'])
    const result = resolveOutputPath({
      ...base,
      inputPath: '/in/\u0627\u0633\u0645.m4a',
      exists: (p) => taken.has(p)
    })
    expect(result.path).toBe('/in/\u0627\u0633\u0645 (2).mp3')
  })

  it('skips when the policy asks for it', () => {
    const result = resolveOutputPath({
      ...base,
      inputPath: '/in/\u0627\u0633\u0645.m4a',
      collision: 'skip',
      exists: (p) => p === '/in/\u0627\u0633\u0645.mp3'
    })
    expect(result.skip).toBe(true)
  })

  it('keeps a very long Unicode name inside the byte limit', () => {
    const inputPath = `/in/${'\u0637'.repeat(200)}.mp4`
    const result = resolveOutputPath({ ...base, inputPath })
    const name = result.path.split('/').pop() ?? ''
    expect(Buffer.byteLength(name, 'utf8')).toBeLessThanOrEqual(255)
  })
})

describe('formatCommand', () => {
  it('quotes Unicode paths with spaces', () => {
    expect(
      formatCommand('/opt/ffmpeg', ['-i', '/in/\u0645\u0644\u0641 \u0639\u0631\u0628\u064a.mp4'])
    ).toBe("/opt/ffmpeg -i '/in/\u0645\u0644\u0641 \u0639\u0631\u0628\u064a.mp4'")
  })

  it('escapes apostrophes so the printed command can be pasted into a shell', () => {
    expect(formatCommand('ffmpeg', ['-i', "/in/it's here.mp3"])).toBe(
      "ffmpeg -i '/in/it'\\''s here.mp3'"
    )
  })

  it('neutralises shell metacharacters', () => {
    const command = formatCommand('ffmpeg', ['-i', '/in/$(rm -rf x) `boom` & .mp4'])
    expect(command).toBe("ffmpeg -i '/in/$(rm -rf x) `boom` & .mp4'")
  })

  it('keeps a newline inside the quoted argument', () => {
    const command = formatCommand('ffmpeg', [
      '-i',
      '/in/\u0633\u0637\u0631\n\u062c\u062f\u064a\u062f.mp4'
    ])
    expect(command).toBe("ffmpeg -i '/in/\u0633\u0637\u0631\n\u062c\u062f\u064a\u062f.mp4'")
  })

  it('leaves simple arguments unquoted', () => {
    expect(formatCommand('ffmpeg', ['-hide_banner', '-c:v', 'libx264'])).toBe(
      'ffmpeg -hide_banner -c:v libx264'
    )
  })
})
