import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { UpdateInfo } from '../../../shared/types'
import { Icon } from '../icons'

interface Props {
  /** Runs the release check and shows the update dock when a newer release is found. */
  onCheck: () => Promise<UpdateInfo>
}

/** Manual update check for the Settings About card. */
export default function UpdateCheck({ onCheck }: Props) {
  const { t } = useTranslation()
  const [checking, setChecking] = useState(false)
  const [result, setResult] = useState<UpdateInfo | null>(null)
  const [failed, setFailed] = useState(false)

  const check = async (): Promise<void> => {
    setChecking(true)
    setFailed(false)
    try {
      setResult(await onCheck())
    } catch {
      setFailed(true)
      setResult(null)
    } finally {
      setChecking(false)
    }
  }

  const unavailable = failed || result?.error != null
  const hasUpdate = !!result?.hasUpdate && !unavailable
  const upToDate = !!result && !unavailable && !hasUpdate
  const statusTone = unavailable ? 'is-error' : hasUpdate ? 'is-available' : 'is-current'
  const statusIcon = unavailable ? 'alert' : hasUpdate ? 'download' : 'check'

  return (
    <div className="update-check">
      <div className="update-check-row">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => void check()}
          disabled={checking}
        >
          <Icon name="refresh" size={14} />
          {checking ? t('update.checking') : t('update.check')}
        </button>
        {!checking && result && (
          <span className={`update-check-status ${statusTone}`} role="status" aria-live="polite">
            <Icon name={statusIcon} size={13} />
            {unavailable
              ? t('update.checkFailed')
              : hasUpdate
                ? t('update.availableVersion', { version: result.latestVersion })
                : upToDate
                  ? t('update.upToDate')
                  : ''}
          </span>
        )}
      </div>
      <div className="hint">{t('update.autoHint')}</div>
    </div>
  )
}
