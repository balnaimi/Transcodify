import ar from '../renderer/src/locales/ar.json'
import en from '../renderer/src/locales/en.json'
import type { Language } from '../shared/types'

interface FinishedCopy {
  title: string
  body: string
}

interface NotificationCopy {
  finishedTitle: string
  finishedDone: string
  finishedMixed: string
}

function copyFor(language: Language): NotificationCopy {
  const source = language === 'ar' ? ar.notifications : en.notifications
  return source
}

function fill(template: string, values: Record<string, number>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => String(values[key] ?? 0))
}

/** Build the localized copy for the single notification shown when a queue drains. */
export function finishedNotification(
  language: Language,
  done: number,
  failed: number
): FinishedCopy {
  const copy = copyFor(language)
  return {
    title: copy.finishedTitle,
    body:
      failed > 0 ? fill(copy.finishedMixed, { done, failed }) : fill(copy.finishedDone, { done })
  }
}
