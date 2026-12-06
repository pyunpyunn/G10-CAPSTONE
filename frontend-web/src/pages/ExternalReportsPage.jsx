import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, X, Download, Layers, FileText, Users, CloudRain, HeartPulse, Route, House, Package, ClipboardList, ExternalLink } from 'lucide-react'
import HouseholdExportScope from '../components/situation/HouseholdExportScope'
import { downloadBackendReport } from '../api/reportApi'
import { exportSituationReport, getSituationWorkspace } from '../api/situationReportApi'
import { reportSections, reportSectionNumbers } from '../utils/situationSections'
import { situationErrorMessage } from '../utils/situationReportHelpers'
import '../styles/report-exchange.css'
import '../styles/situation-html.css'

const sectionIcons = { I: CloudRain, II: Users, III: HeartPulse, IV: House, V: Route, VI: House, VII: Package, VIII: ClipboardList }
const impactReports = [
  { key: 'sitio-ranking', title: 'Sitio Ranking Export', description: 'Rank sitios by reported household status, priority, or both. Includes the highest recorded quantities and when they were recorded.', icon: Layers },
  { key: 'purok-impact', title: 'Purok Impact by Sitio Over Time', description: 'See the recorded impact trend for each sitio as a line graph, matching the dashboard chart.', icon: Route },
  { key: 'past-event-impact', title: 'Past Disaster Events — Overall Impact in Mambaling', description: 'See completed-event impact trends as a line graph, with overall totals called out above the chart.', icon: CloudRain },
]
const titleFor = (key, version = '4.0') => version !== '4.0' ? `Section ${key} (older template)` : reportSections.find(([number]) => number === key)?.[1] || key

export default function ExternalReportsPage() {
  const [tab, setTab] = useState('sections'), [events, setEvents] = useState([])
  const [notice, setNotice] = useState('')
  const [section, setSection] = useState(null), [impactReport, setImpactReport] = useState(null)

  useEffect(() => {
    let cancelled = false
    getSituationWorkspace().then(data => {
      if (!cancelled) setEvents(data.events || [])
    }).catch(() => {
      if (!cancelled) setNotice('Disaster events could not be loaded. Refresh before exporting a report.')
    })
    return () => { cancelled = true }
  }, [])

  return <section className="exchange-page" aria-label="Situation and impact reports">
    <div className="exchange-toolbar">
      <nav className="exchange-tabs" aria-label="Report workflows">
        {[['sections', Layers, 'Situation reports'], ['impact', CloudRain, 'Impact reports']].map(([key, Icon, text]) => <button key={key} aria-current={tab === key ? 'page' : undefined} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}><Icon size={17} />{text}</button>)}
      </nav>
    </div>
    {notice && <div className="exchange-alert" role="status">{notice}<button aria-label="Dismiss notice" onClick={() => setNotice('')}><X size={17} /></button></div>}
    {tab === 'sections' && <div className="exchange-workflow-panel">
      <div className="exchange-panel-heading"><h2>Situation report sections</h2><a className="ex-button" href="/situation">Situation Reporting<ExternalLink size={14} /></a></div>
      <div className="exchange-section-list">{reportSections.map(([key, title]) => { const Icon = sectionIcons[key] || FileText; return <button key={key} className="exchange-section-card" onClick={() => setSection(key)}><span className="exchange-icon"><Icon size={20} /></span><span className="exchange-section-name"><small>SECTION {reportSectionNumbers[key]}</small><strong>{title}</strong></span><span className="exchange-section-formats">PDF · Excel · CSV</span><span className="exchange-section-action">Export<ArrowUpRight size={16} /></span></button> })}</div>
    </div>}
    {tab === 'impact' && <div className="exchange-workflow-panel">
      <div className="exchange-panel-heading"><h2>Disaster impact reports</h2><p>Exports are generated from recorded event, household, member, and responder assessment data.</p></div>
      <div className="exchange-provider-grid">{impactReports.map(({ key, title, description, icon: Icon }) => <button key={key} className="exchange-provider-card impact-report-card" onClick={() => setImpactReport(key)}><span className="exchange-icon"><Icon size={20} /></span><h3>{title}</h3><p>{description}</p><span className="exchange-provider-bottom">Export report<ArrowUpRight size={17} /></span></button>)}</div>
    </div>}
    {section && <SectionExport section={section} events={events} onClose={() => setSection(null)} />}
    {impactReport && <ImpactReportExport reportType={impactReport} events={events} onClose={() => setImpactReport(null)} />}
  </section>
}

