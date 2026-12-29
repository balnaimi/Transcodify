import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  AppState,
  CollisionPolicy,
  HardwareMode,
  InterfaceMode,
  Language,
  Settings,
  ThemePreference,
  UpdateInfo
} from '../../../shared/types'
import { Icon, type IconName } from '../icons'
import OutputLocationControl from './OutputLocationControl'
import UpdateCheck from './UpdateCheck'
import Toggle from './Toggle'

interface Props {
  state: AppState
  onChanged: () => Promise<void>
  notify: (message: string) => void
  theme: ThemePreference
  onChangeTheme: (theme: ThemePreference) => void
  onChangeLanguage: (language: Language) => Promise<void> | void
  onCheckUpdates: () => Promise<UpdateInfo>
  mode: InterfaceMode
}

const CONCURRENCY_CHOICES = [1, 2, 3, 4, 6, 8]
const COLLISION_CHOICES: CollisionPolicy[] = ['rename', 'overwrite', 'skip']
const THEME_CHOICES: Array<{ id: ThemePreference; label: string; icon: IconName }> = [
  { id: 'system', label: 'nav.themeSystem', icon: 'monitor' },
  { id: 'light', label: 'nav.themeLight', icon: 'sun' },
  { id: 'dark', label: 'nav.themeDark', icon: 'moon' }
]
const PROJECT = {
  website: 'https://balnaimi.github.io/Transcodify/',
  repository: 'https://github.com/balnaimi/Transcodify',
  releases: 'https://github.com/balnaimi/Transcodify/releases',
  issues: 'https://github.com/balnaimi/Transcodify/issues',
  security: 'https://github.com/balnaimi/Transcodify/security/policy',
  license: 'https://www.gnu.org/licenses/gpl-3.0.html'
}

