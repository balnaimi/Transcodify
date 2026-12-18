import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import type { Language } from '../../shared/types'
import en from './locales/en.json'

// English is the default interface and is always available. The Arabic locale is
// loaded on demand so the translation stays a standalone resource rather than
// becoming part of the application logic.
void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en }
  },
  lng: 'en',
  fallbackLng: 'en',
  supportedLngs: ['en', 'ar'],
  interpolation: { escapeValue: false },
  returnNull: false
})

export async function setUiLanguage(language: Language): Promise<void> {
  if (language === 'ar' && !i18n.hasResourceBundle('ar', 'translation')) {
    const module = await import('./locales/ar.json')
    i18n.addResourceBundle('ar', 'translation', module.default, true, true)
  }
  if (i18n.language !== language) {
    await i18n.changeLanguage(language)
  }
}

export default i18n
