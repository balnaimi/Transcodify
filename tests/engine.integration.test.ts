import { spawnSync } from 'child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'fs'
import { join } from 'path'
import { afterAll, describe, expect, it } from 'vitest'
import { readCapabilities } from '../src/main/ffmpeg/capabilities'
import { findTarget, resolveTargets } from '../src/main/ffmpeg/catalog'
import { buildPlan } from '../src/main/ffmpeg/plan'
import { probeDuration, probeFile } from '../src/main/ffmpeg/probe'
import { estimateOutput } from '../src/main/ffmpeg/estimate'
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
  remux: false,
  audioTracks: 'first',
  subtitleTracks: 'none',
  trimStartSec: null,
  trimEndSec: null,
  normalizeAudio: false,
  rotate: 0,
  hdrMode: 'auto'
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

  it('preserves HDR10 at 10-bit and tone-maps to SDR for 8-bit targets', async () => {
    mkdirSync(TMP, { recursive: true })
    const input = join(TMP, 'hdr-source.mp4')
    const created = spawnSync(
      FFMPEG,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'testsrc2=size=320x240:rate=25:duration=2',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=440:duration=2',
        '-vf',
        'format=yuv420p10le',
        '-c:v',
        'libx265',
        '-preset',
        'ultrafast',
        '-x265-params',
        'log-level=error:colorprim=bt2020:transfer=smpte2084:colormatrix=bt2020nc:master-display=G(13250,34500)B(7500,3000)R(34000,16000)WP(15635,16450)L(10000000,1):max-cll=1000,400',
        '-color_primaries',
        'bt2020',
        '-color_trc',
        'smpte2084',
        '-colorspace',
        'bt2020nc',
        '-color_range',
        'tv',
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
    const media = await probeFile(FFPROBE, input)
    expect(media.video?.pixelFormat).toBe('yuv420p10le')
    expect(media.video?.colorTransfer).toBe('smpte2084')
    expect(media.video?.colorPrimaries).toBe('bt2020')

    const hdrTarget = findTarget(engine, 'mp4-h265')!
    const hdrOutput = join(TMP, 'hdr-preserved.mp4')
    const hdrPlan = buildPlan({
      inputPath: input,
      outputPath: hdrOutput,
      media,
      target: hdrTarget,
      options: {
        ...options,
        targetId: 'mp4-h265',
        resolution: 'source',
        hdrMode: 'auto',
        rotate: 90
      },
      engine
    })
    const hdrResult = spawnSync(FFMPEG, hdrPlan.args, { encoding: 'utf8' })
    expect(hdrResult.status).toBe(0)
    const preserved = await probeFile(FFPROBE, hdrOutput)
    expect(preserved.video?.pixelFormat).toBe('yuv420p10le')
    expect(preserved.video?.colorTransfer).toBe('smpte2084')
    expect(preserved.video?.colorPrimaries).toBe('bt2020')
    expect(preserved.video?.width).toBe(240)
    expect(preserved.video?.height).toBe(320)
    const sideFrames = spawnSync(
      FFPROBE,
      [
        '-v',
        'error',
        '-select_streams',
        'v:0',
        '-read_intervals',
        '%+#1',
        '-show_frames',
        '-of',
        'json',
        hdrOutput
      ],
      { encoding: 'utf8' }
    )
    expect(sideFrames.status).toBe(0)
    const sideData = JSON.parse(sideFrames.stdout).frames[0].side_data_list as Array<{
      side_data_type?: string
    }>
    expect(sideData.some((entry) => entry.side_data_type === 'Mastering display metadata')).toBe(
      true
    )

    const sdrTarget = findTarget(engine, 'mp4-h264')!
    const sdrOutput = join(TMP, 'hdr-tonemapped.mp4')
    const sdrPlan = buildPlan({
      inputPath: input,
      outputPath: sdrOutput,
      media,
      target: sdrTarget,
      options: {
        ...options,
        targetId: 'mp4-h264',
        resolution: 'source',
        hdrMode: 'auto'
      },
      engine
    })
    const sdrResult = spawnSync(FFMPEG, sdrPlan.args, { encoding: 'utf8' })
    expect(sdrResult.status).toBe(0)
    const tonemapped = await probeFile(FFPROBE, sdrOutput)
    expect(tonemapped.video?.pixelFormat).toBe('yuv420p')
    expect(tonemapped.video?.colorTransfer).toBe('bt709')
    expect(tonemapped.video?.colorPrimaries).toBe('bt709')
    const sdrFrames = spawnSync(
      FFPROBE,
      [
        '-v',
        'error',
        '-select_streams',
        'v:0',
        '-read_intervals',
        '%+#1',
        '-show_frames',
        '-of',
        'json',
        sdrOutput
      ],
      { encoding: 'utf8' }
    )
    expect(sdrFrames.status).toBe(0)
    const sdrSideData = JSON.parse(sdrFrames.stdout).frames[0].side_data_list as Array<{
      side_data_type?: string
    }>
    expect(sdrSideData.some((entry) => entry.side_data_type === 'Mastering display metadata')).toBe(
      false
    )
  }, 180000)

  it('estimates a two-pass target-size job with a scaled sample', async () => {
    mkdirSync(TMP, { recursive: true })
    const input = join(TMP, 'estimate.mkv')
    const created = spawnSync(
      FFMPEG,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'testsrc2=size=320x240:rate=25:duration=10',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=440:duration=10',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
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
    const target = findTarget(engine, 'mp4-h264')!
    const media = await probeFile(FFPROBE, input)
    const estimate = await estimateOutput({
      inputPath: input,
      media,
      target,
      options: {
        ...options,
        targetId: 'mp4-h264',
        resolution: 'source',
        sizeTargetMb: 5
      },
      engine
    })
    expect(estimate.error).toBeNull()
    expect(estimate.sampleSeconds).toBeGreaterThan(4.5)
    expect(estimate.sizeBytes).toBe(5 * 1024 * 1024)
    expect(estimate.seconds).toBeGreaterThan(0)
  }, 120000)

  it('preserves extra audio tracks and subtitles, and honours trim and rotation', async () => {
    mkdirSync(TMP, { recursive: true })
    const subtitleFile = join(TMP, 'fidelity.srt')
    writeFileSync(
      subtitleFile,
      '1\n00:00:00,000 --> 00:00:01,500\nHello from the test\n\n2\n00:00:01,500 --> 00:00:02,000\nSecond line\n',
      'utf8'
    )
    const input = join(TMP, 'fidelity.mkv')
    const sourceResult = spawnSync(
      FFMPEG,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'testsrc2=size=320x240:rate=25:duration=2',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=440:duration=2',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=660:duration=2',
        '-i',
        subtitleFile,
        '-map',
        '0:v',
        '-map',
        '1:a',
        '-map',
        '2:a',
        '-map',
        '3:s',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-c:a',
        'aac',
        '-c:s',
        'srt',
        '-metadata:s:a:0',
        'language=eng',
        '-metadata:s:a:1',
        'language=ara',
        '-metadata:s:s:0',
        'language=fra',
        '-y',
        input
      ],
      { encoding: 'utf8' }
    )
    expect(sourceResult.status).toBe(0)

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
    const media = await probeFile(FFPROBE, input)
    expect(media.streams.filter((stream) => stream.type === 'audio')).toHaveLength(2)
    expect(media.streams.filter((stream) => stream.type === 'subtitle')).toHaveLength(1)

    const target = findTarget(engine, 'mp4-h264')!
    const output = join(TMP, 'fidelity.mp4')
    const fullPlan = buildPlan({
      inputPath: input,
      outputPath: output,
      media,
      target,
      options: {
        ...options,
        targetId: 'mp4-h264',
        resolution: 'source',
        audioTracks: 'all',
        subtitleTracks: 'all',
        normalizeAudio: true
      },
      engine
    })
    const fullResult = spawnSync(FFMPEG, fullPlan.args, { encoding: 'utf8' })
    expect(fullResult.status).toBe(0)
    const converted = await probeFile(FFPROBE, output)
    expect(converted.streams.filter((stream) => stream.type === 'audio')).toHaveLength(2)
    const subtitles = converted.streams.filter((stream) => stream.type === 'subtitle')
    expect(subtitles).toHaveLength(1)
    expect(subtitles[0].codec).toBe('mov_text')

    const trimmedOutput = join(TMP, 'fidelity-trimmed.mp4')
    const trimPlan = buildPlan({
      inputPath: input,
      outputPath: trimmedOutput,
      media,
      target,
      options: {
        ...options,
        targetId: 'mp4-h264',
        resolution: 'source',
        audioTracks: 'all',
        subtitleTracks: 'none',
        normalizeAudio: false,
        trimStartSec: 0.5,
        trimEndSec: 1.5
      },
      engine
    })
    const trimResult = spawnSync(FFMPEG, trimPlan.args, { encoding: 'utf8' })
    expect(trimResult.status).toBe(0)
    const trimmed = await probeDuration(FFPROBE, trimmedOutput)
    expect(trimmed).toBeGreaterThan(0.8)
    expect(trimmed).toBeLessThan(1.3)

    const rotatedOutput = join(TMP, 'fidelity-rotated.mp4')
    const rotatePlan = buildPlan({
      inputPath: input,
      outputPath: rotatedOutput,
      media,
      target,
      options: {
        ...options,
        targetId: 'mp4-h264',
        resolution: 'source',
        audioTracks: 'first',
        subtitleTracks: 'none',
        normalizeAudio: false,
        rotate: 90
      },
      engine
    })
    const rotateResult = spawnSync(FFMPEG, rotatePlan.args, { encoding: 'utf8' })
    expect(rotateResult.status).toBe(0)
    const rotated = await probeFile(FFPROBE, rotatedOutput)
    expect(rotated.video?.width).toBe(240)
    expect(rotated.video?.height).toBe(320)

    const secondAudio = media.streams.filter((stream) => stream.type === 'audio')[1]
    const subtitleTrack = media.streams.find((stream) => stream.type === 'subtitle')!
    const specificOutput = join(TMP, 'fidelity-specific.mp4')
    const specificPlan = buildPlan({
      inputPath: input,
      outputPath: specificOutput,
      media,
      target,
      options: {
        ...options,
        targetId: 'mp4-h264',
        resolution: 'source',
        audioTracks: secondAudio.index,
        subtitleTracks: subtitleTrack.index,
        normalizeAudio: false
      },
      engine
    })
    const specificResult = spawnSync(FFMPEG, specificPlan.args, { encoding: 'utf8' })
    expect(specificResult.status).toBe(0)
    const selected = await probeFile(FFPROBE, specificOutput)
    const selectedAudio = selected.streams.filter((stream) => stream.type === 'audio')
    const selectedSubtitles = selected.streams.filter((stream) => stream.type === 'subtitle')
    expect(selectedAudio).toHaveLength(1)
    expect(selectedAudio[0].language).toBe('ara')
    expect(selectedSubtitles).toHaveLength(1)
    expect(selectedSubtitles[0].language).toBe('fra')

    const estimate = await estimateOutput({
      inputPath: input,
      media,
      target,
      options: {
        ...options,
        targetId: 'mp4-h264',
        resolution: 'source',
        audioTracks: 'all',
        subtitleTracks: 'all'
      },
      engine
    })
    expect(estimate.error).toBeNull()
    expect(estimate.sampleSeconds).toBeGreaterThan(1.5)
    expect(estimate.sampleSeconds).toBeLessThanOrEqual(5)
    expect(estimate.sizeBytes).toBeGreaterThan(0)
    expect(estimate.seconds).toBeGreaterThan(0)
  }, 120000)
})
