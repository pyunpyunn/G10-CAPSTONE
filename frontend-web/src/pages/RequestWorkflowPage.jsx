import { useState } from 'react'
import { useResourceRequestsQuery } from '../state/operationsApi'
import { statusTone } from '../utils/statusPalette'
import { useLocation, useNavigate, useOutletContext } from 'react-router-dom'
import {
  AlertCircle,
  Box,
  CheckCircle2,
  Clock,
  Eye,
  Loader2,
  MapPin,
  Plus,
  RotateCw,
  Truck,
  Undo2,
  User,
  X,
} from 'lucide-react'
import {
  cancelResourceRequest,
  returnResourceRequest,
  validateResourceRequest,
  forwardResourceRequest,
} from '../api/resourceRequestApi'
import {
  buildReturnPayload,
  buildValidationPayload,
  buildForwardPayload,
  resourceRequestErrorMessage,
} from '../utils/resourceRequestHelpers'

import PageHeader from '../components/ui/PageHeader'
import DataFilterBar from '../components/ui/DataFilterBar'
import PaginationBar from '../components/ui/PaginationBar'
import Badge from '../components/ui/Badge'
import EmptyState from '../components/ui/EmptyState'
import LoadingState from '../components/ui/LoadingState'
import { canApproveRequests } from '../utils/personnelAccess'
import ResourceRequestDetailDrawer from '../components/resources/ResourceRequestDetailDrawer'

// Format quantity and unit matching Request Types inventory UI
function getQuantityParts(quantity, unit, fallbackText) {
  const qty = Number(quantity) || (fallbackText ? parseInt(fallbackText, 10) : 1) || 1
  let rawUnit = unit
  if (!rawUnit && fallbackText) {
    rawUnit = fallbackText.replace(/^[0-9.]+\s*/, '')
  }
  rawUnit = (rawUnit || 'units').trim().toLowerCase()

  if (qty === 1) {
    if (rawUnit === 'kits' || rawUnit === 'kit') return { qty: 1, unit: 'kit' }
    if (rawUnit === 'boxes' || rawUnit === 'box') return { qty: 1, unit: 'box' }
    if (rawUnit === 'packs' || rawUnit === 'pack') return { qty: 1, unit: 'pack' }
    if (rawUnit === 'pieces' || rawUnit === 'pcs' || rawUnit === 'piece') return { qty: 1, unit: 'piece' }
    if (rawUnit === 'units' || rawUnit === 'unit') return { qty: 1, unit: 'unit' }
    if (rawUnit.endsWith('s') && !rawUnit.endsWith('ss')) return { qty: 1, unit: rawUnit.slice(0, -1) }
    return { qty: 1, unit: rawUnit }
  }

  // Plural
  if (rawUnit === 'kit') return { qty, unit: 'kits' }
  if (rawUnit === 'box') return { qty, unit: 'boxes' }
  if (rawUnit === 'pack') return { qty, unit: 'packs' }
  if (rawUnit === 'piece') return { qty, unit: 'pieces' }
  if (rawUnit === 'unit') return { qty, unit: 'units' }
  if (!rawUnit.endsWith('s')) return { qty, unit: `${rawUnit}s` }
  return { qty, unit: rawUnit }
}

// Origin source badge helper
function getSourceBadge(source) {
  const key = (source?.key || '').toLowerCase()
  const rawLabel = (source?.label || '').toLowerCase()

  if (key.includes('mobile') || rawLabel.includes('mobile') || rawLabel.includes('rescuer')) {
    return { className: 'channel-chip mobile', label: 'Rescuer Mobile' }
  }
  if (key.includes('evatrack') || rawLabel.includes('evatrack') || rawLabel.includes('center')) {
    return { className: 'channel-chip evatrack', label: 'EvaTrack Center' }
  }
  if (key.includes('field') || rawLabel.includes('field')) {
    return { className: 'channel-chip field', label: 'Field Unit' }
  }
  return { className: 'channel-chip hq', label: 'HQ Desk' }
}

// Evacuation area formatter helper — uses looked-up evacuation center name from evacuation_centers
function formatEvacuationArea(area) {
  const rawLabel = (area?.label || '').trim()
  const meta = (area?.meta || '').trim()
  const isUnrecorded = !rawLabel || rawLabel.toLowerCase() === 'area not recorded'

  if (isUnrecorded) {
    return {
      title: 'Not specified',
      subtitle: meta || '',
    }
  }

  return {
    title: rawLabel,
    subtitle: meta || '',
  }
}

