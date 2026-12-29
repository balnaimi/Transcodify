import { useTranslation } from 'react-i18next'
import type {
  AspectMode,
  ConvertOptions,
  HdrMode,
  JobKind,
  MediaInfo,
  MediaStreamInfo,
  OutputTarget,
  QualityPreset,
  ResolutionPreset,
  RotateMode
} from '../../../shared/types'
import {
  isTextSubtitleCodec,
  isTrackIndex,
  normalizeConvertOptions,
  selectionAllowsTargetChange,
  subtitleSupport,
  supportsMultipleAudioTracks,
  targetsForKinds
} from '../../../shared/media'
import { isHdrVideo, supportsHighBitDepth, videoBitDepth } from '../../../shared/color'
import { applyPreset, matchPreset, presetsForKind } from '../../../shared/presets'
import { Icon } from '../icons'
import { resolutionKey } from '../lib'

/** What the panel is currently editing. */
export type OptionsScope = 'selection' | 'queue' | 'defaults'

interface Props {
  /** All available output targets. */
  targets: OutputTarget[]
  /** Options being edited. */
  options: ConvertOptions
  /** Kinds of the files the panel applies to; empty means "nothing to constrain". */
  kinds: JobKind[]
  scope: OptionsScope
  /** How many files the panel applies to. */
  count: number
  /** Streams of the single file being edited, when one is available. */
  media: MediaInfo | null
  /** Keep only the everyday controls: preset, format, and quality. */
  simple?: boolean
  onChange: (patch: Partial<ConvertOptions>) => void
  onClearSelection: () => void
}

const QUALITY_PRESETS: QualityPreset[] = ['lossless', 'high', 'balanced', 'small']
const RESOLUTION_PRESETS: ResolutionPreset[] = [
  'source',
  '2160',
  '1440',
  '1080',
  '720',
  '480',
  '360'
]

function hasVideo(kind: JobKind): boolean {
  return kind === 'video' || kind === 'video-only'
}

/** Only fields that actually changed are sent, so batch edits keep per-file choices. */
function optionPatch(before: ConvertOptions, after: ConvertOptions): Partial<ConvertOptions> {
  const patch: Partial<ConvertOptions> = {}
  for (const key of Object.keys(after) as Array<keyof ConvertOptions>) {
    if (before[key] !== after[key]) {
      ;(patch as Record<string, unknown>)[key] = after[key]
    }
  }
  return patch
}

