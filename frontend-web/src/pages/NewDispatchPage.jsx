import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { X, ArrowRight } from 'lucide-react'
import { completeDispatch, createDispatch, getDispatchDashboard, getDispatch, getSitioPriorities, updateDispatch } from '../api/dispatchApi'
import { ResponseOperationsLayout } from '../components/ui/PageHeader'
import DispatchModalForm from '../components/dispatch/DispatchModalForm'
import RescueManagementPage from './RescueManagementPage'
import { useModuleData } from '../utils/useModuleData'
import { buildDispatchAreaGroups, defaultForm, getSaveMessage, planSelectedAreaResponders, shuffleDispatchItems, splitCoverageHouseholds } from '../utils/dispatchHelpers'

export default function NewDispatchPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const { assignmentId } = useParams()
  const id = assignmentId || location.state?.dispatch?.assignment_id
  const sitioParam = new URLSearchParams(location.search).get('sitio_id')
  const initialSitio = /^[1-9]\d*$/.test(sitioParam || '') ? sitioParam : location.state?.selectedSitio?.sitio_id
  const loader = useCallback(async () => {
    const [workspace, priorities, detail] = await Promise.all([getDispatchDashboard({ status: 'active', per_page: 100, ...(initialSitio ? { sitio_id: initialSitio } : {}) }), getSitioPriorities(), id ? getDispatch(id) : null])
    const groups = buildDispatchAreaGroups(Array.isArray(priorities) ? priorities : [], workspace?.risk_areas || [])
    return { workspace, groups, detail }
  }, [id, initialSitio])
  const { data, error, loading, refresh } = useModuleData(loader, ['dispatch', 'households', 'disasters'])
  const close = useCallback(() => navigate(location.state?.from || '/rescue-management'), [navigate, location.state])
  useEffect(() => {
    const keyboard = (event) => { if (event.key === 'Escape' && !document.querySelector('.detail-overlay')) close() }
    document.addEventListener('keydown', keyboard)
    return () => document.removeEventListener('keydown', keyboard)
  }, [close])
  if (id) return <ResponseOperationsLayout active={2}><section className="pg on dispatch-editor-page">
    {loading || error
      ? <div className="md dispatch-editor-full-page">
        <div className="mh2"><h3>Update Dispatch Assignment</h3><span className="sp" /><button className="x" type="button" aria-label="Back to dispatches" onClick={close}><X size={16} /></button></div>
        <div className="as">{loading ? <div className="empty-reference">Loading assignment…</div> : <div className="form-error" role="alert">{error}<button className="bt" type="button" onClick={refresh}>Retry</button></div>}</div>
      </div>
      : <AssignmentEditor key={`${id}-${location.key}`} workspace={data.workspace} groups={data.groups} detail={data.detail} initialSitio={initialSitio} initialHousehold={location.state?.selectedHousehold} close={close} fullPage />}
  </section></ResponseOperationsLayout>
  return <><RescueManagementPage />{createPortal(<div className="ro-reference ro-overlay" onClick={(event) => { if (event.currentTarget === event.target) close() }}>
    {loading || error ? <div className="md"><div className="mh2"><h3>{id ? 'Update Dispatch' : 'New Dispatch'}</h3><span className="sp" /><button className="x" type="button" aria-label="Close assignment editor" onClick={close}><X size={16} /></button></div><div className="as">{loading ? <div className="empty-reference">Loading assignment…</div> : <div className="form-error" role="alert">{error}<button className="bt" type="button" onClick={refresh}>Retry</button></div>}</div></div>
      : <AssignmentEditor key={`${id || 'new'}-${location.key}`} workspace={data.workspace} groups={data.groups} detail={data.detail} initialSitio={initialSitio} initialHousehold={location.state?.selectedHousehold} close={close} />}
  </div>, document.body)}</>
}

