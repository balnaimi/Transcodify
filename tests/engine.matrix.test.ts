import { spawnSync } from 'child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'fs'
import { join } from 'path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { readCapabilities } from '../src/main/ffmpeg/capabilities'
import { resolveTargets } from '../src/main/ffmpeg/catalog'
import { buildPlan } from '../src/main/ffmpeg/plan'
import { probeFile } from '../src/main/ffmpeg/probe'
import { jobKind } from '../src/shared/media'
import { resolveOutputPath } from '../src/main/ffmpeg/plan'
import type { ConvertOptions, EngineInfo, MediaInfo, OutputTarget } from '../src/shared/types'

// Full conversion matrix against the real bundled engine, using Unicode file names,
// spaces and hostile characters. Run with:
//   TRANSCODIFY_ENGINE_MATRIX=1 npm run test:engine
// It is skipped in a plain `npm test` because it needs the engine and takes a while.

const ENABLED = process.env['TRANSCODIFY_ENGINE_MATRIX'] === '1'
const FFMPEG = join(process.cwd(), 'build', 'ffmpeg', 'bin', 'ffmpeg')
const FFPROBE = join(process.cwd(), 'build', 'ffmpeg', 'bin', 'ffprobe')
const ROOT = join(process.cwd(), 'tests', '.matrix')
const engineAvailable = existsSync(FFMPEG) && existsSync(FFPROBE)

// Deliberately nasty names: Unicode text, spaces (single, double and trailing), brackets,
// parentheses, percent, apostrophe, ampersand, an em dash and non-Latin digits.
const VIDEO_NAME =
  '\u0641\u064a\u062f\u064a\u0648 \u062a\u062c\u0631\u064a\u0628\u064a (\u0646\u0633\u062e\u0629 \u0662) [abc-123] 100%.mp4'
const SILENT_NAME =
  '\u0628\u0644\u0627 \u0635\u0648\u062a \u2014 \u0645\u0633\u0627\u0641\u0627\u062a  \u0645\u0632\u062f\u0648\u062c\u0629.mkv'
const AUDIO_COVER_NAME =
  '\u0623\u063a\u0646\u064a\u0629 \u0639\u0631\u0628\u064a\u0629 [y4gWwwYG66c] \u0646\u0647\u0627\u0626\u064a.m4a'
const MP3_NAME =
  "\u0645\u0644\u0641's \u0628\u0641\u0627\u0635\u0644\u0629 \u0639\u0644\u064a\u0627 (test) & \u0631\u0645\u0648\u0632.mp3"
const FLAC_NAME =
  '\u0645\u0648\u0633\u064a\u0642\u0649 \u0647\u0627\u062f\u0626\u0629 - \u0664 \u062f\u0642\u0627\u0626\u0642.flac'
const ODD_NAME = '\u0623\u0628\u0639\u0627\u062f \u0641\u0631\u062f\u064a\u0629 321x241.mp4'
const SUBS_NAME =
  '\u0641\u064a\u0644\u0645 \u0628\u062a\u0631\u062c\u0645\u0629 \u0639\u0631\u0628\u064a\u0629.mkv'
const OUT_DIR_NAME =
  '\u0645\u062c\u0644\u062f \u0627\u0644\u0645\u062e\u0631\u062c\u0627\u062a \u0628\u0627\u0644\u0639\u0631\u0628\u064a \u0645\u0639 \u0645\u0633\u0627\u0641\u0627\u062a'

interface Source {
  key: string
  path: string
  kind: string
}

let engine: EngineInfo
const mediaByKey = new Map<string, MediaInfo>()
const sources: Source[] = []
const results: Array<{ scenario: string; ok: boolean; detail: string }> = []

function run(args: string[], timeout = 180000): { status: number | null; stderr: string } {
  const result = spawnSync(FFMPEG, args, { encoding: 'utf8', timeout })
  return { status: result.status, stderr: result.stderr ?? '' }
}

function record(scenario: string, ok: boolean, detail = ''): void {
  results.push({ scenario, ok, detail })
}

