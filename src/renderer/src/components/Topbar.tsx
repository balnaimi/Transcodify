import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { InterfaceMode, Language, ThemePreference } from '../../../shared/types'
import { Icon, type IconName } from '../icons'
import { BrandMark } from './Brand'

export type Page = 'convert' | 'guide' | 'settings'

interface Props {
  page: Page
  onNavigate: (page: Page) => void
  language: Language
  onChangeLanguage: (language: Language) => void
  interfaceMode: InterfaceMode
  onChangeInterfaceMode: (mode: InterfaceMode) => void
  theme: ThemePreference
  onChangeTheme: (theme: ThemePreference) => void
}

const MODES: Array<{ value: InterfaceMode; label: string }> = [
  { value: 'simple', label: 'nav.simpleMode' },
  { value: 'advanced', label: 'nav.advancedMode' }
]

const THEMES: Array<{ value: ThemePreference; icon: 'monitor' | 'sun' | 'moon'; label: string }> = [
  { value: 'system', icon: 'monitor', label: 'nav.themeSystem' },
  { value: 'light', icon: 'sun', label: 'nav.themeLight' },
  { value: 'dark', icon: 'moon', label: 'nav.themeDark' }
]

const NAV_ITEMS: Array<{ page: Page; icon: IconName; label: string }> = [
  { page: 'convert', icon: 'convert', label: 'nav.convert' },
  { page: 'guide', icon: 'book', label: 'nav.guide' },
  { page: 'settings', icon: 'settings', label: 'nav.settings' }
]

export default function Topbar({
  page,
  onNavigate,
  language,
  onChangeLanguage,
  interfaceMode,
  onChangeInterfaceMode,
  theme,
  onChangeTheme
}: Props): ReactNode {
  const { t } = useTranslation()
  const nextLanguage: Language = language === 'en' ? 'ar' : 'en'

  return (
    <header className="topbar">
      <div className="brand-lockup">
        <BrandMark />
        <div className="brand-copy">
          <span className="brand-name">{t('app.title')}</span>
          <span className="brand-tagline">{t('app.subtitle')}</span>
        </div>
      </div>

      <nav className="topnav" aria-label={t('nav.primary')}>
        {NAV_ITEMS.map((item) => (
          <button
            key={item.page}
            type="button"
            className={'topnav-item' + (page === item.page ? ' is-active' : '')}
            aria-current={page === item.page ? 'page' : undefined}
            data-nav={item.page}
            onClick={() => onNavigate(item.page)}
          >
            <Icon name={item.icon} size={17} />
            <span>{t(item.label)}</span>
          </button>
        ))}
      </nav>

      <div className="topbar-actions">
        <div className="mode-switch" role="group" aria-label={t('nav.interfaceMode')}>
          {MODES.map((item) => (
            <button
              key={item.value}
              type="button"
              className={'mode-switch-item' + (interfaceMode === item.value ? ' is-active' : '')}
              aria-pressed={interfaceMode === item.value}
              data-mode={item.value}
              onClick={() => onChangeInterfaceMode(item.value)}
            >
              {t(item.label)}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="language-button"
          onClick={() => onChangeLanguage(nextLanguage)}
          title={t('nav.language')}
          aria-label={t('nav.language')}
        >
          <Icon name="globe" size={16} />
          <span>{language === 'en' ? t('nav.arabic') : t('nav.english')}</span>
        </button>

        <div className="theme-switch" role="group" aria-label={t('nav.theme')}>
          {THEMES.map((item) => (
            <button
              key={item.value}
              type="button"
              className={'theme-switch-item' + (theme === item.value ? ' is-active' : '')}
              aria-pressed={theme === item.value}
              aria-label={t(item.label)}
              title={t(item.label)}
              onClick={() => onChangeTheme(item.value)}
            >
              <Icon name={item.icon} size={15} />
            </button>
          ))}
        </div>
      </div>
    </header>
  )
}