function ExchangeDialog({ title, eyebrow, onClose, children, wide, busy = false }) {
  const ref = useRef(null)
  useEffect(() => { ref.current.showModal() }, [])
  return <dialog ref={ref} className={`exchange-dialog ${wide ? 'wide' : ''}`} onCancel={event => { event.preventDefault(); if (!busy) onClose() }} aria-labelledby="exchange-dialog-title"><header><div><span className="exchange-eyebrow">{eyebrow}</span><h2 id="exchange-dialog-title">{title}</h2></div><button className="ex-button icon" disabled={busy} aria-label="Close dialog" onClick={onClose}><X size={21} /></button></header>{children}</dialog>
}

function EventSelect({ events, value, onChange, disabled }) {
  return <label className="exchange-field">Disaster event<select value={value} onChange={event => onChange(event.target.value)} disabled={disabled} required><option value="">Select a disaster event</option>{events.map(event => <option key={event.event_id} value={event.event_id}>{event.name} · {event.declared_at}</option>)}</select></label>
}

function SectionExport({ section, events, onClose }) {
  const [eventId, setEventId] = useState(''), [format, setFormat] = useState('pdf'), [busy, setBusy] = useState(false)
  const [error, setError] = useState(''), [done, setDone] = useState(false)
  const [preparedBy, setPreparedBy] = useState(''), [reviewedBy, setReviewedBy] = useState('')
  const [scope, setScope] = useState({ sitio_id: 'all', purok_id: 'all', include_households: true })

  async function download(event) {
    event.preventDefault()
    setBusy(true); setError(''); setDone(false)
    try {
      await exportSituationReport({ event_id: eventId, ...scope, format, included_sections: [section], database_only: true, prepared_by: preparedBy.trim(), reviewed_by: reviewedBy.trim() })
      setDone(true)
    } catch (failure) {
      setError(situationErrorMessage(failure, 'Could not prepare this section.'))
    } finally {
      setBusy(false)
    }
  }

  return <ExchangeDialog title={titleFor(section)} eyebrow={`EXPORT SECTION ${section}`} onClose={onClose} busy={busy}><form onSubmit={download}><div className="exchange-dialog-body"><EventSelect events={events} value={eventId} onChange={value => { setEventId(value); setDone(false) }} disabled={busy} />
    <HouseholdExportScope external value={scope} onChange={value => { setScope(value); setDone(false); setError('') }} disabled={busy} />
    <div className="exchange-detail-grid exchange-signatories"><label className="exchange-field">Prepared by<input required maxLength={150} value={preparedBy} onChange={event => setPreparedBy(event.target.value)} disabled={busy} /></label><label className="exchange-field">Reviewed by<input required maxLength={150} value={reviewedBy} onChange={event => setReviewedBy(event.target.value)} disabled={busy} /></label></div>
    <fieldset className="exchange-formats"><legend>File format</legend>{[['pdf', 'PDF'], ['xlsx', 'Excel'], ['csv', 'CSV']].map(([key, text]) => <label key={key} className={format === key ? 'active' : ''}><input type="radio" name="format" value={key} checked={format === key} disabled={busy} onChange={() => { setFormat(key); setDone(false) }} /><FileText size={19} />{text}</label>)}</fieldset>{error && <p className="exchange-alert error" role="alert">{error}</p>}{done && <p className="exchange-alert" role="status">Your section report has been downloaded.</p>}</div><footer className="exchange-dialog-footer"><button className="ex-button" type="button" disabled={busy} onClick={onClose}>Cancel</button><button className="ex-button primary" disabled={busy || !eventId} type="submit"><Download size={17} />{busy ? 'Preparing…' : 'Download section'}</button></footer></form></ExchangeDialog>
}

