import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { useWorkspaceQuery } from '../state/operationsApi'
import { ResponseOperationsLayout } from '../components/ui/PageHeader'
import DataFilterBar from '../components/ui/DataFilterBar'
import PaginationBar from '../components/ui/PaginationBar'
import DispatchStatusBadge from '../components/dispatch/DispatchStatusBadge'
import Modal from '../components/ui/Modal'

function teamAbbreviation(row) {
  const code = String(row.team_code || '').trim()
  if (code) return code
  const words = String(row.team_name || '').match(/[A-Za-z0-9]+/g) || []
  return words.filter((word) => !['and', 'of', 'the', 'for'].includes(word.toLowerCase()))
    .map((word) => word[0]).join('').toUpperCase() || '—'
}

export default function RescueManagementPage() {
  const navigate = useNavigate()
  const [page, setPage] = useState(1)
  const [reportPage, setReportPage] = useState(1)
  const [drawerDispatch, setDrawerDispatch] = useState(null)
  const [status, setStatus] = useState('all')
  const [teamId, setTeamId] = useState('all')
  const [area, setArea] = useState('all')
  const [priority, setPriority] = useState('all')
  const { currentData: data, error: queryError, isFetching, isLoading } = useWorkspaceQuery({
    view: 'management',
    status: status === 'all' ? undefined : status,
    team_id: teamId === 'all' ? undefined : teamId,
    assigned_area: area === 'all' ? undefined : area,
    priority_level: priority === 'all' ? undefined : priority,
    page,
    per_page: 20,
  })
  const {
    currentData: reportData,
    error: reportQueryError,
    isFetching: reportsFetching,
    isLoading: reportsLoading,
  } = useWorkspaceQuery({
    view: 'reports',
    status: 'all',
    assignment_id: drawerDispatch?.assignment_id,
    page: reportPage,
    per_page: 20,
  }, { skip: !drawerDispatch })
  const error = queryError?.message
  const loading = isLoading || (isFetching && !data)
  const reports = Array.isArray(reportData?.reports) ? reportData.reports : []
  const reportsError = reportQueryError?.message
  const reportsPending = reportsLoading || (reportsFetching && !reportData)
  const rows = data?.dispatches?.data || []
  const summary = data?.summary || {}
  const statusCounts = summary.status_counts || {}
  const dispatchStatuses = data?.dispatch_statuses || []
  const filterOptions = data?.filter_options || {}
  const statusTabs = dispatchStatuses
    .filter(({ key }) => key !== 'active' && key !== 'closed')
    .map(({ key, label }) => ({ key, label }))
  if (!statusTabs.some(({ key }) => key === 'completed')) statusTabs.push({ key: 'completed', label: 'Completed' })
  const filters = [
    {
      id: 'team_id',
      label: 'Team',
      value: teamId,
      onChange: (value) => {
        setTeamId(value)
        setPage(1)
      },
      options: [{ value: 'all', label: 'All teams' }, ...(filterOptions.teams || []).map((team) => ({ value: String(team.team_id), label: team.team_code || team.team_name }))],
    },
    {
      id: 'assigned_area',
      label: 'Assigned area',
      value: area,
      onChange: (value) => {
        setArea(value)
        setPage(1)
      },
      options: [{ value: 'all', label: 'All areas' }, ...(filterOptions.areas || []).map((value) => ({ value, label: value }))],
    },
    {
      id: 'priority_level',
      label: 'Priority level',
      value: priority,
      onChange: (value) => {
        setPriority(value)
        setPage(1)
      },
      options: [{ value: 'all', label: 'All priorities' }, ...(filterOptions.priorities || []).map(({ key, label }) => ({ value: key, label }))],
    },
  ]

  return <ResponseOperationsLayout active={1}><>
    <section className="pg on rescue-management-page">
    <div className="hd rescue-management-header">
      <DataFilterBar
        className="dispatch-inline-filter rescue-management-filter"
        filters={filters}
        onReset={() => {
          setTeamId('all')
          setArea('all')
          setPriority('all')
          setPage(1)
        }}
        trailing={
          <div className="ft rescue-management-status-tabs" aria-label="Filter assignments by status">
            {statusTabs.map(({ key, label }) => {
              const count = key === 'completed'
                ? (Number(statusCounts.completed) || 0) + (Number(statusCounts.closed_status) || 0)
                : Number(statusCounts[key]) || 0
              return <button
                key={key}
                type="button"
                className={status === key ? 'on' : ''}
                aria-pressed={status === key}
                onClick={() => {
                  setStatus((current) => current === key ? 'all' : key)
                  setPage(1)
                }}
              >
                <span>{label}</span>
                <span className="ft-count">{count.toLocaleString()}</span>
              </button>
            })}
          </div>
        }
      />
      <button className="bt p pl2" type="button" disabled={loading || !data?.active_event} onClick={() => navigate('/rescue-management/new')}>New Dispatch<i><Plus size={15} /></i></button>
    </div>
    <div className="cd rescue-management-table"><div className="tw"><table><thead><tr><th>Code</th><th>Team</th><th>Assigned responder/s</th><th>Assigned area</th><th>Assigned</th><th>Priority level</th><th>Status</th><th>Last updated</th><th>Field reports</th></tr></thead><tbody>
      {error ? <tr><td className="rescue-management-message form-error" colSpan={9} role="alert">{error}</td></tr>
        : loading ? <tr><td className="rescue-management-message" colSpan={9} role="status">Loading assignments…</td></tr>
          : !rows.length ? <tr><td className="rescue-management-message" colSpan={9}>No assignments</td></tr>
            : rows.map((row) => {
              const status = row.status?.key === 'closed' ? { ...row.status, key: 'completed', label: 'Completed' } : row.status
              return <tr key={row.assignment_id}>
                <td><b>{row.assignment_code}</b></td>
                <td>{teamAbbreviation(row)}</td>
                <td>{row.assigned_responders?.join(', ') || 'Unassigned'}</td>
                <td>{row.assigned_area || '—'}</td>
                <td>{row.assigned_at || '—'}</td>
                <td>{row.priority_label || '—'}</td>
                <td><DispatchStatusBadge status={status} /></td>
                <td>{row.last_updated_at || '—'}</td>
                <td>
                  <button
                    className="rescue-management-view-reports"
                    type="button"
                    onClick={() => {
                      setReportPage(1)
                      setDrawerDispatch(row)
                    }}
                    aria-label={`View ${row.field_report_count || 0} field reports`}
                  >
                    View <span className="rescue-management-report-count">{row.field_report_count || 0}</span>
                  </button>
                </td>
              </tr>
            })}
    </tbody></table></div><PaginationBar reference meta={data?.dispatches?.meta || {}} onPageChange={setPage} label="assignments" /></div>
    </section>
    <Modal
              className="reference-drawer"
              title={`${drawerDispatch?.assignment_code || 'Dispatch'} · Field reports`}
              isOpen={Boolean(drawerDispatch)}
              onClose={() => setDrawerDispatch(null)}
    >
              <div className="field-report-drawer-content">
                {reportsError ? <div className="form-error field-report-drawer-message" role="alert">{reportsError}</div>
                  : reportsPending ? <div className="empty-reference" role="status">Loading field reports…</div>
                    : !reports.length ? <div className="empty-reference">No field reports have been sent for this dispatch.</div>
                      : <ul className="field-report-list">
                        {reports.map((report) => <li key={report.status_log_id}>
                          <button
                            type="button"
                            className="field-report-list-item"
                            onClick={() => navigate(`/field-reports?assignment_id=${encodeURIComponent(drawerDispatch.assignment_id)}&status_log_id=${encodeURIComponent(report.status_log_id)}`)}
                          >
                            <span className="field-report-list-household">
                              <strong>{report.household_head_name || 'Household report'}</strong>
                              <span>{report.household_code || report.household_id || 'Household'}</span>
                              {report.reporter_name && <small>Submitted by {report.reporter_name}</small>}
                            </span>
                            <span className="field-report-list-updated">
                              <span>Last updated</span>
                              <time dateTime={report.submitted_at || undefined}>{formatReportDateTime(report.submitted_at)}</time>
                            </span>
                          </button>
                        </li>)}
                      </ul>}
              </div>
              {!reportsError && reportData?.reports_meta && <PaginationBar
                reference
                meta={reportData.reports_meta}
                onPageChange={setReportPage}
                label="field reports"
              />}
    </Modal>
  </></ResponseOperationsLayout>
}

function formatReportDateTime(value) {
  if (!value) return 'Not recorded'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Not recorded'
    : new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}