export default function RequestWorkflowPage() {
  const { user } = useOutletContext()
  const canApprove = canApproveRequests(user)
  const location = useLocation()
  const navigate = useNavigate()
  const external = location.pathname === '/external-requests'

  // Filter States
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [source, setSource] = useState('all')
  const [status, setStatus] = useState('all')
  const [monitoringStatus, setMonitoringStatus] = useState('acknowledged')
  const [urgency, setUrgency] = useState('all')

  // Live Tracking Drawer & Action States
  const [inspectingRequest, setInspectingRequest] = useState(null)
  const [drawerMode, setDrawerMode] = useState('view') // 'view' | 'tracking'
  const [isProcessing, setIsProcessing] = useState(false)
  const [successToast, setSuccessToast] = useState(null)

  // Return Request Remark Modal State (max 100 chars)
  const [returningRequest, setReturningRequest] = useState(null)
  const [returnReason, setReturnReason] = useState('')
  const [returnError, setReturnError] = useState('')
  const [isReturning, setIsReturning] = useState(false)

  const handleViewRequest = (row) => {
    setDrawerMode('view')
    setInspectingRequest(row)
  }

  const handleTrackLive = (row) => {
    setDrawerMode('tracking')
    setInspectingRequest(row)
  }

  const activeQueryStatus = external ? status : monitoringStatus

  const { data, error: queryError, isFetching: loading, refetch: refresh } = useResourceRequestsQuery({
    page, per_page: 10, search, urgency,
    status: activeQueryStatus.startsWith('resource:') ? 'all' : activeQueryStatus,
    status_id: activeQueryStatus.startsWith('resource:') ? activeQueryStatus.slice('resource:'.length) : undefined,
    source: source === 'all' ? undefined : source,
    workflow: external ? 'approval' : 'monitoring',
  }, { pollingInterval: 30000, skipPollingIfUnfocused: true })
  const error = queryError?.message || ''
  const isInitialLoading = loading && !data
  const hasBlockingError = Boolean(error && !data)
  // Navigate to editor/viewer
  const open = (row, mode) =>
    navigate(`/resources-requests/${row.request_id}/${mode}`, {
      state: { returnTo: location.pathname },
    })

  // Open Return Remark Modal (used from row Return icon & View Request drawer)
  const handleOpenReturnModal = (req) => {
    setReturningRequest(req)
    setReturnReason('')
    setReturnError('')
  }

  const handleCloseReturnModal = () => {
    if (isReturning) return
    setReturningRequest(null)
    setReturnReason('')
    setReturnError('')
  }

  const handleSubmitReturn = async (event) => {
    event.preventDefault()
    if (!returningRequest) return

    const trimmedReason = returnReason.trim()
    if (!trimmedReason) {
      setReturnError('Please enter a remark or reason for returning this request.')
      return
    }
    if (trimmedReason.length > 100) {
      setReturnError('Return reason must not exceed 100 characters.')
      return
    }

    setIsReturning(true)
    setReturnError('')
    try {
      await returnResourceRequest(
        returningRequest.request_id,
        buildReturnPayload({ validation_notes: trimmedReason })
      )
      const reqId = returningRequest.request_id
      setReturningRequest(null)
      setReturnReason('')
      setSuccessToast(`Request #${reqId} has been returned.`)
      setTimeout(() => setSuccessToast(null), 5000)
      refresh()
    } catch (err) {
      setReturnError(resourceRequestErrorMessage(err, 'Failed to return request.'))
    } finally {
      setIsReturning(false)
    }
  }

  // Drawer Action Handlers (Validate & Forward to TrackingAid)
  const handleValidateAndForwardFromDrawer = async (req) => {
    setIsProcessing(true)
    try {
      await validateResourceRequest(
        req.request_id,
        buildValidationPayload({ validation_status: 'verified', validation_notes: 'Verified via Inspection Drawer' })
      )
      await forwardResourceRequest(
        req.request_id,
        buildForwardPayload({ forward_notes: 'Forwarded to TrackingAid via Inspection Drawer' })
      )
      setInspectingRequest(null)
      setSuccessToast(`Request #${req.request_id} successfully approved and forwarded to TrackingAid!`)
      setTimeout(() => setSuccessToast(null), 5000)
      refresh()
    } catch (err) {
      console.error(err)
      alert(err.message || 'Failed to approve request.')
    } finally {
      setIsProcessing(false)
    }
  }

  const handleReturnFromDrawer = (req) => {
    setInspectingRequest(null)
    if (external) {
      handleOpenReturnModal(req)
    } else {
      open(req, 'return')
    }
  }

  const handleCancelFromDrawer = async (req) => {
    const confirmed = window.confirm(`Are you sure you want to cancel Request #${req.request_id}?`)
    if (!confirmed) return
    setIsProcessing(true)
    try {
      await cancelResourceRequest(req.request_id, { validation_notes: 'Cancelled from Inspection Drawer' })
      setInspectingRequest(null)
      setSuccessToast(`Request #${req.request_id} has been cancelled.`)
      setTimeout(() => setSuccessToast(null), 5000)
      refresh()
    } catch (err) {
      console.error(err)
      alert(err.message || 'Failed to cancel request.')
    } finally {
      setIsProcessing(false)
    }
  }

  // Summary counts
  const summary = data?.summary || {}
  const rawRequests = data?.requests?.data
  const totalCount = data?.requests?.total ?? rawRequests?.length ?? 0

  const filteredRequests = rawRequests || []

  const hasActiveFilters = search || source !== 'all' || (external ? status !== 'all' : monitoringStatus !== 'acknowledged') || urgency !== 'all'

  const handleResetFilters = () => {
    setSearch('')
    setSource('all')
    setStatus('all')
    setMonitoringStatus('acknowledged')
    setUrgency('all')
    setPage(1)
  }

  const filtersConfig = [
    ...(external ? [{
      id: 'source',
      label: 'Source',
      value: source,
      onChange: (value) => { setSource(value); setPage(1) },
      options: [
        { value: 'all', label: 'All sources' },
        { value: 'rescuer_mobile', label: 'Rescuer Mobile' },
        { value: 'evatrack', label: 'EvaTrack' },
        { value: 'hq_desk', label: 'HQ Desk' },
        { value: 'field_team', label: 'Field Teams' },
      ],
    }] : []),
    {
      id: 'priority',
      label: 'Priority',
      value: urgency,
      onChange: (value) => { setUrgency(value); setPage(1) },
      options: [
        { value: 'all', label: 'All priorities' },
        ...(data?.options?.urgencies || []).map(item => ({ value: item.key, label: item.label })),
      ],
    },
    ...(!external ? [{
      id: 'status',
      label: 'Status',
      value: monitoringStatus,
      onChange: (value) => { setMonitoringStatus(value); setPage(1) },
      options: [
        { value: 'all', label: 'All statuses' },
        { value: 'acknowledged', label: 'Acknowledged' },
        { value: 'approved', label: 'Approved' },
        { value: 'rejected', label: 'Rejected' },
        { value: 'delivered', label: 'Delivered' },
      ],
    }] : []),
  ]

  return (
    <main className="ops-page resources-page">
      {/* ResQperation Native Page Header */}
      <PageHeader
        title={external ? 'External Requests' : 'Request Monitoring'}
        subtitle={data?.active_event?.name || (external ? 'Inbound relief requests for command review' : 'Active relief fulfillment and handoff tracking')}
      />

      {isInitialLoading && <LoadingState />}
      {hasBlockingError && <div className="form-error" role="alert">{error}</div>}

      {!isInitialLoading && !hasBlockingError && (
        <>
          {/* Standby strip if no active disaster event */}
          {!loading && !error && !data?.active_event && (
            <div className="standby-strip">
              <strong>No active disaster event</strong>
              <span>Requests will be tracked against general relief inventory and depot reserves.</span>
            </div>
          )}

          {/* Success Notification Banner */}
          {successToast && (
            <div className="ra-success" role="status">
              <CheckCircle2 size={16} style={{ color: '#16a34a', flexShrink: 0 }} />
              <span>{successToast}</span>
            </div>
          )}

          {error && <div className="form-error" role="alert">{error}</div>}

          {/* Top Toolbar: External matches Request Types (Filter top-left + Status pills beside Filter, no Refresh button) */}
          {external ? (
            <div className="req-types-toolbar">
              <div className="req-types-toolbar-left">
                <DataFilterBar
                  className="dispatch-inline-filter req-types-inline-filter"
                  filters={filtersConfig}
                  onReset={handleResetFilters}
                />

                <div className="rr-stat-strip" aria-label="Request statistics summary">
                  <div className="rr-stat-pill" title="Awaiting verification">
                    <span className="pill-dot is-blue" />
                    <span className="pill-k">Pending</span>
                    <span className="pill-v">
                      {Number(summary.needs_validation ?? 0).toLocaleString()}
                    </span>
                  </div>
                  <div className="rr-stat-pill" title="Validated by command">
                    <span className="pill-dot is-amber" />
                    <span className="pill-k">Validated</span>
                    <span className="pill-v">
                      {Number(summary.verified ?? 0).toLocaleString()}
                    </span>
                  </div>
                  <div className="rr-stat-pill" title="Warehouse handoffs">
                    <span className="pill-dot is-green" />
                    <span className="pill-k">To Depot</span>
                    <span className="pill-v">
                      {Number(summary.forwarded_today ?? 0).toLocaleString()}
                    </span>
                  </div>
                  <div className="rr-stat-pill" title="All logged intake requests">
                    <span className="pill-dot is-gray" />
                    <span className="pill-k">Total Inbound</span>
                    <span className="pill-v">
                      {Number(summary.total_requests ?? totalCount).toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Request Monitoring Status Tabs (Acknowledged, Approved, Rejected, Delivered) + Add New Request (no Refresh button) */}
              <div className="account-management-tabs-row">
                <div className="account-management-tabs" role="tablist" aria-label="Request monitoring statuses">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={monitoringStatus === 'acknowledged'}
                    className={monitoringStatus === 'acknowledged' ? 'active' : ''}
                    onClick={() => { setMonitoringStatus('acknowledged'); setPage(1) }}
                  >
                    Acknowledged
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={monitoringStatus === 'approved'}
                    className={monitoringStatus === 'approved' ? 'active' : ''}
                    onClick={() => { setMonitoringStatus('approved'); setPage(1) }}
                  >
                    Approved
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={monitoringStatus === 'rejected'}
                    className={monitoringStatus === 'rejected' ? 'active' : ''}
                    onClick={() => { setMonitoringStatus('rejected'); setPage(1) }}
                  >
                    Rejected
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={monitoringStatus === 'delivered'}
                    className={monitoringStatus === 'delivered' ? 'active' : ''}
                    onClick={() => { setMonitoringStatus('delivered'); setPage(1) }}
                  >
                    Delivered
                  </button>
                </div>

                <div className="account-management-tabs-actions">
                  <button
                    type="button"
                    className="button review"
                    onClick={() => navigate('/resources-requests/new')}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    <Plus size={15} />
                    <span>Add New Request</span>
                  </button>
                </div>
              </div>

              {/* Filter & 4 Status Pills matching Request Types page (Filter left + Statuses right beside Filter) */}
              <div className="req-types-toolbar">
                <div className="req-types-toolbar-left">
                  <DataFilterBar
                    className="dispatch-inline-filter req-types-inline-filter"
                    filters={filtersConfig}
                    onReset={handleResetFilters}
                  />

                  <div className="rr-stat-strip" aria-label="Request monitoring status summary">
                    <div className="rr-stat-pill" title="Received and acknowledged by TrackingAid">
                      <span className="pill-dot is-blue" />
                      <span className="pill-k">Acknowledged</span>
                      <span className="pill-v">
                        {Number(summary.acknowledged_count ?? 0).toLocaleString()}
                      </span>
                    </div>
                    <div className="rr-stat-pill" title="Approved and forwarded to TrackingAid">
                      <span className="pill-dot is-green" />
                      <span className="pill-k">Approved</span>
                      <span className="pill-v">
                        {Number(summary.approved_count ?? 0).toLocaleString()}
                      </span>
                    </div>
                    <div className="rr-stat-pill" title="Rejected - returned with remark">
                      <span className="pill-dot is-red" />
                      <span className="pill-k">Rejected</span>
                      <span className="pill-v">
                        {Number(summary.rejected_count ?? summary.returned ?? 0).toLocaleString()}
                      </span>
                    </div>
                    <div className="rr-stat-pill" title="Closed and completed by TrackingAid">
                      <span className="pill-dot is-amber" />
                      <span className="pill-k">Delivered</span>
                      <span className="pill-v">
                        {Number(summary.delivered_count ?? summary.delivered ?? 0).toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Main Content: Native ResQperation Panel matching Request Types UI */}
          <section className="panel" aria-label={external ? 'For Approval Request List' : 'Request Monitoring List'}>
            <div className="panel-head">
              <span className="panel-title">
                {external
                  ? 'For Approval Request List'
                  : monitoringStatus === 'acknowledged'
                    ? 'Acknowledged Requests'
                    : monitoringStatus === 'approved'
                      ? 'Approved Requests'
                      : monitoringStatus === 'rejected'
                        ? 'Rejected Requests'
                        : monitoringStatus === 'delivered'
                          ? 'Delivered Requests'
                          : 'Monitored Requests'}
              </span>
              <span className="rr-subtle">
                {filteredRequests.length} of {totalCount} records
              </span>
            </div>

            <div className="tbl-wrap compact-table">
              <table>
                <thead>
                  {external ? (
                    <tr>
                      <th>Request ID</th>
                      <th>Requestor</th>
                      <th>Resource Needed</th>
                      <th>Quantity</th>
                      <th>Evacuation Area</th>
                      <th>Description</th>
                      <th>Status</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  ) : (
                    <tr>
                      <th>Request ID</th>
                      <th>Requestor</th>
                      <th>Resource Needed</th>
                      <th>Quantity</th>
                      <th>Evacuation Area</th>
                      <th>Description</th>
                      <th>Status</th>
                      <th>Tracking Reference</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  )}
                </thead>
                <tbody>
                  {loading && filteredRequests.length === 0 ? (
                    <tr>
                      <td colSpan={external ? 8 : 9} style={{ textAlign: 'center', padding: '36px 16px' }}>
                        <LoadingState label="Loading requests..." />
                      </td>
                    </tr>
                  ) : filteredRequests.length === 0 ? (
                    <tr>
                      <td colSpan={external ? 8 : 9} style={{ textAlign: 'center', padding: '36px 16px' }}>
                        <EmptyState
                          title="No resource requests found"
                          message={
                            hasActiveFilters
                              ? 'No requests match your current search and filter criteria.'
                              : external
                                ? 'No external requests currently require approval.'
                                : 'No requests found in this monitoring status.'
                          }
                        />
                      </td>
                    </tr>
                  ) : (
                    filteredRequests.map((row) => {
                      const monitoringState = row.monitoring_status || {
                        key: row.status?.key || 'approved',
                        label: row.status?.label || 'Approved',
                        tone: statusTone(row.status?.key),
                      }
                      const isCompleted = monitoringState.key === 'delivered' || row.validation?.key === 'fulfilled'
                      const isRejectedRow = monitoringState.key === 'rejected'
                      const sourceBadge = getSourceBadge(row.request_source)
                      const areaInfo = formatEvacuationArea(row.area)
                      const qtyParts = getQuantityParts(row.need?.quantity, row.need?.unit, row.need?.quantity_text)

                      return (
                        <tr key={row.request_id}>
                          {/* Request ID & Timestamp */}
                          <td>
                            <strong style={{ fontFamily: 'monospace', color: 'var(--color-text-1)', fontSize: '13px', whiteSpace: 'nowrap' }}>
                              #{row.request_id}
                            </strong>
                            <div style={{ fontSize: '11px', color: 'var(--color-text-3)', display: 'flex', alignItems: 'center', gap: '4px', marginTop: '2px', whiteSpace: 'nowrap' }}>
                              <Clock size={10} />
                              <span>{row.created_at || 'Recently submitted'}</span>
                            </div>
                          </td>

                          {/* Requestor */}
                          <td>
                            <div style={{ fontWeight: 600, color: 'var(--color-text-1)', fontSize: '12.5px', display: 'flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap' }}>
                              <User size={11} style={{ color: 'var(--color-text-3)', flexShrink: 0 }} />
                              <span>{row.requestor_name || row.requested_by || 'Disaster Staff'}</span>
                            </div>
                            <div style={{ fontSize: '11px', color: 'var(--color-text-3)', marginTop: '2px', whiteSpace: 'nowrap' }}>
                              {sourceBadge.label}
                            </div>
                          </td>

                          {/* Resource Needed (includes resource_type and item_name) */}
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <div
                                className="card-category-icon-box"
                                style={{ width: '28px', height: '28px', borderRadius: '6px', flexShrink: 0 }}
                              >
                                <Box size={15} strokeWidth={2.2} />
                              </div>
                              <div>
                                <div style={{ fontWeight: 650, color: 'var(--color-text-1)', fontSize: '13px', whiteSpace: 'nowrap' }}>
                                  {row.need?.item_name || row.need?.type || 'Supplies'}
                                </div>
                                {row.need?.item_name && row.need?.type && row.need.item_name !== row.need.type && (
                                  <div style={{ fontSize: '11px', color: 'var(--color-text-3)', whiteSpace: 'nowrap' }}>
                                    {row.need.type}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>

                          {/* Quantity */}
                          <td>
                            <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px', whiteSpace: 'nowrap' }}>
                              <strong style={{ fontSize: '14px', color: 'var(--color-text-1)' }}>
                                {qtyParts.qty}
                              </strong>
                              <span style={{ fontSize: '11px', color: 'var(--color-text-3)' }}>
                                {qtyParts.unit}
                              </span>
                            </div>
                          </td>

                          {/* Evacuation Area (looked up by evacuation_center_id -> evacuation center name) */}
                          <td>
                            <div style={{ fontWeight: 600, color: 'var(--color-text-2)', fontSize: '12.5px' }}>
                              {areaInfo.title}
                            </div>
                            {areaInfo.subtitle && (
                              <div style={{ fontSize: '11px', color: 'var(--color-text-3)', display: 'flex', alignItems: 'center', gap: '3px', marginTop: '2px' }}>
                                <MapPin size={10} style={{ flexShrink: 0 }} />
                                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '180px' }} title={areaInfo.subtitle}>
                                  {areaInfo.subtitle}
                                </span>
                              </div>
                            )}
                          </td>

                          {/* Description (and return remark when rejected) */}
                          <td>
                            <div
                              className="rr-description-cell"
                              title={row.description || 'No description provided'}
                            >
                              {row.description?.trim() ? row.description : '—'}
                            </div>
                            {!external && isRejectedRow && row.validation_notes && (
                              <div className="rr-return-remark-tag" title={`Return remark: ${row.validation_notes}`}>
                                Remark: {row.validation_notes}
                              </div>
                            )}
                          </td>

                          {/* Status */}
                          <td>
                            {external ? (
                              <Badge tone={row.validation?.tone || 'gray'}>
                                {row.validation?.label || 'Pending'}
                              </Badge>
                            ) : (
                              <Badge tone={monitoringState.tone || statusTone(monitoringState.key)}>
                                {monitoringState.label}
                              </Badge>
                            )}
                          </td>

                          {/* Tracking Reference (Monitoring only) */}
                          {!external && (
                            <td>
                              <div
                                style={{ fontSize: '12px', fontWeight: 600, color: 'var(--color-text-2)', cursor: 'pointer', whiteSpace: 'nowrap' }}
                                onClick={() => handleTrackLive(row)}
                                title="Inspect live tracking"
                              >
                                {row.handoff?.label || 'Awaiting handoff'}
                              </div>
                              {(row.handoff?.tracking_reference || row.tracking_reference) && (
                                <div style={{ fontSize: '10.5px', color: '#0284c7', fontFamily: 'monospace' }}>
                                  Ref: {row.handoff?.tracking_reference || row.tracking_reference}
                                </div>
                              )}
                            </td>
                          )}

                          {/* Actions */}
                          <td style={{ textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', justifyContent: 'flex-end', whiteSpace: 'nowrap' }}>
                              {external ? (
                                <>
                                  <button
                                    type="button"
                                    className="rr-icon-action-btn"
                                    onClick={() => handleViewRequest(row)}
                                    data-tooltip="View Request"
                                    title="View Request"
                                    aria-label="View Request"
                                  >
                                    <Eye size={15} />
                                  </button>
                                  {canApprove && (
                                    <button
                                      type="button"
                                      className="rr-icon-action-btn is-danger"
                                      onClick={() => handleOpenReturnModal(row)}
                                      disabled={isProcessing}
                                      data-tooltip="Return Request"
                                      title="Return Request"
                                      aria-label="Return Request"
                                    >
                                      <Undo2 size={15} />
                                    </button>
                                  )}
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    className="rr-icon-action-btn"
                                    onClick={() => handleTrackLive(row)}
                                    data-tooltip="Live Tracking"
                                    title="Live Tracking"
                                    aria-label="Live Tracking"
                                  >
                                    <Truck size={15} />
                                  </button>
                                  <button
                                    type="button"
                                    className="rr-icon-action-btn"
                                    onClick={() => handleViewRequest(row)}
                                    data-tooltip="View Request"
                                    title="View Request"
                                    aria-label="View Request"
                                  >
                                    <Eye size={15} />
                                  </button>
                                  {canApprove && isCompleted && (
                                    <button
                                      type="button"
                                      className="rr-icon-action-btn"
                                      onClick={() => open(row, 'return')}
                                      data-tooltip="Return Assets"
                                      title="Return Assets"
                                      aria-label="Return Assets"
                                    >
                                      <RotateCw size={15} />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div style={{ padding: '8px 14px', borderTop: '1px solid var(--color-border)' }}>
              <PaginationBar meta={data?.requests || {}} onPageChange={setPage} label="requests" />
            </div>
          </section>
        </>
      )}

      {/* Live Tracking & Handoff Inspection Drawer */}
      <ResourceRequestDetailDrawer
        request={inspectingRequest}
        isOpen={Boolean(inspectingRequest)}
        mode={drawerMode}
        onClose={() => setInspectingRequest(null)}
        onValidateAndForward={handleValidateAndForwardFromDrawer}
        onReturn={handleReturnFromDrawer}
        onCancel={handleCancelFromDrawer}
        onEdit={(req) => open(req, 'view')}
        canApprove={canApprove}
        isProcessing={isProcessing}
      />

      {/* Return Request Remark Modal (max 100 chars) */}
      {returningRequest && (
        <div className="modal-backdrop" role="presentation" onClick={handleCloseReturnModal}>
          <section
            className="modal-panel return-request-modal"
            role="dialog"
            aria-modal="true"
            aria-label={`Return Request ${returningRequest.request_id}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-head">
              <h2>Return Request #{returningRequest.request_id}</h2>
              <button
                type="button"
                className="modal-close"
                aria-label="Close modal"
                onClick={handleCloseReturnModal}
                disabled={isReturning}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmitReturn} className="modal-form" noValidate>
              <div className="modal-body">
                {returnError && (
                  <div className="form-error-banner" role="alert" style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '12px' }}>
                    <AlertCircle size={14} style={{ flexShrink: 0 }} />
                    <span>{returnError}</span>
                  </div>
                )}

                <div className="rr-return-summary">
                  <strong>{returningRequest.need?.item_name || returningRequest.need?.type || 'Resource Request'}</strong>
                  <span>
                    {returningRequest.need?.quantity_text || `${returningRequest.need?.quantity || 1} units`}
                    {returningRequest.area?.label && returningRequest.area.label !== 'Area not recorded'
                      ? ` · ${returningRequest.area.label}`
                      : ''}
                  </span>
                </div>

                <div className="form-field full-width" style={{ marginTop: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                    <label htmlFor="return-reason-input" style={{ margin: 0 }}>
                      Remark / Reason for Return <span className="req-star">*</span>
                    </label>
                    <span className={`rr-char-counter ${returnReason.length >= 100 ? 'is-limit' : ''}`}>
                      {returnReason.length}/100
                    </span>
                  </div>
                  <textarea
                    id="return-reason-input"
                    rows={3}
                    maxLength={100}
                    value={returnReason}
                    onChange={(event) => {
                      setReturnReason(event.target.value.slice(0, 100))
                      if (returnError) setReturnError('')
                    }}
                    placeholder="Enter remark or reason for returning this request (max 100 characters)..."
                    className={`form-control ${returnError ? 'is-invalid' : ''}`}
                    autoFocus
                  />
                </div>
              </div>

              <div className="modal-footer" style={{ justifyContent: 'flex-end', gap: '8px' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleCloseReturnModal}
                  disabled={isReturning}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary btn-submit-return"
                  disabled={isReturning}
                >
                  {isReturning ? (
                    <>
                      <Loader2 size={15} className="spin-icon" /> Returning...
                    </>
                  ) : (
                    <>
                      <Undo2 size={15} /> Return Request
                    </>
                  )}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </main>
  )
}