function ImpactReportExport({ reportType, events, onClose }) {
  const report = impactReports.find(item => item.key === reportType)
  const [eventId, setEventId] = useState(''), [format, setFormat] = useState('xlsx')
  const [period, setPeriod] = useState('monthly')
  const [rankingTypes, setRankingTypes] = useState(['status', 'priority'])
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [done, setDone] = useState(false)
  const needsEvent = reportType !== 'past-event-impact'

  async function download(event) {
    event.preventDefault()
    setBusy(true); setError(''); setDone(false)
    try {
      await downloadBackendReport({
        report_type: reportType,
        ...(needsEvent ? { event_id: eventId } : {}),
        ...(reportType === 'sitio-ranking' ? { ranking_types: rankingTypes } : {}),
        ...(reportType === 'past-event-impact' ? { period } : {}),
        format,
      })
      setDone(true)
    } catch (failure) {
      setError(situationErrorMessage(failure, 'Could not prepare this impact report.'))
    } finally {
      setBusy(false)
    }
  }

  function toggleRanking(type) {
    setRankingTypes(current => current.includes(type) ? current.filter(value => value !== type) : [...current, type])
    setDone(false)
  }

  return <ExchangeDialog title={report.title} eyebrow="IMPACT REPORT" onClose={onClose} busy={busy} wide>
    <form onSubmit={download}><div className="exchange-dialog-body">
      <p className="impact-report-description">{report.description}</p>
      {needsEvent && <EventSelect events={events} value={eventId} onChange={value => { setEventId(value); setDone(false) }} disabled={busy} />}
      {reportType === 'sitio-ranking' && <fieldset className="exchange-formats impact-ranking-options"><legend>Ranking types</legend>
        { [['status', 'Status ranking'], ['priority', 'Priority ranking']].map(([key, label]) => <label key={key} className={rankingTypes.includes(key) ? 'active' : ''}><input type="checkbox" checked={rankingTypes.includes(key)} disabled={busy} onChange={() => toggleRanking(key)} />{label}</label>)}
      </fieldset>}
      {reportType === 'sitio-ranking' && <p className="impact-report-note">Includes the household page’s stacked percentage graphs and current ranking table, plus historical peak quantities and recording times. Excel opens on the graph sheet.</p>}
      {reportType === 'purok-impact' && <p className="impact-report-note">The report graph follows the dashboard’s sitio impact timeline. Excel includes a separate graph sheet; sample/demo sitios are excluded.</p>}
      {reportType === 'past-event-impact' && <>
        <label className="exchange-field">Group impact by<select value={period} disabled={busy} onChange={event => { setPeriod(event.target.value); setDone(false) }}><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></label>
        <p className="impact-report-note">Uses the dashboard’s selected time grouping and latest assessment per household, so reassessments do not inflate totals.</p>
      </>}
      <fieldset className="exchange-formats"><legend>File format</legend>{[['pdf', 'PDF'], ['xlsx', 'Excel']].map(([key, text]) => <label key={key} className={format === key ? 'active' : ''}><input type="radio" name="impact-format" value={key} checked={format === key} disabled={busy} onChange={() => { setFormat(key); setDone(false) }} /><FileText size={19} />{text}</label>)}</fieldset>
      {error && <p className="exchange-alert error" role="alert">{error}</p>}{done && <p className="exchange-alert" role="status">Your report has been downloaded.</p>}
    </div><footer className="exchange-dialog-footer"><button className="ex-button" type="button" disabled={busy} onClick={onClose}>Cancel</button><button className="ex-button primary" disabled={busy || (needsEvent && !eventId) || (reportType === 'sitio-ranking' && !rankingTypes.length)} type="submit"><Download size={17} />{busy ? 'Preparing…' : 'Download report'}</button></footer></form>
  </ExchangeDialog>
}
