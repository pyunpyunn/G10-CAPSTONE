import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ResponseOperationsLayout } from '../components/ui/PageHeader'
import { useWorkspaceQuery } from '../state/operationsApi'

const memberStatusColumns = [
  { key: 'safe', label: 'Safe', matches: ['safe', 'healthy', 'returned'] },
  { key: 'evacuated', label: 'Evacuated', matches: ['evacuated', 'relocated'] },
  { key: 'injured', label: 'Injured', matches: ['injured'] },
  { key: 'missing', label: 'Missing', matches: ['missing'] },
  { key: 'dead', label: 'Dead', matches: ['dead', 'deceased', 'fatal_case'] },
]

export default function FieldReportsPage() {
  const [searchParams] = useSearchParams()
  const assignmentId = searchParams.get('assignment_id') || ''
  const statusLogId = searchParams.get('status_log_id') || ''
  return <FieldReportsContent key={`${assignmentId || 'all'}:${statusLogId}`} assignmentId={assignmentId} statusLogId={statusLogId} />
}

function FieldReportsContent({ assignmentId, statusLogId }) {
  const navigate = useNavigate()
  const { currentData: data, error: queryError, isFetching, isLoading } = useWorkspaceQuery({
    view: 'reports', assignment_id: assignmentId || undefined,
    status_log_id: statusLogId || undefined, per_page: 20,
  }, { skip: !assignmentId && !statusLogId })
  const error = queryError?.message
  const loading = isLoading || (isFetching && !data)
  const reports = Array.isArray(data?.reports) ? data.reports : []
  const selected = statusLogId
    ? reports.find((row) => String(row.status_log_id) === String(statusLogId))
    : assignmentId && reports.length === 1 ? reports[0] : null
  return <ResponseOperationsLayout active={2}><section className="pg on field-reports-page field-report-detail-page">
    {selected ? <div className="field-report-sheet">
      <div className="field-report-sheet-head">
        <h1>{selected.household_name || selected.household_head_name || 'Household assessment'}</h1>
        <div className="field-report-sheet-actions">
          {selected.household_id && <Link className="field-report-sheet-button" to={`/households/${selected.household_id}`}>Open household record</Link>}
          <button className="field-report-sheet-button" type="button" onClick={() => navigate('/rescue-management')}>Back to dispatches</button>
        </div>
      </div>

      <div className="field-report-info" aria-label="Household details">
        <ReportField className="field-report-info-address" label="Complete household address" value={selected.household_address || 'Address not recorded'} />
        <ReportField label="Household status" value={selected.status_label || selected.status_key?.replaceAll('_', ' ')} />
        <ReportField label="Updated by" value={selected.reporter_name} />
        <ReportField label="Last updated" value={formatReportTimestamp(selected.submitted_at)} />
      </div>

      <h3 className="field-report-section-title">Household status</h3>
      <div className="field-report-table-wrap">
        <table className="field-report-table field-report-member-table">
          <caption>Household member status by category</caption>
          <colgroup>
            <col className="field-report-member-col" />
            {memberStatusColumns.map(({ key }) => <col key={key} className="field-report-status-col" />)}
            <col className="field-report-other-col" />
          </colgroup>
          <thead><tr><th scope="col">Member</th>{memberStatusColumns.map(({ key, label }) => <th key={key} scope="col">{label}</th>)}<th scope="col">Others</th></tr></thead>
          <tbody>{selected.members?.length ? selected.members.map((member, index) => {
            const status = normalizedMemberStatus(member)
            return <tr key={member.member_id || index}>
              <td>{member.name || member.member_id || `Member ${index + 1}`}</td>
              {memberStatusColumns.map(({ key, label, matches }) => {
                const active = matches.includes(status)
                return <td key={key} className={active ? 'n' : ''} aria-label={`${label}: ${active ? 'yes' : 'no'}`}>{active ? '1' : '0'}</td>
              })}
              <td className="field-report-other-value">{status ? '—' : formatMemberStatus(member)}</td>
            </tr>
          }) : <tr><td className="empty" colSpan={memberStatusColumns.length + 2}>No individual member assessments were recorded.</td></tr>}</tbody>
        </table>
      </div>

      <h3 className="field-report-section-title">Household’s property damage</h3>
      <div className="field-report-table-wrap">
        <table className="field-report-table field-report-property-table">
          <thead><tr><th>Recorded category</th><th>Recorded assessment</th></tr></thead>
          <tbody>{[
            ['Incident type', selected.incident_type_other || formatOptionalValue(selected.incident_type)],
            ['Property damage', selected.property_damage_label || formatOptionalValue(selected.property_damage)],
          ].filter(([, value]) => value).map(([category, value]) => <tr key={category}><td>{category}</td><td>{value}</td></tr>)}
            {!selected.incident_type && !selected.incident_type_other && !selected.property_damage && !selected.property_damage_label && <tr><td className="empty" colSpan={2}>No property damage recorded.</td></tr>}
          </tbody>
        </table>
      </div>

      <h3 className="field-report-section-title">Additional notes</h3>
      <div className="field-report-notes">{selected.notes || 'No additional notes.'}</div>
    </div> : <div className="field-report-sheet field-report-empty-state" role={error ? 'alert' : 'status'}>
      {error ? error : loading ? 'Loading field report…' : 'Open a specific field report from a dispatch to view its assessment.'}
    </div>}
  </section></ResponseOperationsLayout>
}

function ReportField({ label, value, className = '' }) {
  return <label className={`field-report-info-field ${className}`}>
    <span>{label}</span>
    <input readOnly value={value || 'Not recorded'} />
  </label>
}

function normalizedMemberStatus(member) {
  const key = String(member.status_key || member.condition || member.status_label || '')
    .trim().toLowerCase().replaceAll(' ', '_')
  return memberStatusColumns.find(({ matches }) => matches.includes(key))?.key || ''
}

function formatMemberStatus(member) {
  return member.status_label || member.condition || formatValue(member.status_key) || 'Not reported'
}

function formatValue(value) {
  return value ? String(value).replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()) : 'Not reported'
}

function formatOptionalValue(value) {
  return value ? formatValue(value) : ''
}

function formatReportTimestamp(value) {
  if (!value) return 'Not recorded'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Not recorded'
    : new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}
