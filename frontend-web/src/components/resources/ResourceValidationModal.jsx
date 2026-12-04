import {
  Clock,
  FileCheck2,
  MapPin,
  Package,
  Save,
  Send,
  ShieldCheck,
  Undo2,
  User,
  X,
} from 'lucide-react'
import Badge from '../ui/Badge'

export default function ResourceValidationModal({
  mode,
  canApprove = false,
  form,
  setForm,
  options = {},
  requestRecord = null,
  formError,
  isSaving,
  selectedRequestId,
  onClose,
  onSubmit,
  onValidate,
  onOpenReturn,
  onForward,
  onReturn,
}) {
  const isView = mode === 'view'
  const isCreate = mode === 'create'
  const isEdit = mode === 'edit'
  const isValidate = mode === 'validate'
  const isReturn = mode === 'return'
  const isForward = mode === 'forward'
  const canReview = canApprove && (isView || isValidate) && ['needs_validation', 'returned'].includes(form.validation_status)
  const isReadOnly = isView || isForward
  const requestFieldsDisabled = !isCreate && !isEdit
  const decisionDisabled = !isValidate
  const modalTitle = modalTitleFor(mode)
  const modalSub = modalSubFor(mode, selectedRequestId)
  const sourceOptions = options.sources || []
  const categoryOptions = options.categories || []
  const resourceTypes = options.resource_types || []
  const urgencyOptions = options.urgencies || []
  const statusOptions = options.statuses || []
  const validationOptions = statusOptions.filter((status) => ['needs_validation', 'verified', 'cancelled'].includes(status.key))
  const displayedStatusOptions = statusOptionsForMode(mode, form.validation_status, statusOptions, validationOptions)

  function setField(key, value) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function centerOptionLabel(center) {
    if (center.current_event_status === 'active' && center.current_event_name) {
      return `${center.name} - active event`
    }

    if (center.current_event_status === 'closed') {
      return `${center.name} - previous event closed`
    }

    return center.name
  }

  // Resolved display values for clean Read-Only Dossier View
  const sourceLabel = sourceOptions.find((s) => s.key === form.request_source)?.label
    || requestRecord?.request_source?.label
    || form.request_source
    || 'Not recorded'
  const categoryLabel = categoryOptions.find((c) => c.key === form.request_category)?.label
    || requestRecord?.category?.label
    || form.request_category
    || 'Resource'
  const savedResourceType = resourceTypes.find((t) => String(t.type_id) === String(form.resource_type_id))
  const savedResourceTypeLabel = savedResourceType
    ? (savedResourceType.type_label || savedResourceType.item_name || savedResourceType.resource_type || `Type ${savedResourceType.type_id}`)
    : null
  const urgencyObj = urgencyOptions.find((u) => String(u.urgency_id) === String(form.urgency_id))
  const urgencyLabel = urgencyObj?.label || requestRecord?.urgency?.label || 'Medium'
  const urgencyKey = (urgencyObj?.key || requestRecord?.urgency?.key || 'medium').toLowerCase()
  const urgencyTone = urgencyKey === 'critical' ? 'red' : urgencyKey === 'high' ? 'amber' : urgencyKey === 'low' ? 'gray' : 'blue'
  const statusObj = statusOptions.find((s) => s.key === form.validation_status)
  const statusLabel = requestRecord?.monitoring_status?.label
    || statusObj?.label
    || requestRecord?.validation?.label
    || form.validation_status
    || 'Pending'
  const statusTone = requestRecord?.monitoring_status?.tone
    || requestRecord?.validation?.tone
    || (['verified', 'approved', 'fulfilled', 'delivered'].includes(form.validation_status) ? 'green'
      : ['forwarded', 'acknowledged'].includes(form.validation_status) ? 'blue'
        : ['returned', 'rejected'].includes(form.validation_status) ? 'red' : 'amber')
  const matchedCenter = (options.evacuation_centers || []).find((c) => String(c.evacuation_center_id) === String(form.evacuation_center_id))
  const evacuationCenterLabel = matchedCenter
    ? centerOptionLabel(matchedCenter)
    : (requestRecord?.area?.label && requestRecord.area.label !== 'Area not recorded' ? requestRecord.area.label : null)
  const quantityDisplay = `${form.quantity || 1}${form.unit ? ` ${form.unit}` : ' units'}`
  const headlineTitle = form.item_name?.trim() || form.resource_type?.trim() || 'Resource Request'
  const trackingRef = form.tracking_reference?.trim() || requestRecord?.handoff?.tracking_reference || ''
  const requesterDisplay = requestRecord?.requestor_name || form.requested_by || 'Not recorded'

  if (isView) {
    return (
      <div className="rr-dossier-wrap" role="region" aria-labelledby="resourceValidationTitle">
        {/* Compact White Dossier Hero Card */}
        <section className="rr-dossier-hero">
          <div className="rr-dossier-hero-main">
            <div className="rr-dossier-icon-box" aria-hidden="true">
              <Package size={20} />
            </div>
            <div className="rr-dossier-hero-text">
              <span className="rr-dossier-eyebrow">Request Record · Read-Only</span>
              <div className="rr-dossier-title-row">
                <h1 id="resourceValidationTitle">{headlineTitle}</h1>
                {selectedRequestId && <span className="rr-dossier-code">{selectedRequestId}</span>}
              </div>
              <div className="rr-dossier-meta">
                <span>{categoryLabel}</span>
                <span>·</span>
                <span>{sourceLabel}</span>
                {requestRecord?.created_at && (
                  <>
                    <span>·</span>
                    <span className="rr-dossier-time"><Clock size={11} /> {requestRecord.created_at}</span>
                  </>
                )}
              </div>
            </div>
            <div className="rr-dossier-hero-actions">
              <Badge tone={statusTone}>{statusLabel}</Badge>
              {canReview && (
                <>
                  <button className="rr-act-btn is-warn" type="button" disabled={isSaving} onClick={onOpenReturn}>
                    <Undo2 size={13} />
                    <span>Return</span>
                  </button>
                  <button className="rr-act-btn is-primary" type="button" disabled={isSaving} onClick={onValidate}>
                    <FileCheck2 size={13} />
                    <span>Validate &amp; Forward</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </section>

        {/* Compact 4-Column KPI Summary Strip */}
        <div className="rr-dossier-kpis">
          <div className="rr-dossier-kpi">
            <small>Quantity</small>
            <b>{quantityDisplay}</b>
          </div>
          <div className="rr-dossier-kpi">
            <small>Priority</small>
            <div><Badge tone={urgencyTone}>{urgencyLabel}</Badge></div>
          </div>
          <div className="rr-dossier-kpi">
            <small>Validation Decision</small>
            <div><Badge tone={statusTone}>{statusLabel}</Badge></div>
          </div>
          <div className="rr-dossier-kpi">
            <small>TrackingAid Reference</small>
            <b className={trackingRef ? 'is-mono' : 'is-muted'}>{trackingRef || 'Not assigned'}</b>
          </div>
        </div>

        {/* Equal-Height 2-Column Detail Cards */}
        <div className="rr-dossier-cols">
          <section className="rr-dossier-card">
            <h3 className="rr-dossier-card-head"><Package size={13} aria-hidden="true" />Request &amp; Source Details</h3>
            <dl className="rr-dl">
              <div className="rr-dl-row">
                <dt>Need / Category</dt>
                <dd><strong>{form.resource_type || 'Not recorded'}</strong></dd>
              </div>
              {form.item_name && form.item_name !== form.resource_type && (
                <div className="rr-dl-row">
                  <dt>Item Name</dt>
                  <dd>{form.item_name}</dd>
                </div>
              )}
              <div className="rr-dl-row">
                <dt>Request Type</dt>
                <dd>{categoryLabel}</dd>
              </div>
              <div className="rr-dl-row">
                <dt>Saved Type</dt>
                <dd>{savedResourceTypeLabel || <span className="rr-muted">Not linked</span>}</dd>
              </div>
              <div className="rr-dl-row">
                <dt>Source</dt>
                <dd>{sourceLabel}</dd>
              </div>
              <div className="rr-dl-row">
                <dt>Source Ref</dt>
                <dd className={form.source_reference ? 'is-mono' : ''}>
                  {form.source_reference || <span className="rr-muted">None</span>}
                </dd>
              </div>
              <div className="rr-dl-row">
                <dt><User size={11} className="rr-dl-ico" aria-hidden="true" />Requester</dt>
                <dd>{requesterDisplay}</dd>
              </div>
            </dl>
          </section>

          <section className="rr-dossier-card">
            <h3 className="rr-dossier-card-head"><MapPin size={13} aria-hidden="true" />Destination &amp; Evacuation Area</h3>
            <dl className="rr-dl">
              <div className="rr-dl-row">
                <dt>Evacuation Area</dt>
                <dd><strong>{evacuationCenterLabel || form.destination || 'Not specified'}</strong></dd>
              </div>
              {form.destination && matchedCenter?.name && form.destination.trim().toLowerCase() !== matchedCenter.name.trim().toLowerCase() && (
                <div className="rr-dl-row">
                  <dt>Destination</dt>
                  <dd>{form.destination}</dd>
                </div>
              )}
            </dl>
            <div className="rr-note-section">
              <span className="rr-note-label">Description</span>
              <div className="rr-note-box">
                {form.description?.trim() ? form.description : <span className="rr-muted">No description provided.</span>}
              </div>
            </div>
          </section>
        </div>

        {/* Validation & Tracking Summary Card */}
        <section className="rr-dossier-card">
          <h3 className="rr-dossier-card-head"><ShieldCheck size={13} aria-hidden="true" />Validation &amp; Handoff Notes</h3>
          <div className="rr-dossier-val-grid">
            <div className="rr-note-section" style={{ marginTop: 0 }}>
              <span className="rr-note-label">Validation Notes / Remarks</span>
              <div className="rr-note-box">
                {form.validation_notes?.trim() ? form.validation_notes : <span className="rr-muted">No validation notes recorded yet.</span>}
              </div>
            </div>
            {form.missing_information?.trim() && (
              <div className="rr-note-section" style={{ marginTop: 0 }}>
                <span className="rr-note-label">Missing Information / Duplicate Reference</span>
                <div className="rr-note-box">{form.missing_information}</div>
              </div>
            )}
          </div>
        </section>

        {formError && <div className="form-error rr-modal-error">{formError}</div>}
      </div>
    )
  }

  return (
          <div className="rr-dossier-wrap">
            <section className="rr-editor-form-shell" role="region" aria-labelledby="resourceValidationTitle">
              <div className="rr-editor-form-head">
                <div>
                    <div className="rr-editor-form-title" id="resourceValidationTitle">
                      <FileCheck2 size={17} />
                      <span>{modalTitle}</span>
                    </div>
                    <div className="rr-editor-form-sub">{modalSub}</div>
                  </div>
                  <button className="rr-validation-modal-close" type="button" onClick={onClose} aria-label="Close request page" title="Close">
                    <X size={16} />
                  </button>
                </div>

                <form id="resourceRequestForm" onSubmit={onSubmit}>
                        <div className="rr-editor-sections">
                          {/* Section 1: Resource Details */}
                          <div className="rr-editor-section">
                            <h3 className="rr-dossier-card-head"><Package size={13} aria-hidden="true" />Resource Details</h3>
                            <div className="rr-form-grid rr-form-grid-compact">
                              <div>
                                <label className="rr-mini-label">Source</label>
                                <select value={form.request_source} disabled={requestFieldsDisabled} onChange={(event) => setField('request_source', event.target.value)}>
                                  {sourceOptions.map((source) => (
                                    <option value={source.key} key={source.key}>{source.label}</option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="rr-mini-label">Request type</label>
                                <select value={form.request_category} disabled={requestFieldsDisabled} onChange={(event) => setField('request_category', event.target.value)}>
                                  {categoryOptions.map((category) => (
                                    <option value={category.key} key={category.key}>{category.label}</option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="rr-mini-label">Priority</label>
                                <select value={form.urgency_id} disabled={requestFieldsDisabled} onChange={(event) => setField('urgency_id', event.target.value)}>
                                  {urgencyOptions.map((urgency) => (
                                    <option value={urgency.urgency_id} key={urgency.urgency_id}>{urgency.label}</option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="rr-mini-label">Registered resource type</label>
                                <select
                                  value={form.resource_type_id}
                                  disabled={requestFieldsDisabled}
                                  onChange={(event) => {
                                    const selectedType = resourceTypes.find((type) => String(type.type_id) === event.target.value)
                                    setForm((current) => ({
                                      ...current,
                                      resource_type_id: event.target.value,
                                      ...(selectedType ? {
                                        request_category: String(selectedType.category || current.request_category).trim().toLowerCase().replace(/[ -]/g, '_'),
                                        resource_type: selectedType.resource_type || current.resource_type,
                                        item_name: selectedType.item_name || current.item_name,
                                        quantity: selectedType.quantity || current.quantity,
                                        unit: selectedType.unit || current.unit,
                                      } : {}),
                                    }))
                                  }}
                                >
                                  <option value="">Select a saved resource type (optional)</option>
                                  {resourceTypes.map((type) => (
                                    <option value={type.type_id} key={type.type_id}>
                                      {type.type_label || type.item_name || type.resource_type || `Type ${type.type_id}`}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="rr-mini-label">Need / category</label>
                                <input
                                  type="text"
                                  value={form.resource_type}
                                  readOnly={requestFieldsDisabled}
                                  placeholder="Food packs, medical responders, rescue vehicle..."
                                  onChange={(event) => setField('resource_type', event.target.value)}
                                />
                              </div>
                              <div>
                                <label className="rr-mini-label">Quantity &amp; unit</label>
                                <div className="rr-quantity-row">
                                  <input
                                    type="number"
                                    min="1"
                                    value={form.quantity}
                                    readOnly={requestFieldsDisabled}
                                    onChange={(event) => setField('quantity', event.target.value)}
                                  />
                                  <input
                                    type="text"
                                    value={form.unit}
                                    readOnly={requestFieldsDisabled}
                                    placeholder="packs, kits, persons"
                                    onChange={(event) => setField('unit', event.target.value)}
                                  />
                                </div>
                              </div>
                            </div>
                              </div>

                              {/* Section 2: Requester & Destination */}
                              <div className="rr-editor-section">
                                <h3 className="rr-dossier-card-head"><MapPin size={13} aria-hidden="true" />Requester &amp; Destination</h3>
                                <div className="rr-form-grid">
                                  <div>
                                    <label className="rr-mini-label">Requester / contact</label>
                                    <input
                                      type="text"
                                      value={form.requested_by}
                                      readOnly={requestFieldsDisabled}
                                      placeholder="Name, role, mobile, organization"
                                      onChange={(event) => setField('requested_by', event.target.value)}
                                    />
                                  </div>
                                  <div>
                                    <label className="rr-mini-label">Source reference</label>
                                    <input
                                      type="text"
                                      value={form.source_reference}
                                      readOnly={requestFieldsDisabled}
                                      placeholder="Event ID, EvaTrack ref, or field ref"
                                      onChange={(event) => setField('source_reference', event.target.value)}
                                    />
                                  </div>
                                  <div className="full">
                                    <label className="rr-mini-label">Destination / Evacuation Center</label>
                                    <select
                                      value={form.evacuation_center_id}
                                      disabled={requestFieldsDisabled}
                                      onChange={(event) => {
                                        const nextId = event.target.value
                                        const chosen = (options.evacuation_centers || []).find((c) => String(c.evacuation_center_id) === String(nextId))
                                        setForm((current) => ({
                                          ...current,
                                          evacuation_center_id: nextId,
                                          destination: chosen?.name || '',
                                        }))
                                      }}
                                    >
                                      <option value="" disabled hidden>Select evacuation center</option>
                                      {(options.evacuation_centers || []).map((center) => (
                                        <option value={center.evacuation_center_id} key={center.evacuation_center_id}>
                                          {centerOptionLabel(center)}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <div className="full">
                                    <label className="rr-mini-label">Description</label>
                                    <textarea
                                      rows={3}
                                      value={form.description}
                                      readOnly={requestFieldsDisabled}
                                      placeholder="Enter request description or additional notes..."
                                      onChange={(event) => setField('description', event.target.value)}
                                    />
                                  </div>
                                </div>
                              </div>

                                  {/* Section 3: Validation & Tracking (shown for review/edit/return/forward modes) */}
                                  {!isCreate && (
              <div className="rr-editor-section">
                <h3 className="rr-dossier-card-head"><ShieldCheck size={13} aria-hidden="true" />Validation &amp; Tracking</h3>
                <div className="rr-form-grid">
                  <div>
                    <label className="rr-mini-label">Validation decision</label>
                    <select value={form.validation_status} disabled={decisionDisabled} onChange={(event) => setField('validation_status', event.target.value)}>
                      {displayedStatusOptions.map((status) => (
                        <option value={status.key} key={status.key}>{status.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="rr-mini-label">TrackingAid reference</label>
                    <input
                      type="text"
                      value={form.tracking_reference}
                      readOnly={!isForward}
                      placeholder="Auto-generated if blank"
                      onChange={(event) => setField('tracking_reference', event.target.value)}
                    />
                  </div>
                  <div className="full">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <label className="rr-mini-label">{isReturn ? 'Remark / reason for return' : 'Validation notes'}</label>
                      {isReturn && (
                        <span className={`rr-char-counter ${(form.validation_notes || '').length >= 100 ? 'is-limit' : ''}`}>
                          {(form.validation_notes || '').length}/100
                        </span>
                      )}
                    </div>
                    <textarea
                      rows={3}
                      value={form.validation_notes}
                      maxLength={isReturn ? 100 : undefined}
                      readOnly={isReadOnly && !isForward}
                      placeholder={isReturn ? 'Reason for returning this request (max 100 characters)...' : 'Validation result, beneficiary check, duplicate check, missing details...'}
                      onChange={(event) => setField('validation_notes', isReturn ? event.target.value.slice(0, 100) : event.target.value)}
                    />
                  </div>
                  {isReturn && (
                    <div className="full">
                      <label className="rr-mini-label">Missing information / duplicate reference</label>
                      <input
                        type="text"
                        value={form.missing_information}
                        placeholder="Optional missing details or duplicate request ID"
                        onChange={(event) => setField('missing_information', event.target.value)}
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

                                {formError && <div className="form-error rr-modal-error">{formError}</div>}
                              </div>

                              <div className="rr-validation-modal-actions">
                                <button className="btn btn-secondary btn-sm" type="button" disabled={isSaving} onClick={onClose}>
                                  <X size={14} />
                                  Cancel
                                </button>
                                {canReview && (
                                  <>
                                    <button className="btn btn-warning btn-sm" type="button" disabled={isSaving} onClick={onOpenReturn}>
                                      <Undo2 size={14} />
                                      Return request
                                    </button>
                                    <button className="btn btn-primary btn-sm" type="button" disabled={isSaving} onClick={onValidate}>
                                      <FileCheck2 size={14} />
                                      Validate and forward
                                    </button>
                                  </>
                                )}
                                {isCreate && (
                                  <button className="btn btn-primary btn-sm" type="submit" disabled={isSaving}>
                                    <FileCheck2 size={14} />
                                    {isSaving ? 'Saving...' : 'Save request'}
                                  </button>
                                )}
                                {isEdit && (
                                  <button className="btn btn-primary btn-sm" type="submit" disabled={isSaving}>
                                    <Save size={14} />
                                    {isSaving ? 'Saving...' : 'Save'}
                                  </button>
                                )}
                                {isReturn && (
                                  <button className="btn btn-warning btn-sm" type="button" disabled={isSaving} onClick={onReturn}>
                                    <Undo2 size={14} />
                                    {isSaving ? 'Returning...' : 'Return request'}
                                  </button>
                                )}
                                {isForward && (
                                  <button className="btn btn-primary btn-sm" type="button" disabled={isSaving} onClick={onForward}>
                                    <Send size={14} />
                                    {isSaving ? 'Forwarding...' : 'Forward to TrackingAid'}
                                  </button>
                                )}
                              </div>
                            </form>
                          </section>
                        </div>
                        )
}

                        function modalTitleFor(mode) {
  return {
                          create: 'New request record',
                        edit: 'Edit request record',
                        validate: 'Validate request',
                        return: 'Return request',
                        forward: 'Forward request',
                        view: 'Request record',
  }[mode] || 'Request record'
}

                        function modalSubFor(mode, requestId) {
  if (mode === 'create') {
    return 'Manual HQ intake before validation'
  }

                        if (mode === 'validate') {
    return `${requestId || 'Request'} - save validation decision`
  }

                        if (mode === 'edit') {
    return `${requestId || 'Request'} - edit saved request details`
  }

                        if (mode === 'return') {
    return `${requestId || 'Request'} - return with reason`
  }

                        if (mode === 'forward') {
    return `${requestId || 'Request'} - verified handoff to TrackingAid`
  }

                        return `${requestId || 'Request'} - read-only record`
}

                        function statusOptionsForMode(mode, currentStatus, statusOptions, validationOptions) {
  if (mode === 'return') {
    return [{key: 'returned', label: 'Returned' }]
  }

                        if (mode === 'validate' || mode === 'create') {
    return validationOptions
  }

  const hasCurrentStatus = statusOptions.some((status) => status.key === currentStatus)

                        if (hasCurrentStatus) {
    return statusOptions
  }

                        return [
                        ...statusOptions,
                        {
                          key: currentStatus || 'unknown',
                        label: currentStatus || 'Unknown',
    },
                        ]
}