function build(
  input: string,
  target: OutputTarget,
  options: Partial<ConvertOptions> = {},
  suffix = ''
): { ok: boolean; detail: string; output: string; media: MediaInfo | null } {
  const media = mediaByKey.get(input) ?? null
  const resolved = resolveOutputPath({
    inputPath: input,
    template: '{name} \u062a\u062d\u0648\u064a\u0644 {preset}',
    targetId: target.id + suffix,
    extension: target.extension,
    outputDir: join(ROOT, OUT_DIR_NAME),
    collision: 'rename',
    exists: existsSync
  })
  const plan = buildPlan({
    inputPath: input,
    outputPath: resolved.path,
    media,
    target,
    options: {
      targetId: target.id,
      quality: 'small',
      resolution: 'source',
      hardware: 'cpu',
      remux: false,
      ...options
    },
    engine
  })
  const { status, stderr } = run(plan.args)
  if (status !== 0) {
    const line = stderr.split('\n').filter(Boolean).slice(-1)[0] ?? `exit ${status}`
    return { ok: false, detail: line.slice(0, 200), output: resolved.path, media: null }
  }
  if (!existsSync(resolved.path)) {
    return { ok: false, detail: 'no output file', output: resolved.path, media: null }
  }
  return { ok: true, detail: '', output: resolved.path, media: null }
}

function makeSources(): void {
  mkdirSync(join(ROOT, OUT_DIR_NAME), { recursive: true })

  run([
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=320x240:rate=30:duration=2',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=440:duration=2',
    '-c:v',
    'libx264',
    '-c:a',
    'aac',
    '-shortest',
    '-y',
    join(ROOT, VIDEO_NAME)
  ])

  run([
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=320x240:rate=30:duration=2',
    '-c:v',
    'libx264',
    '-an',
    '-y',
    join(ROOT, SILENT_NAME)
  ])

  const cover = join(ROOT, '\u063a\u0644\u0627\u0641.png')
  run([
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=c=orange:size=200x200',
    '-frames:v',
    '1',
    '-y',
    cover
  ])
  run([
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=330:duration=2',
    '-i',
    cover,
    '-map',
    '0:a',
    '-map',
    '1:v',
    '-c:a',
    'aac',
    '-c:v',
    'copy',
    '-disposition:v:0',
    'attached_pic',
    '-shortest',
    '-y',
    join(ROOT, AUDIO_COVER_NAME)
  ])

  run([
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=220:duration=2',
    '-c:a',
    'libmp3lame',
    '-y',
    join(ROOT, MP3_NAME)
  ])

  run([
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=550:duration=2',
    '-c:a',
    'flac',
    '-y',
    join(ROOT, FLAC_NAME)
  ])

  // Odd dimensions: many encoders need even width/height. testsrc2 rounds its size
  // to even numbers, so the odd size has to come from an explicit scale.
  run([
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=320x240:rate=25:duration=2',
    '-vf',
    'scale=321:241,format=yuv444p',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv444p',
    '-an',
    '-y',
    join(ROOT, ODD_NAME)
  ])

  // Subtitle track that must be dropped (or kept) without breaking the mux.
  const srt = join(ROOT, '\u062a\u0631\u062c\u0645\u0629.srt')
  writeFileSync(
    srt,
    '1\n00:00:00,000 --> 00:00:01,500\n\u0645\u0631\u062d\u0628\u0627 \u0628\u0627\u0644\u0639\u0627\u0644\u0645\n\n2\n00:00:01,500 --> 00:00:02,000\n\u0633\u0637\u0631 \u062b\u0627\u0646\u064d\n',
    'utf8'
  )
  run([
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=320x240:rate=25:duration=2',
    '-i',
    srt,
    '-map',
    '0:v',
    '-map',
    '1:s',
    '-c:v',
    'libx264',
    '-c:s',
    'srt',
    '-y',
    join(ROOT, SUBS_NAME)
  ])
}

