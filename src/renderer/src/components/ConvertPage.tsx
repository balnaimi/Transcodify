import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type DragEvent,
  type KeyboardEvent
} from 'react'
import { useTranslation } from 'react-i18next'
import type {
  AddJobsItem,
  AppState,
  ConvertOptions,
  InterfaceMode,
  JobEstimate,
  JobInfo,
  JobKind,
  JobStatus,
  QueueSnapshot
} from '../../../shared/types'
import { adaptOptions, defaultTargetId, hasVideoStream, jobKind } from '../../../shared/media'
import { isHdrVideo, videoBitDepth } from '../../../shared/color'
import { Icon } from '../icons'
import {
  directoryOf,
  errorText,
  formatBytes,
  formatDuration,
  formatFps,
  formatJobReport,
  formatSpeed,
  getErrorMessage,
  resolutionKey
} from '../lib'
import JobOptionsPanel, { type OptionsScope } from './JobOptionsPanel'
import PlayerModal from './PlayerModal'

interface Props {
  state: AppState
  queue: QueueSnapshot
  notify: (message: string) => void
  onRefresh: () => Promise<void>
  onOpenSettings: () => void
  mode: InterfaceMode
}

type QueueFilter = 'all' | QueueFilterStatus
type QueueFilterStatus = Extract<JobStatus, 'queued' | 'running' | 'done' | 'failed'>

const KIND_KEY: Record<JobKind, string> = {
  video: 'kindVideo',
  'video-only': 'kindVideoOnly',
  audio: 'kindAudio',
  unknown: 'kindUnknown'
}

const FILTERS: Array<{ id: QueueFilter; label: string }> = [
  { id: 'all', label: 'common.all' },
  { id: 'queued', label: 'status.queued' },
  { id: 'running', label: 'status.running' },
  { id: 'done', label: 'status.done' },
  { id: 'failed', label: 'status.failed' }
]

