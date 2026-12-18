import { spawnSync } from 'child_process'
import { existsSync, mkdirSync, rmSync } from 'fs'
import { join } from 'path'
import { afterAll, describe, expect, it } from 'vitest'
import { readCapabilities } from '../src/main/ffmpeg/capabilities'
import { findTarget, resolveTargets } from '../src/main/ffmpeg/catalog'
import { buildPlan } from '../src/main/ffmpeg/plan'
import { probeDuration, probeFile } from '../src/main/ffmpeg/probe'
import { jobKind } from '../src/shared/media'
import type { ConvertOptions } from '../src/shared/types'

// End-to-end check against the real bundled engine. Skipped automatically when the
// engine has not been fetched (e.g. a plain `npm test` on CI), because it needs
// `npm run fetch:ffmpeg` first.

const FFMPEG = join(process.cwd(), 'build', 'ffmpeg', 'bin', 'ffmpeg')
const FFPROBE = join(process.cwd(), 'build', 'ffmpeg', 'bin', 'ffprobe')
const TMP = join(process.cwd(), 'tests', '.tmp')

const engineAvailable = existsSync(FFMPEG) && existsSync(FFPROBE)

const options: ConvertOptions = {
  targetId: 'mp4-h264',
  quality: 'small',
  resolution: '360',
  hardware: 'cpu',
  remux: false
}

describe.skipIf(!engineAvailable)('bundled engine integration', () => {
  afterAll(() => {
    rmSync(TMP, { recursive: true, force: true })
  })

  it('reads capabilities, plans and runs a real conversion', async () => {
    mkdirSync(TMP, { recursive: true })
    const input = join(TMP, 'sample.mkv')
    const output = join(TMP, 'sample.mp4')

    const created = spawnSync(
      FFMPEG,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'testsrc2=size=640x360:rate=30:duration=2',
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
        input
      ],
      { encoding: 'utf8' }
    )
    expect(created.status).toBe(0)

    const caps = await readCapabilities(FFMPEG)
    expect(caps.videoEncoders).toContain('libx264')
    expect(caps.muxers).toContain('mp4')

    const engine = {
      available: true,
      source: 'bundled' as const,
      ffmpegPath: FFMPEG,
      ffprobePath: FFPROBE,
      version: caps.version,
      videoEncoders: caps.videoEncoders,
      audioEncoders: caps.audioEncoders,
      muxers: caps.muxers,
      hardware: { vaapiDevice: null, hwaccels: caps.hwaccels, accelerators: [], detectedAt: 0 },
      error: null
    }

    const target = findTarget(engine, 'mp4-h264')
    expect(target).not.toBeNull()
    expect(resolveTargets(engine).length).toBeGreaterThan(10)

    const media = await probeFile(FFPROBE, input)
    expect(media.video?.codec).toBe('h264')
    expect(media.audio?.codec).toBe('aac')

    const plan = buildPlan({
      inputPath: input,
      outputPath: output,
      media,
      target: target!,
      options,
      engine
    })
    const result = spawnSync(FFMPEG, plan.args, { encoding: 'utf8' })
    expect(result.status).toBe(0)

    const duration = await probeDuration(FFPROBE, output)
    expect(duration).toBeGreaterThan(1.5)
    expect(duration).toBeLessThan(2.5)

    const converted = await probeFile(FFPROBE, output)
    expect(converted.video?.codec).toBe('h264')
    expect(converted.video?.height).toBe(360)
  }, 120000)

  it('converts an audio file that carries cover art (YouTube-style .m4a)', async () => {
    mkdirSync(TMP, { recursive: true })
    const cover = join(TMP, 'cover.png')
    const input = join(TMP, 'song.m4a')
    const output = join(TMP, 'song.mp3')

    const coverResult = spawnSync(
      FFMPEG,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=c=orange:size=320x320',
        '-frames:v',
        '1',
        '-y',
        cover
      ],
      { encoding: 'utf8' }
    )
    expect(coverResult.status).toBe(0)

    const muxResult = spawnSync(
      FFMPEG,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=440:duration=3',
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
        input
      ],
      { encoding: 'utf8' }
    )
    expect(muxResult.status).toBe(0)

    const caps = await readCapabilities(FFMPEG)
    const engine = {
      available: true,
      source: 'bundled' as const,
      ffmpegPath: FFMPEG,
      ffprobePath: FFPROBE,
      version: caps.version,
      videoEncoders: caps.videoEncoders,
      audioEncoders: caps.audioEncoders,
      muxers: caps.muxers,
      hardware: { vaapiDevice: null, hwaccels: caps.hwaccels, accelerators: [], detectedAt: 0 },
      error: null
    }

    // The cover must not be mistaken for a video track: this file is audio.
    const media = await probeFile(FFPROBE, input)
    expect(media.video).toBeNull()
    expect(media.coverArt?.attachedPic).toBe(true)
    expect(jobKind(media)).toBe('audio')

    const target = findTarget(engine, 'mp3')
    expect(target).not.toBeNull()
    const plan = buildPlan({
      inputPath: input,
      outputPath: output,
      media,
      target: target!,
      options: { ...options, targetId: 'mp3', resolution: 'source' },
      engine
    })

    const result = spawnSync(FFMPEG, plan.args, { encoding: 'utf8' })
    expect(result.status).toBe(0)

    const converted = await probeFile(FFPROBE, output)
    expect(converted.audio).not.toBeNull()
    expect(converted.coverArt?.attachedPic).toBe(true)
  }, 120000)
})
