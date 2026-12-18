import { useTranslation } from 'react-i18next'
import type { Settings } from '../../../shared/types'
import { Icon } from '../icons'
import { directoryOf } from '../lib'

interface Props {
  settings: Settings
  onChanged: () => Promise<void>
  notify: (message: string) => void
}

/**
 * Where converted files are written: next to the source, always into one folder, or
 * asking for a folder each time the queue is started.
 */
export default function OutputLocationControl({ settings, onChanged, notify }: Props) {
  const { t } = useTranslation()

  const patch = async (next: Partial<Settings>): Promise<void> => {
    await window.api.updateSettings(next)
    await onChanged()
  }

  const chooseFolder = async (): Promise<void> => {
    const directory = await window.api.pickDirectory()
    if (!directory) return
    await patch({ outputMode: 'fixed', outputDir: directory })
    notify(t('settings.saved'))
  }

  return (
    <div className="output-location">
      <div className="segmented">
        <button
          className={'segmented-item' + (settings.outputMode === 'source' ? ' is-active' : '')}
          aria-pressed={settings.outputMode === 'source'}
          onClick={() => void patch({ outputMode: 'source' })}
        >
          <Icon name="film" size={14} />
          {t('output.modeSource')}
        </button>
        <button
          className={'segmented-item' + (settings.outputMode === 'fixed' ? ' is-active' : '')}
          aria-pressed={settings.outputMode === 'fixed'}
          onClick={() => void chooseFolder()}
        >
          <Icon name="folder" size={14} />
          {t('output.modeFixed')}
        </button>
        <button
          className={'segmented-item' + (settings.outputMode === 'ask' ? ' is-active' : '')}
          aria-pressed={settings.outputMode === 'ask'}
          onClick={() => void patch({ outputMode: 'ask' })}
        >
          <Icon name="info" size={14} />
          {t('output.modeAsk')}
        </button>
      </div>

      {settings.outputMode === 'fixed' ? (
        <div className="inline-field output-path">
          <input
            readOnly
            className="mono"
            value={settings.outputDir ?? ''}
            placeholder={t('output.noFolder')}
            title={settings.outputDir ?? ''}
          />
          <button className="btn btn-secondary btn-sm" onClick={() => void chooseFolder()}>
            {t('settings.chooseDir')}
          </button>
        </div>
      ) : (
        <div className="hint">
          {settings.outputMode === 'ask' ? t('output.askHint') : t('output.sourceHint')}
        </div>
      )}

      {settings.outputMode === 'fixed' && settings.outputDir && (
        <div className="hint">
          {t('output.fixedHint')}{' '}
          <span className="output-example">{directoryOf(settings.outputDir)}</span>
        </div>
      )}
    </div>
  )
}