function AssignmentEditor({ workspace, groups, detail, initialSitio, initialHousehold, close, fullPage = false }) {
  const dispatch = detail?.dispatch
  const [groupId, setGroupId] = useState(initialSitio ? `sitio:${initialSitio}` : groups.find((group) => group.cards.some((card) => card.households?.some((household) => String(household.household_id) === String(initialHousehold?.household_id))))?.id || groups[0]?.id || '')
  const [selections, setSelections] = useState({})
  const [teamId, setTeamId] = useState('')
  const [additionalFor, setAdditionalFor] = useState(null)
  const [form, setForm] = useState({ ...defaultForm(), status: dispatch?.status?.key || 'dispatched', dispatch_notes: dispatch?.dispatch_notes || '', safe_count: dispatch?.outcomes?.safe || 0, evacuated_count: dispatch?.outcomes?.evacuated || 0, unsafe_count: dispatch?.outcomes?.unsafe || 0, pending_count: dispatch?.outcomes?.pending || 0 })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const group = groups.find((item) => item.id === groupId)
  const coverage = workspace?.sitio_coverage?.find(item => String(item.sitio_id) === String(group?.sitio_id))
  const coverageMissing = !dispatch && Boolean(group?.sitio_id) && !coverage
  const allowAssignment = !coverageMissing && (!coverage?.is_assigned || (coverage.can_add_team && additionalFor === groupId))
  const cards = useMemo(() => (group?.cards || []).map(card => {
    if (!coverage) return card
    const eligible = new Set(coverage.dispatchable_household_ids)
    const households = (card.households || []).filter(household => eligible.has(household.household_id) && household.is_available_for_dispatch)
    return { ...card, households, total_households: households.length }
  }), [group, coverage])
  const plans = useMemo(() => planSelectedAreaResponders(cards, selections, workspace?.responders || [], teamId), [cards, selections, workspace, teamId])
  const householdPlans = useMemo(() => Object.fromEntries(cards.filter((card) => plans[card.id]).map((card) => {
    const eligible = (card.households || []).filter((household) => household.is_available_for_dispatch)
    const members = plans[card.id] || []
    const split = splitCoverageHouseholds(shuffleDispatchItems(eligible), members.length)
    return [card.id, Object.fromEntries(members.map((member, index) => [member.responder_id, (split[index] || []).map((household) => household.household_id)]))]
  })), [cards, plans])
  const selected = cards.filter((card) => selections[card.id]?.some(Boolean))
  const closed = ['completed', 'cancelled'].includes(dispatch?.status?.key)
  const canDispatch = Boolean(workspace?.active_event && allowAssignment && selected.length && selected.every((card) => plans[card.id]?.length > 0 && card.households?.some((household) => household.is_available_for_dispatch)))
  function autoAssign() {
    const teams = (workspace.teams || []).filter((team) => (workspace.responders || []).some((member) => member.is_available && !member.active_assignment_id && String(member.team_id) === String(team.team_id)))
    const chosenTeam = teamId || String(shuffleDispatchItems(teams)[0]?.team_id || '')
    if (!chosenTeam) { setError('No team has available rescuers.'); return }
    const available = shuffleDispatchItems((workspace.responders || []).filter((member) => member.is_available && !member.active_assignment_id && String(member.team_id) === chosenTeam))
    if (!available.length) { setError('No available rescuers remain in the selected team.'); return }
    const next = {}
    const eligibleCards = cards.filter((card) => card.households?.some((household) => household.is_available_for_dispatch))
    if (!eligibleCards.length) { setError('No uncovered households are currently available for dispatch in this sitio.'); return }
    available.forEach((member, index) => {
      const cardId = eligibleCards[index % eligibleCards.length].id
      next[cardId] = [...(next[cardId] || []), String(member.responder_id)]
    })
    setTeamId(chosenTeam)
    setSelections(next)
    setError('')
  }
  async function syncOutcomes() {
    setError(''); setSyncing(true)
    try {
      const response = await getDispatch(dispatch.assignment_id)
      if (!response?.report_outcomes) throw new Error('Field report outcomes are currently unavailable.')
      if (!response.report_outcomes.report_count) throw new Error('No saved field reports are available for this assignment’s households.')
      setForm((current) => ({ ...current, ...Object.fromEntries(['safe_count', 'evacuated_count', 'unsafe_count', 'pending_count'].map((key) => [key, Number(response.report_outcomes[key]) || 0])) }))
    } catch (failure) { setError(failure.response?.data?.message || failure.message || 'Reports could not be synced.') }
    finally { setSyncing(false) }
  }
  async function submit(event) {
    event.preventDefault(); setError('')
    if (closed || (!dispatch && !canDispatch)) return
    setSaving(true)
    try {
      if (dispatch) {
        const body = { status: form.status, dispatch_notes: form.dispatch_notes, safe_count: Number(form.safe_count), evacuated_count: Number(form.evacuated_count), unsafe_count: Number(form.unsafe_count), pending_count: Number(form.pending_count) }
        if (form.status === 'completed') await completeDispatch(dispatch.assignment_id, body)
        else await updateDispatch(dispatch.assignment_id, body)
      } else {
        const assignments = selected.map((card) => {
          const households = card.households.filter((household) => household.is_available_for_dispatch)
          const members = plans[card.id]
          return { ...(group.sitio_id ? { sitio_id: Number(group.sitio_id) } : {}), ...(card.purok_id ? { purok_id: Number(card.purok_id) } : {}), team_id: Number(teamId), selected_responder_ids: members.map((member) => member.responder_id), assigned_area: card.area_name, household_id: null, household_ids: households.map((household) => household.household_id), household_groups: members.map((member) => householdPlans[card.id][member.responder_id]), households_to_cover: households.length, responder_count: members.length, dispatch_type: 'rescue', priority_level: card.priority || 'high', status: 'dispatched', dispatch_notes: '' }
        })
        await createDispatch({ assignments })
      }
      close()
    } catch (failure) { setError(getSaveMessage(failure)) }
    finally { setSaving(false) }
  }
  return <div className={`md${fullPage ? ' dispatch-editor-full-page' : ''}`} role={fullPage ? undefined : 'dialog'} aria-modal={fullPage ? undefined : true} aria-label={fullPage ? undefined : dispatch ? 'Update Dispatch Assignment' : 'New Dispatch'}>
    <div className="mh2"><h3>{dispatch?.assignment_code || 'New Dispatch'}</h3>{dispatch && <div className="ln"><span>Area <b>{dispatch.assigned_area}</b></span><span>Team <b>{dispatch.team_name}</b></span><span>Households <b>{dispatch.households_to_cover}</b></span></div>}<span className="sp" /><button className="x" type="button" disabled={saving} aria-label="Close assignment editor" onClick={close}><X size={16} /></button></div>
    <form className="editor-form" onSubmit={submit}>
      <DispatchModalForm editingDispatch={dispatch} groups={groups} group={group} coverage={coverage} sitioCoverage={workspace?.sitio_coverage || []} onAddTeam={() => { setAdditionalFor(groupId); setSelections({}); setTeamId('') }} allowAssignment={allowAssignment} onGroupChange={(id) => { setGroupId(id); setAdditionalFor(null); setTeamId(''); setSelections({}); setError('') }} selections={selections} teamId={teamId} onTeamChange={(team) => { setTeamId(team); setSelections({}); setError('') }} onMemberChange={(id, member) => setSelections((current) => { const selectedMembers = current[id] || []; const responderId = String(member); return selectedMembers.includes(responderId) ? current : { ...current, [id]:[...selectedMembers, responderId] } })} householdPlans={householdPlans} plans={plans} teams={workspace?.teams || []} responders={workspace?.responders || []} dispatches={workspace?.active_dispatches || []} coveredHouseholds={detail?.covered_households || []} form={form} setForm={setForm} error={error || (coverageMissing ? 'Rescue coverage could not be verified. Refresh before dispatching.' : initialSitio && !group ? 'The selected sitio is unavailable. Select another sitio explicitly to continue.' : '')} saving={saving} closed={closed} syncing={syncing} onSync={syncOutcomes} onAutoAssign={autoAssign} hasActiveEvent={Boolean(workspace?.active_event)} />
      <div className="mf">{!dispatch && <span className="mu" style={{ marginRight: 'auto', alignSelf: 'center' }}>{selected.length} puroks · {selected.reduce((sum, card) => sum + (plans[card.id]?.length || 0), 0)} rescuers · {selected.reduce((sum, card) => sum + (card.households || []).filter((household) => household.is_available_for_dispatch).length, 0)} HH</span>}<button className="bt" type="button" disabled={saving} onClick={close}>Cancel</button><button className="bt p" type="submit" disabled={saving || closed || (!dispatch && !canDispatch)}>{saving ? 'Saving…' : dispatch ? 'Save update' : coverage?.is_assigned ? 'Dispatch additional team' : 'Dispatch responders'}<i><ArrowRight size={15} /></i></button></div>
    </form>
  </div>
}
