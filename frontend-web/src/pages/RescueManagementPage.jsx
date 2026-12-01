import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { useWorkspaceQuery } from '../state/operationsApi'
import { ResponseOperationsLayout } from '../components/ui/PageHeader'
import DataFilterBar from '../components/ui/DataFilterBar'
import PaginationBar from '../components/ui/PaginationBar'
import DispatchStatusBadge from '../components/dispatch/DispatchStatusBadge'

export default function RescueManagementPage() {
  const navigate = useNavigate()
  const [page, setPage] = useState(1)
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
  const error = queryError?.message
  const loading = isLoading || (isFetching && !data)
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
      options: [{ value: 'all', label: 'All teams' }, ...(filterOptions.teams || []).map((team) => ({ value: String(team.team_id), label: team.team_name }))],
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

  return <ResponseOperationsLayout active={1}><section className="pg on rescue-management-page">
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
    <div className="cd rescue-management-table"><div className="tw"><table><thead><tr><th>Code</th><th>Team</th><th>Assigned responder/s</th><th>Assigned area</th><th>Assigned</th><th>Priority level</th><th>Status</th><th>Last updated</th></tr></thead><tbody>
      {error ? <tr><td className="rescue-management-message form-error" colSpan={8} role="alert">{error}</td></tr>
        : loading ? <tr><td className="rescue-management-message" colSpan={8} role="status">Loading assignments…</td></tr>
          : !rows.length ? <tr><td className="rescue-management-message" colSpan={8}>No assignments</td></tr>
            : rows.map((row) => {
              const status = row.status?.key === 'closed' ? { ...row.status, key: 'completed', label: 'Completed' } : row.status
              return <tr key={row.assignment_id} onClick={() => navigate(`/rescue-management/${row.assignment_id}/edit`)}>
                <td><b>{row.assignment_code}</b></td>
                <td>{row.team_name || '—'}</td>
                <td>{row.assigned_responders?.join(', ') || 'Unassigned'}</td>
                <td>{row.assigned_area || '—'}</td>
                <td>{row.assigned_at || '—'}</td>
                <td>{row.priority_label || '—'}</td>
                <td><DispatchStatusBadge status={status} /></td>
                <td>{row.last_updated_at || '—'}</td>
              </tr>
            })}
    </tbody></table></div><PaginationBar reference meta={data?.dispatches?.meta || {}} onPageChange={setPage} label="assignments" /></div>
  </section></ResponseOperationsLayout>
}