export default function JobOptionsPanel({
  targets,
  options,
  kinds,
  scope,
  count,
  media,
  simple = false,
  onChange,
  onClearSelection
}: Props) {
  const { t } = useTranslation()
  const audioOnly = kinds.length > 0 && kinds.every((kind) => kind === 'audio')
  const silentVideo = kinds.some((kind) => kind === 'video-only')
  const mixedKinds = kinds.length > 0 && !audioOnly && kinds.some((kind) => !hasVideo(kind))
  const canChangeTarget = scope === 'selection' ? selectionAllowsTargetChange(kinds) : !mixedKinds

  // Audio-only files must never be offered a video container.
  const pool = targetsForKinds(targets, kinds)
  const videoTargets = pool.filter((target) => target.group === 'video')
  const audioTargets = pool.filter((target) => target.group === 'audio')
  const current = pool.find((target) => target.id === options.targetId) ?? pool[0]
  const hasAnyAudio =
    kinds.length === 0 || kinds.some((kind) => kind === 'video' || kind === 'audio')
  const hasAnyVideo =
    kinds.length === 0 || kinds.some((kind) => kind === 'video' || kind === 'video-only')
  const audioStreams = media ? media.streams.filter((stream) => stream.type === 'audio') : []
  const subtitleStreams = media ? media.streams.filter((stream) => stream.type === 'subtitle') : []
  const subtitleMode = current ? subtitleSupport(current) : 'none'
  const sourceVideo = media?.video ?? null
  const sourceColorActive = sourceVideo
    ? isHdrVideo(sourceVideo) || videoBitDepth(sourceVideo) > 8
    : false
  const targetTenBit = !!current && supportsHighBitDepth(current)
  const showColorField =
    !!current && current.group === 'video' && targetTenBit && (!media || sourceColorActive)
  const showColorNotice =
    !!current && current.group === 'video' && sourceColorActive && !targetTenBit
  const trimActive = (options.trimStartSec ?? 0) > 0 || options.trimEndSec != null
  const canSelectSubtitles =
    !!current && hasAnyVideo && !options.remux && !trimActive && subtitleMode !== 'none'
  const allowAllAudio =
    !!current && hasAnyAudio && !options.remux && supportsMultipleAudioTracks(current)
  const canNormalizeAudio =
    !!current && hasAnyAudio && !options.remux && current.audioEncoder !== null
  const trimInvalid =
    options.trimEndSec != null && options.trimEndSec <= (options.trimStartSec ?? 0)
  const audioFallback =
    typeof options.audioTracks === 'number' &&
    (media == null || !audioStreams.some((stream) => stream.index === options.audioTracks))
  const subtitleFallback =
    typeof options.subtitleTracks === 'number' &&
    (media == null || !subtitleStreams.some((stream) => stream.index === options.subtitleTracks))
  const describeStream = (stream: MediaStreamInfo, position: number): string => {
    const name =
      stream.title.trim() ||
      (stream.language.trim() && stream.language !== 'und' ? stream.language.trim() : '')
    return [t('convert.trackNumber', { number: position + 1 }), name, stream.codec]
      .filter(Boolean)
      .join(' · ')
  }

  const applyOptions = (next: ConvertOptions): void => {
    const target = targets.find((item) => item.id === next.targetId) ?? current
    const normalized = target ? normalizeConvertOptions(next, target) : { ...next }
    if (!hasAnyAudio) {
      normalized.audioTracks = 'first'
      normalized.normalizeAudio = false
    }
    if (!hasAnyVideo) normalized.subtitleTracks = 'none'
    if (media) {
      if (
        typeof normalized.audioTracks === 'number' &&
        !audioStreams.some((stream) => stream.index === normalized.audioTracks)
      ) {
        normalized.audioTracks = 'first'
      }
      if (
        typeof normalized.subtitleTracks === 'number' &&
        !subtitleStreams.some((stream) => stream.index === normalized.subtitleTracks)
      ) {
        normalized.subtitleTracks = 'none'
      }
    }
    const withPreset = { ...normalized, presetId: matchPreset(normalized) }
    const patch = optionPatch(options, withPreset)
    if (Object.keys(patch).length > 0) onChange(patch)
  }

  const emit = (patch: Partial<ConvertOptions>): void => {
    applyOptions({ ...options, ...patch })
  }

  const presetKind: JobKind =
    kinds.length === 1 ? kinds[0] : kinds.length === 0 ? 'unknown' : 'unknown'
  const presets = presetsForKind(targets, presetKind)
  const groups = ['social', 'device', 'audio', 'archive'] as const
  const sizeCapable =
    current?.group === 'video' && !current.lossless && !options.remux && !audioOnly

  const title =
    scope === 'selection'
      ? t('convert.optionsSelection', { count })
      : scope === 'queue'
        ? t('convert.optionsQueue', { count })
        : t('convert.optionsDefaults')

  const description =
    scope === 'selection'
      ? t('convert.optionsSelectionDesc')
      : scope === 'queue'
        ? t('convert.optionsQueueDesc')
        : t('convert.optionsDefaultsDesc')

  return (
    <div className={'panel options-panel' + (simple ? ' is-simple' : '')}>
      <div className="options-head">
        <div>
          <div className="panel-title">{title}</div>
          <div className="panel-desc">{description}</div>
        </div>
        {scope === 'selection' && (
          <button className="btn btn-ghost btn-sm" onClick={onClearSelection}>
            <Icon name="close" size={14} />
            {t('convert.clearSelection')}
          </button>
        )}
      </div>

      <div className="options-body">
        {audioOnly && (
          <div className="notice info compact">
            <Icon name="music" size={16} />
            <span>{t('convert.audioOnlyHint')}</span>
          </div>
        )}

        {mixedKinds && (
          <div className="notice info compact">
            <Icon name="info" size={16} />
            <span>{t('convert.mixedTargets')}</span>
          </div>
        )}

        <div className="field">
          <label htmlFor="preset-select">{t('presets.label')}</label>
          <select
            id="preset-select"
            value={options.presetId ?? ''}
            onChange={(event) => {
              const preset = presets.find((item) => item.id === event.target.value)
              if (preset) applyOptions(applyPreset(options, preset))
            }}
            disabled={!canChangeTarget}
          >
            <option value="">{t('presets.custom')}</option>
            {groups.map((group) => {
              const items = presets.filter((preset) => preset.group === group)
              if (items.length === 0) return null
              return (
                <optgroup key={group} label={t(`presets.${group}`)}>
                  {items.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {t(`presets.${preset.id}`)}
                    </option>
                  ))}
                </optgroup>
              )
            })}
          </select>
        </div>

        <div className="field">
          <label htmlFor="target-select">{t('convert.output')}</label>
          <select
            id="target-select"
            value={current ? current.id : ''}
            onChange={(event) => emit({ targetId: event.target.value })}
            disabled={pool.length === 0 || !canChangeTarget}
          >
            {videoTargets.length > 0 && (
              <optgroup label={t('convert.groupVideo')}>
                {videoTargets.map((target) => (
                  <option key={target.id} value={target.id}>
                    {target.label}
                  </option>
                ))}
              </optgroup>
            )}
            {audioTargets.length > 0 && (
              <optgroup label={t('convert.groupAudio')}>
                {audioTargets.map((target) => (
                  <option key={target.id} value={target.id}>
                    {target.label}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </div>

        <div className="field">
          <label htmlFor="quality-select">{t('convert.quality')}</label>
          <select
            id="quality-select"
            value={options.quality}
            onChange={(event) => {
              const quality = event.target.value as QualityPreset
              emit({ quality, ...(quality === 'lossless' ? { sizeTargetMb: null } : {}) })
            }}
          >
            {QUALITY_PRESETS.map((preset) => (
              <option key={preset} value={preset}>
                {t(`quality.${preset}`)}
              </option>
            ))}
          </select>
        </div>

        {simple && (
          <div className="notice info compact">
            <Icon name="info" size={16} />
            <span>{t('convert.simpleHint')}</span>
          </div>
        )}

        {!simple && !audioOnly && (
          <div className="form-row">
            <div className="field">
              <label htmlFor="resolution-select">{t('convert.resolution')}</label>
              <select
                id="resolution-select"
                value={options.resolution}
                onChange={(event) => emit({ resolution: event.target.value as ResolutionPreset })}
              >
                {RESOLUTION_PRESETS.map((preset) => (
                  <option key={preset} value={preset}>
                    {t(`resolution.${resolutionKey(preset)}`)}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="aspect-select">{t('aspect.label')}</label>
              <select
                id="aspect-select"
                value={options.aspect}
                onChange={(event) => emit({ aspect: event.target.value as AspectMode })}
              >
                <option value="source">{t('aspect.source')}</option>
                <option value="vertical">{t('aspect.vertical')}</option>
              </select>
            </div>
          </div>
        )}

        {!simple && sizeCapable && (
          <div className="size-target">
            <div className="check-row">
              <label>
                <input
                  type="checkbox"
                  id="size-enable"
                  checked={options.sizeTargetMb != null}
                  onChange={(event) => emit({ sizeTargetMb: event.target.checked ? 15 : null })}
                />
                <span>{t('size.enable')}</span>
              </label>
            </div>
            {options.sizeTargetMb != null && (
              <>
                <div className="inline-field">
                  <label htmlFor="size-mb">{t('size.megabytes')}</label>
                  <input
                    id="size-mb"
                    type="number"
                    min={1}
                    max={100000}
                    step={1}
                    value={options.sizeTargetMb}
                    onChange={(event) =>
                      emit({ sizeTargetMb: Math.max(1, Number(event.target.value) || 1) })
                    }
                  />
                </div>
                <div className="hint">{t('size.hint')}</div>
              </>
            )}
          </div>
        )}

        {!simple && (
          <div className="field">
            <label htmlFor="hardware-select">{t('convert.hardware')}</label>
            <select
              id="hardware-select"
              value={options.hardware}
              onChange={(event) =>
                emit({ hardware: event.target.value === 'cpu' ? 'cpu' : 'auto' })
              }
            >
              <option value="auto">{t('hardwareMode.auto')}</option>
              <option value="cpu">{t('hardwareMode.cpu')}</option>
            </select>
          </div>
        )}

        {!simple && (
          <div className="check-row">
            <label>
              <input
                type="checkbox"
                checked={options.remux}
                onChange={(event) => emit({ remux: event.target.checked })}
              />
              <span>{t('convert.remux')}</span>
            </label>
            <div className="hint">{t('convert.remuxHint')}</div>
          </div>
        )}

        {!simple && options.remux && <div className="hint">{t('convert.remuxTracksHint')}</div>}

        {!simple && <div className="section-label">{t('convert.tracksTitle')}</div>}

        {!simple && current && current.audioEncoder !== null && hasAnyAudio && (
          <div className="field">
            <label htmlFor="audio-tracks-select">{t('convert.audioTracks')}</label>
            <select
              id="audio-tracks-select"
              value={String(options.audioTracks)}
              disabled={options.remux}
              onChange={(event) => {
                const value = event.target.value
                if (value === 'first' || value === 'all') {
                  emit({ audioTracks: value })
                  return
                }
                const index = Number(value)
                if (isTrackIndex(index)) emit({ audioTracks: index })
              }}
            >
              <option value="first">{t('convert.audioFirst')}</option>
              {current.group !== 'audio' && (
                <option value="all" disabled={!allowAllAudio}>
                  {t('convert.audioAll')}
                </option>
              )}
              {audioStreams.map((stream, index) => (
                <option key={`audio-${stream.index}`} value={String(stream.index)}>
                  {describeStream(stream, index)}
                </option>
              ))}
              {audioFallback && (
                <option value={String(options.audioTracks)}>
                  {media ? t('convert.trackUnavailable') : t('convert.trackPerFile')}
                </option>
              )}
            </select>
            {!allowAllAudio && current.group === 'video' && (
              <div className="hint">{t('convert.audioAllHint')}</div>
            )}
            {audioFallback && !media && <div className="hint">{t('convert.trackPerFileHint')}</div>}
          </div>
        )}

        {!simple && hasAnyVideo && current && subtitleMode !== 'none' && (
          <div className="field">
            <label htmlFor="subtitles-select">{t('convert.subtitles')}</label>
            <select
              id="subtitles-select"
              value={String(options.subtitleTracks)}
              disabled={!canSelectSubtitles}
              onChange={(event) => {
                const value = event.target.value
                if (value === 'none' || value === 'all') {
                  emit({ subtitleTracks: value })
                  return
                }
                const index = Number(value)
                if (isTrackIndex(index)) emit({ subtitleTracks: index })
              }}
            >
              <option value="none">{t('convert.subtitlesDrop')}</option>
              <option value="all">{t('convert.subtitlesAll')}</option>
              {subtitleStreams.map((stream, index) => (
                <option
                  key={`subtitle-${stream.index}`}
                  value={String(stream.index)}
                  disabled={subtitleMode === 'text' && !isTextSubtitleCodec(stream.codec)}
                >
                  {describeStream(stream, index)}
                </option>
              ))}
              {subtitleFallback && (
                <option value={String(options.subtitleTracks)}>
                  {media ? t('convert.trackUnavailable') : t('convert.trackPerFile')}
                </option>
              )}
            </select>
            <div className="hint">
              {canSelectSubtitles
                ? subtitleMode === 'copy'
                  ? t('convert.subtitlesCopyHint')
                  : t('convert.subtitlesHint')
                : t('convert.subtitlesBlockedHint')}
            </div>
            {subtitleFallback && !media && (
              <div className="hint">{t('convert.trackPerFileHint')}</div>
            )}
          </div>
        )}

        {!simple && current && current.audioEncoder !== null && hasAnyAudio && (
          <div className="check-row">
            <label>
              <input
                type="checkbox"
                checked={options.normalizeAudio}
                disabled={!canNormalizeAudio}
                onChange={(event) => emit({ normalizeAudio: event.target.checked })}
              />
              <span>{t('convert.normalizeAudio')}</span>
            </label>
            <div className="hint">{t('convert.normalizeAudioHint')}</div>
          </div>
        )}

        {!simple && hasAnyVideo && current?.group === 'video' && current.videoEncoder !== null && (
          <div className="field">
            <label htmlFor="rotate-select">{t('convert.rotate')}</label>
            <select
              id="rotate-select"
              value={String(options.rotate ?? 0)}
              disabled={options.remux}
              onChange={(event) => emit({ rotate: Number(event.target.value) as RotateMode })}
            >
              <option value="0">{t('convert.rotateNone')}</option>
              <option value="90">{t('convert.rotate90')}</option>
              <option value="180">{t('convert.rotate180')}</option>
              <option value="270">{t('convert.rotate270')}</option>
            </select>
            <div className="hint">{t('convert.rotateHint')}</div>
          </div>
        )}

        {!simple && showColorField && (
          <div className="field">
            <label htmlFor="color-mode-select">{t('convert.colorMode')}</label>
            <select
              id="color-mode-select"
              value={options.hdrMode}
              disabled={options.remux}
              onChange={(event) =>
                emit({ hdrMode: (event.target.value === 'sdr' ? 'sdr' : 'auto') as HdrMode })
              }
            >
              <option value="auto">{t('convert.colorAuto')}</option>
              <option value="sdr">{t('convert.colorSdr')}</option>
            </select>
            <div className="hint">
              {options.remux ? t('convert.colorRemuxHint') : t('convert.colorHint')}
            </div>
          </div>
        )}

        {!simple && showColorNotice && (
          <div className="notice info compact">
            <Icon name="info" size={16} />
            <span>{t('convert.colorTargetNotice')}</span>
          </div>
        )}

        {!simple && (
          <div className="form-row">
            <div className="field">
              <label htmlFor="trim-start">{t('convert.trimStart')}</label>
              <input
                id="trim-start"
                type="number"
                min={0}
                step={0.1}
                value={options.trimStartSec ?? ''}
                onChange={(event) => {
                  const value = event.target.value.trim()
                  if (value === '') {
                    emit({ trimStartSec: null })
                    return
                  }
                  const seconds = Number(value)
                  if (Number.isFinite(seconds)) emit({ trimStartSec: Math.max(0, seconds) })
                }}
              />
            </div>
            <div className="field">
              <label htmlFor="trim-end">{t('convert.trimEnd')}</label>
              <input
                id="trim-end"
                type="number"
                min={0}
                step={0.1}
                value={options.trimEndSec ?? ''}
                onChange={(event) => {
                  const value = event.target.value.trim()
                  if (value === '') {
                    emit({ trimEndSec: null })
                    return
                  }
                  const seconds = Number(value)
                  if (Number.isFinite(seconds)) emit({ trimEndSec: Math.max(0, seconds) })
                }}
              />
            </div>
          </div>
        )}
        {!simple && <div className="hint">{t('convert.trimHint')}</div>}
        {!simple && trimInvalid && <div className="field-error">{t('convert.trimInvalid')}</div>}

        {silentVideo && (
          <div className="notice warn compact">
            <Icon name="alert" size={16} />
            <span>{t('convert.silentVideoHint')}</span>
          </div>
        )}
      </div>
    </div>
  )
}
