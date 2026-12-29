import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon, type IconName } from '../icons'

interface Props {
  onNavigate: (page: 'convert' | 'settings') => void
}

interface GuideItem {
  term: string
  body: string
}

interface GuideSection {
  id: string
  icon: IconName
  title: string
  lead: string
  items: GuideItem[]
}

function scrollToSection(id: string): void {
  document.getElementById(id)?.scrollIntoView({ block: 'start' })
}

export default function GuidePage({ onNavigate }: Props): ReactNode {
  const { t } = useTranslation()

  const quickSteps = [
    { title: t('guide.quick1Title'), body: t('guide.quick1Body') },
    { title: t('guide.quick2Title'), body: t('guide.quick2Body') },
    { title: t('guide.quick3Title'), body: t('guide.quick3Body') },
    { title: t('guide.quick4Title'), body: t('guide.quick4Body') }
  ]

  const sections: GuideSection[] = [
    {
      id: 'guide-modes',
      icon: 'monitor',
      title: t('guide.modesTitle'),
      lead: t('guide.modesLead'),
      items: [
        { term: t('guide.modesSimpleTerm'), body: t('guide.modesSimpleBody') },
        { term: t('guide.modesAdvancedTerm'), body: t('guide.modesAdvancedBody') },
        { term: t('guide.modesSwitchTerm'), body: t('guide.modesSwitchBody') }
      ]
    },
    {
      id: 'guide-formats',
      icon: 'sliders',
      title: t('guide.formatsTitle'),
      lead: t('guide.formatsLead'),
      items: [
        { term: t('guide.formatsTargetTerm'), body: t('guide.formatsTargetBody') },
        { term: t('guide.formatsQualityTerm'), body: t('guide.formatsQualityBody') },
        { term: t('guide.formatsSizeTerm'), body: t('guide.formatsSizeBody') },
        { term: t('guide.formatsRemuxTerm'), body: t('guide.formatsRemuxBody') },
        { term: t('guide.formatsHardwareTerm'), body: t('guide.formatsHardwareBody') },
        { term: t('guide.formatsHdrTerm'), body: t('guide.formatsHdrBody') }
      ]
    },
    {
      id: 'guide-tracks',
      icon: 'film',
      title: t('guide.tracksTitle'),
      lead: t('guide.tracksLead'),
      items: [
        { term: t('guide.tracksAudioTerm'), body: t('guide.tracksAudioBody') },
        { term: t('guide.tracksSubtitlesTerm'), body: t('guide.tracksSubtitlesBody') },
        { term: t('guide.tracksTrimTerm'), body: t('guide.tracksTrimBody') },
        { term: t('guide.tracksLoudnessTerm'), body: t('guide.tracksLoudnessBody') }
      ]
    },
    {
      id: 'guide-queue',
      icon: 'gauge',
      title: t('guide.queueTitle'),
      lead: t('guide.queueLead'),
      items: [
        { term: t('guide.queueFilterTerm'), body: t('guide.queueFilterBody') },
        { term: t('guide.queueStartTerm'), body: t('guide.queueStartBody') },
        { term: t('guide.queueActionsTerm'), body: t('guide.queueActionsBody') },
        { term: t('guide.queueEstimateTerm'), body: t('guide.queueEstimateBody') },
        { term: t('guide.queueRestoreTerm'), body: t('guide.queueRestoreBody') }
      ]
    },
    {
      id: 'guide-compare',
      icon: 'eye',
      title: t('guide.compareTitle'),
      lead: t('guide.compareLead'),
      items: [
        { term: t('guide.compareDetailsTerm'), body: t('guide.compareDetailsBody') },
        { term: t('guide.comparePlayerTerm'), body: t('guide.comparePlayerBody') },
        { term: t('guide.compareQualityTerm'), body: t('guide.compareQualityBody') },
        { term: t('guide.compareOutputTerm'), body: t('guide.compareOutputBody') }
      ]
    },
    {
      id: 'guide-settings',
      icon: 'settings',
      title: t('guide.settingsTitle'),
      lead: t('guide.settingsLead'),
      items: [
        { term: t('guide.settingsEngineTerm'), body: t('guide.settingsEngineBody') },
        { term: t('guide.settingsOutputTerm'), body: t('guide.settingsOutputBody') },
        { term: t('guide.settingsPerformanceTerm'), body: t('guide.settingsPerformanceBody') },
        { term: t('guide.settingsAppearanceTerm'), body: t('guide.settingsAppearanceBody') }
      ]
    },
    {
      id: 'guide-trouble',
      icon: 'alert',
      title: t('guide.troubleTitle'),
      lead: t('guide.troubleLead'),
      items: [
        { term: t('guide.troubleEngineTerm'), body: t('guide.troubleEngineBody') },
        { term: t('guide.troubleFileTerm'), body: t('guide.troubleFileBody') },
        { term: t('guide.troubleTargetTerm'), body: t('guide.troubleTargetBody') },
        { term: t('guide.troubleSubtitleTerm'), body: t('guide.troubleSubtitleBody') },
        { term: t('guide.troubleSizeTerm'), body: t('guide.troubleSizeBody') },
        { term: t('guide.troubleHardwareTerm'), body: t('guide.troubleHardwareBody') },
        { term: t('guide.troubleInterruptedTerm'), body: t('guide.troubleInterruptedBody') },
        { term: t('guide.troubleDetailsTerm'), body: t('guide.troubleDetailsBody') }
      ]
    },
    {
      id: 'guide-privacy',
      icon: 'shield',
      title: t('guide.privacyTitle'),
      lead: t('guide.privacyLead'),
      items: [
        { term: t('guide.privacyLocalTerm'), body: t('guide.privacyLocalBody') },
        { term: t('guide.privacyUpdatesTerm'), body: t('guide.privacyUpdatesBody') },
        { term: t('guide.privacyLicenseTerm'), body: t('guide.privacyLicenseBody') }
      ]
    }
  ]

  return (
    <div className="page guide-page">
      <div className="page-head">
        <div className="page-heading">
          <span className="eyebrow">{t('guide.eyebrow')}</span>
          <h1 className="page-title">{t('guide.title')}</h1>
          <p className="page-subtitle">{t('guide.subtitle')}</p>
        </div>
        <div className="head-actions">
          <button type="button" className="btn btn-secondary" onClick={() => onNavigate('convert')}>
            <Icon name="convert" size={16} />
            {t('guide.openConvert')}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onNavigate('settings')}
          >
            <Icon name="settings" size={16} />
            {t('guide.openSettings')}
          </button>
        </div>
      </div>

      <div className="guide-layout">
        <aside className="guide-aside">
          <nav className="guide-toc panel" aria-label={t('guide.tocTitle')}>
            <span className="guide-toc-title">{t('guide.tocTitle')}</span>
            <ul className="guide-toc-list">
              <li>
                <button
                  type="button"
                  className="guide-toc-item"
                  aria-controls="guide-quick"
                  onClick={() => scrollToSection('guide-quick')}
                >
                  {t('guide.quickTitle')}
                </button>
              </li>
              {sections.map((section) => (
                <li key={section.id}>
                  <button
                    type="button"
                    className="guide-toc-item"
                    aria-controls={section.id}
                    onClick={() => scrollToSection(section.id)}
                  >
                    {section.title}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          <div className="guide-local">
            <Icon name="shield" size={16} />
            <span>{t('guide.localNote')}</span>
          </div>
        </aside>

        <div className="guide-content">
          <section
            className="panel guide-quick"
            id="guide-quick"
            aria-labelledby="guide-quick-title"
          >
            <div className="card-heading">
              <span className="panel-icon">
                <Icon name="convert" size={18} />
              </span>
              <div className="card-heading-copy">
                <h2 className="panel-title" id="guide-quick-title">
                  {t('guide.quickTitle')}
                </h2>
                <p className="panel-desc">{t('guide.quickLead')}</p>
              </div>
            </div>
            <div className="notice info compact guide-hint">
              <Icon name="info" size={16} />
              <span>{t('guide.quickHint')}</span>
            </div>
            <div className="guide-steps">
              {quickSteps.map((step, index) => (
                <div className="guide-step" key={step.title}>
                  <span className="guide-step-number" aria-hidden="true">
                    {index + 1}
                  </span>
                  <div>
                    <h3 className="guide-step-title">{step.title}</h3>
                    <p className="guide-step-body">{step.body}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {sections.map((section) => (
            <section
              className="panel guide-section"
              id={section.id}
              key={section.id}
              aria-labelledby={`${section.id}-title`}
            >
              <div className="card-heading">
                <span className="panel-icon">
                  <Icon name={section.icon} size={18} />
                </span>
                <div className="card-heading-copy">
                  <h2 className="panel-title" id={`${section.id}-title`}>
                    {section.title}
                  </h2>
                  <p className="panel-desc">{section.lead}</p>
                </div>
              </div>
              <dl className="guide-terms">
                {section.items.map((item) => (
                  <div className="guide-term" key={item.term}>
                    <dt>{item.term}</dt>
                    <dd>{item.body}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}
