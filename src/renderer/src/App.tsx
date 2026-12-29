import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  AppState,
  InterfaceMode,
  JobInfo,
  Language,
  QueueSnapshot,
  ThemePreference,
  UpdateInfo
} from '../../shared/types'
import { setUiLanguage } from './i18n'
import ConvertPage from './components/ConvertPage'
import GuidePage from './components/GuidePage'
import SettingsPage from './components/SettingsPage'
import Topbar, { type Page } from './components/Topbar'
import UpdateNotice from './components/UpdateNotice'
import { BrandMark } from './components/Brand'
import { Icon } from './icons'

export default function App() {
  const { i18n, t } = useTranslation()
  const [state, setState] = useState<AppState | null>(null)
  const [queue, setQueue] = useState<QueueSnapshot>({ started: false, jobs: [] as JobInfo[] })
  const [page, setPage] = useState<Page>('convert')
  const [toast, setToast] = useState<string | null>(null)
  const toastTimer = useRef<number | null>(null)
  const mainRef = useRef<HTMLElement | null>(null)
  const [update, setUpdate] = useState<UpdateInfo | null>(null)
  const [updateDismissed, setUpdateDismissed] = useState(false)
  const [theme, setTheme] = useState<ThemePreference>(() => {
    const saved = localStorage.getItem('theme')
    return saved === 'light' || saved === 'dark' ? saved : 'system'
  })

  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia('(prefers-color-scheme: dark)').matches
  )

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  const dark = theme === 'dark' || (theme === 'system' && systemDark)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    localStorage.setItem('theme', theme)
  }, [dark, theme])

  const applyLanguage = useCallback(
    async (language: Language) => {
      await setUiLanguage(language)
      document.documentElement.lang = language
      document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr'
      document.title = i18n.t('app.title')
    },
    [i18n]
  )

  const refresh = useCallback(async () => {
    const next = await window.api.getState()
    await applyLanguage(next.settings.language)
    setState(next)
  }, [applyLanguage])

  const notify = useCallback((message: string) => {
    setToast(message)
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 2800)
  }, [])

  const checkUpdates = useCallback(async (): Promise<UpdateInfo> => {
    const info = await window.api.checkForUpdates()
    if (info.hasUpdate) {
      setUpdate(info)
      setUpdateDismissed(false)
    }
    return info
  }, [])

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 })
  }, [page])

  useEffect(() => {
    void refresh()
    window.api
      .getQueue()
      .then(setQueue)
      .catch(() => setQueue({ started: false, jobs: [] }))
    const offQueue = window.api.onQueueUpdate(setQueue)
    const offEngine = window.api.onEngineUpdated(() => {
      void refresh()
    })
    void checkUpdates().catch(() => undefined)

    return () => {
      offQueue()
      offEngine()
    }
  }, [refresh, checkUpdates])

  if (!state) {
    return (
      <div className="boot-screen">
        <BrandMark size={54} />
        <div className="boot-name">Transcodify</div>
        <div className="boot-loader" aria-hidden="true" />
        <span className="sr-only">{t('common.loading')}</span>
      </div>
    )
  }

  const changeLanguage = async (language: Language) => {
    if (language === state.settings.language) return
    await window.api.setLanguage(language)
    await refresh()
  }

  const changeInterfaceMode = async (interfaceMode: InterfaceMode) => {
    if (interfaceMode === state.settings.interfaceMode) return
    await window.api.updateSettings({ interfaceMode })
    await refresh()
  }

  return (
    <div className="app-shell">
      <Topbar
        page={page}
        onNavigate={setPage}
        language={state.settings.language}
        onChangeLanguage={changeLanguage}
        interfaceMode={state.settings.interfaceMode}
        onChangeInterfaceMode={changeInterfaceMode}
        theme={theme}
        onChangeTheme={setTheme}
      />
      <main className="app-main" ref={mainRef}>
        {page === 'convert' ? (
          <ConvertPage
            state={state}
            queue={queue}
            notify={notify}
            onRefresh={refresh}
            onOpenSettings={() => setPage('settings')}
            mode={state.settings.interfaceMode}
          />
        ) : page === 'guide' ? (
          <GuidePage onNavigate={setPage} />
        ) : (
          <SettingsPage
            state={state}
            onChanged={refresh}
            notify={notify}
            theme={theme}
            onChangeTheme={setTheme}
            onChangeLanguage={changeLanguage}
            onCheckUpdates={checkUpdates}
            mode={state.settings.interfaceMode}
          />
        )}
      </main>

      {update && !updateDismissed && (
        <div className="update-dock">
          <UpdateNotice
            update={update}
            onDismiss={() => setUpdateDismissed(true)}
            notify={notify}
          />
        </div>
      )}

      {toast && (
        <div className="toast" role="status">
          <Icon name="check" size={16} /> {toast}
        </div>
      )}
    </div>
  )
}
