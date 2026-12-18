import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { Language, ThemePreference } from '../../../shared/types'
import { Icon } from '../icons'
import { BrandMark } from './Brand'

export type Page = 'convert' | 'settings'

interface Props {
  page: Page
  onNavigate: (page: Page) => void
  language: Language
  onChangeLanguage: (language: Language) => void
  theme: ThemePreference
  onChangeTheme: (theme: ThemePreference) => void
}

const THEMES: Array<{ value: ThemePreference; icon: 'monitor' | 'sun' | 'moon'; label: string }> = [
  { value: 'system', icon: 'monitor', label: 'nav.themeSystem' },
  { value: 'light', icon: 'sun', label: 'nav.themeLight' },
  { value: 'dark', icon: 'moon', label: 'nav.themeDark' }
]

export default function Topbar({
  page,
  onNavigate,
  language,
  onChangeLanguage,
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

      <nav className="topnav" aria-label={t('nav.convert')}>
        <button
          type="button"
          className={'topnav-item' + (page === 'convert' ? ' is-active' : '')}
          aria-current={page === 'convert' ? 'page' : undefined}
          data-nav="convert"
          onClick={() => onNavigate('convert')}
        >
          <Icon name="convert" size={17} />
          <span>{t('nav.convert')}</span>
        </button>
        <button
          type="button"
          className={'topnav-item' + (page === 'settings' ? ' is-active' : '')}
          aria-current={page === 'settings' ? 'page' : undefined}
          data-nav="settings"
          onClick={() => onNavigate('settings')}
        >
          <Icon name="settings" size={17} />
          <span>{t('nav.settings')}</span>
        </button>
      </nav>

      <div className="topbar-actions">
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
