export type Language = 'ar' | 'en'

/** The amount of interface shown on the Convert and Settings pages. */
export type InterfaceMode = 'simple' | 'advanced'

export type ThemePreference = 'system' | 'light' | 'dark'

/** How the encoder is chosen: automatic hardware detection or software only. */
export type HardwareMode = 'auto' | 'cpu'

export type CollisionPolicy = 'rename' | 'overwrite' | 'skip'

/**
 * Where converted files go:
 * - `source`: next to the original file (default)
 * - `fixed`: always into the folder configured in the settings
 * - `ask`: ask for a folder when the queue is started
 */
export type OutputMode = 'source' | 'fixed' | 'ask'

export type QualityPreset = 'lossless' | 'high' | 'balanced' | 'small'

export type ResolutionPreset = 'source' | '2160' | '1440' | '1080' | '720' | '480' | '360'

/** Output framing: keep the source aspect ratio or crop to a vertical 9:16 video. */
export type AspectMode = 'source' | 'vertical'

/** Which audio streams are written to the output: first, all, or one stream index. */
export type AudioTracksMode = 'first' | 'all' | number

/** Which subtitle streams are written to the output: none, all, or one stream index. */
export type SubtitleTracksMode = 'none' | 'all' | number

/** Keep high-dynamic-range/high-bit-depth color when the target supports it, or force SDR. */
export type HdrMode = 'auto' | 'sdr'

/** Clockwise rotation applied after the source's own orientation metadata. */
export type RotateMode = 0 | 90 | 180 | 270

export type JobStatus = 'queued' | 'running' | 'paused' | 'done' | 'failed' | 'canceled'

/**
 * What the source file actually contains, detected from ffprobe. Drives which
 * conversion settings the UI shows for that file.
 */
export type JobKind = 'video' | 'video-only' | 'audio' | 'unknown'

/** Acceleration backend behind an encoder. */
export type AccelKind = 'cpu' | 'vaapi' | 'nvenc' | 'qsv' | 'amf' | 'videotoolbox'

/** Codec family used to match an output target with a hardware encoder. */
export type CodecFamily =
  | 'h264'
  | 'hevc'
  | 'av1'
  | 'vp9'
  | 'vp8'
  | 'mpeg4'
  | 'mpeg2'
  | 'prores'
  | 'dnxhd'
  | 'ffv1'
  | 'theora'
  | 'wmv2'
  | 'gif'
  | 'webp'
  | 'apng'

export interface Settings {
  language: Language
  /** Simple keeps the main page to Format, Preset, and Quality; Advanced shows every control. */
  interfaceMode: InterfaceMode
  outputMode: OutputMode
  /** Folder used when outputMode is 'fixed'. */
  outputDir: string | null
  /** Output name template, tokens: {name} {preset} {date} {ext} */
  namingTemplate: string
  collision: CollisionPolicy
  /** Number of jobs converted in parallel. */
  concurrency: number
  hardware: HardwareMode
  /** Custom ffmpeg binary path; null = bundled, then system PATH. */
  ffmpegPath: string | null
  deleteSource: boolean
  /** Restore the queue saved by the previous session on startup. */
  restoreQueue: boolean
  openOutputWhenDone: boolean
  /** Show a desktop notification when the queue drains in the background. */
  notifyOnFinish: boolean
}

export type EngineSource = 'custom' | 'bundled' | 'system' | 'missing'

export interface AcceleratorReport {
  kind: AccelKind
  /** ffmpeg encoder name, e.g. h264_vaapi */
  encoder: string
  family: CodecFamily
  works: boolean
  /** Short human readable result, e.g. a stderr tail when it failed. */
  detail: string
}

export interface HardwareReport {
  vaapiDevice: string | null
  /** Raw `ffmpeg -hwaccels` result. */
  hwaccels: string[]
  accelerators: AcceleratorReport[]
  detectedAt: number
}

export interface EngineInfo {
  available: boolean
  source: EngineSource
  ffmpegPath: string
  ffprobePath: string
  version: string
  videoEncoders: string[]
  audioEncoders: string[]
  muxers: string[]
  hardware: HardwareReport
  error: string | null
}

export interface OutputTarget {
  id: string
  group: 'video' | 'audio'
  /** Technical label, identical in both UI languages: "MP4 (H.264 + AAC)". */
  label: string
  container: string
  extension: string
  videoEncoder: string | null
  family: CodecFamily | null
  audioEncoder: string | null
  lossless: boolean
  /** False when the bundled engine cannot produce this target. */
  available: boolean
}

export interface MediaStreamInfo {
  index: number
  type: 'video' | 'audio' | 'subtitle' | 'data' | 'attachment' | 'unknown'
  codec: string
  codecLong: string
  profile: string
  width: number | null
  height: number | null
  fps: number | null
  pixelFormat: string
  sampleRate: number | null
  channels: number | null
  channelLayout: string
  bitRate: number | null
  language: string
  title: string
  isDefault: boolean
  /** Cover art / thumbnail still, not real video (ffmpeg `attached_pic`). */
  attachedPic: boolean
  /** Bits per color component when known (8, 10, 12, 16). */
  bitDepth?: number | null
  colorRange?: string
  colorSpace?: string
  colorTransfer?: string
  colorPrimaries?: string
}