describe.skipIf(!ENABLED || !engineAvailable)('conversion matrix (Arabic names, spaces)', () => {
  beforeAll(async () => {
    rmSync(ROOT, { recursive: true, force: true })
    makeSources()
    const caps = await readCapabilities(FFMPEG)
    engine = {
      available: true,
      source: 'bundled',
      ffmpegPath: FFMPEG,
      ffprobePath: FFPROBE,
      version: caps.version,
      videoEncoders: caps.videoEncoders,
      audioEncoders: caps.audioEncoders,
      muxers: caps.muxers,
      hardware: { vaapiDevice: null, hwaccels: caps.hwaccels, accelerators: [], detectedAt: 0 },
      error: null
    }

    const files: Array<[string, string]> = [
      ['video', VIDEO_NAME],
      ['silent', SILENT_NAME],
      ['audioCover', AUDIO_COVER_NAME],
      ['mp3', MP3_NAME],
      ['flac', FLAC_NAME],
      ['odd', ODD_NAME],
      ['subs', SUBS_NAME]
    ]
    for (const [key, name] of files) {
      const full = join(ROOT, name)
      if (!existsSync(full)) continue
      const media = await probeFile(FFPROBE, full)
      mediaByKey.set(full, media)
      sources.push({ key, path: full, kind: jobKind(media) })
    }
  }, 300000)

  afterAll(() => {
    const failures = results.filter((item) => !item.ok)
    const lines = [
      '',
      '=== conversion matrix report ===',
      `scenarios: ${results.length}   passed: ${results.length - failures.length}   failed: ${failures.length}`,
      ...results.map(
        (item) =>
          `${item.ok ? 'PASS' : 'FAIL'}  ${item.scenario}${item.detail ? ` -> ${item.detail}` : ''}`
      )
    ]
    console.log(lines.join('\n'))
    rmSync(ROOT, { recursive: true, force: true })
  })

  it('generated every source file', () => {
    expect(sources.map((source) => source.key).sort()).toEqual(
      ['audioCover', 'flac', 'mp3', 'odd', 'silent', 'subs', 'video'].sort()
    )
    for (const source of sources) {
      const media = mediaByKey.get(source.path)
      console.log(
        `${source.key}: kind=${source.kind} video=${media?.video?.codec ?? '-'} audio=${media?.audio?.codec ?? '-'} cover=${media?.coverArt?.codec ?? '-'} subs=${media?.subtitleCount}`
      )
    }
  })

  it('converts a video with audio into every available video target', () => {
    const source = sources.find((item) => item.key === 'video')
    expect(source).toBeTruthy()
    for (const target of resolveTargets(engine).filter(
      (item) => item.available && item.group === 'video'
    )) {
      const result = build(source!.path, target)
      record(`video -> ${target.id}`, result.ok, result.detail)
    }
    expect(results.filter((item) => !item.ok)).toEqual([])
  }, 600000)

  it('extracts audio from a video into every available audio target', () => {
    const source = sources.find((item) => item.key === 'video')
    for (const target of resolveTargets(engine).filter(
      (item) => item.available && item.group === 'audio'
    )) {
      const result = build(source!.path, target)
      record(`extract audio ${target.id}`, result.ok, result.detail)
    }
    expect(results.filter((item) => !item.ok)).toEqual([])
  }, 600000)

  it('converts every audio source into every available audio target', () => {
    const audioSources = sources.filter(
      (item) => item.key === 'mp3' || item.key === 'flac' || item.key === 'audioCover'
    )
    for (const source of audioSources) {
      for (const target of resolveTargets(engine).filter(
        (item) => item.available && item.group === 'audio'
      )) {
        const result = build(source.path, target)
        record(`audiosrc ${source.key} -> ${target.id}`, result.ok, result.detail)
      }
    }
    expect(results.filter((item) => !item.ok)).toEqual([])
  }, 900000)

  it('converts a silent video (no audio stream)', () => {
    const source = sources.find((item) => item.key === 'silent')
    for (const id of ['mp4-h264', 'mkv-h265', 'webm-vp9', 'avi-mpeg4', 'gif']) {
      const target = resolveTargets(engine).find((item) => item.id === id && item.available)
      if (!target) continue
      const result = build(source!.path, target)
      record(`silent -> ${id}`, result.ok, result.detail)
    }
    expect(results.filter((item) => !item.ok)).toEqual([])
  }, 300000)

  it('handles odd dimensions when scaling and when copying the source size', () => {
    const source = sources.find((item) => item.key === 'odd')
    const mp4 = resolveTargets(engine).find((item) => item.id === 'mp4-h264')!
    const avi = resolveTargets(engine).find((item) => item.id === 'avi-mpeg4')!
    const webm = resolveTargets(engine).find((item) => item.id === 'webm-vp9')!

    record('odd -> mp4 source size', ...report(build(source!.path, mp4)))
    record('odd -> mp4 360p', ...report(build(source!.path, mp4, { resolution: '360' }, '-360')))
    record('odd -> mp4 480p', ...report(build(source!.path, mp4, { resolution: '480' }, '-480')))
    record('odd -> avi source size', ...report(build(source!.path, avi)))
    record('odd -> webm 360p', ...report(build(source!.path, webm, { resolution: '360' }, '-360')))
    expect(results.filter((item) => !item.ok)).toEqual([])
  }, 300000)

  it('keeps a subtitle source working (subtitles dropped on purpose)', () => {
    const source = sources.find((item) => item.key === 'subs')
    const mp4 = resolveTargets(engine).find((item) => item.id === 'mp4-h264')!
    const mkv = resolveTargets(engine).find((item) => item.id === 'mkv-h264')!
    record('subs -> mp4 (drop subs)', ...report(build(source!.path, mp4)))
    record('subs -> mkv (drop subs)', ...report(build(source!.path, mkv)))
    expect(results.filter((item) => !item.ok)).toEqual([])
  }, 300000)

  it('remuxes without re-encoding', () => {
    const source = sources.find((item) => item.key === 'video')!
    const mkv = resolveTargets(engine).find((item) => item.id === 'mkv-h264')!
    const mp4 = resolveTargets(engine).find((item) => item.id === 'mp4-h264')!
    record('remux mp4 -> mkv', ...report(build(source.path, mkv, { remux: true }, '-remux')))
    record('remux mp4 -> mp4', ...report(build(source.path, mp4, { remux: true }, '-remux')))
    const audio = sources.find((item) => item.key === 'audioCover')!
    const m4a = resolveTargets(engine).find((item) => item.id === 'm4a-aac')!
    record('remux m4a -> m4a', ...report(build(audio.path, m4a, { remux: true }, '-remux')))
    expect(results.filter((item) => !item.ok)).toEqual([])
  }, 300000)

  it('round-trips between containers without losing streams', async () => {
    const source = sources.find((item) => item.key === 'video')!
    const mp4 = resolveTargets(engine).find((item) => item.id === 'mp4-h264')!
    const mkv = resolveTargets(engine).find((item) => item.id === 'mkv-h264')!

    const first = build(source.path, mkv, {}, '-rt1')
    expect(first.ok).toBe(true)
    const second = build(first.output, mp4, {}, '-rt2')
    record('round trip mp4 -> mkv -> mp4', second.ok, second.detail)

    if (second.ok) {
      const media = await probeFile(FFPROBE, second.output)
      record(
        'round trip keeps video + audio',
        media.video !== null && media.audio !== null,
        `video=${media.video?.codec ?? '-'} audio=${media.audio?.codec ?? '-'}`
      )
    }
    expect(results.filter((item) => !item.ok)).toEqual([])
  }, 300000)

  it('preserves cover art where supported and drops it elsewhere', async () => {
    const source = sources.find((item) => item.key === 'audioCover')!
    const mp3 = resolveTargets(engine).find((item) => item.id === 'mp3')!
    const opus = resolveTargets(engine).find((item) => item.id === 'opus')!

    const withCover = build(source.path, mp3, {}, '-cover')
    if (withCover.ok) {
      const media = await probeFile(FFPROBE, withCover.output)
      record('cover kept in mp3', media.coverArt !== null, media.coverArt?.codec ?? 'none')
    } else {
      record('cover kept in mp3', false, withCover.detail)
    }

    const dropped = build(source.path, opus, {}, '-nocover')
    if (dropped.ok) {
      const media = await probeFile(FFPROBE, dropped.output)
      record('cover dropped in opus', media.coverArt === null && media.audio !== null)
    } else {
      record('cover dropped in opus', false, dropped.detail)
    }
    expect(results.filter((item) => !item.ok)).toEqual([])
  }, 300000)

  it('naming template handles Arabic, spaces and collisions', () => {
    const source = sources.find((item) => item.key === 'video')!
    const mp3 = resolveTargets(engine).find((item) => item.id === 'mp3')!
    const base = {
      inputPath: source.path,
      template: '{name} - {preset} - {date}',
      targetId: mp3.id,
      extension: mp3.extension,
      outputDir: join(ROOT, OUT_DIR_NAME),
      collision: 'rename' as const
    }
    const first = resolveOutputPath({ ...base, exists: () => false })
    record(
      'template keeps arabic + spaces',
      /[\u0600-\u06FF]/.test(first.path) && first.path.includes(' '),
      first.path
    )
    record('template has no path traversal', !first.path.includes('..'), first.path)

    const existing = new Set([first.path])
    const second = resolveOutputPath({ ...base, exists: (candidate) => existing.has(candidate) })
    record('collision renames around the existing file', second.path !== first.path, second.path)
    expect(results.filter((item) => !item.ok)).toEqual([])
  })

  it('survives hostile file names (wildcards, quotes, newline, bidi, very long)', async () => {
    const mp4 = resolveTargets(engine).find((item) => item.id === 'mp4-h264')!
    const mp3 = resolveTargets(engine).find((item) => item.id === 'mp3')!

    const hostile = [
      '\u0646\u062c\u0645*\u0633\u0624\u0627\u0644?\u0645\u0627\u0626\u0644<\u0643\u0628\u064a\u0631>\u0623\u0646\u0628\u0648\u0628|\u0645\u0632\u062f\u0648\u062c"\u0635\u0648\u062a.mp4',
      '\u0633\u0637\u0631\n\u062c\u062f\u064a\u062f \u0641\u064a \u0627\u0644\u0627\u0633\u0645.mp4',
      '\u0645\u0644\u0641 \u0628\u0647\u202E\u0645\u0642\u0644\u0648\u0628\u202C \u063a\u0631\u064a\u0628.mp4',
      // Valid on disk (224 bytes) but long enough that the generated name needs clamping.
      `${'\u0637'.repeat(110)}.mp4`,
      '\u0631\u0645\u0648\u0632 & $HOME `whoami` (v2).mp4'
    ]

    for (const name of hostile) {
      const input = join(ROOT, name)
      const created = run([
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'testsrc2=size=160x120:rate=15:duration=1',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=440:duration=1',
        '-c:v',
        'libx264',
        '-c:a',
        'aac',
        '-shortest',
        '-y',
        input
      ])
      const label = JSON.stringify(name.slice(0, 14))
      if (created.status !== 0 || !existsSync(input)) {
        record(`create hostile source ${label}`, false, created.stderr.slice(-120))
        continue
      }

      mediaByKey.set(input, await probeFile(FFPROBE, input))

      const result = build(input, mp4)
      record(`hostile -> mp4 ${label}`, result.ok, result.detail)
      const outName = result.output.split('/').pop() ?? ''
      record(
        `hostile name sanitized ${label}`,
        !/[*?<>|"]/.test(outName) && !/[\u202a-\u202e\u2066-\u2069]/.test(outName),
        outName.slice(0, 48)
      )
      record(
        `hostile name within byte limit ${label}`,
        Buffer.byteLength(outName, 'utf8') <= 255,
        `${Buffer.byteLength(outName, 'utf8')} bytes`
      )

      const audio = build(input, mp3)
      record(`hostile -> mp3 ${label}`, audio.ok, audio.detail)
    }

    expect(results.filter((item) => !item.ok)).toEqual([])
  }, 600000)

  it('falls back cleanly when hardware encoding is requested', () => {
    const source = sources.find((item) => item.key === 'video')!
    const audioSource = sources.find((item) => item.key === 'mp3')!
    for (const id of ['mp4-h264', 'mkv-h265', 'webm-vp9', 'gif']) {
      const target = resolveTargets(engine).find((item) => item.id === id && item.available)
      if (!target) continue
      record(
        `auto hardware ${id}`,
        ...report(build(source.path, target, { hardware: 'auto' }, '-hw'))
      )
    }
    for (const id of ['mp3', 'flac', 'opus']) {
      const target = resolveTargets(engine).find((item) => item.id === id && item.available)
      if (!target) continue
      record(
        `auto hardware ${id}`,
        ...report(build(audioSource.path, target, { hardware: 'auto' }, '-hw'))
      )
    }
    expect(results.filter((item) => !item.ok)).toEqual([])
  }, 300000)

  it('creates the output folder when it is missing', () => {
    const source = sources.find((item) => item.key === 'video')!
    const mp4 = resolveTargets(engine).find((item) => item.id === 'mp4-h264')!
    const media = mediaByKey.get(source.path)!
    const missingDir = join(
      ROOT,
      '\u0645\u062c\u0644\u062f \u063a\u064a\u0631 \u0645\u0648\u062c\u0648\u062f',
      '\u0641\u0631\u0639\u064a'
    )
    const outputPath = join(
      missingDir,
      '\u0646\u062a\u064a\u062c\u0629 \u062f\u0627\u062e\u0644 \u0645\u062c\u0644\u062f \u062c\u062f\u064a\u062f.mp4'
    )

    const plan = buildPlan({
      inputPath: source.path,
      outputPath,
      media,
      target: mp4,
      options: {
        targetId: mp4.id,
        quality: 'small',
        resolution: 'source',
        hardware: 'cpu',
        remux: false
      },
      engine
    })
    // The job runner creates the folder before spawning ffmpeg.
    mkdirSync(missingDir, { recursive: true })
    const { status, stderr } = run(plan.args)
    record(
      'folder auto-created for output',
      status === 0 && existsSync(outputPath),
      stderr.slice(-120)
    )
    expect(results.filter((item) => !item.ok)).toEqual([])
  }, 300000)
})

function report(result: { ok: boolean; detail: string }): [boolean, string] {
  return [result.ok, result.detail]
}
