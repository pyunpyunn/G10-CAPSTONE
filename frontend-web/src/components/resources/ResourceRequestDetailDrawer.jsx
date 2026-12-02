import { useEffect } from 'react'
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Layers,
  MapPin,
  MessageSquareText,
  Package,
  RotateCw,
  Send,
  ShieldCheck,
  SquarePen,
  Tag,
  Truck,
  Undo2,
  User,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react'
import Badge from '../ui/Badge'

export default function ResourceRequestDetailDrawer({
  request,
  isOpen,
  mode = 'view', // 'view' | 'tracking'
  onClose,
  onValidateAndForward,
  onReturn,
  onCancel,
  onEdit,
  canApprove = false,
  isProcessing = false,
}) {
  useEffect(() => {
    if (!isOpen) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose?.()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen || !request) return null

  const handoffStep = getHandoffStep(request)
  const isAwaitingApproval = request.validation?.key === 'needs_validation'
  const isReturned = request.validation?.key === 'returned'
  const isTrackingMode = mode === 'tracking'

  const itemTitle = request.need?.item_name || request.need?.type || 'Resource Request'
  const resourceType = request.need?.type || '—'
  const itemName = request.need?.item_name || '—'
  const quantityDisplay = formatQuantityText(
    request.need?.quantity,
    request.need?.unit,
    request.need?.quantity_text,
  )
  const evacuationAreaName =
    request.area?.label && request.area.label.toLowerCase() !== 'area not recorded'
      ? request.area.label
      : 'Not specified'
  const requestorDisplay =
    request.requestor_name || request.requested_by || 'Not recorded'
  const categoryDisplay =
    request.category?.label || request.request_category?.label || 'Resource'
  const sourceDisplay =
    request.request_source?.label || 'Manual Entry'

  const tableFields = [
    { label: 'Request ID', value: `#${request.request_id}`, mono: true, icon: Tag },
    { label: 'Request Source', value: sourceDisplay, icon: Send },
    { label: 'Requestor', value: requestorDisplay, icon: User },
    { label: 'Evacuation Area', value: evacuationAreaName, icon: MapPin, highlight: evacuationAreaName !== 'Not specified' },
    { label: 'Category', value: categoryDisplay, icon: Layers },
    { label: 'Resource Type', value: resourceType, icon: Package },
    { label: 'Item Name', value: itemName, icon: Package },
    { label: 'Quantity', value: quantityDisplay, icon: Layers, highlight: true },
    { label: 'Submitted At', value: request.created_at || '—', icon: Clock },
    { label: 'Last Updated', value: request.updated_at || request.created_at || '—', icon: Clock },
  ]

  const metaFields = [
    request.destination && request.destination !== evacuationAreaName ? { label: 'Destination', value: request.destination } : null,
    request.source_reference ? { label: 'Source Reference', value: request.source_reference, mono: true } : null,
    request.tracking_reference ? { label: 'Tracking Reference', value: request.tracking_reference, mono: true } : null,
    request.handled_by ? { label: 'Handled By', value: request.handled_by, mono: true } : null,
    request.validated_by_user_id ? { label: 'Validated By', value: request.validated_by_user_id, mono: true } : null,
    request.validated_at ? { label: 'Validated At', value: request.validated_at } : null,
    request.released_for_tracking_at ? { label: 'Released At', value: request.released_for_tracking_at } : null,
  ].filter(Boolean)

  return (
    <div className="rr-drawer-backdrop" onClick={onClose} role="presentation">
      <div
        className="rr-drawer-container rr-request-view-drawer"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`Request ${request.request_id} details`}
      >
        {/* Header */}
        <div className="rr-drawer-header">
          <div className="rr-drawer-title-group" style={{ minWidth: 0 }}>
            <div className="rr-view-header-meta">
              <span className="rr-drawer-kicker" style={{ marginBottom: 0 }}>
                {isTrackingMode ? 'Status Tracking' : 'Resource Request'}
              </span>
              <span className="rr-view-id-chip">#{request.request_id}</span>
            </div>
            <h2 className="rr-drawer-title" style={{ marginTop: '4px' }}>
              {itemTitle}
            </h2>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
            <Badge tone={validationTone(request.validation?.key)}>
              {request.validation?.label || request.status?.label || 'Pending'}
            </Badge>
            <button
              className="rr-drawer-close"
              type="button"
              onClick={onClose}
              aria-label="Close"
              title="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="rr-drawer-body rr-view-body">
          {!isTrackingMode ? (
            <>
              {/* Hero Summary Banner */}
              <div className="rr-view-hero">
                <div className="rr-view-hero-item">
                  <span className="rr-view-hero-label">Resource Needed</span>
                  <strong className="rr-view-hero-val">{itemTitle}</strong>
                  {request.need?.type && request.need?.item_name && request.need.type !== request.need.item_name && (
                    <span className="rr-view-hero-sub">{request.need.type}</span>
                  )}
                </div>
                <div className="rr-view-hero-divider" />
                <div className="rr-view-hero-item">
                  <span className="rr-view-hero-label">Quantity</span>
                  <strong className="rr-view-hero-val">{quantityDisplay}</strong>
                </div>
                <div className="rr-view-hero-divider" />
                <div className="rr-view-hero-item">
                  <span className="rr-view-hero-label">Priority</span>
                  <span className={`urgency-tag urgency-${request.urgency?.key || 'medium'}`}>
                    {request.urgency?.label || 'Medium'}
                  </span>
                </div>
              </div>

              {/* Resource Requests Table Record Grid */}
              <div className="rr-view-section">
                <div className="rr-view-section-head">
                  <FileText size={14} />
                  <span>Request Record</span>
                </div>
                <div className="rr-view-grid">
                  {tableFields.map((field) => {
                    const FieldIcon = field.icon
                    return (
                      <div className="rr-view-field" key={field.label}>
                        <span className="rr-view-field-label">
                          <FieldIcon size={12} />
                          <span>{field.label}</span>
                        </span>
                        <span
                          className={`rr-view-field-value ${field.mono ? 'is-mono' : ''} ${field.highlight ? 'is-highlight' : ''}`}
                          title={field.value}
                        >
                          {field.value}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* Description (from resource_requests.description) */}
              <div className="rr-view-section">
                <div className="rr-view-section-head">
                  <MessageSquareText size={14} />
                  <span>Description</span>
                </div>
                <div className="rr-view-description-box">
                  {request.description?.trim() ? request.description : 'No description provided.'}
                </div>
              </div>

              {/* Validation / Return Remarks (only if recorded) */}
              {request.validation_notes && (
                <div className="rr-view-section">
                  <div className="rr-view-section-head">
                    <ShieldCheck size={14} />
                    <span>{isReturned ? 'Return Remark / Reason' : 'Validation Notes'}</span>
                  </div>
                  <div className={`rr-view-description-box ${isReturned ? 'is-return-note' : ''}`}>
                    {request.validation_notes}
                  </div>
                </div>
              )}

              {/* Additional Processing Metadata (only populated columns) */}
              {metaFields.length > 0 && (
                <div className="rr-view-section">
                  <div className="rr-view-section-head">
                    <Clock size={14} />
                    <span>Processing & Tracking Record</span>
                  </div>
                  <div className="rr-view-grid">
                    {metaFields.map((field) => (
                      <div className="rr-view-field" key={field.label}>
                        <span className="rr-view-field-label">{field.label}</span>
                        <span className={`rr-view-field-value ${field.mono ? 'is-mono' : ''}`} title={field.value}>
                          {field.value}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            /* TRACKING MODE: Status Tracking & Logistics Stream ONLY */
            <>
              <div className="rr-drawer-section">
                <h3 className="rr-section-title">
                  <Truck size={16} />
                  <span>Logistics & Fulfillment Stream</span>
                </h3>
                <div className="rr-stream-card">
                  <div className="rr-stream-row">
                    <span className="rr-stream-label">Tracking Reference:</span>
                    <span className="rr-stream-ref">
                      {request.handoff?.tracking_reference || request.tracking_reference || 'Ref: Auto-synced'}
                    </span>
                  </div>
                  <div className="rr-stream-row">
                    <span className="rr-stream-label">Relief Supplies:</span>
                    <span className="rr-stream-val">
                      {quantityDisplay} of {itemTitle}
                    </span>
                  </div>
                  <div className="rr-stream-row">
                    <span className="rr-stream-label">Evacuation Area:</span>
                    <div className="rr-stream-dest">
                      <span className="rr-dest-title">{evacuationAreaName}</span>
                      {request.area?.meta && (
                        <span className="rr-dest-meta" title={request.area.meta}>
                          {request.area.meta}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div style={{ marginTop: '4px' }}>
                  <a href="/mapping" className="rr-map-btn">
                    <MapPin size={13} style={{ color: '#2563eb' }} />
                    <span>View Evacuation Center on Live Map</span>
                    <ExternalLink size={12} style={{ opacity: 0.6 }} />
                  </a>
                </div>
              </div>

              {/* Handoff Audit Timeline */}
              <div className="rr-drawer-section">
                <h3 className="rr-section-title">
                  <Clock size={16} />
                  <span>TrackingAid Handoff Timeline</span>
                </h3>
                <div className="rr-timeline">
                  <div className="rr-timeline-item completed">
                    <div className="rr-timeline-icon">
                      <CheckCircle2 size={15} />
                    </div>
                    <div className="rr-timeline-content">
                      <div className="rr-timeline-title">Request Registered</div>
                      <div className="rr-timeline-sub">Recorded in resQperation local database</div>
                    </div>
                  </div>

                  <div className={`rr-timeline-item ${handoffStep >= 2 ? 'completed' : 'active'}`}>
                    <div className="rr-timeline-icon">
                      {handoffStep >= 2 ? <UserCheck size={15} /> : <Clock size={15} />}
                    </div>
                    <div className="rr-timeline-content">
                      <div className="rr-timeline-title">Approved</div>
                      <div className="rr-timeline-sub">
                        {handoffStep >= 2 ? 'Approved and forwarded to TrackingAid' : 'Awaiting approval'}
                      </div>
                    </div>
                  </div>

                  <div className={`rr-timeline-item ${handoffStep >= 3 ? 'completed' : handoffStep === 2 ? 'active' : ''}`}>
                    <div className="rr-timeline-icon">
                      {handoffStep >= 3 ? <Send size={15} /> : <ExternalLink size={15} />}
                    </div>
                    <div className="rr-timeline-content">
                      <div className="rr-timeline-title">Acknowledged</div>
                      <div className="rr-timeline-sub">
                        {request.handoff?.tracking_reference
                        ? `Received by TrackingAid · Ref: ${request.handoff.tracking_reference}`
                          : 'Waiting for TrackingAid acknowledgment'}
                      </div>
                    </div>
                  </div>

                  {/* Live Tracking Stages (TrackingAid -> Requestor) */}
                  <div className={`rr-timeline-item ${handoffStep >= 4 ? 'completed' : handoffStep >= 3 ? 'active' : ''}`}>
                    <div className="rr-timeline-icon">
                      <Truck size={15} />
                    </div>
                    <div className="rr-timeline-content">
                      <div className="rr-timeline-title">Live Tracking</div>
                      <div className="rr-live-track-stages" aria-label="Live tracking stages">
                        {LIVE_TRACKING_STAGES.map((stage, idx) => {
                          const activeStageIdx = getLiveStageIndex(request)
                          const isStageDone = handoffStep >= 4 || (activeStageIdx >= 0 && idx < activeStageIdx)
                          const isStageCurrent = handoffStep < 4 && activeStageIdx === idx
                          return (
                            <span
                              key={stage.key}
                              className={`rr-live-stage-pill ${isStageDone ? 'is-done' : isStageCurrent ? 'is-current' : ''}`}
                            >
                              {stage.label}
                            </span>
                          )
                        })}
                      </div>
                    </div>
                  </div>

                  <div className={`rr-timeline-item ${handoffStep >= 4 ? 'completed' : ''}`}>
                    <div className="rr-timeline-icon">
                      <ShieldCheck size={15} />
                    </div>
                    <div className="rr-timeline-content">
                      <div className="rr-timeline-title">Delivered</div>
                      <div className="rr-timeline-sub">
                        {handoffStep >= 4 ? 'Closed and completed by TrackingAid' : 'Awaiting delivery completion'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer: Icon-Only Action Buttons with Tooltips */}
        <div className="rr-drawer-footer rr-view-footer">
          {isAwaitingApproval ? (
            <>
              <div className="rr-view-footer-left">
                {canApprove && (
                  <button
                    className="rr-drawer-icon-btn is-approve"
                    type="button"
                    disabled={isProcessing}
                    onClick={() => onValidateAndForward(request)}
                    data-tooltip="Approve Request"
                    title="Approve Request"
                    aria-label="Approve Request"
                  >
                    <CheckCircle2 size={17} />
                  </button>
                )}
                {canApprove && (
                  <button
                    className="rr-drawer-icon-btn is-danger"
                    type="button"
                    disabled={isProcessing}
                    onClick={() => onReturn(request)}
                    data-tooltip="Return Request"
                    title="Return Request"
                    aria-label="Return Request"
                  >
                    <Undo2 size={17} />
                  </button>
                )}
                {canApprove && onCancel && (
                  <button
                    className="rr-drawer-icon-btn"
                    type="button"
                    disabled={isProcessing}
                    onClick={() => onCancel(request)}
                    data-tooltip="Cancel Request"
                    title="Cancel Request"
                    aria-label="Cancel Request"
                  >
                    <XCircle size={17} />
                  </button>
                )}
              </div>
              {canApprove && onEdit && (
                <button
                  className="rr-drawer-icon-btn is-right-tip"
                  type="button"
                  onClick={() => onEdit(request)}
                  data-tooltip="Full Editor"
                  title="Full Editor"
                  aria-label="Full Editor"
                >
                  <SquarePen size={17} />
                </button>
              )}
            </>
          ) : (
            <>
              <div className="rr-view-footer-left">
                {canApprove && handoffStep >= 4 && (
                  <button
                    className="rr-drawer-icon-btn is-danger"
                    type="button"
                    disabled={isProcessing}
                    onClick={() => onReturn(request)}
                    data-tooltip="Return Assets to Depot"
                    title="Return Assets to Depot"
                    aria-label="Return Assets to Depot"
                  >
                    <RotateCw size={17} />
                  </button>
                )}
              </div>
              {canApprove && onEdit && (
                <button
                  className="rr-drawer-icon-btn is-right-tip"
                  type="button"
                  onClick={() => onEdit(request)}
                  data-tooltip="View Full Record"
                  title="View Full Record"
                  aria-label="View Full Record"
                >
                  <ExternalLink size={17} />
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

const LIVE_TRACKING_STAGES = [
  { key: 'loading', label: 'Loading' },
  { key: 'dispatched', label: 'Dispatched' },
  { key: 'in_transit', label: 'In Transit' },
  { key: 'arrived', label: 'Arrived' },
]

function getLiveStageIndex(request) {
  const stage = String(request?.handoff?.live_stage || request?.handoff?.label || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
  return LIVE_TRACKING_STAGES.findIndex((item) => item.key === stage)
}

function getHandoffStep(request) {
  if (!request) return 1
  const vKey = request.validation?.key || 'needs_validation'
  const hTone = request.handoff?.tone
  const hLabel = request.handoff?.label
  const liveStage = request.handoff?.live_stage

  if (request.status?.key === 'delivered' || request.status?.key === 'fulfilled' || liveStage === 'delivered') return 4
  if (hTone === 'green' || vKey === 'forwarded' || hLabel === 'Acknowledged' || request.handoff?.tracking_reference || liveStage) return 3
  if (vKey === 'verified' || vKey === 'approved') return 2
  return 1
}

function validationTone(validationStatus) {
  return {
    needs_validation: 'amber',
    verified: 'blue',
    forwarded: 'green',
    returned: 'amber',
    cancelled: 'gray',
  }[validationStatus] || 'gray'
}

function formatQuantityText(quantity, unit, fallbackText) {
  const qty = Number(quantity) || (fallbackText ? parseInt(fallbackText, 10) : 1) || 1
  let rawUnit = unit
  if (!rawUnit && fallbackText) {
    rawUnit = fallbackText.replace(/^[0-9.]+\s*/, '')
  }
  rawUnit = (rawUnit || 'units').trim().toLowerCase()

  if (qty === 1) {
    if (rawUnit === 'kits' || rawUnit === 'kit') return '1 kit'
    if (rawUnit === 'boxes' || rawUnit === 'box') return '1 box'
    if (rawUnit === 'packs' || rawUnit === 'pack') return '1 pack'
    if (rawUnit === 'pieces' || rawUnit === 'pcs' || rawUnit === 'piece') return '1 piece'
    if (rawUnit === 'units' || rawUnit === 'unit') return '1 unit'
    if (rawUnit.endsWith('s') && !rawUnit.endsWith('ss')) return `1 ${rawUnit.slice(0, -1)}`
    return `1 ${rawUnit}`
  }

  if (rawUnit === 'kit') return `${qty} kits`
  if (rawUnit === 'box') return `${qty} boxes`
  if (rawUnit === 'pack') return `${qty} packs`
  if (rawUnit === 'piece') return `${qty} pieces`
  if (rawUnit === 'unit') return `${qty} units`
  if (!rawUnit.endsWith('s')) return `${qty} ${rawUnit}s`
  return `${qty} ${rawUnit}`
}