export interface MediaInfo {
  path: string
  name: string
  sizeBytes: number
  durationSec: number
  formatName: string
  formatLongName: string
  bitRate: number
  streams: MediaStreamInfo[]
  /** First real video stream (cover art is excluded). */
  video: MediaStreamInfo | null
  audio: MediaStreamInfo | null
  /** Embedded cover art, if any: an `attached_pic` still, not a video track. */
  coverArt: MediaStreamInfo | null
  subtitleCount: number
  error: string | null
}

export interface ConvertOptions {
  targetId: string
  quality: QualityPreset
  resolution: ResolutionPreset
  hardware: HardwareMode
  /** Copy streams into a new container without re-encoding (when compatible). */
  remux: boolean
  /** Aim at an exact output size in megabytes (two-pass when the encoder allows). */
  sizeTargetMb: number | null
  aspect: AspectMode
  /** Preset the options came from, for the UI to show the active one. */
  presetId: string | null
  /** First audio stream, every compatible audio stream, or one stream index. */
  audioTracks: AudioTracksMode
  /** No subtitle streams, every compatible subtitle stream, or one stream index. */
  subtitleTracks: SubtitleTracksMode
  /** Trim start in seconds; null starts at the beginning of the file. */
  trimStartSec: number | null
  /** Trim end in seconds; null runs to the end of the file. */
  trimEndSec: number | null
  /** Normalize audio loudness while re-encoding. */
  normalizeAudio: boolean
  /** Additional clockwise rotation for video targets. */
  rotate: RotateMode
  /** HDR/10-bit handling for video targets. */
  hdrMode: HdrMode
}

/** Set when the current target can copy the source streams as-is. */
export interface JobRemuxInfo {
  possible: boolean
}

export interface JobProgress {
  percent: number
  speed: number | null
  fps: number | null
  outTimeSec: number
  totalSizeBytes: number
  etaSec: number | null
}

export interface JobInfo {
  id: string
  inputPath: string
  inputName: string
  inputSizeBytes: number
  outputPath: string
  outputName: string
  media: MediaInfo | null
  /** Detected content kind: video, video without audio, or audio only. */
  kind: JobKind
  options: ConvertOptions
  /** True when `remux` can be honoured for this file and target. */
  remuxPossible: boolean
  status: JobStatus
  progress: JobProgress
  command: string
  /** Last stderr lines, kept for error reporting. */
  log: string
  error: string | null
  createdAt: number
  startedAt: number | null
  finishedAt: number | null
}

export interface AddJobsItem {
  path: string
  options: ConvertOptions
}

export interface AddJobsRequest {
  items: AddJobsItem[]
}

export interface AddJobsResult {
  jobs: JobInfo[]
  failed: Array<{ path: string; error: string }>
}

/** Result of inspecting a dropped/selected file before it joins the queue. */
export interface InspectResult {
  path: string
  media: MediaInfo | null
  error: string | null
}

/**
 * The queue never starts on its own: files are added as `queued` and stay there
 * until the user presses Start.
 */
export interface QueueSnapshot {
  started: boolean
  jobs: JobInfo[]
}

export interface AppState {
  settings: Settings
  version: string
  engine: EngineInfo
  targets: OutputTarget[]
}

/** Which side of a job the built-in player is loading. */
export type MediaSide = 'input' | 'output'

/** Everything the player needs to know before loading a file. */
export interface MediaSourceInfo {
  side: MediaSide
  path: string
  name: string
  exists: boolean
  /** Custom-protocol URL, null when the file is missing. */
  url: string | null
  /** Whether the renderer's media stack can play this file directly. */
  playable: boolean
  /** Why it cannot be played: missing, container, video-codec or audio-codec. */
  reason: string | null
  hasVideo: boolean
  durationSec: number
  sizeBytes: number
}

/** Result of comparing a converted file against its source. */
export interface QualityReport {
  /** Video Multi-Method Assessment Fusion score (0..100), null when unavailable. */
  vmaf: number | null
  /** Structural similarity index (0..1). */
  ssim: number | null
  /** Peak signal-to-noise ratio in dB. */
  psnr: number | null
  /** How many seconds were compared. */
  seconds: number
  /** Streams compared (e.g. "1920x1080 h264 -> 1280x720 h264"). */
  detail: string
  error: string | null
}

export interface PreviewClipResult {
  url: string
  path: string
  seconds: number
}
/** Approximate size/time for a queued job, measured by encoding a short sample. */
export interface JobEstimate {
  /** Estimated output size in bytes, null when the sample failed. */
  sizeBytes: number | null
  /** Estimated conversion time in seconds, null when the sample failed. */
  seconds: number | null
  /** How many seconds of the source were actually encoded. */
  sampleSeconds: number
  error: string | null
}

export interface UpdateProgress {
  receivedBytes: number
  totalBytes: number
  percent: number
  phase: 'downloading' | 'verifying'
}

export interface UpdateDownloadResult {
  path: string
  fileName: string
  sizeBytes: number
  /** True when the published sha256 of the release asset matched the file. */
  verified: boolean
  error: string | null
}

export interface UpdateInfo {
  currentVersion: string
  latestVersion: string
  hasUpdate: boolean
  name: string
  url: string
  sourceUrl: string
  /** Set when the release list could not be read (network or HTTP failure). */
  error: string | null
}
