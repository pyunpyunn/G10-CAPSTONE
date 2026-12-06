import {
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  RotateCw,
  Send,
  ShieldCheck,
  SquarePen,
  Truck,
  Undo2,
  UserCheck,
  XCircle,
} from 'lucide-react'
import Badge from '../ui/Badge'
import Modal from '../ui/Modal'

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
  if (!isOpen || !request) return null

  const handoffStep = getHandoffStep(request)
  const isAwaitingAcknowledge = request.validation?.key === 'needs_validation'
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

  const detailRows = [
    { label: 'Quantity', value: quantityDisplay, highlight: true },
    { label: 'Evacuation Area', value: evacuationAreaName, highlight: evacuationAreaName !== 'Not specified' },
    { label: 'Category', value: categoryDisplay },
    { label: 'Resource Type', value: resourceType },
    { label: 'Item Name', value: itemName },
    { label: 'Request Source', value: sourceDisplay },
    { label: 'Requestor', value: requestorDisplay },
    { label: 'Submitted At', value: request.created_at || '—' },
  ]

  const metaFields = [
    request.destination && request.destination !== evacuationAreaName ? { label: 'Destination', value: request.destination } : null,
    request.source_reference ? { label: 'Source Reference', value: request.source_reference, mono: true } : null,
    request.tracking_reference ? { label: 'Tracking Reference', value: request.tracking_reference, mono: true } : null,
    request.handled_by ? { label: 'Handled By', value: request.handled_by, mono: true } : null,
    request.validated_by_user_id ? { label: 'Acknowledged By', value: request.validated_by_user_id, mono: true } : null,
    request.validated_at ? { label: 'Acknowledged At', value: request.validated_at } : null,
    request.released_for_tracking_at ? { label: 'Released At', value: request.released_for_tracking_at } : null,
  ].filter(Boolean)

  const drawerTitle = `${request.request_id} · ${isTrackingMode ? 'Status tracking' : 'Request details'}`

  const footer = (
    <div className="mf rr-ref-footer">
      {isAwaitingAcknowledge ? (
        <>
          <div className="rr-view-footer-left">
            {canApprove && (
              <button
                className="rr-ref-action-btn is-primary"
                type="button"
                disabled={isProcessing}
                onClick={() => onValidateAndForward(request)}
                title="Acknowledge Request"
                aria-label="Acknowledge Request"
              >
                <CheckCircle2 size={15} />
                <span>{isProcessing ? 'Acknowledging…' : 'Acknowledge'}</span>
              </button>
            )}
            {canApprove && (
              <button
                className="rr-ref-action-btn is-danger"
                type="button"
                disabled={isProcessing}
                onClick={() => onReturn(request)}
                title="Return Request"
                aria-label="Return Request"
              >
                <Undo2 size={15} />
                <span>Return</span>
              </button>
            )}
            {canApprove && onCancel && (
              <button
                className="rr-ref-action-btn"
                type="button"
                disabled={isProcessing}
                onClick={() => onCancel(request)}
                title="Cancel Request"
                aria-label="Cancel Request"
              >
                <XCircle size={15} />
                <span>Cancel</span>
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
              <SquarePen size={16} />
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
                <RotateCw size={16} />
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
              <ExternalLink size={16} />
            </button>
          )}
        </>
      )}
    </div>
  )

  return (
    <Modal
      className="reference-drawer"
      title={drawerTitle}
      isOpen={Boolean(isOpen && request)}
      onClose={onClose}
      footer={footer}
    >
      <div className="rr-ref-drawer-body">
        {/* Top Summary Row matching Rescue Management reference drawer */}
        <div className="rr-ref-head-row">
          <div className="rr-ref-head-main">
            <strong>{itemTitle}</strong>
            <span>
              #{request.request_id}
              {resourceType !== '—' && resourceType !== itemTitle ? ` · ${resourceType}` : ''}
            </span>
            <small>Submitted by {requestorDisplay} · {sourceDisplay}</small>
          </div>
          <div className="rr-ref-head-meta">
            <span>Last updated</span>
            <time>{request.updated_at || request.created_at || 'Not recorded'}</time>
          </div>
        </div>

        {/* Status & Priority Inline Strip */}
        <div className="rr-ref-status-row">
          <div className="rr-ref-status-item">
            <span className="rr-ref-kicker">Status</span>
            <Badge tone={validationTone(request.validation?.key)}>
              {request.validation?.label || request.status?.label || 'Pending'}
            </Badge>
          </div>
          <div className="rr-ref-status-item">
            <span className="rr-ref-kicker">Priority</span>
            <span className={`urgency-tag urgency-${request.urgency?.key || 'medium'}`}>
              {request.urgency?.label || 'Medium'}
            </span>
          </div>
          <div className="rr-ref-status-item">
            <span className="rr-ref-kicker">Quantity</span>
            <strong>{quantityDisplay}</strong>
          </div>
        </div>

        {!isTrackingMode ? (
          <>
            {/* Request Record Definition List */}
            <div className="rr-ref-section">
              <div className="rr-ref-section-label">Request Record</div>
              <dl className="dl rr-ref-dl">
                {detailRows.map((field) => (
                  <div className="rr-ref-dl-row" key={field.label}>
                    <dt>{field.label}</dt>
                    <dd className={`${field.mono ? 'is-mono' : ''} ${field.highlight ? 'is-highlight' : ''}`.trim()}>
                      {field.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            {/* Description */}
            <div className="rr-ref-section">
              <div className="rr-ref-section-label">Description</div>
              <div className="nts rr-ref-note">
                {request.description?.trim() ? request.description : 'No description provided.'}
              </div>
            </div>

            {/* Validation / Return Remarks */}
            {request.validation_notes && (
              <div className="rr-ref-section">
                <div className="rr-ref-section-label">
                  {isReturned ? 'Return Remark / Reason' : 'Acknowledgment Notes'}
                </div>
                <div className={`nts rr-ref-note ${isReturned ? 'is-return-note' : ''}`}>
                  {request.validation_notes}
                </div>
              </div>
            )}

            {/* Processing & Tracking Record */}
            {metaFields.length > 0 && (
              <div className="rr-ref-section">
                <div className="rr-ref-section-label">Processing &amp; Tracking Record</div>
                <dl className="dl rr-ref-dl">
                  {metaFields.map((field) => (
                    <div className="rr-ref-dl-row" key={field.label}>
                      <dt>{field.label}</dt>
                      <dd className={field.mono ? 'is-mono' : ''}>{field.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </>
        ) : (
          /* TRACKING MODE */
          <>
            <div className="rr-ref-section">
              <div className="rr-ref-section-label">Logistics &amp; Fulfillment Stream</div>
              <dl className="dl rr-ref-dl">
                <div className="rr-ref-dl-row">
                  <dt>Tracking Ref</dt>
                  <dd className="is-mono">
                    {request.handoff?.tracking_reference || request.tracking_reference || 'Ref: Auto-synced'}
                  </dd>
                </div>
                <div className="rr-ref-dl-row">
                  <dt>Relief Supplies</dt>
                  <dd>{quantityDisplay} of {itemTitle}</dd>
                </div>
                <div className="rr-ref-dl-row">
                  <dt>Evacuation Area</dt>
                  <dd>
                    <div>{evacuationAreaName}</div>
                    {request.area?.meta && <small className="mu">{request.area.meta}</small>}
                  </dd>
                </div>
              </dl>
              <div style={{ marginTop: '10px' }}>
                <a href="/mapping" className="rr-map-btn">
                  <MapPin size={13} style={{ color: '#2563eb' }} />
                  <span>View Evacuation Center on Live Map</span>
                  <ExternalLink size={12} style={{ opacity: 0.6 }} />
                </a>
              </div>
            </div>

            <div className="rr-ref-section">
              <div className="rr-ref-section-label">TrackingAid Handoff Timeline</div>
              <div className="rr-timeline" style={{ marginTop: '6px' }}>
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
                    <div className="rr-timeline-title">Acknowledged</div>
                    <div className="rr-timeline-sub">
                      {handoffStep >= 2 ? 'Acknowledged and forwarded to TrackingAid' : 'Awaiting acknowledgment'}
                    </div>
                  </div>
                </div>

                <div className={`rr-timeline-item ${handoffStep >= 3 ? 'completed' : handoffStep === 2 ? 'active' : ''}`}>
                  <div className="rr-timeline-icon">
                    {handoffStep >= 3 ? <Send size={15} /> : <ExternalLink size={15} />}
                  </div>
                  <div className="rr-timeline-content">
                    <div className="rr-timeline-title">Received by TrackingAid</div>
                    <div className="rr-timeline-sub">
                      {request.handoff?.tracking_reference
                        ? `Received by TrackingAid · Ref: ${request.handoff.tracking_reference}`
                        : 'Waiting for TrackingAid receipt'}
                    </div>
                  </div>
                </div>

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
    </Modal>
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
