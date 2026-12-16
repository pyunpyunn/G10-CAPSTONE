import PersonnelProfileLink from '../PersonnelProfileLink'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Plus, Search, Users, X } from 'lucide-react'
import PaginationBar from '../ui/PaginationBar'
import { StatusDot } from './RescuerAccountModal'
import { isHeadquartersTeam, teamClassification } from '../../utils/teamClassification'

const initials = (name = '') => name.replace(/^Hon\.\s*/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('') || '?'
const TEAMS_PER_PAGE = 7

const teamForm = team => ({ team_id: team?.team_id || null, team_code: team?.team_code || '', team_name: team?.team_name || '', team_type: team ? teamClassification(team.team_type, team.team_code) : '', duty_status: team?.duty_status || '', assigned_purok_id: team?.assigned_purok_id || '', leader_responder_id: team?.leader_responder_id || '', member_ids: [...(team?.member_ids || [])] })

function RescueTeamConfigModal({ isOpen, workspace, isLoading, isSaving, error, onRetry, onClose, onSave, onDelete, onShowHierarchy, embedded = false }) {
  const teams = workspace?.teams || []
  const responders = workspace?.responders || []
  const initial = teams.find(t => Number(t.team_id) === Number(workspace?.selected_team_id)) || teams[0]
  const [form, setForm] = useState(() => initial ? teamForm(initial) : { ...teamForm(), ...workspace?.form_defaults })
  const [editing, setEditing] = useState(false)
  const [localError, setLocalError] = useState('')
  const [pages, setPages] = useState({ available: 1, members: 1 })
  const [teamCategory, setTeamCategory] = useState('all')
  const [teamSearch, setTeamSearch] = useState('')
  const [teamPage, setTeamPage] = useState(() => Math.floor(Math.max(0, teams.indexOf(initial)) / TEAMS_PER_PAGE) + 1)
  if (!isOpen) return null
  const isHqTeam = isHeadquartersTeam
  const fieldTeamsCount = teams.filter(t => !isHqTeam(t.team_type, t.team_code)).length
  const hqTeamsCount = teams.filter(t => isHqTeam(t.team_type, t.team_code)).length
  const query = teamSearch.trim().toLowerCase()
  const filteredTeams = teams.filter(t => {
    const isHq = isHqTeam(t.team_type, t.team_code)
    if (teamCategory === 'field' && isHq) return false
    if (teamCategory === 'hq' && !isHq) return false
    if (query) {
      const hay = `${t.team_name || ''} ${t.team_code || ''} ${t.team_type || ''} ${t.leader_name || ''}`.toLowerCase()
      if (!hay.includes(query)) return false
    }
    return true
  })
  const teamPageCount = Math.max(1, Math.ceil(filteredTeams.length / TEAMS_PER_PAGE))
  const currentTeamPage = Math.min(teamPage, teamPageCount)
  const visibleTeams = filteredTeams.slice((currentTeamPage - 1) * TEAMS_PER_PAGE, currentTeamPage * TEAMS_PER_PAGE)
  const selected = teams.find(t => String(t.team_id) === String(form.team_id))
  const memberSet = new Set(form.member_ids.map(Number))
  const hqTeam = isHqTeam(form.team_type, form.team_code)
  const members = responders.filter(r => memberSet.has(Number(r.responder_id)))
  const available = responders.filter(r => (r.account_type === 'command_center') === hqTeam && !memberSet.has(Number(r.responder_id)) && (!r.team_id || Number(r.team_id) === Number(form.team_id)))
  const constraints = workspace?.form_constraints || {}
  const teamTypes = ['Field Rescuers', 'Headquarters']
  function choose(team) {
    setForm(teamForm(team)); setEditing(false); setLocalError(''); setPages({ available: 1, members: 1 })
    const index = filteredTeams.findIndex(candidate => String(candidate.team_id) === String(team.team_id))
    if (index >= 0) setTeamPage(Math.floor(index / TEAMS_PER_PAGE) + 1)
  }
  function startNew() { setForm({ ...teamForm(), ...workspace?.form_defaults, team_type: '', member_ids: [] }); setEditing(true); setLocalError(''); setPages({ available: 1, members: 1 }) }
  function update(key, value) {
    setForm(current => {
      if (key !== 'team_type') return { ...current, [key]: value }
      const ids = current.member_ids.filter(id => responders.some(r => Number(r.responder_id) === Number(id) && (r.account_type === 'command_center') === isHqTeam(value, current.team_code)))
      return { ...current, team_type: value, member_ids: ids, leader_responder_id: ids.map(Number).includes(Number(current.leader_responder_id)) ? current.leader_responder_id : '' }
    })
  }
  function move(responder) {
    if (responder.can_change_membership === false || responder.is_deployed) return
    const id = Number(responder.responder_id)
    const next = memberSet.has(id) ? form.member_ids.filter(x => Number(x) !== id) : [...form.member_ids, id]
    setForm(current => ({ ...current, member_ids: next, leader_responder_id: next.map(Number).includes(Number(current.leader_responder_id)) ? current.leader_responder_id : '' }))
  }
  async function submit(event) {
    event.preventDefault()
    setLocalError('')
    if (!form.team_name.trim() || !form.team_type || !form.duty_status) { setLocalError('Complete the team name, type, and duty status.'); return }
    if (form.leader_responder_id && !memberSet.has(Number(form.leader_responder_id))) { setLocalError('Select a leader from the team members.'); return }
    await onSave({ ...form, assigned_purok_id: form.assigned_purok_id || null, leader_responder_id: form.leader_responder_id || null })
  }
  function memberRows(list, pool) {
    const perPage = 8, count = Math.max(1, Math.ceil(list.length / perPage)), page = Math.min(pages[pool], count)
    return <><div>{list.slice((page - 1) * perPage, page * perPage).map(r => <div className="mr" key={r.responder_id}><span className="av s" style={{ '--c': '#203f5b' }}>{initials(r.full_name)}</span><div><span><PersonnelProfileLink id={r.responder_id}>{r.full_name}</PersonnelProfileLink></span> <em>{r.title}</em></div>{!editing && Number(form.leader_responder_id) === Number(r.responder_id) ? <span className="rt" style={{ '--c': '#7c3aed' }}>Leader</span> : !editing ? <span /> : null}{editing ? <button className="mv" type="button" aria-label={`${pool === 'available' ? 'Add' : 'Remove'} ${r.full_name}`} title={r.can_change_membership === false || r.is_deployed ? 'Deployed members are locked' : undefined} disabled={isSaving || r.can_change_membership === false || r.is_deployed} onClick={() => move(r)}>{pool === 'available' ? 'â†’' : 'â†'}</button> : <StatusDot muted={r.is_deployed}>{r.membership_status?.label || (r.is_deployed ? 'Deployed' : 'Available')}</StatusDot>}</div>)}</div>{!list.length && <div className="emp">{pool === 'members' ? 'No members' : 'No unassigned rescuers'}</div>}{count > 1 && <div className="pgr"><span>{(page - 1) * perPage + 1}â€“{Math.min(list.length, page * perPage)} of {list.length}</span><span className="sp" /><button type="button" aria-label={`Previous ${pool}`} disabled={page <= 1} onClick={() => setPages(current => ({ ...current, [pool]: page - 1 }))}>â€¹</button><button type="button" aria-label={`Next ${pool}`} disabled={page >= count} onClick={() => setPages(current => ({ ...current, [pool]: page + 1 }))}>â€º</button></div>}</>
  }
  const content = <div className="tm-team-workspace">
    {embedded && (
      <div className="tm-topbar">
        <div className="tm-topbar-pills" role="group" aria-label="Filter teams by category">
          <button
            type="button"
            className={teamCategory === 'field' ? 'on' : ''}
            aria-pressed={teamCategory === 'field'}
            disabled={isSaving}
            onClick={() => { setTeamCategory(c => c === 'field' ? 'all' : 'field'); setTeamPage(1) }}
          >
            <span>Field Rescuers</span>
            <span className="tm-pill-count">{fieldTeamsCount}</span>
          </button>
          <button
            type="button"
            className={teamCategory === 'hq' ? 'on' : ''}
            aria-pressed={teamCategory === 'hq'}
            disabled={isSaving}
            onClick={() => { setTeamCategory(c => c === 'hq' ? 'all' : 'hq'); setTeamPage(1) }}
          >
            <span>Headquarters</span>
            <span className="tm-pill-count">{hqTeamsCount}</span>
          </button>
        </div>
        <span className="sp" />
        {onShowHierarchy && (
          <button type="button" className="tm-topbar-secondary" disabled={isSaving} onClick={onShowHierarchy}>
            Annex H hierarchy
          </button>
        )}
        <button type="button" className="tm-topbar-primary" disabled={isSaving || isLoading || !workspace} onClick={startNew}>
          <span>Add team</span>
          <i><Plus size={15} /></i>
        </button>
      </div>
    )}
    {(error || localError) && <div className="tm-feedback" role="alert">{error || localError}{!workspace && <button className="bt sm" type="button" onClick={onRetry}>Retry</button>}</div>}
    {isLoading ? <div className="cd emp tm-loading-card" role="status">Loading team configurationâ€¦</div> : workspace && <>
      <div className="tw2"><aside className="cd tm-team-list" aria-label="Teams">
        <div className="ch">
          <span>Teams</span>
          <span className="tm-count-chip">{filteredTeams.length} total</span>
          {!embedded && <><span className="sp" /><button className="bt p nx sm" type="button" disabled={isSaving} onClick={startNew}>Add team</button></>}
        </div>
        <div className="tm-search-wrap">
          <Search size={13} className="tm-search-icon" aria-hidden="true" />
          <input
            type="search"
            value={teamSearch}
            disabled={isSaving}
            placeholder="Search team name or codeâ€¦"
            aria-label="Search teams"
            onChange={e => { setTeamSearch(e.target.value); setTeamPage(1) }}
          />
          {teamSearch && (
            <button type="button" className="tm-search-clear" aria-label="Clear search" onClick={() => { setTeamSearch(''); setTeamPage(1) }}>
              <X size={12} />
            </button>
          )}
        </div>
        <div className="cb">
          {editing && !form.team_id && <p className="mu" role="status">Creating a new team</p>}
          {visibleTeams.map(team => <button className={`tr${Number(team.team_id) === Number(form.team_id) ? ' on' : ''}`} type="button" key={team.team_id} disabled={isSaving} aria-pressed={Number(team.team_id) === Number(form.team_id)} onClick={() => choose(team)}>
            <b>{team.team_name}</b><em>{team.team_code}</em>
            <span className="s"><span>{isHqTeam(team.team_type, team.team_code) ? 'Headquarters' : 'Field team'}</span><span><b>{team.member_count || 0}</b> members</span></span>
          </button>)}
          {!filteredTeams.length && <div className="emp">No teams{(teamSearch || teamCategory !== 'all') ? ' match your filter' : ''}</div>}
        </div>
        <nav aria-label="Team list pagination">
          <PaginationBar reference label="teams" meta={{ current_page: currentTeamPage, per_page: TEAMS_PER_PAGE, total: filteredTeams.length, last_page: teamPageCount }} onPageChange={setTeamPage} />
        </nav>
      </aside>
      <section className="cd tm-team-panel">{!embedded && onShowHierarchy && <div className="annex-h-view-switch"><button type="button" disabled={isSaving} onClick={onShowHierarchy}>Annex H hierarchy</button></div>}{!editing ? selected ? <><div className="th"><span className="tt">{selected.team_name}</span><span className="cdc">{selected.team_code}</span><StatusDot muted={/off|disabled/i.test(selected.duty_status)}>{selected.duty_status_display?.label || selected.duty_status}</StatusDot><span className="sp" /><button className="bt sm" type="button" disabled={isSaving} onClick={() => setEditing(true)}>Update team</button><button className="bt d sm" type="button" disabled={isSaving || !selected.can_delete} title={!selected.can_delete ? 'Teams with active assignments or deployed members cannot be deleted' : undefined} onClick={() => onDelete(selected.team_id, selected.team_name)}>Delete team</button></div><div className="tm-kpi-strip"><div className="tm-kpi"><small>Leader</small><b>{selected.leader_name || 'Unassigned'}</b></div><div className="tm-kpi"><small>Type</small><b>{selected.team_type || 'â€”'}</b></div><div className="tm-kpi"><small>Assigned area</small><b>{selected.assigned_purok || 'Barangay-wide'}</b></div></div><div className="tm-members-head"><Users size={13} aria-hidden="true" /><span>Team members</span><span className="tm-count-chip">{members.length}</span></div>{memberRows(members, 'members')}</> : <div className="emp">Select a team or add a new team.</div> : <form className="tm-team-form" onSubmit={submit}><div className="th"><span className="tt">{form.team_id ? 'Update team' : 'New team'}</span>{!form.team_id && <span className="rt" style={{ '--c': '#0ea5e9' }}>New</span>}</div><fieldset disabled={isSaving}><div className="fg"><label className="fl s3"><span>Team name</span><input {...constraints.team_name} required value={form.team_name} onChange={e => update('team_name', e.target.value)} /></label><label className="fl s3"><span>Team code</span><input disabled value={form.team_code} placeholder="Assigned on save" /></label><label className="fl s2"><span>Type</span><select required value={form.team_type} onChange={e => update('team_type', e.target.value)}><option value="">Select</option>{teamTypes.map(type => <option key={type} value={type}>{type}</option>)}</select></label><label className="fl s2"><span>Duty status</span><select required value={form.duty_status} onChange={e => update('duty_status', e.target.value)}><option value="">Select</option>{(workspace.duty_statuses || []).map(status => <option key={status.key} value={status.key}>{status.label}</option>)}</select></label><label className="fl s2"><span>Assigned area</span><select value={form.assigned_purok_id} onChange={e => update('assigned_purok_id', e.target.value)}><option value="">Barangay-wide</option>{(workspace.puroks || []).map(purok => <option key={purok.address_id} value={purok.address_id}>{purok.label}</option>)}</select></label><label className="fl s6"><span>Team leader</span><select value={form.leader_responder_id} onChange={e => update('leader_responder_id', e.target.value)}><option value="">Select</option>{members.map(r => <option key={r.responder_id} value={r.responder_id}>{r.full_name}</option>)}</select></label></div></fieldset><div className="xf"><div className="xl"><div className="xh">Available<span className="sp" />{available.length}</div>{memberRows(available, 'available')}</div><div className="xl"><div className="xh">Members<span className="sp" />{members.length}</div>{memberRows(members, 'members')}</div></div><div className="tm-team-actions"><button className="bt" type="button" disabled={isSaving} onClick={() => { if (selected) choose(selected); else if (teams[0]) choose(teams[0]); else { setEditing(false); setLocalError('') } }}>Cancel</button><button className="bt p nx" type="submit" disabled={isSaving}>{isSaving ? 'Savingâ€¦' : 'Save team'}</button></div></form>}</section>
      </div>
    </>}
  </div>
  return embedded ? content : createPortal(<div className="tm-page tm-teams-page ov on"><div className="md" role="dialog" aria-modal="true" aria-label="Team management"><div className="mh2"><h3>Team Management</h3><span className="sp" /><button className="x" onClick={onClose} aria-label="Close">Ã—</button></div>{content}</div></div>, document.body)
}

export { RescueTeamConfigModal as default };

