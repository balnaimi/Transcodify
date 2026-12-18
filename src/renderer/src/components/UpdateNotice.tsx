import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { UpdateDownloadResult, UpdateInfo, UpdateProgress } from '../../../shared/types'
import { Icon } from '../icons'
import { errorText } from '../lib'

interface Props {
  update: UpdateInfo
  onDismiss: () => void
  notify: (message: string) => void
}

function formatMb(bytes: number): string {
  return `${(bytes / 1048576).toFixed(1)} MB`
}

/**
 * Update banner: the new release is downloaded by the app itself and checked against the
 * published sha256 before the user is told it is ready to install.
 */
export default function UpdateNotice({ update, onDismiss, notify }: Props) {
  const { t } = useTranslation()
  const [progress, setProgress] = useState<UpdateProgress | null>(null)
  const [result, setResult] = useState<UpdateDownloadResult | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => window.api.onUpdateProgress(setProgress), [])

  const download = async (): Promise<void> => {
    setBusy(true)
    setResult(null)
    try {
      const downloaded = await window.api.downloadUpdate(update)
      setResult(downloaded)
      if (downloaded.error) notify(errorText(t, downloaded.error))
      else notify(t(downloaded.verified ? 'update.downloadedVerified' : 'update.downloaded'))
    } catch (error) {
      notify(errorText(t, String(error)))
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  const open = (kind: 'file' | 'folder'): void => {
    if (!result?.path) return
    const target = kind === 'file' ? result.path : result.path.replace(/[/\\][^/\\]*$/, '')
    void window.api.revealJob(target)
  }

  const percent = progress?.percent ?? 0

  return (
    <div className="update-notice">
      <div className="update-notice-head">
        <span className="update-notice-title">
          <Icon name="download" size={14} />
          {t('update.available')}
        </span>
        <button className="icon-btn" onClick={onDismiss} title={t('common.close')}>
          <Icon name="close" size={14} />
        </button>
      </div>
      <div className="update-notice-version">v{update.latestVersion}</div>

      {busy && (
        <div className="update-progress">
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${percent}%` }} />
          </div>
          <span className="update-progress-text">
            {progress?.phase === 'verifying'
              ? t('update.verifying')
              : `${percent.toFixed(0)}%${
                  progress && progress.totalBytes > 0
                    ? ` · ${formatMb(progress.receivedBytes)} / ${formatMb(progress.totalBytes)}`
                    : ''
                }`}
          </span>
          <button
            className="update-notice-source"
            onClick={() => void window.api.cancelUpdateDownload()}
          >
            {t('common.cancel')}
          </button>
        </div>
      )}

      {!busy && result && !result.error && (
        <div className="update-done">
          <span className={result.verified ? 'update-verified' : 'update-unverified'}>
            <Icon name={result.verified ? 'check' : 'alert'} size={13} />
            {t(result.verified ? 'update.verified' : 'update.unverified')}
          </span>
          <span className="update-file" title={result.path}>
            {result.fileName} · {formatMb(result.sizeBytes)}
          </span>
        </div>
      )}

      <div className="update-notice-actions">
        {!busy && !result && (
          <button className="update-notice-download" onClick={() => void download()}>
            <Icon name="download" size={14} />
            {t('update.download')}
          </button>
        )}
        {!busy && result && !result.error && (
          <>
            <button className="update-notice-download" onClick={() => open('folder')}>
              <Icon name="folder" size={14} />
              {t('update.openFolder')}
            </button>
            <button className="update-notice-source" onClick={() => open('file')}>
              {t('update.showFile')}
            </button>
          </>
        )}
        {!busy && result?.error && (
          <button className="update-notice-download" onClick={() => void download()}>
            <Icon name="refresh" size={14} />
            {t('update.retry')}
          </button>
        )}
        {update.sourceUrl && (
          <button
            className="update-notice-source"
            onClick={() => window.api.openExternal(update.sourceUrl)}
          >
            {t('update.source')}
          </button>
        )}
      </div>

      {result && !result.error && <div className="hint">{t('update.installHint')}</div>}
    </div>
  )
}
