import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { JobInfo, MediaSide, MediaSourceInfo, QualityReport } from '../../../shared/types'
import { Icon } from '../icons'
import { errorText, formatBytes, getErrorMessage } from '../lib'

interface Props {
  job: JobInfo
  notify: (message: string) => void
  onClose: () => void
}

type SourceMap = Partial<Record<MediaSide, MediaSourceInfo | null>>

const REASON_KEY: Record<string, string> = {
  missing: 'reasonMissing',
  container: 'reasonContainer',
  'video-codec': 'reasonVideo',
  'audio-codec': 'reasonAudio'
}

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const total = Math.floor(seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (value: number): string => String(value).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
}

/**
 * Built-in player with themed custom controls (no native chrome), one clearly
 * labelled block per side, and a generated clip for undecodable formats.
 */
export default function PlayerModal({ job, notify, onClose }: Props) {
  const { t } = useTranslation()
  const [sources, setSources] = useState<SourceMap>({})
  const [active, setActive] = useState<MediaSide>('input')
  const [compare, setCompare] = useState(false)
  const [audioFrom, setAudioFrom] = useState<MediaSide>('output')
  const [clips, setClips] = useState<Partial<Record<MediaSide, string>>>({})
  const [failedUrl, setFailedUrl] = useState<Partial<Record<MediaSide, string>>>({})
  const [busy, setBusy] = useState<MediaSide | null>(null)
  const [loading, setLoading] = useState(true)
  const [quality, setQuality] = useState<QualityReport | null>(null)
  const [measuring, setMeasuring] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolume] = useState(1)
  const [muted, setMuted] = useState(false)

  const inputRef = useRef<HTMLVideoElement>(null)
  const outputRef = useRef<HTMLVideoElement>(null)
  const positionRef = useRef(0)

  const loadSources = useCallback(async () => {
    const sides: MediaSide[] = ['input', 'output']
    const entries = await Promise.all(
      sides.map(async (side) => {
        try {
          return [side, await window.api.describeSource(job.id, side)] as const
        } catch {
          return [side, null] as const
        }
      })
    )
    setSources(Object.fromEntries(entries) as SourceMap)
    setLoading(false)
  }, [job.id])

  useEffect(() => {
    void loadSources()
  }, [loadSources])

  useEffect(() => {
    if (job.status === 'done') void loadSources()
  }, [job.status, loadSources])

  const input = sources.input ?? null
  const output = sources.output ?? null
  const hasOutput = output?.exists === true
  const activeInfo = active === 'output' ? output : input
  const masterSide: MediaSide = compare ? audioFrom : active
  const masterInfo = masterSide === 'output' ? output : input

  const urlFor = useCallback(
    (side: MediaSide): string | null => clips[side] ?? sources[side]?.url ?? null,
    [clips, sources]
  )

  const elements = useCallback(
    (): HTMLVideoElement[] =>
      [inputRef.current, outputRef.current].filter(
        (element): element is HTMLVideoElement => element !== null
      ),
    []
  )

  const togglePlay = useCallback(() => {
    const players = elements()
    if (players.length === 0) return
    const anyPaused = players.some((player) => player.paused)
    for (const player of players) {
      if (anyPaused) void player.play().catch(() => undefined)
      else player.pause()
    }
  }, [elements])

  const seekTo = useCallback(
    (value: number) => {
      setTime(value)
      for (const player of elements()) player.currentTime = value
    },
    [elements]
  )

  const applyVolume = useCallback(
    (nextVolume: number, nextMuted: boolean) => {
      setVolume(nextVolume)
      setMuted(nextMuted)
      for (const player of elements()) {
        player.volume = nextVolume
        player.muted = nextMuted
      }
    },
    [elements]
  )

  // In compare mode the two players follow each other closely.
  const syncFrom = useCallback((from: MediaSide) => {
    const source = from === 'input' ? inputRef.current : outputRef.current
    const target = from === 'input' ? outputRef.current : inputRef.current
    if (!source || !target) return
    if (Math.abs(target.currentTime - source.currentTime) > 0.3) {
      target.currentTime = source.currentTime
    }
    if (source.paused && !target.paused) target.pause()
    if (!source.paused && target.paused) void target.play().catch(() => undefined)
  }, [])

  const generateClip = useCallback(
    async (side: MediaSide) => {
      setBusy(side)
      try {
        const clip = await window.api.createPreviewClip(job.id, side, positionRef.current || time)
        setClips((current) => ({ ...current, [side]: clip.url }))
        notify(t('player.clipReady'))
      } catch (err) {
        notify(errorText(t, getErrorMessage(err)))
      } finally {
        setBusy(null)
      }
    },
    [job.id, notify, t, time]
  )

  const sideLabel = useMemo(
    () => ({ input: t('player.original'), output: t('player.output') }),
    [t]
  )

  const subtitle = compare
    ? `${input?.name ?? ''}  ↔  ${output?.name ?? ''}`
    : (activeInfo?.name ?? job.inputName)

  const renderPaneHead = (side: MediaSide) => {
    const info = sources[side] ?? null
    return (
      <div className={'player-pane-head ' + side}>
        <span className={'player-side-tag ' + side}>{sideLabel[side]}</span>
        <span className="player-pane-name" title={info?.path ?? ''}>
          {info?.name ?? t('player.outputMissing')}
        </span>
        {info?.exists && (
          <span className="player-pane-facts">
            {info.hasVideo ? t('player.videoTrack') : t('player.audioTrack')}
            {info.durationSec > 0 ? ` · ${formatClock(info.durationSec)}` : ''}
            {` · ${formatBytes(info.sizeBytes)}`}
          </span>
        )}
        {clips[side] && <span className="badge amber">{t('player.clipBadge')}</span>}
      </div>
    )
  }

  const renderPane = (side: MediaSide, ref: React.RefObject<HTMLVideoElement | null>) => {
    const info = sources[side] ?? null
    const url = urlFor(side)
    const blocked = !url || failedUrl[side] === url

    return (
      <div className={'player-pane ' + side}>
        {renderPaneHead(side)}

        <div className={'player-stage' + (info?.hasVideo ? '' : ' audio')}>
          {!info?.exists ? (
            <div className="player-placeholder">
              <Icon name="alert" size={20} />
              <span>{t('player.outputMissing')}</span>
            </div>
          ) : blocked ? (
            <div className="player-placeholder">
              <Icon name="info" size={20} />
              <div>
                <div>{t('player.notPlayable')}</div>
                <div className="player-reason">
                  {t(`player.${REASON_KEY[info.reason ?? 'missing'] ?? 'reasonMissing'}`)}
                </div>
              </div>
            </div>
          ) : (
            <>
              <video
                ref={ref}
                src={url}
                playsInline
                muted={compare && audioFrom !== side}
                className={'player-video' + (info?.hasVideo ? '' : ' hidden-media')}
                onLoadedMetadata={(event) => {
                  setFailedUrl((current) => ({ ...current, [side]: undefined }))
                  const element = event.currentTarget
                  if (masterSide === side) {
                    setDuration(element.duration || 0)
                    if (positionRef.current > 0) element.currentTime = positionRef.current
                  }
                }}
                onTimeUpdate={(event) => {
                  const element = event.currentTarget
                  if (masterSide === side) {
                    positionRef.current = element.currentTime
                    setTime(element.currentTime)
                  }
                  if (compare) syncFrom(side)
                }}
                onPlay={() => {
                  setPlaying(true)
                  if (compare) syncFrom(side)
                }}
                onPause={() => {
                  setPlaying(false)
                  if (compare) syncFrom(side)
                }}
                onSeeked={() => {
                  if (compare) syncFrom(side)
                }}
                onError={() => {
                  if (url) setFailedUrl((current) => ({ ...current, [side]: url }))
                }}
              />
              {!info?.hasVideo && (
                <div className="player-audio-art">
                  <Icon name="music" size={30} />
                  <span className="player-audio-name" title={info?.path ?? ''}>
                    {info?.name}
                  </span>
                  <span className="player-audio-time">
                    {formatClock(duration || info?.durationSec || 0)}
                  </span>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    )
  }

  const measure = useCallback(async () => {
    setMeasuring(true)
    try {
      setQuality(await window.api.measureQuality(job.id))
    } catch (err) {
      notify(errorText(t, getErrorMessage(err)))
    } finally {
      setMeasuring(false)
    }
  }, [job.id, notify, t])

  const qualityText = (report: QualityReport): string => {
    if (report.vmaf !== null) return `VMAF ${report.vmaf.toFixed(2)}`
    if (report.ssim !== null) return `SSIM ${report.ssim.toFixed(4)}`
    if (report.psnr !== null) return `PSNR ${report.psnr.toFixed(2)} dB`
    return ''
  }

  const canControl = (['input', 'output'] as MediaSide[]).some((side) => {
    const info = sources[side]
    const url = urlFor(side)
    return info?.exists === true && !!url && failedUrl[side] !== url
  })
  const seekMax = duration > 0 ? duration : (masterInfo?.durationSec ?? 0)
  const needsClip =
    activeInfo?.exists === true &&
    !clips[active] &&
    (!activeInfo.playable || failedUrl[active] !== undefined)

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal player-modal" onClick={(event) => event.stopPropagation()}>
        <div className="modal-header player-header">
          <div className="player-heading">
            <div className="modal-title">{t('player.title')}</div>
            <div className="player-subtitle" title={subtitle}>
              {subtitle}
            </div>
          </div>
          <button className="icon-btn" onClick={onClose} title={t('common.close')}>
            <Icon name="close" size={16} />
          </button>
        </div>

        <div className="player-toolbar">
          <div className="player-segment">
            <button
              className={
                'player-segment-item' + (active === 'input' && !compare ? ' is-active' : '')
              }
              onClick={() => setActive('input')}
            >
              <span className="player-dot input" />
              {t('player.original')}
            </button>
            <button
              className={
                'player-segment-item' + (active === 'output' && !compare ? ' is-active' : '')
              }
              disabled={!hasOutput}
              onClick={() => setActive('output')}
            >
              <span className="player-dot output" />
              {t('player.output')}
            </button>
            <button
              className={'player-segment-item' + (compare ? ' is-active' : '')}
              disabled={!hasOutput}
              onClick={() => {
                setCompare((current) => !current)
                setAudioFrom('output')
              }}
            >
              <Icon name="film" size={14} />
              {t('player.compare')}
            </button>
          </div>

          {compare && (
            <div className="player-audio-source">
              <span>{t('player.audioFrom')}</span>
              <div className="player-segment small">
                <button
                  className={'player-segment-item' + (audioFrom === 'input' ? ' is-active' : '')}
                  onClick={() => setAudioFrom('input')}
                >
                  {t('player.original')}
                </button>
                <button
                  className={'player-segment-item' + (audioFrom === 'output' ? ' is-active' : '')}
                  onClick={() => setAudioFrom('output')}
                >
                  {t('player.output')}
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="modal-body player-body">
          {loading ? (
            <div className="player-placeholder">{t('common.loading')}</div>
          ) : compare && hasOutput ? (
            <div className="player-grid">
              {renderPane('input', inputRef)}
              {renderPane('output', outputRef)}
            </div>
          ) : (
            <div className="player-grid single">
              {active === 'output'
                ? renderPane('output', outputRef)
                : renderPane('input', inputRef)}
            </div>
          )}

          {quality && (
            <div className={quality.error ? 'notice warn' : 'notice good'}>
              <Icon name={quality.error ? 'alert' : 'check'} size={16} />
              <div>
                {quality.error ? (
                  <div>
                    {t(`qualityReport.${quality.error}` as never, {
                      defaultValue: t('qualityReport.failed')
                    })}
                  </div>
                ) : (
                  <div className="quality-result">
                    <strong>{qualityText(quality)}</strong>
                    <span>
                      {t('qualityReport.sample', { seconds: Math.round(quality.seconds) })}
                    </span>
                  </div>
                )}
                {quality.detail && (
                  <div className="player-reason">
                    {t('qualityReport.detail')}: {quality.detail}
                  </div>
                )}
              </div>
            </div>
          )}

          <div className={'player-controls' + (canControl ? '' : ' is-disabled')}>
            <button
              className="icon-btn player-play"
              onClick={togglePlay}
              disabled={!canControl}
              title={playing ? t('player.pause') : t('player.play')}
            >
              <Icon name={playing ? 'pause' : 'play'} size={18} />
            </button>
            <span className="player-clock">{formatClock(time)}</span>
            <input
              className="player-seek"
              type="range"
              min={0}
              max={seekMax > 0 ? seekMax : 1}
              step={0.1}
              value={Math.min(time, seekMax > 0 ? seekMax : 1)}
              onChange={(event) => seekTo(Number(event.target.value))}
              disabled={!canControl || seekMax <= 0}
              aria-label={t('player.seek')}
            />
            <span className="player-clock">{formatClock(seekMax)}</span>
            <button
              className="icon-btn"
              onClick={() => applyVolume(volume, !muted)}
              disabled={!canControl}
              title={muted ? t('player.unmute') : t('player.mute')}
            >
              <Icon name={muted || volume === 0 ? 'volume-off' : 'volume'} size={16} />
            </button>
            <input
              className="player-volume"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(event) => applyVolume(Number(event.target.value), false)}
              disabled={!canControl}
              aria-label={t('player.volume')}
            />
          </div>

          {needsClip && (
            <div className="notice info">
              <Icon name="info" size={16} />
              <div>
                <div>
                  {t(`player.${REASON_KEY[activeInfo?.reason ?? 'missing'] ?? 'reasonMissing'}`)}
                </div>
                <div className="player-reason">{t('player.clipHint')}</div>
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer player-footer">
          <div className="player-actions">
            {activeInfo?.exists && (
              <button
                className="btn btn-secondary btn-sm"
                disabled={busy !== null}
                onClick={() => void generateClip(active)}
              >
                <Icon name="refresh" size={14} />
                {busy === active ? t('player.makingClip') : t('player.makeClip')}
              </button>
            )}
            {hasOutput && input?.hasVideo && output?.hasVideo && (
              <button
                className="btn btn-secondary btn-sm"
                disabled={measuring}
                onClick={() => void measure()}
                title={t('qualityReport.measure')}
              >
                <Icon name="gauge" size={14} />
                {measuring ? t('qualityReport.measuring') : t('qualityReport.measure')}
              </button>
            )}
            {activeInfo?.exists && (
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => void window.api.openSourceExternally(job.id, active)}
              >
                <Icon name="external" size={14} />
                {t('player.openExternal')}
              </button>
            )}
          </div>
          <button className="btn btn-primary btn-sm" onClick={onClose}>
            {t('common.close')}
          </button>
        </div>
      </div>
    </div>
  )
}