export default function SettingsPage({
  state,
  onChanged,
  notify,
  theme,
  onChangeTheme,
  onChangeLanguage,
  onCheckUpdates,
  mode
}: Props) {
  const { t } = useTranslation()
  const { settings, engine } = state
  const simple = mode === 'simple'
  const [template, setTemplate] = useState(settings.namingTemplate)
  const [detecting, setDetecting] = useState(false)

  useEffect(() => {
    setTemplate(settings.namingTemplate)
  }, [settings.namingTemplate])

  const patch = async (next: Partial<Settings>, message?: string): Promise<void> => {
    await window.api.updateSettings(next)
    await onChanged()
    if (message) notify(message)
  }

  const redetect = async (): Promise<void> => {
    setDetecting(true)
    try {
      await window.api.redetectEngine()
      await onChanged()
      notify(t('settings.saved'))
    } finally {
      setDetecting(false)
    }
  }

  const chooseEngine = async (): Promise<void> => {
    await window.api.chooseEngine()
    await onChanged()
  }

  const useBundled = async (): Promise<void> => {
    await window.api.useBundledEngine()
    await onChanged()
  }

  const sourceKey =
    engine.source === 'custom'
      ? 'sourceCustom'
      : engine.source === 'bundled'
        ? 'sourceBundled'
        : engine.source === 'system'
          ? 'sourceSystem'
          : 'sourceMissing'

  const working = engine.hardware.accelerators.filter((item) => item.works)
  const broken = engine.hardware.accelerators.filter((item) => !item.works)
  const version = `v${state.version}`

  return (
    <div className="page settings-page">
      <div className="page-head">
        <div className="page-heading">
          <span className="eyebrow">{t('nav.settings')}</span>
          <h1 className="page-title">{t('settings.title')}</h1>
          <p className="page-subtitle">
            {simple ? t('settings.subtitleSimple') : t('settings.subtitle')}
          </p>
        </div>
      </div>

      {simple && (
        <div className="notice info compact">
          <Icon name="info" size={17} />
          <span>{t('settings.simpleNotice')}</span>
        </div>
      )}

      <div className="settings-grid">
        {!simple && (
          <section className="panel settings-card span-2">
            <div className="card-heading">
              <span className="panel-icon">
                <Icon name="cpu" size={18} />
              </span>
              <div className="card-heading-copy">
                <h2 className="panel-title">{t('settings.engineTitle')}</h2>
                <p className="panel-desc">{t('settings.engineDesc')}</p>
              </div>
              <span className={'source-pill' + (engine.available ? ' is-ready' : ' is-missing')}>
                <span className="source-dot" aria-hidden="true" />
                {t(`engine.${sourceKey}`)}
              </span>
            </div>

            {!engine.available && (
              <div className="notice warn">
                <Icon name="alert" size={17} />
                <span>{t('engine.missingHint')}</span>
              </div>
            )}

            <dl className="facts-grid">
              <div className="fact">
                <dt>{t('engine.version')}</dt>
                <dd>{engine.version || '—'}</dd>
              </div>
              <div className="fact">
                <dt>{t('engine.path')}</dt>
                <dd className="mono" title={engine.ffmpegPath || undefined}>
                  {engine.ffmpegPath || '—'}
                </dd>
              </div>
              <div className="fact">
                <dt>{t('engine.videoEncoders')}</dt>
                <dd>{engine.videoEncoders.length}</dd>
              </div>
              <div className="fact">
                <dt>{t('engine.audioEncoders')}</dt>
                <dd>{engine.audioEncoders.length}</dd>
              </div>
              <div className="fact">
                <dt>{t('engine.muxers')}</dt>
                <dd>{engine.muxers.length}</dd>
              </div>
            </dl>

            <div className="section-label">{t('engine.accelerators')}</div>
            {working.length === 0 && broken.length === 0 ? (
              <div className="notice info compact">
                <Icon name="info" size={16} />
                <span>{t('engine.none')}</span>
              </div>
            ) : (
              <div className="chip-row">
                {working.map((item) => (
                  <span key={item.encoder} className="engine-chip is-working" title={item.detail}>
                    <span className="engine-chip-dot" aria-hidden="true" />
                    {item.encoder}
                  </span>
                ))}
                {broken.map((item) => (
                  <span key={item.encoder} className="engine-chip is-broken" title={item.detail}>
                    <span className="engine-chip-dot" aria-hidden="true" />
                    {item.encoder}
                  </span>
                ))}
              </div>
            )}

            <div className="button-row">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void redetect()}
                disabled={detecting}
              >
                <Icon name="refresh" size={16} />
                {detecting ? t('engine.redetecting') : t('engine.redetect')}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void chooseEngine()}
              >
                <Icon name="folder" size={16} />
                {t('engine.chooseBinary')}
              </button>
              {engine.source === 'custom' && (
                <button type="button" className="btn btn-quiet" onClick={() => void useBundled()}>
                  {t('engine.useBundled')}
                </button>
              )}
            </div>
          </section>
        )}

        <section className={'panel settings-card' + (simple ? ' span-2' : '')}>
          <div className="card-heading">
            <span className="panel-icon">
              <Icon name="folder" size={18} />
            </span>
            <div className="card-heading-copy">
              <h2 className="panel-title">
                {simple ? t('settings.outputSimpleTitle') : t('settings.outputTitle')}
              </h2>
              <p className="panel-desc">
                {simple ? t('settings.outputSimpleDesc') : t('settings.outputDesc')}
              </p>
            </div>
          </div>

          <div className="field-block">
            <span className="field-label">{t('output.title')}</span>
            <OutputLocationControl settings={settings} onChanged={onChanged} notify={notify} />
          </div>

          {!simple && (
            <div className="form-row">
              <div className="field">
                <label htmlFor="naming-template">{t('settings.naming')}</label>
                <input
                  id="naming-template"
                  value={template}
                  onChange={(event) => setTemplate(event.target.value)}
                  onBlur={() => void patch({ namingTemplate: template }, t('settings.saved'))}
                />
                <div className="hint">{t('settings.namingHint')}</div>
              </div>

              <div className="field">
                <label htmlFor="collision-select">{t('settings.collision')}</label>
                <select
                  id="collision-select"
                  value={settings.collision}
                  onChange={(event) =>
                    void patch(
                      { collision: event.target.value as CollisionPolicy },
                      t('settings.saved')
                    )
                  }
                >
                  {COLLISION_CHOICES.map((choice) => (
                    <option key={choice} value={choice}>
                      {t(`settings.collision${choice.charAt(0).toUpperCase()}${choice.slice(1)}`)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </section>

        {!simple && (
          <section className="panel settings-card">
            <div className="card-heading">
              <span className="panel-icon">
                <Icon name="gauge" size={18} />
              </span>
              <div className="card-heading-copy">
                <h2 className="panel-title">{t('settings.performanceTitle')}</h2>
                <p className="panel-desc">{t('settings.performanceDesc')}</p>
              </div>
            </div>

            <div className="form-row">
              <div className="field">
                <label htmlFor="concurrency-select">{t('settings.concurrency')}</label>
                <select
                  id="concurrency-select"
                  value={settings.concurrency}
                  onChange={(event) =>
                    void patch({ concurrency: Number(event.target.value) }, t('settings.saved'))
                  }
                >
                  {CONCURRENCY_CHOICES.map((choice) => (
                    <option key={choice} value={choice}>
                      {choice}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="hardware-default">{t('settings.hardwareDefault')}</label>
                <select
                  id="hardware-default"
                  value={settings.hardware}
                  onChange={(event) =>
                    void patch(
                      { hardware: event.target.value as HardwareMode },
                      t('settings.saved')
                    )
                  }
                >
                  <option value="auto">{t('hardwareMode.auto')}</option>
                  <option value="cpu">{t('hardwareMode.cpu')}</option>
                </select>
              </div>
            </div>

            <div className="toggle-list">
              <Toggle
                id="restore-queue"
                checked={settings.restoreQueue}
                onChange={(checked) => void patch({ restoreQueue: checked }, t('settings.saved'))}
                label={t('settings.restoreQueue')}
                hint={t('settings.restoreQueueHint')}
              />
              <Toggle
                id="notify-finish"
                checked={settings.notifyOnFinish}
                onChange={(checked) => void patch({ notifyOnFinish: checked }, t('settings.saved'))}
                label={t('settings.notifyOnFinish')}
                hint={t('settings.notifyOnFinishHint')}
              />
              <Toggle
                id="open-output"
                checked={settings.openOutputWhenDone}
                onChange={(checked) =>
                  void patch({ openOutputWhenDone: checked }, t('settings.saved'))
                }
                label={t('settings.openOutput')}
              />
              <Toggle
                id="delete-source"
                checked={settings.deleteSource}
                onChange={(checked) => void patch({ deleteSource: checked }, t('settings.saved'))}
                label={t('settings.deleteSource')}
              />
            </div>
          </section>
        )}

        <section className="panel settings-card">
          <div className="card-heading">
            <span className="panel-icon">
              <Icon name="sliders" size={18} />
            </span>
            <div className="card-heading-copy">
              <h2 className="panel-title">{t('settings.appearanceTitle')}</h2>
              <p className="panel-desc">{t('settings.appearanceDesc')}</p>
            </div>
          </div>

          <div className="field-block">
            <span className="field-label">{t('settings.language')}</span>
            <div className="choice-row">
              <button
                type="button"
                className={'choice-button' + (settings.language === 'en' ? ' is-active' : '')}
                aria-pressed={settings.language === 'en'}
                onClick={() => void onChangeLanguage('en')}
              >
                <Icon name="globe" size={15} />
                {t('nav.english')}
              </button>
              <button
                type="button"
                className={'choice-button' + (settings.language === 'ar' ? ' is-active' : '')}
                aria-pressed={settings.language === 'ar'}
                onClick={() => void onChangeLanguage('ar')}
              >
                <Icon name="globe" size={15} />
                {t('nav.arabic')}
              </button>
            </div>
          </div>

          <div className="field-block">
            <span className="field-label">{t('settings.theme')}</span>
            <div className="choice-row three">
              {THEME_CHOICES.map((choice) => (
                <button
                  key={choice.id}
                  type="button"
                  className={'choice-button' + (theme === choice.id ? ' is-active' : '')}
                  aria-pressed={theme === choice.id}
                  onClick={() => onChangeTheme(choice.id)}
                >
                  <Icon name={choice.icon} size={15} />
                  {t(choice.label)}
                </button>
              ))}
            </div>
          </div>

          <p className="settings-footnote">{t('settings.languageDesc')}</p>
        </section>

        <section className="panel settings-card">
          <div className="card-heading">
            <span className="panel-icon">
              <Icon name="info" size={18} />
            </span>
            <div className="card-heading-copy">
              <h2 className="panel-title">{t('settings.aboutTitle')}</h2>
              <p className="panel-desc">{t('settings.aboutDescription')}</p>
            </div>
          </div>

          <div className="about-version">
            <span className="version-badge">{version}</span>
            <span>{t('settings.aboutLicense')}</span>
          </div>

          <UpdateCheck onCheck={onCheckUpdates} />

          <div className="link-grid">
            <button
              type="button"
              className="link-button"
              onClick={() => void window.api.openExternal(PROJECT.website)}
            >
              <Icon name="globe" size={15} />
              {t('settings.website')}
              <Icon name="external" size={13} />
            </button>
            <button
              type="button"
              className="link-button"
              onClick={() => void window.api.openExternal(PROJECT.repository)}
            >
              <Icon name="home" size={15} />
              {t('settings.repository')}
              <Icon name="external" size={13} />
            </button>
            <button
              type="button"
              className="link-button"
              onClick={() => void window.api.openExternal(PROJECT.releases)}
            >
              <Icon name="download" size={15} />
              {t('settings.releases')}
              <Icon name="external" size={13} />
            </button>
            <button
              type="button"
              className="link-button"
              onClick={() => void window.api.openExternal(PROJECT.issues)}
            >
              <Icon name="alert" size={15} />
              {t('settings.issues')}
              <Icon name="external" size={13} />
            </button>
            <button
              type="button"
              className="link-button"
              onClick={() => void window.api.openExternal(PROJECT.security)}
            >
              <Icon name="shield" size={15} />
              {t('settings.security')}
              <Icon name="external" size={13} />
            </button>
            <button
              type="button"
              className="link-button"
              onClick={() => void window.api.openExternal(PROJECT.license)}
            >
              <Icon name="lock" size={15} />
              {t('settings.license')}
              <Icon name="external" size={13} />
            </button>
          </div>
        </section>
      </div>
    </div>
  )
}
