// Transcodify site behaviour: English is the default interface, Arabic is loaded
// from a separate locale resource only when the visitor asks for it.
const STORAGE_KEY = 'transcodify-site-language'
const SUPPORTED = ['en', 'ar']
const REPOSITORY = 'balnaimi/Transcodify'

const cache = new Map()
let currentLanguage = readInitialLanguage()
let languageRequest = 0

function readInitialLanguage() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY)
    if (SUPPORTED.includes(saved)) return saved
  } catch {
    // Storage can be disabled; English remains the safe default.
  }
  return 'en'
}

function lookup(dictionary, key) {
  return key.split('.').reduce((value, part) => {
    if (value && typeof value === 'object' && part in value) return value[part]
    return undefined
  }, dictionary)
}

async function loadLocale(language) {
  if (cache.has(language)) return cache.get(language)
  const response = await fetch(`locales/${language}.json`)
  if (!response.ok) throw new Error(`Locale ${language} returned ${response.status}`)
  const dictionary = await response.json()
  cache.set(language, dictionary)
  return dictionary
}

function applyTranslations(dictionary) {
  document.querySelectorAll('[data-i18n]').forEach((element) => {
    const value = lookup(dictionary, element.dataset.i18n)
    if (typeof value === 'string') element.textContent = value
  })
  document.querySelectorAll('[data-i18n-aria-label]').forEach((element) => {
    const value = lookup(dictionary, element.dataset.i18nAriaLabel)
    if (typeof value === 'string') element.setAttribute('aria-label', value)
  })
  document.querySelectorAll('[data-i18n-alt]').forEach((element) => {
    const value = lookup(dictionary, element.dataset.i18nAlt)
    if (typeof value === 'string') element.setAttribute('alt', value)
  })

  if (typeof dictionary.meta?.title === 'string') document.title = dictionary.meta.title
  const description = document.querySelector('meta[name="description"]')
  if (description && typeof dictionary.meta?.description === 'string') {
    description.setAttribute('content', dictionary.meta.description)
  }
  const label = document.getElementById('language-label')
  if (label && typeof dictionary.languageName === 'string') {
    label.textContent = dictionary.languageName
  }
}

async function setLanguage(language) {
  if (!SUPPORTED.includes(language)) return
  currentLanguage = language
  const request = ++languageRequest
  document.documentElement.lang = language
  document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr'

  try {
    const dictionary = await loadLocale(language)
    if (request !== languageRequest) return
    applyTranslations(dictionary)
    try {
      window.localStorage.setItem(STORAGE_KEY, language)
    } catch {
      // A blocked storage write only affects the remembered preference.
    }
  } catch (error) {
    console.error('Transcodify: could not load the interface language', error)
  }
}

function githubHref(value) {
  try {
    const url = new URL(value)
    const allowed =
      url.protocol === 'https:' &&
      (url.hostname === 'github.com' ||
        url.hostname.endsWith('.github.com') ||
        url.hostname === 'objects.githubusercontent.com')
    return allowed ? url.toString() : null
  } catch {
    return null
  }
}

async function hydrateLatestRelease() {
  try {
    const response = await fetch(`https://api.github.com/repos/${REPOSITORY}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' }
    })
    if (!response.ok) return
    const release = await response.json()
    if (!release || release.draft || release.prerelease) return

    const assets = Array.isArray(release.assets) ? release.assets : []
    const assetsWithLinks = assets.filter((asset) => typeof asset.browser_download_url === 'string')
    const appImage = assetsWithLinks.find((asset) => /\.AppImage$/i.test(asset.name ?? ''))
    const downloadUrl =
      githubHref(appImage?.browser_download_url ?? '') ?? githubHref(release.html_url ?? '')
    if (downloadUrl) {
      document.querySelectorAll('[data-download]').forEach((link) => {
        link.href = downloadUrl
      })
    }

    const version = document.getElementById('latest-version')
    if (version && typeof release.tag_name === 'string') {
      version.textContent = release.tag_name.startsWith('v')
        ? release.tag_name
        : `v${release.tag_name}`
    }
    const file = document.getElementById('latest-file')
    if (file) file.textContent = appImage?.name ?? 'Transcodify AppImage'
  } catch {
    // The release page link rendered in HTML is the fallback when the API is unreachable.
  }
}

const languageToggle = document.getElementById('language-toggle')
if (languageToggle) {
  languageToggle.addEventListener('click', () => {
    void setLanguage(currentLanguage === 'en' ? 'ar' : 'en')
  })
}

void setLanguage(currentLanguage)
void hydrateLatestRelease()
