import { FileCheck2, Save, Send, Undo2, X } from 'lucide-react'

export default function ResourceValidationModal({
  mode,
  canApprove = false,
  form,
  setForm,
  options = {},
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

  return (
    <div className="rr-validation-page-panel">
      <section className="rr-validation-page-card" role="region" aria-labelledby="resourceValidationTitle">
        <div className="rr-validation-modal-head">
          <div>
            <div className="rr-validation-modal-title" id="resourceValidationTitle">
              <FileCheck2 size={18} />
              {modalTitle}
            </div>
            <div className="rr-validation-modal-sub">{modalSub}</div>
          </div>
          <button className="rr-validation-modal-close" type="button" onClick={onClose} aria-label="Close request page" title="Close">
            <X size={16} />
          </button>
        </div>

        <form id="resourceRequestForm" onSubmit={onSubmit}>
          <div className="rr-validation-modal-body">
            <div className="rr-form-grid">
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
                <label className="rr-mini-label">Quantity</label>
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
              <div className="full">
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
              <div>
                <label className="rr-mini-label">Priority</label>
                <select value={form.urgency_id} disabled={requestFieldsDisabled} onChange={(event) => setField('urgency_id', event.target.value)}>
                  {urgencyOptions.map((urgency) => (
                    <option value={urgency.urgency_id} key={urgency.urgency_id}>{urgency.label}</option>
                  ))}
                </select>
              </div>

              <div className="full">
                <label className="rr-mini-label">Destination</label>
                <input
                  type="text"
                  maxLength={255}
                  value={form.destination}
                  readOnly={requestFieldsDisabled}
                  placeholder="Delivery site or destination"
                  onChange={(event) => setField('destination', event.target.value)}
                />
              </div>
              <div className="full">
                <label className="rr-mini-label">Area / beneficiaries</label>
                <select value={form.evacuation_center_id} disabled={requestFieldsDisabled} onChange={(event) => setField('evacuation_center_id', event.target.value)}>
                  <option value="">No linked evacuation center</option>
                  {(options.evacuation_centers || []).map((center) => (
                    <option value={center.evacuation_center_id} key={center.evacuation_center_id}>
                      {centerOptionLabel(center)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="full">
                <label className="rr-mini-label">Justification / area note</label>
                <textarea
                  value={form.description}
                  readOnly={requestFieldsDisabled}
                  placeholder="Incident link, vulnerability, beneficiary count, or evacuation site note..."
                  onChange={(event) => setField('description', event.target.value)}
                />
              </div>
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
                  value={form.validation_notes}
                  maxLength={isReturn ? 100 : undefined}
                  readOnly={isReadOnly && !isForward}
                  placeholder={isReturn ? 'Reason for returning this request (max 100 characters)...' : 'Validation result, beneficiary check, duplicate check, missing details...'}
                  onChange={(event) => setField('validation_notes', isReturn ? event.target.value.slice(0, 100) : event.target.value)}
                />
              </div>
              <div className="full">
                <label className="rr-mini-label">Missing information / duplicate reference</label>
                <input
                  type="text"
                  value={form.missing_information}
                  readOnly={!isReturn}
                  placeholder="Use when returning the request"
                  onChange={(event) => setField('missing_information', event.target.value)}
                />
              </div>
            </div>

            {formError && <div className="form-error rr-modal-error">{formError}</div>}
          </div>

          <div className="rr-validation-modal-actions">
            <button className="btn btn-secondary btn-sm" type="button" disabled={isSaving} onClick={onClose}>
              <X size={14} />
              {isView ? 'Close' : 'Cancel'}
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
    return [{ key: 'returned', label: 'Returned' }]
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
