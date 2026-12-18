import { useTranslation } from 'react-i18next'
import type {
  AspectMode,
  ConvertOptions,
  JobKind,
  OutputTarget,
  QualityPreset,
  ResolutionPreset
} from '../../../shared/types'
import { selectionAllowsTargetChange, targetsForKinds } from '../../../shared/media'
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

export default function JobOptionsPanel({
  targets,
  options,
  kinds,
  scope,
  count,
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

  const emit = (patch: Partial<ConvertOptions>): void => {
    const next = { ...options, ...patch }
    onChange({ ...patch, presetId: matchPreset(next) })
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
    <div className="panel options-panel">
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
              if (preset) onChange(applyPreset(options, preset))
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

        {!audioOnly && (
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

        {sizeCapable && (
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

        <div className="field">
          <label htmlFor="hardware-select">{t('convert.hardware')}</label>
          <select
            id="hardware-select"
            value={options.hardware}
            onChange={(event) =>
              onChange({ hardware: event.target.value === 'cpu' ? 'cpu' : 'auto' })
            }
          >
            <option value="auto">{t('hardwareMode.auto')}</option>
            <option value="cpu">{t('hardwareMode.cpu')}</option>
          </select>
        </div>

        <div className="check-row">
          <label>
            <input
              type="checkbox"
              checked={options.remux}
              onChange={(event) => onChange({ remux: event.target.checked })}
            />
            <span>{t('convert.remux')}</span>
          </label>
          <div className="hint">{t('convert.remuxHint')}</div>
        </div>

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