export default function ConvertPage({
  state,
  queue,
  notify,
  onRefresh,
  onOpenSettings,
  mode
}: Props) {
  const { t } = useTranslation()
  const engine = state.engine
  const jobs = queue.jobs
  const simple = mode === 'simple'

  const targets = useMemo(() => state.targets.filter((item) => item.available), [state.targets])

  const [defaults, setDefaults] = useState<ConvertOptions>(() => ({
    targetId: defaultTargetId(targets, 'video'),
    quality: 'balanced',
    resolution: 'source',
    hardware: state.settings.hardware,
    remux: false,
    sizeTargetMb: null,
    aspect: 'source',
    presetId: null,
    audioTracks: 'first',
    subtitleTracks: 'all',
    trimStartSec: null,
    trimEndSec: null,
    normalizeAudio: false,
    rotate: 0,
    hdrMode: 'auto'
  }))
  const [selected, setSelected] = useState<string[]>([])
  const [filter, setFilter] = useState<QueueFilter>('all')
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)
  const [detailsJobId, setDetailsJobId] = useState<string | null>(null)
  const [playerJobId, setPlayerJobId] = useState<string | null>(null)
  const [askOpen, setAskOpen] = useState(false)
  const [askDir, setAskDir] = useState<string | null>(null)
  const [rememberDir, setRememberDir] = useState(false)
  const [estimates, setEstimates] = useState<
    Record<string, { signature: string; result: JobEstimate }>
  >({})
  const [estimating, setEstimating] = useState<Set<string>>(new Set())

  useEffect(() => {
    if (simple) setSelected([])
  }, [simple])

  const detailsJob = detailsJobId ? (jobs.find((job) => job.id === detailsJobId) ?? null) : null
  const playerJob = playerJobId ? (jobs.find((job) => job.id === playerJobId) ?? null) : null

  const queued = jobs.filter((job) => job.status === 'queued')
  const active = jobs.filter((job) => job.status === 'running' || job.status === 'paused')
  const done = jobs.filter((job) => job.status === 'done')
  const failed = jobs.filter((job) => job.status === 'failed')
  const finished = jobs.filter(
    (job) => job.status !== 'queued' && job.status !== 'running' && job.status !== 'paused'
  )

  const counts: Record<QueueFilter, number> = {
    all: jobs.length,
    queued: queued.length,
    running: active.length,
    done: done.length,
    failed: failed.length
  }

  const visibleJobs =
    filter === 'all'
      ? jobs
      : filter === 'running'
        ? active
        : jobs.filter((job) => job.status === filter)

  const editableSelected = useMemo(
    () => jobs.filter((job) => selected.includes(job.id) && job.status === 'queued'),
    [jobs, selected]
  )
  const editableJobs = editableSelected.length > 0 ? editableSelected : queued
  const optionsScope: OptionsScope =
    editableSelected.length > 0 ? 'selection' : editableJobs.length > 0 ? 'queue' : 'defaults'
  const optionsKinds = Array.from(new Set(editableJobs.map((job) => job.kind)))
  const panelOptions = editableJobs.length > 0 ? editableJobs[0].options : defaults
  const allQueuedSelected = queued.length > 0 && queued.every((job) => selected.includes(job.id))

  const outputSummary =
    state.settings.outputMode === 'fixed' && state.settings.outputDir
      ? `${t('output.fixedShort')}: ${state.settings.outputDir}`
      : t(`output.mode${state.settings.outputMode === 'ask' ? 'Ask' : 'Source'}`)

  const estimateQueuedJob = useCallback(
    async (job: JobInfo) => {
      const signature = JSON.stringify(job.options)
      setEstimating((current) => new Set(current).add(job.id))
      try {
        const result = await window.api.estimateJob(job.id)
        if (result.error || result.sizeBytes == null || result.seconds == null) {
          setEstimates((current) => {
            if (!(job.id in current)) return current
            const next = { ...current }
            delete next[job.id]
            return next
          })
          notify(t('estimate.failed'))
          return
        }
        setEstimates((current) => ({ ...current, [job.id]: { signature, result } }))
      } catch {
        notify(t('estimate.failed'))
      } finally {
        setEstimating((current) => {
          const next = new Set(current)
          next.delete(job.id)
          return next
        })
      }
    },
    [notify, t]
  )

  const changeOptions = useCallback(
    (patch: Partial<ConvertOptions>) => {
      setDefaults((current) => ({ ...current, ...patch }))
      if (editableJobs.length > 0) {
        void window.api.setJobOptions(
          editableJobs.map((job) => job.id),
          patch
        )
      }
    },
    [editableJobs]
  )

  const addFiles = useCallback(
    async (paths: string[]) => {
      if (paths.length === 0) return
      if (!engine.available) {
        notify(t('engine.missing'))
        return
      }
      setBusy(true)
      try {
        const inspected = await window.api.inspectMedia(paths)
        const items: AddJobsItem[] = []
        let unreadable = 0
        for (const entry of inspected) {
          if (!entry.media) {
            unreadable += 1
            continue
          }
          items.push({
            path: entry.path,
            options: adaptOptions(defaults, jobKind(entry.media), targets)
          })
        }

        const added = items.length > 0 ? await window.api.addJobs({ items }) : null
        const addedCount = added?.jobs.length ?? 0
        const failedCount = (added?.failed.length ?? 0) + unreadable

        if (addedCount === 0) {
          notify(t('convert.addFailed', { count: failedCount || paths.length }))
        } else if (failedCount > 0) {
          notify(t('convert.addPartial', { added: addedCount, failed: failedCount }))
        } else {
          notify(t('convert.added', { count: addedCount }))
        }
        await onRefresh()
      } catch (err) {
        notify(errorText(t, getErrorMessage(err)))
      } finally {
        setBusy(false)
      }
    },
    [defaults, engine.available, notify, onRefresh, t, targets]
  )

  const browse = useCallback(async () => {
    const files = await window.api.pickFiles()
    await addFiles(files)
  }, [addFiles])

  const onDrop = useCallback(
    async (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault()
      setDragging(false)
      const paths = Array.from(event.dataTransfer.files)
        .map((file) => window.api.pathForFile(file))
        .filter((path) => path.length > 0)
      await addFiles(paths)
    },
    [addFiles]
  )

  const onDropKey = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        void browse()
      }
    },
    [browse]
  )

  const startConversion = useCallback(async () => {
    if (state.settings.outputMode === 'ask') {
      const first = queued[0]
      setAskDir(state.settings.outputDir ?? (first ? directoryOf(first.inputPath) : null))
      setRememberDir(false)
      setAskOpen(true)
      return
    }
    await window.api.startQueue()
  }, [queued, state.settings.outputDir, state.settings.outputMode])

  const confirmStart = useCallback(async () => {
    if (!askDir) {
      notify(t('output.needFolder'))
      return
    }
    if (rememberDir) {
      await window.api.updateSettings({ outputMode: 'fixed', outputDir: askDir })
    }
    await window.api.startQueue(askDir)
    setAskOpen(false)
    if (rememberDir) await onRefresh()
  }, [askDir, notify, onRefresh, rememberDir, t])

  const pickAskDir = useCallback(async () => {
    const directory = await window.api.pickDirectory()
    if (directory) setAskDir(directory)
  }, [])

  const toggleSelect = useCallback((id: string) => {
    setSelected((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    )
  }, [])

  const copyText = useCallback(
    async (text: string, message: string) => {
      await window.api.writeClipboard(text)
      notify(message)
    },
    [notify]
  )

  return (
    <>
      <div className="page convert-page">
        <div className="page-head">
          <div className="page-heading">
            <span className="eyebrow">{t('convert.eyebrow')}</span>
            <h1 className="page-title">{t('convert.title')}</h1>
            <p className="page-subtitle">
              {simple ? t('convert.subtitleSimple') : t('convert.subtitle')}
            </p>
          </div>
          <div className="head-actions">
            {!simple && (
              <>
                <button
                  type="button"
                  className="btn btn-quiet"
                  onClick={() => void window.api.clearFinished()}
                  disabled={finished.length === 0}
                >
                  <Icon name="trash" size={16} />
                  {t('convert.clearFinished')}
                </button>
                <button
                  type="button"
                  className="btn btn-quiet"
                  onClick={() => void window.api.cancelAll()}
                  disabled={queued.length + active.length === 0}
                >
                  <Icon name="close" size={16} />
                  {t('convert.cancelAll')}
                </button>
              </>
            )}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void browse()}
              disabled={busy || !engine.available}
            >
              <Icon name="plus" size={16} />
              {t('convert.addFiles')}
            </button>
            {queue.started ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void window.api.pauseQueue()}
                disabled={queued.length === 0}
              >
                <Icon name="pause" size={16} />
                {t('convert.pause')}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void startConversion()}
                disabled={queued.length === 0}
              >
                <Icon name="play" size={16} />
                {t('convert.start')}
              </button>
            )}
          </div>
        </div>

        {!engine.available && (
          <div className="notice warn">
            <Icon name="alert" size={17} />
            <div>
              <strong>{t('engine.missing')}</strong>
              <div>{t('engine.missingHint')}</div>
            </div>
          </div>
        )}

        {!queue.started && queued.length > 0 && (
          <div className="notice info">
            <Icon name="info" size={17} />
            <span>{t('convert.waitingHint', { count: queued.length })}</span>
          </div>
        )}

        <div className="convert-layout">
          <section className="workspace">
            <div
              className={'dropzone' + (dragging ? ' is-over' : '') + (busy ? ' is-busy' : '')}
              role="button"
              tabIndex={0}
              onClick={() => void browse()}
              onKeyDown={onDropKey}
              onDragOver={(event) => {
                event.preventDefault()
                setDragging(true)
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => void onDrop(event)}
            >
              <div className="dropzone-art" aria-hidden="true">
                <span />
                <span />
                <span />
                <span />
                <span />
                <span />
              </div>
              <div className="dropzone-copy">
                <span className="eyebrow on-dark">{t('convert.dropBadge')}</span>
                <div className="dropzone-title">{t('convert.dropTitle')}</div>
                <div className="dropzone-hint">{t('convert.dropHint')}</div>
              </div>
              <div className="dropzone-action">
                <span className="dropzone-action-icon">
                  <Icon name="plus" size={18} />
                </span>
                {t('convert.browse')}
              </div>
            </div>

            <div className="panel queue-panel">
              <div className="queue-head">
                <div className="queue-heading">
                  <h2 className="section-title">{t('convert.queue')}</h2>
                  <span className="queue-count">
                    {t('convert.queueCount', { count: jobs.length })}
                  </span>
                </div>
                <div className="filter-tabs" aria-label={t('convert.queue')}>
                  {FILTERS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={'filter-tab' + (filter === item.id ? ' is-active' : '')}
                      aria-pressed={filter === item.id}
                      onClick={() => setFilter(item.id)}
                    >
                      <span>{t(item.label)}</span>
                      <span className="filter-count">{counts[item.id]}</span>
                    </button>
                  ))}
                </div>
              </div>

              {!simple && (queued.length > 0 || selected.length > 0) && (
                <div className="queue-toolbar">
                  {queued.length > 0 && (
                    <button
                      type="button"
                      className="text-action"
                      onClick={() =>
                        setSelected(allQueuedSelected ? [] : queued.map((job) => job.id))
                      }
                    >
                      <Icon name="check" size={14} />
                      {allQueuedSelected ? t('convert.clearSelection') : t('convert.selectAll')}
                    </button>
                  )}
                  {selected.length > 0 && (
                    <span className="selection-note">
                      {t('convert.selectedCount', { count: selected.length })}
                    </span>
                  )}
                </div>
              )}

              {jobs.length === 0 ? (
                <div className="queue-empty">
                  <span className="queue-empty-icon">
                    <Icon name="convert" size={26} />
                  </span>
                  <div className="queue-empty-title">{t('convert.empty')}</div>
                  <div className="queue-empty-copy">{t('convert.emptyHint')}</div>
                </div>
              ) : visibleJobs.length === 0 ? (
                <div className="queue-empty compact">
                  <div className="queue-empty-copy">{t('convert.filterEmpty')}</div>
                </div>
              ) : (
                <div className="job-list">
                  {visibleJobs.map((job) => {
                    const target = state.targets.find((item) => item.id === job.options.targetId)
                    const isSelected = selected.includes(job.id)
                    const selectable = job.status === 'queued'
                    const targetLabel = target ? target.label : job.options.targetId
                    const hasResolution = hasVideoStream(job.kind)
                    const colorBadge = (() => {
                      const video = job.media?.video
                      if (!video) return null
                      if (isHdrVideo(video)) {
                        return video.colorTransfer === 'arib-std-b67'
                          ? t('convert.badgeHlg')
                          : t('convert.badgeHdr10')
                      }
                      return videoBitDepth(video) > 8 ? t('convert.badgeTenBit') : null
                    })()
                    const storedEstimate = estimates[job.id]
                    const currentEstimate =
                      storedEstimate?.signature === JSON.stringify(job.options)
                        ? storedEstimate.result
                        : null
                    const isEstimating = estimating.has(job.id)

                    return (
                      <article
                        key={job.id}
                        className={
                          'job-card' +
                          (simple ? ' is-simple' : '') +
                          (isSelected ? ' is-selected' : '') +
                          (job.status === 'running' || job.status === 'paused' ? ' is-running' : '')
                        }
                      >
                        {!simple && (
                          <label className={'job-check' + (selectable ? '' : ' is-disabled')}>
                            <input
                              type="checkbox"
                              checked={isSelected}
                              disabled={!selectable}
                              onChange={() => toggleSelect(job.id)}
                              aria-label={job.inputName}
                            />
                            <span className="job-check-mark" aria-hidden="true" />
                          </label>
                        )}

                        <div className="job-content">
                          <div className="job-heading">
                            <span
                              className={
                                'job-file-icon ' +
                                (hasVideoStream(job.kind) ? 'is-video' : 'is-audio')
                              }
                            >
                              <Icon name={hasVideoStream(job.kind) ? 'film' : 'music'} size={17} />
                            </span>
                            <div className="job-identity">
                              <div className="job-name" title={job.inputName}>
                                {job.inputName}
                              </div>
                              <div className="job-facts">
                                <span className={'kind-pill kind-' + job.kind}>
                                  {t(`convert.${KIND_KEY[job.kind]}`)}
                                </span>
                                <span>{formatBytes(job.inputSizeBytes)}</span>
                                {job.media && <span>{formatDuration(job.media.durationSec)}</span>}
                                {!simple && job.media?.video?.codec && (
                                  <span>{job.media.video.codec}</span>
                                )}
                                {!simple && job.media?.audio?.codec && (
                                  <span>{job.media.audio.codec}</span>
                                )}
                                {!simple && colorBadge && (
                                  <span className="kind-pill">{colorBadge}</span>
                                )}
                              </div>
                            </div>
                            <span className={'status-badge status-' + job.status}>
                              <span className="status-dot" aria-hidden="true" />
                              {t(`status.${job.status}`)}
                            </span>
                          </div>

                          <div className="job-plan">
                            <div className="job-output">
                              <Icon name="convert" size={13} />
                              <span title={job.outputName}>{job.outputName}</span>
                            </div>
                            <div className="job-plan-meta">
                              <span>{targetLabel}</span>
                              <span>{t(`quality.${job.options.quality}`)}</span>
                              {!simple && hasResolution && (
                                <span>
                                  {t(`resolution.${resolutionKey(job.options.resolution)}`)}
                                </span>
                              )}
                              {!simple && job.options.remux && (
                                <span
                                  className={
                                    'mini-badge ' + (job.remuxPossible ? 'is-good' : 'is-warn')
                                  }
                                >
                                  {job.remuxPossible
                                    ? t('convert.remuxPossible')
                                    : t('convert.remuxImpossible')}
                                </span>
                              )}
                              {!simple && job.status === 'queued' && (
                                <button
                                  type="button"
                                  className="estimate-action"
                                  title={
                                    isEstimating ? t('estimate.working') : t('estimate.action')
                                  }
                                  aria-label={t('estimate.action')}
                                  data-action="estimate"
                                  disabled={isEstimating}
                                  onClick={() => void estimateQueuedJob(job)}
                                >
                                  <Icon name="gauge" size={12} />
                                  {isEstimating ? t('estimate.working') : t('estimate.short')}
                                </button>
                              )}
                            </div>
                          </div>

                          {!simple &&
                            currentEstimate &&
                            currentEstimate.seconds !== null &&
                            currentEstimate.sizeBytes !== null &&
                            job.status === 'queued' && (
                              <div
                                className="job-estimate"
                                title={t('estimate.sampleHint', {
                                  seconds: Number(currentEstimate.sampleSeconds.toFixed(1))
                                })}
                              >
                                <Icon name="gauge" size={13} />
                                <span>
                                  {t('estimate.result', {
                                    size: formatBytes(currentEstimate.sizeBytes),
                                    time: formatDuration(
                                      Math.max(1, Math.round(currentEstimate.seconds))
                                    )
                                  })}
                                </span>
                              </div>
                            )}

                          <div className="job-progress-row">
                            <div className="progress">
                              <div
                                className="progress-bar"
                                style={{ width: `${Math.round(job.progress.percent)}%` }}
                              />
                            </div>
                            <div className="progress-meta">
                              <strong>{Math.round(job.progress.percent)}%</strong>
                              {job.status === 'running' && (
                                <>
                                  {!simple && <span>{formatSpeed(job.progress.speed)}</span>}
                                  {!simple && job.progress.fps ? (
                                    <span>{formatFps(job.progress.fps)}</span>
                                  ) : null}
                                  {job.progress.etaSec !== null && (
                                    <span>
                                      {t('convert.eta')} {formatDuration(job.progress.etaSec)}
                                    </span>
                                  )}
                                </>
                              )}
                            </div>
                          </div>

                          {job.status === 'failed' && job.error && (
                            <button
                              type="button"
                              className="job-error"
                              title={t('convert.openDetails')}
                              onClick={() => setDetailsJobId(job.id)}
                            >
                              <Icon name="alert" size={14} />
                              {errorText(t, job.error)}
                            </button>
                          )}
                        </div>

                        <div className="job-actions">
                          {!simple && (
                            <button
                              type="button"
                              className="action-button"
                              title={t('player.open')}
                              aria-label={t('player.open')}
                              data-action="preview"
                              onClick={() => setPlayerJobId(job.id)}
                            >
                              <Icon name="play" size={15} />
                            </button>
                          )}
                          {job.status === 'running' && (
                            <button
                              type="button"
                              className="action-button"
                              title={t('convert.pauseJob')}
                              aria-label={t('convert.pauseJob')}
                              data-action="pause"
                              onClick={() => void window.api.pauseJob(job.id)}
                            >
                              <Icon name="pause" size={15} />
                            </button>
                          )}
                          {job.status === 'paused' && (
                            <button
                              type="button"
                              className="action-button"
                              title={t('convert.resumeJob')}
                              aria-label={t('convert.resumeJob')}
                              data-action="resume"
                              onClick={() => void window.api.resumeJob(job.id)}
                            >
                              <Icon name="play" size={15} />
                            </button>
                          )}
                          {(job.status === 'running' ||
                            job.status === 'paused' ||
                            job.status === 'queued') && (
                            <button
                              type="button"
                              className="action-button"
                              title={t('common.cancel')}
                              aria-label={t('common.cancel')}
                              data-action="cancel"
                              onClick={() => void window.api.cancelJob(job.id)}
                            >
                              <Icon name="close" size={15} />
                            </button>
                          )}
                          {(job.status === 'failed' || job.status === 'canceled') && (
                            <button
                              type="button"
                              className="action-button"
                              title={t('common.retry')}
                              aria-label={t('common.retry')}
                              data-action="retry"
                              onClick={() => void window.api.retryJob(job.id)}
                            >
                              <Icon name="refresh" size={15} />
                            </button>
                          )}
                          {job.status === 'done' && (
                            <button
                              type="button"
                              className="action-button"
                              title={t('common.reveal')}
                              aria-label={t('common.reveal')}
                              data-action="reveal"
                              onClick={() => void window.api.revealJob(job.outputPath)}
                            >
                              <Icon name="folder" size={15} />
                            </button>
                          )}
                          {!simple && (job.command || job.log || job.error) && (
                            <button
                              type="button"
                              className="action-button"
                              title={t('convert.openDetails')}
                              aria-label={t('convert.openDetails')}
                              data-action="details"
                              onClick={() => setDetailsJobId(job.id)}
                            >
                              <Icon name="eye" size={15} />
                            </button>
                          )}
                          <button
                            type="button"
                            className="action-button is-danger"
                            title={t('common.remove')}
                            aria-label={t('common.remove')}
                            data-action="remove"
                            onClick={() => void window.api.removeJob(job.id)}
                          >
                            <Icon name="trash" size={15} />
                          </button>
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}
            </div>
          </section>

          <aside className="inspector">
            <div className="output-target">
              <span className="output-target-icon">
                <Icon name="folder" size={16} />
              </span>
              <div className="output-target-copy">
                <span className="output-target-label">{t('output.title')}</span>
                <span className="output-target-value" title={outputSummary}>
                  {outputSummary}
                </span>
              </div>
              <button type="button" className="text-action" onClick={onOpenSettings}>
                {t('common.change')}
              </button>
            </div>

            <JobOptionsPanel
              targets={targets}
              options={panelOptions}
              kinds={optionsKinds}
              scope={optionsScope}
              count={editableJobs.length}
              media={editableJobs.length === 1 ? editableJobs[0].media : null}
              simple={simple}
              onChange={changeOptions}
              onClearSelection={() => setSelected([])}
            />
          </aside>
        </div>
      </div>

      {askOpen && (
        <div className="modal-backdrop" onClick={() => setAskOpen(false)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <div>
                <span className="eyebrow">{t('output.title')}</span>
                <div className="modal-title">{t('output.askTitle')}</div>
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label={t('common.close')}
                onClick={() => setAskOpen(false)}
              >
                <Icon name="close" size={17} />
              </button>
            </div>
            <div className="modal-body">
              <div className="field">
                <label>{t('settings.outputDir')}</label>
                <div className="inline-field">
                  <input
                    readOnly
                    className="mono"
                    value={askDir ?? ''}
                    placeholder={t('output.noFolder')}
                    title={askDir ?? ''}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => void pickAskDir()}
                  >
                    <Icon name="folder" size={16} />
                    {t('settings.chooseDir')}
                  </button>
                </div>
              </div>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={rememberDir}
                  onChange={(event) => setRememberDir(event.target.checked)}
                />
                <span>{t('output.askRemember')}</span>
              </label>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-quiet" onClick={() => setAskOpen(false)}>
                {t('common.cancel')}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!askDir}
                onClick={() => void confirmStart()}
              >
                <Icon name="play" size={16} />
                {t('convert.start')}
              </button>
            </div>
          </div>
        </div>
      )}

      {playerJob && (
        <PlayerModal job={playerJob} notify={notify} onClose={() => setPlayerJobId(null)} />
      )}

      {detailsJob && (
        <div className="modal-backdrop" onClick={() => setDetailsJobId(null)}>
          <div className="modal wide" onClick={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <div>
                <span className="eyebrow">{detailsJob.inputName}</span>
                <div className="modal-title">{t('convert.detailsTitle')}</div>
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label={t('common.close')}
                onClick={() => setDetailsJobId(null)}
              >
                <Icon name="close" size={17} />
              </button>
            </div>
            <div className="modal-body">
              <div className="detail-grid">
                <div className="detail-item">
                  <div className="label">{t('convert.colFile')}</div>
                  <div className="value selectable">{detailsJob.inputPath}</div>
                </div>
                <div className="detail-item">
                  <div className="label">{t('convert.colTarget')}</div>
                  <div className="value selectable">{detailsJob.outputPath}</div>
                </div>
              </div>

              {detailsJob.error && (
                <div className="notice error">
                  <Icon name="alert" size={17} />
                  <span className="selectable">{errorText(t, detailsJob.error)}</span>
                </div>
              )}

              <div className="section-label">{t('convert.command')}</div>
              <pre className="command-block selectable">
                {detailsJob.command || t('convert.noCommand')}
              </pre>

              <div className="section-label">{t('convert.log')}</div>
              <pre className="command-block log selectable">
                {detailsJob.log || t('convert.noLog')}
              </pre>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-quiet" onClick={() => setDetailsJobId(null)}>
                {t('common.close')}
              </button>
              <div className="modal-footer-spacer" />
              <button
                type="button"
                className="btn btn-secondary"
                disabled={!detailsJob.log}
                onClick={() => void copyText(detailsJob.log, t('convert.logCopied'))}
              >
                <Icon name="copy" size={16} />
                {t('convert.copyLog')}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() =>
                  void copyText(formatJobReport(detailsJob), t('convert.detailsCopied'))
                }
              >
                <Icon name="copy" size={16} />
                {t('convert.copyDetails')}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!detailsJob.command}
                onClick={() => void copyText(detailsJob.command, t('common.copied'))}
              >
                <Icon name="copy" size={16} />
                {t('convert.copyCommand')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
